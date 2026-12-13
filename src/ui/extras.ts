// Okna etapu 6: termostat, odtwarzacz, kamera na żywo, timer pokoju, wiadomość głosowa, pilot.
// Budowane wprost w DOM jak pozostałe okna (style z arkusza ControlHome 1).
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { CLIMATE, MEDIA, domainOf, isOn, isUnavailable, supports } from '../ha/entity';
import { locale, stateName, t } from '../i18n';
import { PAD_TEMPLATES, addPad, deletePad, movePadButton, setPadButton, setPadMeta } from '../model/edit';
import type { PadButton, Settings } from '../model/legacy';
import { PAD_ICON_DEFAULT, PAD_ICON_SIZES, PAD_SHOWS, type PadShow } from '../model/legacy';
import { padCall, padKind } from '../model/pad';
import type { View, Widget } from '../model/types';
import { PAD_SUGGESTED, iconPicker } from './icon-picker';
import { mdiPath } from './icons';
import { confirmModal, esc, overlay } from './modals';
import { Timers, bindTimer, roomKey, syncTimer, timerHtml } from './timers';
import { climateStep, climateTarget, climateTone, fmtTemp, haImage, hvacName, mediaIsOff, mediaText } from './widgets-rich';

export interface ExtrasHost {
  states(): HassEntities;
  settings(): Settings;
  views(): View[];
  hassUrl(): string;
  name(eid: string): string;
  context(eid: string): { room: string; accent: string; label: string };
  call(domain: string, service: string, data: object, target?: { entity_id: string | string[] }): void;
  callAsync(domain: string, service: string, data: object, target?: { entity_id: string | string[] }): Promise<void>;
  edit(fn: (s: Settings) => void): void;
  toast(text: string, ms?: number): void;
  redraw(): void;
  powerIds(roomId: string): string[];
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector<T>(sel)!;
const svg = (inner: string) => `<svg viewBox="0 0 24 24">${inner}</svg>`;
const sec = (title: string, inner: string, cls = '') => `<div class="cc-sec ${cls}"><div class="cc-sec-t">${esc(title)}</div>${inner}</div>`;
const chips = (list: string[], attr: string, label: (v: string) => string) =>
  `<div class="cc-chips">${list.map(v => `<span class="cc-chip" data-${attr}="${esc(v)}">${esc(label(v))}</span>`).join('')}</div>`;
const PAD_STYLES: [string, string][] = [['', 'pad.styleNormal'], ['nav', 'pad.styleAccent'], ['ok', 'pad.styleOk'], ['power', 'pad.styleRed']];

export class Extras {
  private open: { kind: 'climate' | 'media' | 'camera' | 'roomTimer'; id: string } | null = null;
  /** Możliwości mowy w HA: nowa usługa tts.speak z silnikami albo stara tts.<platforma>_say. */
  private tts: { mode: 'speak'; engines: string[] } | { mode: 'legacy'; service: string } | null = null;

  constructor(private host: ExtrasHost, private timers: Timers) {}

  detect(services: Record<string, Record<string, unknown>>): void {
    const tts = services.tts;
    this.tts = null;
    if (!tts) return;
    const engines = Object.keys(this.host.states()).filter(e => e.startsWith('tts.'));
    if (tts.speak && engines.length) { this.tts = { mode: 'speak', engines }; return; }
    const legacy = Object.keys(tts).find(k => k.endsWith('_say'));
    if (legacy) this.tts = { mode: 'legacy', service: legacy };
  }
  canSpeak(): boolean { return this.tts !== null; }

  /** Stany z HA się zmieniły (albo minęła sekunda timera) — odśwież otwarte okno. */
  sync(): void {
    if (!this.open) return;
    const pop = document.getElementById({ climate: 'climate-popup', media: 'media-popup', camera: 'camera-popup', roomTimer: 'room-timer' }[this.open.kind]);
    if (!pop?.classList.contains('show')) { this.open = null; return; }
    if (this.open.kind === 'climate') this.syncClimate(pop);
    else if (this.open.kind === 'media') this.syncMedia(pop);
    else if (this.open.kind === 'roomTimer') this.syncRoomTimer(pop);
  }

