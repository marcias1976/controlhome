// Szablony widżetów. Każdy to czysta funkcja (widżet, kontekst) → szablon Lit;
// nazwy klas zgodne z arkuszem ControlHome 1, więc wygląd jest identyczny.
import { html, nothing, type TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { ref } from 'lit/directives/ref.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { SENSOR_CLASSES, domainOf, glowIntensity, isOn, isUnavailable, lightCaps } from '../ha/entity';
import { locale, stateName, t } from '../i18n';
import type { Placement } from '../model/layout';
import type { View, Widget } from '../model/types';
import { CARD_ACCENT, CARD_ICONS } from './card-icons';
import { haptic } from './effects';
import { DOMAIN_ICON, ICONS, icon, mdiPath } from './icons';
import { bindLongPress } from './modals';

export interface WidgetCtx {
  states: HassEntities;
  view: View;
  /** Liczba kolumn bieżącej siatki (8 albo 4). */
  cols: number;
  /** Tryb edycji układu: kafelki nie sterują, pokazują uchwyty. */
  editing: boolean;
  toggle: (entity: string, el: HTMLElement, ev: MouseEvent) => void;
  lightOn: (entity: string, data: object) => void;
  runScene: (entity: string, el: HTMLElement) => void;
  openColor: (entity: string) => void;
  openBrightness: (entity: string) => void;
  openDetails: (entity: string) => void;
  /** Czy światło ma suwaki mocy (wtedy przycisk jasności jest także bez regulacji jasności). */
  hasPower: (entity: string) => boolean;
  sceneClick: (w: Widget, el: HTMLElement) => void;
  sceneMenu: (w: Widget) => void;
  sceneAdd: () => void;
  toast: (text: string) => void;
  // --- edycja
  hide: (w: Widget) => void;
  startDrag: (e: PointerEvent, w: Widget) => void;
  startResize: (e: PointerEvent, w: Widget) => void;
  renameSeparator: (w: Widget) => void;
  removePill: (w: Widget) => void;
  toggleBadge: (w: Widget) => void;
  // --- etap 6
  /** Adres HA (obrazy kamer i okładki są podawane przez HA). */
  hassUrl: string;
  call: (domain: string, service: string, data: object, entity: string) => void;
  /** Okno widżetu: termostat, odtwarzacz, obraz z kamery na żywo. */
  openRich: (w: Widget) => void;
  padPress: (w: Widget, index: number, el: HTMLElement) => void;
  /** Edycja pilota: index ≥ 0 = przycisk, −1 = nowy przycisk, −2 = ustawienia pilota. */
  padEdit: (w: Widget, index: number) => void;
  togglePlain: (w: Widget) => void;
  /** Ile ms zostało timerowi „wyłącz za” (0 = brak). */
  timerLeft: (key: string) => number;
  redraw: () => void;
}

/** Pozostały czas jako m:ss. */
export const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const BRIGHTNESS_NIGHT = 40, BRIGHTNESS_DAY = 255;
const BADGE_MS = 15 * 60 * 1000;

export const gridStyle = (p?: Placement) => (p ? { gridColumn: `${p.x} / span ${p.w}`, gridRow: `${p.y} / span ${p.rows}` } : {});

// Kołysanie w trybie edycji: tempo i opóźnienie stałe dla encji, żeby kafelki nie bujały się równo.
export function jiggle(id: string): Record<string, string> {
  const seed = [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) & 0xFFFF, 0);
  return { '--jig-d': (0.13 + (seed % 5) * 0.01).toFixed(2) + 's', '--jig-delay': ((seed % 9) * 0.015).toFixed(3) + 's' };
}

