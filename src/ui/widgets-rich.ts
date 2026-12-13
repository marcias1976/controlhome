// Bogate widżety siatki (etap 6): termostat, roleta, odtwarzacz, kamera, pilot.
// Tak jak w widgets.ts: czyste funkcje (widżet, miejsce, kontekst) → szablon Lit.
import { html, nothing, type TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import type { HassEntity } from 'home-assistant-js-websocket';
import { CLIMATE, COVER, MEDIA, isUnavailable, supports } from '../ha/entity';
import { locale, stateName, t, tOr } from '../i18n';
import type { Placement } from '../model/layout';
import type { Widget } from '../model/types';
import { ICONS, icon, mdiPath } from './icons';
import { editLayer, gridStyle, jiggle, type WidgetCtx } from './widgets';

export const fmtTemp = (n: unknown) => (typeof n === 'number' && Number.isFinite(n)
  ? n.toLocaleString(locale, { maximumFractionDigits: 1 }) + '°' : '—');
const stopEv = (e: Event) => e.stopPropagation();
/** Przycisk akcji: w trybie edycji nic nie robi; nie przepuszcza stuknięcia do kafelka. */
const btn = (ctx: WidgetCtx, cls: string, title: string, ico: string, fn: () => void, disabled = false) => html`
  <button class="ch-r-btn ${cls}" type="button" title=${title} aria-label=${title} ?disabled=${disabled}
    @click=${(e: Event) => { e.stopPropagation(); if (!ctx.editing) fn(); }}>${icon(ico)}</button>`;
const head = (w: Widget, ctx: WidgetCtx, sub: string, open = true) => html`
  <div class="ch-r-head" title=${open ? t('det.details') : ''} @click=${(e: Event) => { e.stopPropagation(); if (open && !ctx.editing) ctx.openRich(w); }}>
    <div class="cc-name">${w.label}</div><div class="cc-room">${sub}</div></div>`;
const shell = (w: Widget, p: Placement | undefined, cls: Record<string, boolean>, extra: Record<string, string> = {}) =>
  ({ cls: classMap({ tile: true, 'ch-rich': true, ['ch-h' + Math.min(w.h, 3)]: true, ['ch-w' + Math.min(w.w, 4)]: true, ...cls }),
    style: styleMap({ ...gridStyle(p), ...jiggle(w.id), ...extra }) });

// ---------- termostat ----------
// Cel zmieniany kilkoma stuknięciami leci do HA raz, po chwili; do tego czasu widać wartość z palca.
const pendingTemp = new Map<string, { v: number; send: number; drop: number }>();
export function climateTarget(eid: string, st?: HassEntity): number | null {
  const v = pendingTemp.get(eid)?.v ?? st?.attributes.temperature;
  return typeof v === 'number' ? v : null;
}
export function climateStep(eid: string, st: HassEntity | undefined, dir: number, ctx: Pick<WidgetCtx, 'call' | 'redraw'>): void {
  const cur = climateTarget(eid, st);
  if (cur == null || !st) return;
  const a = st.attributes, step = Number(a.target_temp_step) || 0.5;
  const v = Math.max(Number(a.min_temp ?? 5), Math.min(Number(a.max_temp ?? 35), Math.round((cur + dir * step) / step) * step));
  const old = pendingTemp.get(eid);
  if (old) { clearTimeout(old.send); clearTimeout(old.drop); }
  pendingTemp.set(eid, {
    v,
    send: window.setTimeout(() => ctx.call('climate', 'set_temperature', { temperature: v }, eid), 700),
    drop: window.setTimeout(() => { pendingTemp.delete(eid); ctx.redraw(); }, 4000),
  });
  ctx.redraw();
}
export const hvacName = (mode: string) => tOr('hvac.' + mode, stateName(mode));
/** Co termostat robi teraz: grzeje / chłodzi / nic — do koloru kafelka. */
export function climateTone(st?: HassEntity): 'heat' | 'cool' | 'idle' | 'off' {
  if (!st || st.state === 'off' || isUnavailable(st)) return 'off';
  const act: string | undefined = st.attributes.hvac_action;
  if (act) return act === 'heating' || act === 'preheating' ? 'heat' : act === 'cooling' ? 'cool' : 'idle';
  return st.state === 'heat' ? 'heat' : st.state === 'cool' ? 'cool' : 'idle';
}
export function climateWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  const eid = w.entity!, st = ctx.states[eid], unav = isUnavailable(st), a = st?.attributes || {};
  const tone = climateTone(st), target = climateTarget(eid, st);
  const canSet = !unav && st!.state !== 'off' && target != null && supports(st, CLIMATE.TARGET);
  const range = target == null && typeof a.target_temp_low === 'number' ? `${fmtTemp(a.target_temp_low)} – ${fmtTemp(a.target_temp_high)}` : '';
  const s = shell(w, p, { 'ch-climate': true, unavailable: unav, lit: tone !== 'off', ['tone-' + tone]: true });
  return html`<div class=${s.cls} data-id=${w.id} style=${s.style} @click=${() => { if (!ctx.editing && !unav) ctx.openRich(w); }}>
    ${head(w, ctx, unav ? stateName('unavailable') : hvacName(st!.state))}
    <div class="ch-r-main"><span class="ch-r-big">${fmtTemp(a.current_temperature)}</span>
      ${typeof a.current_humidity === 'number' ? html`<span class="ch-r-side">${Math.round(a.current_humidity)}%</span>` : nothing}</div>
    <div class="ch-r-row">
      ${btn(ctx, '', t('clim.down'), ICONS.minus, () => climateStep(eid, st, -1, ctx), !canSet)}
      <b class="ch-r-val" title=${t('clim.target')}>${target != null ? fmtTemp(target) : range || '—'}</b>
      ${btn(ctx, '', t('clim.up'), ICONS.plus, () => climateStep(eid, st, 1, ctx), !canSet)}
    </div>
    ${editLayer(w, ctx)}
  </div>`;
}