  private card(id: string, cls = ''): { pop: HTMLElement; fresh: boolean; body: HTMLElement } {
    const { el: pop, fresh } = overlay(id, `
      <div class="popup-card">
        <div class="popup-header"><h3></h3><span class="target"></span></div>
        <div class="cc-body"></div>
        <div class="modal-actions"><button class="modal-btn" type="button" data-close>${esc(t('common.close'))}</button></div>
      </div>`, 'cc-pop ' + cls);
    if (fresh) {
      const close = () => this.close(pop);
      pop.addEventListener('click', e => { if (e.target === pop) close(); });
      $('[data-close]', pop).addEventListener('click', close);
      pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    }
    return { pop, fresh, body: $('.cc-body', pop) };
  }
  private close(pop: HTMLElement): void {
    pop.classList.remove('show');
    pop.querySelector<HTMLImageElement>('img.ch-cam-live')?.removeAttribute('src');    // koniec strumienia
    this.open = null;
  }
  private show(pop: HTMLElement, title: string, target: string, accent: string): void {
    $('h3', pop).textContent = title;
    $('.target', pop).textContent = target;
    const card = $('.popup-card', pop);
    card.style.setProperty('--accent', accent);
    card.style.setProperty('--sw', '255,159,10');
    requestAnimationFrame(() => pop.classList.add('show'));
  }

  openFor(w: Widget): void {
    if (w.type === 'climate') this.openClimate(w.entity!);
    else if (w.type === 'media') this.openMedia(w.entity!);
    else if (w.type === 'camera') this.openCamera(w.entity!);
  }

  // ===== termostat =====
  private openClimate(eid: string): void {
    const { pop, body } = this.card('climate-popup');
    const st = this.host.states()[eid], a = st?.attributes || {}, ctx = this.host.context(eid);
    const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter(v => typeof v === 'string') : []);
    const modes = list(a.hvac_modes), presets = supports(st, CLIMATE.PRESET) ? list(a.preset_modes) : [], fans = supports(st, CLIMATE.FAN) ? list(a.fan_modes) : [];
    body.innerHTML = `
      <div class="cc-hero ch-clim-hero">
        <div class="cc-hero-txt"><div class="ch-clim-now"></div><div class="cc-ago"></div></div>
        <div class="ch-stepper"><button type="button" data-step="-1" aria-label="${esc(t('clim.down'))}">−</button><b></b><button type="button" data-step="1" aria-label="${esc(t('clim.up'))}">+</button></div>
      </div>
      ${modes.length ? sec(t('clim.mode'), chips(modes, 'mode', hvacName)) : ''}
      ${presets.length ? sec(t('clim.preset'), chips(presets, 'preset', v => stateName(v))) : ''}
      ${fans.length ? sec(t('clim.fan'), chips(fans, 'fan', v => stateName(v))) : ''}`;
    const one = { entity_id: eid };
    body.onclick = e => {
      const el = e.target as HTMLElement, ds = el.closest<HTMLElement>('[data-step],[data-mode],[data-preset],[data-fan]')?.dataset;
      if (!ds) return;
      if (ds.step) climateStep(eid, this.host.states()[eid], +ds.step, { call: (d, s, data, en) => this.host.call(d, s, data, { entity_id: en }), redraw: () => { this.host.redraw(); this.sync(); } });
      else if (ds.mode) this.host.call('climate', 'set_hvac_mode', { hvac_mode: ds.mode }, one);
      else if (ds.preset) this.host.call('climate', 'set_preset_mode', { preset_mode: ds.preset }, one);
      else if (ds.fan) this.host.call('climate', 'set_fan_mode', { fan_mode: ds.fan }, one);
    };
    this.open = { kind: 'climate', id: eid };
    this.syncClimate(pop);
    this.show(pop, ctx.label, ctx.room, ctx.accent);
  }
  private syncClimate(pop: HTMLElement): void {
    const eid = this.open!.id, st = this.host.states()[eid], a = st?.attributes || {}, body = $('.cc-body', pop);
    const target = climateTarget(eid, st), tone = climateTone(st);
    $('.ch-clim-now', body).textContent = fmtTemp(a.current_temperature);
    $('.cc-ago', body).textContent = isUnavailable(st) ? stateName('unavailable')
      : [hvacName(st!.state), a.hvac_action && a.hvac_action !== st!.state ? stateName(a.hvac_action) : '', typeof a.current_humidity === 'number' ? Math.round(a.current_humidity) + '%' : ''].filter(Boolean).join(' · ');
    $('.ch-stepper b', body).textContent = target != null ? fmtTemp(target)
      : typeof a.target_temp_low === 'number' ? `${fmtTemp(a.target_temp_low)} – ${fmtTemp(a.target_temp_high)}` : '—';
    const canSet = target != null && tone !== 'off';
    body.querySelectorAll<HTMLButtonElement>('[data-step]').forEach(b => { b.disabled = !canSet; });
    $('.ch-clim-hero', body).dataset.tone = tone;
    const mark = (attr: string, cur: unknown) => body.querySelectorAll<HTMLElement>(`[data-${attr}]`).forEach(ch => ch.classList.toggle('sel', ch.dataset[attr] === cur));
    mark('mode', st?.state); mark('preset', a.preset_mode); mark('fan', a.fan_mode);
  }