/** Uchwyty trybu edycji (widoczne tylko z body.mh-editing): × ukryj, ⠿ przeciągnij, ◢ rozmiar. */
export function editLayer(w: Widget, ctx: WidgetCtx): TemplateResult {
  const sep = w.type === 'separator';
  const width = Math.min(w.w, ctx.cols);
  const stop = (fn: () => void) => (e: Event) => { e.stopPropagation(); fn(); };
  return html`<div class="mh-edit">
    <button class="mh-x" type="button" title=${sep ? t('edit.sepDelete') : t('edit.hide')} aria-label=${sep ? t('edit.sepDelete') : t('edit.hide')}
      @click=${stop(() => ctx.hide(w))}>×</button>
    ${sep ? html`<button class="mh-sep-name" type="button" title=${t('edit.sepLabel')} @click=${stop(() => ctx.renameSeparator(w))}>${w.label ? '✎' : t('edit.sepLabelAdd')}</button>` : nothing}
    ${w.options?.plainable ? html`<button class="mh-kind" type="button" title=${t(w.type === 'tile' || w.type === 'light-card' ? 'edit.kindRich' : 'edit.kindPlain')}
      @click=${stop(() => ctx.togglePlain(w))}>${icon(ICONS.swap)}</button>` : nothing}
    ${w.type === 'remote' ? html`<button class="mh-kind mh-pad-set" type="button" title=${t('pad.settings')} aria-label=${t('pad.settings')}
      @click=${stop(() => ctx.padEdit(w, -2))}>${icon(ICONS.edit)}</button>` : nothing}
    <div class="mh-drag" title=${t('edit.drag')} @pointerdown=${(e: PointerEvent) => ctx.startDrag(e, w)}>⠿</div>
    <div class="mh-size">${sep ? t('edit.cols', { n: width }) : `${width}×${w.h}`}</div>
    <div class="mh-resize" title=${t('edit.resize')} aria-label=${t('edit.resize')} @pointerdown=${(e: PointerEvent) => ctx.startResize(e, w)}></div>
  </div>`;
}

// ---------- kafelek poziomy ----------
export function tileWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  const eid = w.entity!, st = ctx.states[eid];
  const caps = lightCaps(eid, st);
  const width = Math.min(w.w, ctx.cols);
  const cls = {
    tile: true, unavailable: isUnavailable(st), on: isOn(st), 'no-actions': !caps.brightness,
    // mały kafelek chowa to, co się nie mieści
    'sz-1': width === 1,
    'sz-narrow': caps.brightness && w.h < 2 && width < (ctx.cols === 4 ? 4 : 3),
    'sz-tall': w.h >= 2,
  };
  const onTile = (e: MouseEvent) => {
    if (ctx.editing || (e.target as Element).closest('.tile-actions, .mh-edit')) return;
    ctx.toggle(eid, e.currentTarget as HTMLElement, e);
  };
  const act = (e: Event, data: object) => { e.stopPropagation(); if (!ctx.editing) ctx.lightOn(eid, data); };
  const color = (e: Event) => { e.stopPropagation(); if (!ctx.editing) ctx.openColor(eid); };
  return html`<div class=${classMap(cls)} data-id=${w.id} style=${styleMap({ ...gridStyle(p), ...jiggle(w.id) })} @click=${onTile}>
    <div class="tile-info">
      <div class="icon-wrap main-icon">${icon(ICONS.power)}</div>
      <div class="text"><div class="name">${w.label}</div><div class="status-text">${tileStatus(eid, st)}</div></div>
    </div>
    ${caps.brightness ? html`<div class="tile-actions">
      ${caps.color ? html`<div class="icon-wrap palette-icon" title=${t('tile.color')} @click=${color}>${icon(ICONS.palette)}</div>` : nothing}
      <div class="action-btn night" title=${t('tile.night')} @click=${(e: Event) => act(e, { brightness: BRIGHTNESS_NIGHT })}>${icon(ICONS.moon)}</div>
      <div class="action-btn day" title=${t('tile.day')} @click=${(e: Event) => act(e, { brightness: BRIGHTNESS_DAY })}>${icon(ICONS.sun)}</div>
    </div>` : nothing}
    ${editLayer(w, ctx)}
  </div>`;
}

function tileStatus(eid: string, st?: HassEntity): string {
  if (!st || isUnavailable(st)) return t('tile.unavailable');
  if (st.state === 'on' && typeof st.attributes.brightness === 'number') return `${Math.round(st.attributes.brightness / 255 * 100)}%`;
  if (domainOf(eid) === 'cover' && st.state === 'open' && typeof st.attributes.current_position === 'number') {
    return t('state.openPct', { pct: st.attributes.current_position });
  }
  return stateName(st.state);
}