// ---------- roleta / brama / zasłona ----------
export function coverText(st?: HassEntity): string {
  if (isUnavailable(st)) return stateName('unavailable');
  const pos = st!.attributes.current_position;
  if (st!.state === 'opening' || st!.state === 'closing') return stateName(st!.state);
  return typeof pos === 'number' && pos > 0 && pos < 100 ? t('cover.pos', { n: Math.round(pos) }) : stateName(st!.state);
}
export function coverWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  const eid = w.entity!, st = ctx.states[eid], unav = isUnavailable(st), a = st?.attributes || {};
  const pos: number | undefined = typeof a.current_position === 'number' ? a.current_position : undefined;
  const open = !unav && st!.state !== 'closed';
  const svc = (service: string, data: object = {}) => ctx.call('cover', service, data, eid);
  const s = shell(w, p, { 'ch-cover': true, unavailable: unav, lit: open }, { '--pos': String(pos ?? (open ? 100 : 0)) });
  return html`<div class=${s.cls} data-id=${w.id} style=${s.style}>
    ${head(w, ctx, coverText(st), false)}
    ${supports(st, COVER.SET_POSITION) && w.h > 1 ? html`<input class="ch-range" type="range" min="0" max="100" step="1" aria-label=${t('cover.position')}
      .value=${String(pos ?? 0)} ?disabled=${unav || ctx.editing} @click=${stopEv} @pointerdown=${stopEv}
      @input=${(e: Event) => { const r = e.target as HTMLInputElement; r.closest<HTMLElement>('.tile')!.style.setProperty('--pos', r.value); }}
      @change=${(e: Event) => svc('set_cover_position', { position: +(e.target as HTMLInputElement).value })}>` : nothing}
    <div class="ch-r-row">
      ${btn(ctx, '', t('cover.open'), ICONS.up, () => svc('open_cover'), unav || pos === 100)}
      ${supports(st, COVER.STOP) ? btn(ctx, '', t('cover.stop'), ICONS.stop, () => svc('stop_cover'), unav) : nothing}
      ${btn(ctx, '', t('cover.close'), ICONS.chevron, () => svc('close_cover'), unav || pos === 0 || (pos === undefined && st?.state === 'closed'))}
    </div>
    ${editLayer(w, ctx)}
  </div>`;
}

// ---------- odtwarzacz ----------
export const mediaIsOff = (st?: HassEntity) => isUnavailable(st) || ['off', 'standby'].includes(st!.state);
export function mediaText(st?: HassEntity): string {
  if (isUnavailable(st)) return stateName('unavailable');
  const a = st!.attributes;
  if (mediaIsOff(st)) return stateName(st!.state);
  return [a.media_artist || a.media_series_title || a.app_name || a.source, stateName(st!.state)].filter(Boolean).join(' · ');
}
/** Okładka / obraz kamery: HA podaje ścieżkę względną z jednorazowym tokenem. */
export const haImage = (hassUrl: string, path: unknown) => (typeof path !== 'string' || !path ? '' : /^https?:/.test(path) ? path : hassUrl.replace(/\/$/, '') + path);
export function mediaWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  const eid = w.entity!, st = ctx.states[eid], unav = isUnavailable(st), a = st?.attributes || {};
  const off = mediaIsOff(st), playing = !unav && st!.state === 'playing';
  const svc = (service: string, data: object = {}) => ctx.call('media_player', service, data, eid);
  const art = off ? '' : haImage(ctx.hassUrl, a.entity_picture);
  const canVol = supports(st, MEDIA.VOLUME_STEP) || supports(st, MEDIA.VOLUME_SET);
  const s = shell(w, p, { 'ch-media': true, unavailable: unav, lit: !off, 'has-art': !!art });
  return html`<div class=${s.cls} data-id=${w.id} style=${s.style} @click=${() => { if (!ctx.editing && !unav) ctx.openRich(w); }}>
    ${art ? html`<div class="ch-art" style="background-image:url('${art.replace(/'/g, '%27')}')"></div>` : nothing}
    ${head(w, ctx, mediaText(st))}
    <div class="ch-r-main ch-media-title">${off ? '' : a.media_title || ''}</div>
    <div class="ch-r-row">
      ${off ? btn(ctx, 'wide', t('media.on'), ICONS.power, () => svc('turn_on'), unav || !supports(st, MEDIA.TURN_ON)) : html`
        ${supports(st, MEDIA.PREVIOUS) ? btn(ctx, '', t('media.prev'), ICONS.prev, () => svc('media_previous_track')) : nothing}
        ${btn(ctx, 'main', playing ? t('media.pause') : t('media.play'), playing ? ICONS.pause : ICONS.play, () => svc('media_play_pause'))}
        ${supports(st, MEDIA.NEXT) ? btn(ctx, '', t('media.next'), ICONS.next, () => svc('media_next_track')) : nothing}
        ${canVol && w.w > 2 ? html`<span class="ch-r-gap"></span>
          ${btn(ctx, '', t('media.volDown'), ICONS.volDown, () => svc('volume_down'))}
          ${btn(ctx, '', t('media.volUp'), ICONS.volUp, () => svc('volume_up'))}` : nothing}`}
    </div>
    ${editLayer(w, ctx)}
  </div>`;
}