  // ===== odtwarzacz =====
  private openMedia(eid: string): void {
    const { pop, body } = this.card('media-popup');
    const st = this.host.states()[eid], a = st?.attributes || {}, ctx = this.host.context(eid);
    const sources: string[] = supports(st, MEDIA.SELECT_SOURCE) && Array.isArray(a.source_list) ? a.source_list.slice(0, 24) : [];
    body.innerHTML = `
      <div class="cc-hero">
        <div class="ch-media-art"></div>
        <div class="cc-hero-txt"><div class="cc-st"></div><div class="cc-ago"></div></div>
        <div class="cc-tgl" role="switch" title="${esc(t('det.toggle'))}"><div class="knob"></div></div>
      </div>
      ${supports(st, MEDIA.VOLUME_SET) ? `<div class="cc-slider big"><div class="cc-slider-head"><span>${esc(t('media.volume'))}</span><b class="v"></b></div>
        <input type="range" min="0" max="100" step="1" aria-label="${esc(t('media.volume'))}"></div>` : ''}
      ${supports(st, MEDIA.VOLUME_MUTE) ? `<div class="cc-chips ch-mute"><span class="cc-chip" data-mute>${esc(t('media.mute'))}</span></div>` : ''}
      ${sources.length ? sec(t('media.source'), chips(sources, 'source', v => v)) : ''}`;
    const one = { entity_id: eid };
    const range = body.querySelector<HTMLInputElement>('input[type=range]');
    if (range) {
      range.oninput = () => { $('.cc-slider .v', body).textContent = range.value + '%'; };
      range.onchange = () => this.host.call('media_player', 'volume_set', { volume_level: +range.value / 100 }, one);
    }
    body.onclick = e => {
      const el = e.target as HTMLElement, cur = this.host.states()[eid];
      if (el.closest('.cc-tgl')) this.host.call('media_player', mediaIsOff(cur) ? 'turn_on' : 'turn_off', {}, one);
      else if (el.closest('[data-mute]')) this.host.call('media_player', 'volume_mute', { is_volume_muted: !cur?.attributes.is_volume_muted }, one);
      else if (el.closest<HTMLElement>('[data-source]')) this.host.call('media_player', 'select_source', { source: el.closest<HTMLElement>('[data-source]')!.dataset.source }, one);
    };
    this.open = { kind: 'media', id: eid };
    this.syncMedia(pop);
    this.show(pop, ctx.label, ctx.room, ctx.accent);
  }
  private syncMedia(pop: HTMLElement): void {
    const eid = this.open!.id, st = this.host.states()[eid], a = st?.attributes || {}, body = $('.cc-body', pop), off = mediaIsOff(st);
    $('.popup-card', pop).classList.toggle('lit', !off);
    $('.cc-st', body).textContent = (!off && a.media_title) || stateName(st?.state || 'unavailable');
    $('.cc-ago', body).textContent = off ? '' : mediaText(st);
    const art = off ? '' : haImage(this.host.hassUrl(), a.entity_picture);
    const box = $('.ch-media-art', body);
    box.style.backgroundImage = art ? `url("${art.replace(/"/g, '%22')}")` : '';
    box.hidden = !art;
    const range = body.querySelector<HTMLInputElement>('input[type=range]');
    if (range && document.activeElement !== range && typeof a.volume_level === 'number') {
      range.value = String(Math.round(a.volume_level * 100));
      $('.cc-slider .v', body).textContent = range.value + '%';
    }
    if (range) range.disabled = off;
    body.querySelector('[data-mute]')?.classList.toggle('sel', !!a.is_volume_muted);
    body.querySelectorAll<HTMLElement>('[data-source]').forEach(ch => ch.classList.toggle('sel', ch.dataset.source === a.source));
  }