// ---------- karta z grafiką ----------
// Wyłączona lampa nie podaje koloru — karta pamięta ostatni znany.
const lastRgb = new Map<string, number[]>();
export function cardRgb(eid: string, st?: HassEntity): number[] {
  const rgb = st?.state === 'on' && st.attributes.rgb_color;
  if (rgb) lastRgb.set(eid, rgb);
  return lightCaps(eid, st).color ? (lastRgb.get(eid) || CARD_ACCENT) : CARD_ACCENT;
}

// Grafiki grup mają maskę z unikalnym id — generujemy raz na widżet, nie przy każdym rysowaniu.
const iconCache = new Map<string, string>();
/** Świeża grafika karty danego rodzaju (np. do okna szczegółów). */
export function cardGraphicFor(kind: string | undefined): string {
  const ic = (CARD_ICONS as Record<string, string | (() => string)>)[kind || 'bulb'] ?? CARD_ICONS.bulb;
  return typeof ic === 'function' ? ic() : ic;
}
function cardGraphic(w: Widget): string {
  const key = w.id + '|' + w.options?.icon;
  let svg = iconCache.get(key);
  if (!svg) iconCache.set(key, svg = cardGraphicFor(w.options?.icon));
  return svg;
}

// Przycisk jasności: stuknięcie przełącza 100% ↔ 25%, przytrzymanie (0,3 s) otwiera suwaki.
// Liczymy po ostatnim WYSŁANYM poziomie, nie po stanie z HA: taśmy w trakcie przejścia
// raportują jasność pośrednią i przycisk działałby „losowo”. Zgaszenie zeruje liczenie.
const BRI_NIGHT = 0.25, BRI_FULL = 1, HOLD_MS = 300;
const lastPreset = new Map<string, number>();
const holds = new Map<string, { timer: number; held: boolean }>();

function briHandlers(eid: string, ctx: WidgetCtx) {
  const cancel = () => { const h = holds.get(eid); if (h) clearTimeout(h.timer); };
  return {
    down: () => {
      if (ctx.editing) return;
      cancel();
      const h = { held: false, timer: window.setTimeout(() => { h.held = true; haptic(14); ctx.openBrightness(eid); }, HOLD_MS) };
      holds.set(eid, h);
    },
    cancel,
    click: (e: MouseEvent) => {
      e.stopPropagation();
      cancel();
      // puszczenie palca po przytrzymaniu też „stuka” — wtedy nic nie przełączamy
      if (ctx.editing || holds.get(eid)?.held) return;
      const st = ctx.states[eid];
      if (!lightCaps(eid, st).brightness) { ctx.openBrightness(eid); return; }
      const on = st?.state === 'on', last = lastPreset.get(eid), b = st?.attributes.brightness;
      const level = last && on ? (last === BRI_FULL ? BRI_NIGHT : BRI_FULL)
        : on && typeof b === 'number' && b / 255 > 0.95 ? BRI_NIGHT : BRI_FULL;
      lastPreset.set(eid, level);
      ctx.lightOn(eid, { brightness: Math.round(level * 255) });
      haptic(10);
      presetBadge((e.currentTarget as HTMLElement).closest('.tile')!.querySelector<HTMLElement>('.cc-bulb-wrap')!, level);
    },
  };
}

/** Znaczek „☀ 100%” / „☾ 25%” na grafice przez 1,1 s po stuknięciu. */
function presetBadge(wrap: HTMLElement, level: number): void {
  wrap.querySelector('.cc-badge')?.remove();
  const el = document.createElement('div');
  el.className = 'cc-badge';
  el.innerHTML = `<svg viewBox="0 0 24 24">${level >= 1 ? ICONS.sun : ICONS.moon}</svg><span>${Math.round(level * 100)}%</span>`;
  wrap.appendChild(el);
  setTimeout(() => { el.classList.add('out'); el.addEventListener('animationend', () => el.remove()); }, 1100);
}

