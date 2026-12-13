// Panel edycji: całe dodawanie i porządkowanie pokoju w jednym miejscu.
// Komputer — kolumna z prawej strony ekranu; telefon — arkusz wysuwany od dołu.
// Przeciąganie i rozciąganie kafelków zostaje na samym ekranie (uchwyty na kafelku).
import { html, nothing, type TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { repeat } from 'lit/directives/repeat.js';
import type { HassEntities } from 'home-assistant-js-websocket';
import { ACTION_SVC, RICH_TYPE, TOGGLE_DOMAINS, domainOf } from '../ha/entity';
import { locale, stateName, t, type MsgKey } from '../i18n';
import { SLOT_OF, type View, type Widget } from '../model/types';
import { DOMAIN_ICON, ICONS, icon, mdiPath } from './icons';

export type PanelTab = 'add' | 'room';
export type PanelFilter = 'all' | 'light' | 'switch' | 'sensor' | 'scene' | 'climate' | 'cover' | 'media' | 'camera';
export interface PanelState { tab: PanelTab; room: string; q: string; filter: PanelFilter; min: boolean; /** element wskazany kliknięciem na ekranie */ sel?: string }

export interface PanelHost {
  state: PanelState;
  set(patch: Partial<PanelState>): void;
  views: View[];
  states: HassEntities;
  areaName(eid: string): string;
  add(eid: string, roomId: string): void;
  addSeparator(v: View): void;
  addPad(v: View): void;
  addScene(v: View): void;
  canScene(v: View): boolean;
  compact(v: View): void;
  reset(v: View): void;
  done(): void;
  // działania na elementach pokoju
  hide(v: View, w: Widget): void;
  removePill(v: View, w: Widget): void;
  toggleBadge(v: View, w: Widget): void;
  togglePlain(v: View, w: Widget): void;
  padSettings(v: View, w: Widget): void;
  /** okno szczegółów światła (m.in. wygląd/ikona karty) */
  details(w: Widget): void;
  sceneMenu(v: View, w: Widget): void;
  renameSeparator(v: View, w: Widget): void;
  highlight(id: string | null): void;
}

const LIMIT = 60;
// Szukanie bez ogonków: „lazienka” znajduje „Łazienka”
const fold = (s: string) => (s || '').toLocaleLowerCase(locale).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

const FILTERS: [PanelFilter, MsgKey, (domain: string) => boolean][] = [
  ['all', 'panel.fAll', () => true],
  ['light', 'panel.fLight', d => d === 'light'],
  ['switch', 'panel.fSwitch', d => ['switch', 'input_boolean', 'fan', 'automation', 'siren', 'humidifier', 'valve'].includes(d)],
  ['sensor', 'panel.fSensor', d => d === 'sensor' || d === 'binary_sensor'],
  ['scene', 'panel.fScene', d => !!ACTION_SVC[d]],
  ['climate', 'panel.fClimate', d => d === 'climate'],
  ['cover', 'panel.fCover', d => d === 'cover'],
  ['media', 'panel.fMedia', d => d === 'media_player'],
  ['camera', 'panel.fCamera', d => d === 'camera'],
];

/** Gdzie encja trafi po dodaniu — żeby było to widać przed kliknięciem. */
function landing(eid: string): MsgKey {
  const d = domainOf(eid);
  if (RICH_TYPE[d]) return 'panel.asWidget';
  if (TOGGLE_DOMAINS.includes(d)) return 'panel.asTile';
  if (ACTION_SVC[d]) return 'panel.asScene';
  return 'panel.asPill';
}
const DOMAIN_ICO: Record<string, string> = {
  light: 'lightbulb', switch: 'toggle-switch-variant', input_boolean: 'toggle-switch-variant', fan: 'fan', media_player: 'speaker',
  scene: 'palette', script: 'script-text', button: 'gesture-tap-button', input_button: 'gesture-tap-button', automation: 'robot', remote: 'remote',
};
const entIcon = (eid: string, states: HassEntities) => {
  const own: string = states[eid]?.attributes.icon || '';
  return icon(mdiPath(own || DOMAIN_ICO[domainOf(eid)] || DOMAIN_ICON[domainOf(eid)] || 'shape', 'shape'));
};
const TYPE_KEY: Record<string, MsgKey> = {
  tile: 'panel.tTile', 'light-card': 'panel.tCard', climate: 'panel.tClimate', cover: 'panel.tCover', media: 'panel.tMedia',
  camera: 'panel.tCamera', remote: 'panel.tRemote', sensor: 'panel.tPill', scene: 'panel.tScene', separator: 'panel.tSep',
};

// Lista encji jest liczona tylko przy zmianie pytania, filtra albo liczby encji — nie przy każdej zmianie stanu w domu.
let cache: { key: string; rows: { eid: string; name: string }[]; total: number } | null = null;
function candidates(h: PanelHost, v: View): { rows: { eid: string; name: string }[]; total: number } {
  const { q, filter } = h.state, ids = Object.keys(h.states);
  const key = [q, filter, v.id, ids.length].join('|');
  if (cache?.key === key) return cache;
  const tokens = fold(q.trim()).split(/\s+/).filter(Boolean);
  const pass = FILTERS.find(f => f[0] === filter)![2];
  const all = ids.filter(eid => pass(domainOf(eid)))
    .map(eid => { const name: string = h.states[eid].attributes.friendly_name || eid; return { eid, name, hay: fold(name + ' ' + eid + ' ' + h.areaName(eid)) }; })
    .filter(x => tokens.every(tok => x.hay.includes(tok)));
  // encje z obszaru tego pokoju na górze — to ich najczęściej brakuje
  const mine = (eid: string) => (h.areaName(eid) === v.name ? 0 : 1);
  all.sort((a, b) => mine(a.eid) - mine(b.eid) || a.name.localeCompare(b.name, locale));
  cache = { key, rows: all.slice(0, LIMIT).map(({ eid, name }) => ({ eid, name })), total: all.length };
  return cache;
}

export function editPanel(h: PanelHost, open: boolean): TemplateResult {
  const s = h.state;
  const v = h.views.find(x => x.id === s.room) || h.views[0];
  if (!v) return html`<aside id="edit-panel" class="ch-panel" ?inert=${!open}><div class="ch-panel-empty">${t('app.empty')}</div></aside>`;
  const inRoom = v.widgets.length;
  const tab = (id: PanelTab, label: string) => html`<button type="button" role="tab" data-tab=${id} aria-selected=${String(s.tab === id)}
    class=${classMap({ active: s.tab === id })} @click=${() => h.set({ tab: id })}>${label}</button>`;
  return html`<aside id="edit-panel" class=${classMap({ 'ch-panel': true, min: s.min, open })} ?inert=${!open} aria-label=${t('panel.title')} style="--accent:${v.accent}">
    <button class="ch-panel-grab" type="button" aria-label=${t(s.min ? 'panel.expand' : 'panel.collapse')} @click=${() => h.set({ min: !s.min })}><span></span></button>
    <div class="ch-panel-head">
      <div class="ch-panel-title"><h3>${t('panel.title')}</h3><span>${t('panel.sub')}</span></div>
      <button class="modal-btn primary ch-panel-done" type="button" data-act="done" @click=${() => h.done()}>${t('common.done')}</button>
    </div>
    <div class="ch-panel-rooms" role="radiogroup" aria-label=${t('panel.room')}>
      ${repeat(h.views, x => x.id, x => html`<button type="button" role="radio" aria-checked=${String(x.id === v.id)} data-room=${x.id}
        class=${classMap({ active: x.id === v.id })} style="--accent:${x.accent}" @click=${() => h.set({ room: x.id })}>${icon(mdiPath(x.icon))}<span>${x.name}</span></button>`)}
    </div>
    <div class="cc-seg ch-panel-tabs" role="tablist">${tab('add', t('panel.tabAdd'))}${tab('room', t('panel.tabRoom', { n: inRoom }))}</div>
    <div class="ch-panel-body">${s.tab === 'add' ? addTab(h, v) : roomTab(h, v)}</div>
  </aside>`;
}

function addTab(h: PanelHost, v: View): TemplateResult {
  const s = h.state, { rows, total } = candidates(h, v);
  const here = new Set(v.widgets.map(w => w.id));
  const list = [...rows.filter(r => !here.has(r.eid)), ...rows.filter(r => here.has(r.eid))];   // to, co już jest w pokoju, na końcu
  const big = (act: string, ico: string, label: string, hint: string, fn: () => void, off = false) =>
    html`<button class="ch-new" type="button" data-act=${act} ?disabled=${off} title=${hint} @click=${fn}>${icon(mdiPath(ico))}<b>${label}</b></button>`;
  return html`
    <section class="ch-panel-sec">
      <div class="ch-panel-sec-title">${t('panel.new')}</div>
      <div class="ch-new-row">
        ${big('sep', 'minus', t('panel.newSep'), t('edit.sepTitle'), () => h.addSeparator(v))}
        ${big('pad', 'remote', t('panel.newPad'), t('edit.padTitle'), () => h.addPad(v))}
        ${big('scene', 'palette', t('panel.newScene'), t(h.canScene(v) ? 'scene.add' : 'panel.newSceneOff'), () => h.addScene(v), !h.canScene(v))}
      </div>
    </section>
    <section class="ch-panel-sec ch-panel-grow">
      <div class="ch-panel-sec-title">${t('panel.fromHa')}</div>
      <input class="modal-input ch-panel-search" type="search" placeholder=${t('pick.search')} spellcheck="false" autocomplete="off"
        .value=${s.q} @input=${(e: Event) => h.set({ q: (e.target as HTMLInputElement).value })}>
      <div class="ch-chips" role="radiogroup" aria-label=${t('panel.filter')}>
        ${FILTERS.map(([id, key]) => html`<button type="button" role="radio" aria-checked=${String(s.filter === id)} data-filter=${id}
          class=${classMap({ active: s.filter === id })} @click=${() => h.set({ filter: id })}>${t(key)}</button>`)}
      </div>
      <div class="ch-panel-info">${total > LIMIT ? t('pick.limit', { limit: LIMIT, n: total }) : t('pick.count', { n: total })}</div>
      <div class="ch-list" id="panel-list">
        ${repeat(list, r => r.eid, ({ eid, name }) => {
          const added = here.has(eid), area = h.areaName(eid);
          return html`<div class=${classMap({ 'ch-row': true, added })} data-pick=${eid}>
            <div class="ch-row-ico">${entIcon(eid, h.states)}</div>
            <div class="ch-row-main"><div class="ch-row-name">${name}</div>
              <div class="ch-row-sub">${ACTION_SVC[domainOf(eid)] ? area || eid : (area ? area + ' · ' : '') + stateName(h.states[eid]?.state || '')}</div></div>
            ${added ? html`<span class="ch-row-tag ok">${t('pick.here')}</span>`
              : html`<span class="ch-row-tag">${t(landing(eid))}</span>
                <button class="ch-row-btn add" type="button" aria-label=${t('edit.addTitle')} title=${t('edit.addTitle')} @click=${() => h.add(eid, v.id)}>${icon(ICONS.plus)}</button>`}
          </div>`;
        })}
        ${rows.length ? nothing : html`<div class="ch-panel-empty">${t('panel.none')}</div>`}
      </div>
    </section>`;
}

function roomTab(h: PanelHost, v: View): TemplateResult {
  const slot = (name: string) => v.widgets.filter(w => SLOT_OF[w.type] === name);
  const grid = slot('grid').filter(w => w.type !== 'separator'), seps = slot('grid').filter(w => w.type === 'separator');
  const pills = slot('header'), scenes = slot('scenes');
  const btn = (act: string, ico: TemplateResult, title: string, fn: () => void, cls = '') =>
    html`<button class="ch-row-btn ${cls}" type="button" data-act=${act} title=${title} aria-label=${title} @click=${fn}>${ico}</button>`;
  const name = (w: Widget) => w.label || (w.entity && (h.states[w.entity]?.attributes.friendly_name as string)) || (w.type === 'separator' ? t('panel.sepNoLabel') : w.id);
  const ico = (w: Widget) => (w.type === 'separator' ? icon(mdiPath('minus')) : w.type === 'remote' ? icon(mdiPath('remote'))
    : w.entity ? entIcon(w.entity, h.states) : icon(mdiPath('palette')));
  const row = (w: Widget, actions: TemplateResult) => html`<div class=${classMap({ 'ch-row': true, sel: h.state.sel === w.id })} data-id=${w.id}
    @pointerenter=${() => h.highlight(w.id)} @pointerleave=${() => h.highlight(null)}>
    <div class="ch-row-ico">${ico(w)}</div>
    <div class="ch-row-main"><div class="ch-row-name">${name(w)}</div>
      <div class="ch-row-sub">${t(TYPE_KEY[w.type])}${SLOT_OF[w.type] === 'grid' && w.type !== 'separator' ? ` · ${w.w}×${w.h}` : ''}</div></div>
    ${actions}</div>`;
  const group = (title: string, hint: string, items: Widget[], actions: (w: Widget) => TemplateResult) => (items.length ? html`
    <section class="ch-panel-sec">
      <div class="ch-panel-sec-title">${title}<span>${items.length}</span></div>
      ${hint ? html`<p class="mh-hint">${hint}</p>` : nothing}
      <div class="ch-list">${repeat(items, w => w.id + w.type, w => row(w, actions(w)))}</div>
    </section>` : nothing);
  const x = icon(mdiPath('close'));
  return html`
    <section class="ch-panel-sec">
      <div class="ch-panel-sec-title">${t('panel.layout')}</div>
      <div class="ch-new-row two">
        <button class="ch-new flat" type="button" data-act="compact" title=${t('edit.compactTitle')} @click=${() => h.compact(v)}>${icon(mdiPath('arrow-collapse-up'))}<b>${t('panel.compact')}</b></button>
        <button class="ch-new flat" type="button" data-act="reset" title=${t('edit.resetTitle')} @click=${() => h.reset(v)}>${icon(mdiPath('restore'))}<b>${t('panel.reset')}</b></button>
      </div>
      <p class="mh-hint">${t('panel.layoutHint')}</p>
    </section>
    ${group(t('panel.gTiles'), '', grid, w => html`
      ${w.options?.plainable ? btn('kind', icon(ICONS.swap), t(w.type === 'tile' || w.type === 'light-card' ? 'edit.kindRich' : 'edit.kindPlain'), () => h.togglePlain(v, w)) : nothing}
      ${w.type === 'light-card' && w.entity ? btn('details', icon(ICONS.edit), t('panel.cardEdit'), () => h.details(w)) : nothing}
      ${w.type === 'remote' ? btn('pad-set', icon(ICONS.edit), t('pad.settings'), () => h.padSettings(v, w)) : nothing}
      ${btn('hide', x, t(w.type === 'remote' ? 'pad.delete' : 'edit.hide'), () => h.hide(v, w), 'del')}`)}
    ${group(t('panel.gPills'), t('panel.gPillsHint'), pills, w => html`
      ${btn('badge', icon(ICONS.bell), t('edit.pillBadge'), () => h.toggleBadge(v, w), w.options?.timedBadge ? 'on' : '')}
      ${btn('remove', x, t('edit.pillRemove'), () => h.removePill(v, w), 'del')}`)}
    ${group(t('panel.gScenes'), '', scenes, w => (w.options?.custom
      ? btn('scene-menu', icon(ICONS.edit), t('panel.sceneEdit'), () => h.sceneMenu(v, w))
      : btn('remove', x, t('edit.pillRemove'), () => h.removePill(v, w), 'del')))}
    ${group(t('panel.gSeps'), '', seps, w => html`
      ${btn('sep-name', icon(ICONS.edit), t('edit.sepLabel'), () => h.renameSeparator(v, w))}
      ${btn('hide', x, t('edit.sepDelete'), () => h.hide(v, w), 'del')}`)}
    ${v.widgets.length ? nothing : html`<div class="ch-panel-empty">${t('room.empty')}</div>`}`;
}