  // ===== kamera na żywo =====
  private openCamera(eid: string): void {
    const { pop, body } = this.card('camera-popup', 'ch-cam-pop');
    const st: HassEntity | undefined = this.host.states()[eid], ctx = this.host.context(eid);
    const token = st?.attributes.access_token, base = this.host.hassUrl().replace(/\/$/, '');
    // Strumień MJPEG z HA; bez tokenu (stare HA) zostaje pojedyncza klatka.
    const src = typeof token === 'string' ? `${base}/api/camera_proxy_stream/${eid}?token=${encodeURIComponent(token)}` : haImage(base, st?.attributes.entity_picture);
    body.innerHTML = `<img class="ch-cam-live" alt="${esc(ctx.label)}" src="${esc(src)}">`;
    this.open = { kind: 'camera', id: eid };
    this.show(pop, ctx.label, ctx.room, ctx.accent);
  }

  // ===== timer pokoju =====
  openRoomTimer(v: View): void {
    const { pop, fresh, body } = this.card('room-timer');
    if (fresh) {
      body.innerHTML = `<div class="cc-sec cc-timer">${timerHtml(t('tmr.roomHint'))}</div>`;
      bindTimer($('.cc-timer', body), this.timers, () => {
        const id = this.open?.kind === 'roomTimer' ? this.open.id : '';
        const ents = this.host.powerIds(id);
        return id ? { key: roomKey(id), ents, canStart: ents.some(e => isOn(this.host.states()[e])) } : null;
      }, () => { this.sync(); this.host.redraw(); });
    }
    this.open = { kind: 'roomTimer', id: v.id };
    this.syncRoomTimer(pop);
    this.show(pop, t('tmr.roomTitle'), v.name, v.accent);
  }
  private syncRoomTimer(pop: HTMLElement): void {
    const id = this.open!.id;
    syncTimer($('.cc-timer', pop), this.timers, roomKey(id), this.host.powerIds(id).some(e => isOn(this.host.states()[e])), t('tmr.roomIdle'));
  }