export function cardWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  const eid = w.entity!, st = ctx.states[eid];
  const caps = lightCaps(eid, st);
  const unav = isUnavailable(st);
  const lit = !unav && st.state === 'on';
  if (!lit) lastPreset.delete(eid);
  const hasBri = caps.brightness || ctx.hasPower(eid);
  const cls = { tile: true, 'card-tile': true, unavailable: unav, lit, 'no-actions': !caps.brightness };
  const style = { ...gridStyle(p), ...jiggle(w.id), '--c': cardRgb(eid, st).join(','), '--gi': glowIntensity(eid, st).toFixed(3) };
  const onBulb = (e: MouseEvent) => {
    if (ctx.editing || !(e.target as Element).closest('.cc-bulb')) return;
    ctx.toggle(eid, (e.currentTarget as HTMLElement).closest('.tile') as HTMLElement, e);
  };
  const open = (fn: (e: string) => void) => (e: Event) => { e.stopPropagation(); if (!ctx.editing) fn(eid); };
  const bri = briHandlers(eid, ctx);
  return html`<div class=${classMap(cls)} data-id=${w.id} style=${styleMap(style)}>
    <div class="cc-head" title=${t('det.details')} @click=${open(ctx.openDetails)}><div class="cc-name">${w.label}</div><div class="cc-room">${ctx.view.name}</div></div>
    <div class="cc-bulb-wrap" @click=${onBulb}>${ctx.timerLeft(eid) > 0 ? html`<span class="cc-tmr">${icon(ICONS.timer)}<b>${mmss(ctx.timerLeft(eid))}</b></span>` : nothing}${unsafeHTML(cardGraphic(w))}</div>
    <div class="cc-row">
      ${caps.color ? html`<span class="cc-color" title=${t('tile.color')} @click=${open(ctx.openColor)}><span class="cc-dot"></span>${t('tile.colorCaps')}</span>` : nothing}
      ${caps.color && hasBri ? html`<span class="cc-sep"></span>` : nothing}
      ${hasBri ? html`<span class="cc-bri" title=${t('bri.title')} @pointerdown=${bri.down} @pointerup=${bri.cancel}
        @pointercancel=${bri.cancel} @pointerleave=${bri.cancel} @click=${bri.click}>${icon(ICONS.brightness)}</span>` : nothing}
    </div>
    ${editLayer(w, ctx)}
  </div>`;
}