// ---------- kamera ----------
/** Podgląd odświeżany co 10 s (aplikacja i tak rysuje się w tym rytmie). */
export const cameraStill = (hassUrl: string, st?: HassEntity, now = Date.now()) => {
  const url = haImage(hassUrl, st?.attributes.entity_picture);
  return url ? url + (url.includes('?') ? '&' : '?') + 't=' + Math.floor(now / 10_000) : '';
};
export function cameraWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  const eid = w.entity!, st = ctx.states[eid], unav = isUnavailable(st);
  const url = unav ? '' : cameraStill(ctx.hassUrl, st);
  const s = shell(w, p, { 'ch-camera': true, unavailable: unav });
  return html`<div class=${s.cls} data-id=${w.id} style=${s.style} title=${t('cam.live')}
    @click=${() => { if (!ctx.editing && !unav) ctx.openRich(w); }}>
    ${url ? html`<img class="ch-cam-img" src=${url} alt=${w.label || ''} draggable="false"
      @error=${(e: Event) => { (e.target as HTMLElement).style.visibility = 'hidden'; }}
      @load=${(e: Event) => { (e.target as HTMLElement).style.visibility = ''; }}>` : html`<div class="ch-cam-none">${icon(ICONS.camera)}</div>`}
    <div class="ch-cam-name"><span>${w.label}</span>${unav ? html`<i>${stateName('unavailable')}</i>` : nothing}</div>
    ${editLayer(w, ctx)}
  </div>`;
}

// ---------- pilot ----------
const PAD_CLASS: Record<string, string> = { nav: 'nav', ok: 'nav ok', power: 'power' };
export function padWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  const pad = w.options!.pad!, show = pad.show ?? 'icon';
  const rows = Math.max(1, Math.ceil((pad.items.length + (ctx.editing ? 1 : 0)) / pad.cols));
  const s = shell(w, p, { 'ch-pad': true, 'ch-bare': !!pad.bare }, { '--raccent': ctx.view.accent, '--cols': String(pad.cols), '--rows': String(rows), ...(pad.icon ? { '--pad-ic': pad.icon + 'px' } : {}) });
  return html`<div class=${s.cls} data-id=${w.id} style=${s.style}>
    <div class="ch-r-head"><div class="cc-name">${pad.name || t('pad.name')}</div></div>
    <div class="rmx-grid ch-pad-grid">
      ${pad.items.map((b, i) => (!b.a && !ctx.editing ? html`<span class="rmx empty"></span>` : html`
        <button class="rmx ${PAD_CLASS[b.s || ''] || ''} ${b.a ? '' : 'empty'}" type="button" data-i=${i} aria-label=${b.l || b.a}
          @click=${(e: Event) => (ctx.editing ? ctx.padEdit(w, i) : ctx.padPress(w, i, e.currentTarget as HTMLElement))}>
          ${b.i && ((b.v ?? show) !== 'text' || !b.l) ? html`<span class="ic">${icon(mdiPath(b.i, 'circle-small'))}</span>` : nothing}${b.l && ((b.v ?? show) !== 'icon' || !b.i) ? html`<span class="lbl ${(b.v ?? show) !== 'both' || !b.i ? 'solo' : ''}">${b.l}</span>` : nothing}
        </button>`))}
      ${ctx.editing ? html`<button class="rmx rm-add" type="button" title=${t('pad.addButton')} aria-label=${t('pad.addButton')}
        @click=${() => ctx.padEdit(w, -1)}><span class="ic">${icon(ICONS.plus)}</span></button>` : nothing}
      ${!pad.items.length && !ctx.editing ? html`<div class="ch-pad-hint">${t('pad.emptyHint')}</div>` : nothing}
    </div>
    ${editLayer(w, ctx)}
  </div>`;
}

export function richWidget(w: Widget, p: Placement | undefined, ctx: WidgetCtx): TemplateResult {
  switch (w.type) {
    case 'climate': return climateWidget(w, p, ctx);
    case 'cover': return coverWidget(w, p, ctx);
    case 'media': return mediaWidget(w, p, ctx);
    case 'camera': return cameraWidget(w, p, ctx);
    default: return padWidget(w, p, ctx);
  }
}