  // ===== wiadomość głosowa =====
  openTts(v: View): void {
    const caps = this.tts, speakers = v.speakers;
    if (!caps || !speakers.length) return;
    const prefs = this.host.settings().tts;
    let target = speakers.includes(prefs.target[v.id]) ? prefs.target[v.id] : speakers[0];
    const volume = Number.isFinite(prefs.volume[v.id]) ? prefs.volume[v.id] : 50;
    const { el: pop, fresh } = overlay('tts-popup', `
      <div class="popup-card">
        <div class="popup-header"><h3>${esc(t('tts.title'))}</h3><span class="target" id="tts-target"></span></div>
        <select class="modal-input mh-tts-pick" id="tts-pick" aria-label="${esc(t('tts.speaker'))}"></select>
        <select class="modal-input mh-tts-pick" id="tts-engine" aria-label="${esc(t('tts.engine'))}"></select>
        <textarea class="tts-textarea" id="tts-text" placeholder="${esc(t('tts.placeholder'))}"></textarea>
        <div class="tts-volume-row"><label for="tts-volume">${esc(t('media.volume'))}</label>
          <input type="range" id="tts-volume" min="0" max="100" step="5"><span class="tts-volume-value" id="tts-volume-val"></span></div>
        <div class="tts-actions"><button class="modal-btn" id="tts-cancel" type="button">${esc(t('common.cancel'))}</button>
          <button class="modal-btn primary" id="tts-send" type="button">${esc(t('tts.send'))}</button></div>
      </div>`);
    const text = $<HTMLTextAreaElement>('#tts-text', pop), slider = $<HTMLInputElement>('#tts-volume', pop);
    const close = () => pop.classList.remove('show');
    if (fresh) {
      pop.addEventListener('click', e => { if (e.target === pop) close(); });
      pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
      $('#tts-cancel', pop).addEventListener('click', close);
      slider.addEventListener('input', () => { $('#tts-volume-val', pop).textContent = slider.value + '%'; });
      // Ctrl/⌘ + Enter wysyła (zwykły Enter robi nową linię)
      text.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('#tts-send', pop).click(); } });
    }
    $('.popup-card', pop).style.setProperty('--accent', v.accent);
    const name = (e: string) => { const n = this.host.name(e); return n.toLocaleLowerCase(locale).startsWith(v.name.toLocaleLowerCase(locale) + ' ') ? n.slice(v.name.length + 1) : n; };
    const pick = $<HTMLSelectElement>('#tts-pick', pop), engine = $<HTMLSelectElement>('#tts-engine', pop);
    pick.hidden = speakers.length < 2;
    pick.innerHTML = speakers.map(e => `<option value="${esc(e)}"${e === target ? ' selected' : ''}>${esc(name(e))}</option>`).join('');
    pick.onchange = () => { target = pick.value; $('#tts-target', pop).textContent = name(target); };
    const engines = caps.mode === 'speak' ? caps.engines : [];
    engine.hidden = engines.length < 2;
    const chosen = prefs.engine && engines.includes(prefs.engine) ? prefs.engine : engines[0];
    engine.innerHTML = engines.map(e => `<option value="${esc(e)}"${e === chosen ? ' selected' : ''}>${esc(this.host.name(e))}</option>`).join('');
    $('#tts-target', pop).textContent = name(target);
    text.value = '';
    slider.value = String(volume);
    $('#tts-volume-val', pop).textContent = volume + '%';
    $('#tts-send', pop).onclick = async () => {
      const message = text.value.trim();
      if (!message) { text.focus(); this.host.toast(t('tts.empty')); return; }
      const vol = Math.max(0, Math.min(100, parseInt(slider.value, 10)));
      const eng = engine.value || engines[0];
      this.host.edit(s => { s.tts.target[v.id] = target; s.tts.volume[v.id] = vol; if (eng) s.tts.engine = eng; });
      close();
      try {       // kolejność ma znaczenie: najpierw głośność, potem mowa
        if (supports(this.host.states()[target], MEDIA.VOLUME_SET)) await this.host.callAsync('media_player', 'volume_set', { volume_level: vol / 100 }, { entity_id: target });
        if (caps.mode === 'speak') await this.host.callAsync('tts', 'speak', { media_player_entity_id: target, message, cache: true }, { entity_id: eng });
        else await this.host.callAsync('tts', caps.service, { entity_id: target, message });
        this.host.toast(t('tts.sent', { name: name(target) }));
      } catch (err) {
        this.host.toast(t('tts.failed', { error: String((err as { message?: string })?.message || err) }), 3500);
      }
    };
    pop.classList.add('show');
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => text.focus(), 50);
  }

  // ===== pilot =====
  /** Stuknięcie w przycisk pilota. */
  padPress(w: Widget, index: number, el: HTMLElement): void {
    const pad = w.options!.pad!, b = pad.items[index];
    if (!b) return;
    const call = padCall(pad, b, this.host.states());
    if (typeof call === 'string') { if (call !== 'empty') this.host.toast(t(('pad.err.' + call) as 'pad.err.noEntity')); return; }
    try { navigator.vibrate?.(8); } catch { /* brak haptyki */ }
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 220);
    this.host.call(call.domain, call.service, call.data, call.entity ? { entity_id: call.entity } : undefined);
  }

  private entityList(domains: string[]): string {
    const states = this.host.states();
    return Object.keys(states).filter(e => domains.includes(domainOf(e))).sort((a, b) => this.host.name(a).localeCompare(this.host.name(b), locale))
      .map(e => `<option value="${esc(e)}">${esc(this.host.name(e))}</option>`).join('');
  }

  /** „+ Pilot” w trybie edycji: nazwa, układ startowy, encja pilota. */
  addPad(v: View): void {
    const { pop, fresh, body } = this.card('pad-new');
    body.innerHTML = `
      ${sec(t('pad.newName'), `<input class="modal-input" data-f="name" maxlength="30" value="${esc(t('pad.name'))}">`)}
      ${sec(t('pad.template'), `<div class="cc-seg" role="radiogroup">${Object.keys(PAD_TEMPLATES).map((k, i) =>
        `<button type="button" data-tpl="${k}" class="${i === 0 ? 'active' : ''}">${esc(t(('pad.tpl.' + k) as 'pad.tpl.empty'))}</button>`).join('')}</div>`)}
      ${sec(t('pad.entity'), `<input class="modal-input" data-f="entity" list="pad-ents" placeholder="remote.… / media_player.…" spellcheck="false" autocomplete="off">
        <datalist id="pad-ents">${this.entityList(['remote', 'media_player'])}</datalist><p class="mh-hint">${esc(t('pad.entityHint'))}</p>`)}`;
    let tpl = Object.keys(PAD_TEMPLATES)[0];
    body.onclick = e => {
      const b = (e.target as Element).closest<HTMLElement>('[data-tpl]');
      if (!b) return;
      tpl = b.dataset.tpl!;
      body.querySelectorAll('[data-tpl]').forEach(x => x.classList.toggle('active', x === b));
    };
    const actions = $('.modal-actions', pop);
    if (fresh) actions.insertAdjacentHTML('beforeend', `<button class="modal-btn primary" type="button" data-ok>${esc(t('pad.add'))}</button>`);
    $<HTMLElement>('[data-ok]', actions).onclick = () => {
      const name = $<HTMLInputElement>('[data-f="name"]', body).value.trim() || t('pad.name');
      const entity = $<HTMLInputElement>('[data-f="entity"]', body).value.trim();
      this.host.edit(s => { addPad(s, v.id, name, tpl, entity || undefined); });
      this.close(pop);
    };
    this.show(pop, t('pad.newTitle'), v.name, v.accent);
  }

  /** Edycja: index ≥ 0 przycisk, −1 nowy przycisk, −2 ustawienia pilota. */
  editPad(w: Widget, index: number, accent: string): void {
    if (index === -2) this.padSettings(w, accent); else this.padButton(w, index, accent);
  }

  private padSettings(w: Widget, accent: string): void {
    const pad = w.options!.pad!, { pop, fresh, body } = this.card('pad-settings');
    body.innerHTML = `
      ${sec(t('pad.newName'), `<input class="modal-input" data-f="name" maxlength="30" value="${esc(pad.name)}">`)}
      ${sec(t('pad.entity'), `<input class="modal-input" data-f="entity" list="pad-ents2" value="${esc(pad.entity || '')}" placeholder="remote.… / media_player.…" spellcheck="false" autocomplete="off">
        <datalist id="pad-ents2">${this.entityList(['remote', 'media_player'])}</datalist><p class="mh-hint">${esc(t('pad.entityHint'))}</p>`)}
      ${sec(t('pad.cols'), `<div class="cc-seg" role="radiogroup">${[2, 3, 4, 5].map(n => `<button type="button" data-cols="${n}" class="${n === pad.cols ? 'active' : ''}">${n}</button>`).join('')}</div>`)}
      ${sec(t('pad.iconSize'), `<div class="cc-seg" role="radiogroup">${PAD_ICON_SIZES.map((n, i) => `<button type="button" data-isize="${n}" class="${n === (pad.icon ?? PAD_ICON_DEFAULT) ? 'active' : ''}">${esc(t(`pad.iconSize.${i as 0 | 1 | 2 | 3 | 4}`))}</button>`).join('')}</div>`)}
      ${sec(t('pad.show'), `<div class="cc-seg" role="radiogroup">${PAD_SHOWS.map(v => `<button type="button" data-show="${v}" class="${v === (pad.show ?? 'icon') ? 'active' : ''}">${esc(t(`pad.show.${v}`))}</button>`).join('')}</div><p class="mh-hint">${esc(t('pad.showHint'))}</p>`)}
      ${sec(t('pad.bg'), `<div class="cc-seg" role="radiogroup"><button type="button" data-bare="0" class="${pad.bare ? '' : 'active'}">${esc(t('pad.bg.tile'))}</button><button type="button" data-bare="1" class="${pad.bare ? 'active' : ''}">${esc(t('pad.bg.bare'))}</button></div>`)}`;
    let cols = pad.cols, isize = pad.icon ?? PAD_ICON_DEFAULT, show: PadShow = pad.show ?? 'icon', bare = !!pad.bare;
    body.onclick = e => {
      const br = (e.target as Element).closest<HTMLElement>('[data-bare]');
      if (br) { bare = br.dataset.bare === '1'; body.querySelectorAll('[data-bare]').forEach(x => x.classList.toggle('active', x === br)); return; }
      const sh = (e.target as Element).closest<HTMLElement>('[data-show]');
      if (sh) { show = sh.dataset.show as PadShow; body.querySelectorAll('[data-show]').forEach(x => x.classList.toggle('active', x === sh)); return; }
      const z = (e.target as Element).closest<HTMLElement>('[data-isize]');
      if (z) { isize = +z.dataset.isize!; body.querySelectorAll('[data-isize]').forEach(x => x.classList.toggle('active', x === z)); return; }
      const b = (e.target as Element).closest<HTMLElement>('[data-cols]');
      if (!b) return;
      cols = +b.dataset.cols!;
      body.querySelectorAll('[data-cols]').forEach(x => x.classList.toggle('active', x === b));
    };
    const actions = $('.modal-actions', pop);
    if (fresh) actions.insertAdjacentHTML('afterbegin', `<button class="modal-btn danger" type="button" data-del>${esc(t('pad.delete'))}</button>`), actions.insertAdjacentHTML('beforeend', `<button class="modal-btn primary" type="button" data-ok>${esc(t('common.save'))}</button>`);
    $<HTMLElement>('[data-ok]', actions).onclick = () => {
      const name = $<HTMLInputElement>('[data-f="name"]', body).value.trim(), entity = $<HTMLInputElement>('[data-f="entity"]', body).value.trim();
      this.host.edit(s => setPadMeta(s, w.id, { name, cols, entity, icon: isize, show, bare }));
      this.close(pop);
    };
    $<HTMLElement>('[data-del]', actions).onclick = async () => {
      if (!await confirmModal({ title: t('pad.deleteTitle'), message: t('pad.deleteMsg', { name: pad.name }), confirm: t('pad.delete'), danger: true })) return;
      this.host.edit(s => deletePad(s, w.id));
      this.close(pop);
    };
    this.show(pop, t('pad.settings'), pad.name, accent);
  }

  private padButton(w: Widget, index: number, accent: string): void {
    const pad = w.options!.pad!, isNew = index < 0;
    const b: PadButton = isNew ? { a: pad.entity ? 'cmd:' : 'ent:', i: 'circle-medium' } : { ...pad.items[index] };
    let kind = padKind(b.a), pos = index;
    const { pop, fresh, body } = this.card('pad-button');
    const svcParts = () => { const cut = b.a.indexOf('|'); return kind === 'svc' ? [cut < 0 ? b.a.slice(4) : b.a.slice(4, cut), cut < 0 ? '' : b.a.slice(cut + 1)] : ['', '']; };
    const [svcName, svcData] = svcParts();
    body.innerHTML = `
      ${sec(t('pad.does'), `
        <div class="cc-seg rme-kind" role="radiogroup">${(['cmd', 'ent', 'svc', 'empty'] as const).map(k => `<button type="button" data-kind="${k}">${esc(t(('pad.kind.' + k) as 'pad.kind.cmd'))}</button>`).join('')}</div>
        <div class="rme-pane" data-pane="cmd"><input class="modal-input" data-f="cmd" placeholder="${esc(t('pad.cmdPlaceholder'))}" value="${esc(kind === 'cmd' ? b.a.slice(4) : '')}" spellcheck="false" autocomplete="off" autocapitalize="off">
          <p class="mh-hint">${esc(pad.entity ? t('pad.cmdHint', { entity: pad.entity }) : t('pad.cmdNoEntity'))}</p></div>
        <div class="rme-pane" data-pane="ent"><input class="modal-input" data-f="ent" list="pad-btn-ents" placeholder="script.… / scene.… / switch.…" value="${esc(kind === 'ent' ? b.a.slice(4) : '')}" spellcheck="false" autocomplete="off">
          <datalist id="pad-btn-ents">${this.entityList(['script', 'button', 'input_button', 'scene', 'automation', 'switch', 'light', 'input_boolean', 'media_player', 'fan', 'cover'])}</datalist>
          <p class="mh-hint">${esc(t('pad.entHint'))}</p></div>
        <div class="rme-pane" data-pane="svc"><input class="modal-input" data-f="svc" placeholder="mqtt.publish" value="${esc(svcName)}" spellcheck="false" autocomplete="off" autocapitalize="off">
          <textarea class="tts-textarea ch-json" data-f="data" placeholder='{"topic": "…", "payload": "…"}' spellcheck="false">${esc(svcData)}</textarea>
          <p class="mh-hint">${esc(t('pad.svcHint'))}</p></div>`)}
      ${sec(t('pad.look'), `
        <div class="rme-row"><input class="modal-input" data-f="label" placeholder="${esc(t('pad.label'))}" maxlength="18" value="${esc(b.l || '')}"><button type="button" class="rme-icon" title="${esc(t('pad.icon'))}"></button></div>
        <div class="cc-seg" role="radiogroup">${PAD_STYLES.map(([k, l]) => `<button type="button" data-style="${k}">${esc(t(l as 'pad.styleOk'))}</button>`).join('')}</div>
        <div class="rme-sub">${esc(t('pad.show'))}</div>
        <div class="cc-seg" role="radiogroup"><button type="button" data-bshow="">${esc(t('pad.show.pad'))}</button>${PAD_SHOWS.map(v => `<button type="button" data-bshow="${v}">${esc(t(`pad.show.${v}`))}</button>`).join('')}</div>`, 'rme-look')}
      ${isNew ? '' : `<div class="rme-row ch-pad-move"><button type="button" class="modal-btn" data-move="-1">◀</button><span>${esc(t('pad.move'))}</span><button type="button" class="modal-btn" data-move="1">▶</button></div>`}`;
    const paint = () => {
      body.querySelectorAll<HTMLElement>('[data-kind]').forEach(x => x.classList.toggle('active', x.dataset.kind === kind));
      body.querySelectorAll<HTMLElement>('[data-pane]').forEach(x => { x.hidden = x.dataset.pane !== kind; });
      body.querySelectorAll<HTMLElement>('[data-style]').forEach(x => x.classList.toggle('active', x.dataset.style === (b.s || '')));
      body.querySelectorAll<HTMLElement>('[data-bshow]').forEach(x => x.classList.toggle('active', x.dataset.bshow === (b.v || '')));
      $('.rme-look', body).hidden = kind === 'empty';
      $('.rme-icon', body).innerHTML = b.i ? svg(mdiPath(b.i, 'circle-small')) : '—';
    };
    const val = (f: string) => $<HTMLInputElement>(`[data-f="${f}"]`, body).value.trim();
    body.onclick = async e => {
      const el = e.target as Element, k = el.closest<HTMLElement>('[data-kind]'), st = el.closest<HTMLElement>('[data-style]'), mv = el.closest<HTMLElement>('[data-move]');
      if (k) kind = k.dataset.kind as typeof kind;
      else if (st) b.s = st.dataset.style || undefined;
      else if (el.closest('[data-bshow]')) b.v = (el.closest<HTMLElement>('[data-bshow]')!.dataset.bshow || undefined) as PadShow | undefined;
      else if (mv) { this.host.edit(s => { pos = movePadButton(s, w.id, pos, +mv.dataset.move!); }); return; }
      else if (el.closest('.rme-icon')) {
        const chosen = await iconPicker({ title: t('pad.icon'), current: b.i ? 'mdi:' + b.i : undefined, allowDefault: true, suggest: PAD_SUGGESTED });
        if (chosen === null) return;
        b.i = chosen.replace(/^mdi:/, '') || undefined;
      } else return;
      paint();
    };
    paint();
    const actions = $('.modal-actions', pop);
    if (fresh) actions.insertAdjacentHTML('afterbegin', `<button class="modal-btn danger" type="button" data-del>${esc(t('common.delete'))}</button>`), actions.insertAdjacentHTML('beforeend', `<button class="modal-btn primary" type="button" data-ok>${esc(t('common.save'))}</button>`);
    $<HTMLElement>('[data-del]', actions).hidden = isNew;
    $<HTMLElement>('[data-del]', actions).onclick = () => { this.host.edit(s => setPadButton(s, w.id, pos, null)); this.close(pop); };
    $<HTMLElement>('[data-ok]', actions).onclick = () => {
      const a = kind === 'cmd' ? 'cmd:' + val('cmd') : kind === 'ent' ? 'ent:' + val('ent') : kind === 'svc' ? 'svc:' + val('svc') + (val('data') ? '|' + val('data') : '') : '';
      const out: PadButton = kind === 'empty' ? { a: '' } : { a, ...(val('label') ? { l: val('label') } : {}), ...(b.i ? { i: b.i } : {}), ...(b.s ? { s: b.s } : {}), ...(b.v ? { v: b.v } : {}) };
      if (kind !== 'empty') {
        const check = padCall({ entity: pad.entity || (kind === 'cmd' ? '' : undefined) }, out, this.host.states());
        const bad = kind === 'cmd' ? !val('cmd') : kind === 'ent' ? !val('ent').includes('.') : check === 'badService';
        if (bad) { this.host.toast(t(kind === 'svc' ? 'pad.err.badService' : 'pad.err.fill'), 2600); return; }
      }
      this.host.edit(s => setPadButton(s, w.id, isNew ? -1 : pos, out));
      this.close(pop);
    };
    this.show(pop, t(isNew ? 'pad.buttonNew' : 'pad.button'), pad.name, accent);
  }
}