// ---------- separator ----------
export const separatorWidget = (w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult =>
  html`<div class=${classMap({ 'mh-sep': true, 'has-label': !!w.label })} data-id=${w.id} style=${styleMap(gridStyle(p))}>
    <span class="mh-sep-label">${w.label || ''}</span>
    ${editLayer(w, ctx)}
  </div>`;

// ---------- kapsułka czujnika ----------
export function sensorWidget(w: Widget, ctx: WidgetCtx): TemplateResult {
  const eid = w.entity!, st = ctx.states[eid];
  const kind = w.options?.kind;
  const unav = isUnavailable(st);
  const ico = kind === 'presence' ? ICONS.motion
    : kind === 'sensor' ? ICONS[SENSOR_CLASSES[st?.attributes.device_class || '']?.icon] || ICONS.bolt
    : mdiPath(st?.attributes.icon || DOMAIN_ICON[domainOf(eid)] || 'eye', 'eye');
  if (w.options?.timedBadge) {
    // „Ostatnie zdarzenie”: godzina zamiast wartości, czerwona przez 15 minut
    const ts = eventTime(st);
    const cls = { 'sensor-pill': true, 'badge-mode': true, 'pill-alert': !isNaN(ts) && Date.now() - ts < BADGE_MS };
    return html`<span class=${classMap(cls)} data-id=${w.id} title=${w.label || eid}>${icon(ico)}<span class="v">${badgeText(ts)}</span>${pillEdit(w, ctx)}</span>`;
  }
  const cls = {
    'sensor-pill': true, 'pill-unav': unav,
    'pill-on': !unav && st.state === 'on' && (kind === 'presence' || eid.startsWith('binary_sensor.')),
  };
  return html`<span class=${classMap(cls)} data-id=${w.id} title=${w.label || eid}>${icon(ico)}<span class="v">${pillValue(eid, kind, st)}</span>${pillEdit(w, ctx)}</span>`;
}

/** Tryb edycji: 🔔 przestawia kapsułkę na „ostatnie zdarzenie”, × usuwa ją z nagłówka. */
function pillEdit(w: Widget, ctx: WidgetCtx): TemplateResult {
  const stop = (fn: () => void) => (e: Event) => { e.stopPropagation(); fn(); };
  return html`<button class=${classMap({ 'mh-pill-bell': true, on: !!w.options?.timedBadge })} type="button" title=${t('edit.pillBadge')}
      aria-label=${t('edit.pillBadge')} @click=${stop(() => ctx.toggleBadge(w))}>${icon(ICONS.bell)}</button>
    <button class="mh-pill-x" type="button" title=${t('edit.pillRemove')} aria-label=${t('edit.pillRemove')} @click=${stop(() => ctx.removePill(w))}>×</button>`;
}

function pillValue(eid: string, kind: string | undefined, st?: HassEntity): string {
  if (!st || isUnavailable(st)) return '—';
  if (kind === 'presence') return st.state === 'on' ? t('pill.motion') : t('pill.clear');
  const dom = domainOf(eid), a = st.attributes;
  if (dom === 'climate' && typeof a.current_temperature === 'number') {
    return a.current_temperature.toLocaleString(locale, { maximumFractionDigits: 1 }) + '° · ' + stateName(st.state);
  }
  if (dom === 'weather' && typeof a.temperature === 'number') return a.temperature.toLocaleString(locale) + (a.temperature_unit || '°');
  const num = /^-?\d+(\.\d+)?$/.test(st.state) ? parseFloat(st.state) : NaN;
  if (isNaN(num)) return dom === 'binary_sensor' ? (st.state === 'on' ? t('pill.on') : t('pill.off')) : stateName(st.state);
  const dec = SENSOR_CLASSES[a.device_class || '']?.dec ?? (Number.isInteger(num) ? 0 : 1);
  const unit: string = a.unit_of_measurement || '';
  return num.toLocaleString(locale, { maximumFractionDigits: dec, minimumFractionDigits: dec })
    + (unit ? (unit === '%' || unit === '°C' ? unit : ' ' + unit) : '');
}

/** Moment zdarzenia: encje `event` i znaczniki czasu trzymają go w stanie, reszta w last_changed. */
function eventTime(st?: HassEntity): number {
  if (!st) return NaN;
  // Tylko pełny znacznik ISO — Date.parse przyjąłby też zwykłą liczbę („47” → rok 1947).
  const fromState = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(st.state) ? Date.parse(st.state) : NaN;
  return isNaN(fromState) ? Date.parse(st.last_changed) : fromState;
}
function badgeText(ts: number): string {
  if (isNaN(ts)) return '—';
  const d = new Date(ts);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// ---------- chip sceny ----------
// Krótki klik vs przytrzymanie wiążemy raz na element (Lit rysuje ten sam węzeł wielokrotnie).
const bound = new WeakSet<Element>();
function longPress(onClick: (el: HTMLElement) => void, onLong: () => void) {
  return ref(el => {
    if (!el || bound.has(el)) return;
    bound.add(el);
    bindLongPress(el as HTMLElement, () => onClick(el as HTMLElement), onLong);
  });
}

export function sceneWidget(w: Widget, ctx: WidgetCtx): TemplateResult {
  if (w.options?.custom) {
    // Własna scena: klik = włącz / ponowny klik = przywróć stan sprzed sceny; przytrzymanie = menu
    return html`<div class=${classMap({ 'scene-chip': true, active: !!w.options.active, empty: !!w.options.empty })} data-scene=${w.id}
      ${longPress(el => ctx.sceneClick(w, el), () => ctx.sceneMenu(w))}>${w.label}</div>`;
  }
  return html`<div class="scene-chip mh-ha-scene" title=${t('scene.fromHa', { entity: w.entity! })}
    ${longPress(el => ctx.runScene(w.entity!, el), () => ctx.toast(t('scene.haOnly')))}>${w.label}</div>`;
}

export const sceneAddChip = (ctx: WidgetCtx): TemplateResult =>
  html`<div class="scene-chip add" title=${t('scene.add')} @click=${() => ctx.sceneAdd()}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></div>`;
