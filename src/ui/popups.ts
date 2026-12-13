// Okna światła: kolor (koło + presety), jasność i moc (suwaki), szczegóły (stan, kolor, efekty,
// ustawienia i czujniki urządzenia, grafika karty). Żyją razem ze stanami — sync() po każdej zmianie.
import { bindTimer, syncTimer, timerHtml, type Timers } from './timers';
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { powerEntities, sensorEntities, settingEntities, type Companion } from '../ha/device';
import { isUnavailable, lightCaps } from '../ha/entity';
import { locale, t, tOr } from '../i18n';
import { CARD_ICON_LIST, defaultCardIcon, type RegEntry } from '../model/generate';
import type { Rgb, Settings } from '../model/legacy';
import { setCardIcon } from '../model/edit';
import { CARD_ACCENT } from './card-icons';
import { ICONS } from './icons';
import { esc, overlay } from './modals';
import { cardGraphicFor, cardRgb } from './widgets';

export interface PopupHost {
  states(): HassEntities;
  entReg(): Record<string, RegEntry>;
  settings(): Settings;
  /** Pokój, w którym leży encja: nazwa, akcent i podpis kafelka. */
  context(eid: string): { room: string; accent: string; label: string };
  /** Nazwa dowolnej encji z HA. */
  name(eid: string): string;
  toggle(eid: string): void;
  lightOn(eid: string, data: object): void;
  call(domain: string, service: string, data: object, target: { entity_id: string }): void;
  /** Zmienia ustawienia, zapisuje i odświeża ekran. */
  edit(fn: (s: Settings) => void): void;
  toast(text: string, ms?: number): void;
  /** Timery „wyłącz za” (etap 6). */
  timers: Timers;
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector<T>(sel)!;
const svg = (inner: string) => `<svg viewBox="0 0 24 24">${inner}</svg>`;
const DEFAULT_PRESETS: Rgb[] = [
  { r: 255, g: 200, b: 130 }, { r: 255, g: 0, b: 0 }, { r: 30, g: 110, b: 255 },
  { r: 0, g: 192, b: 74 }, { r: 170, g: 60, b: 255 }, { r: 255, g: 120, b: 0 },
];
const IVORY: Rgb = { r: 255, g: 245, b: 220 };    // środek koła — ciepła biel

export class LightPopups {
  private colorEid: string | null = null;
  private briEid: string | null = null;
  private detEid: string | null = null;
  private wheelSent = 0;

  constructor(private host: PopupHost) {
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (this.colorEid) this.closeColor(); else if (this.briEid) this.closeCard('bri-popup'); else if (this.detEid) this.closeCard('light-details');
    });
  }

  /** Po każdej zmianie stanów: otwarte okna pokazują bieżący stan. */
  sync(): void {
    if (this.colorEid) this.syncBulb();
    if (this.briEid) this.syncBri();
    if (this.detEid) this.syncDetails();
  }

  private st(eid: string): HassEntity | undefined { return this.host.states()[eid]; }
  private presets(): Rgb[] {
    const p = this.host.settings().colorPresets || [];
    return DEFAULT_PRESETS.map((d, i) => (p[i] && typeof p[i].r === 'number' ? p[i] : d));
  }

  // ===== kolor =====
  /**
   * Tworzy puste okna zawczasu (w wolnej chwili po starcie). Pierwsze narysowanie nowego okna
   * kosztuje przeglądarkę ułamek sekundy — lepiej zapłacić go w tle niż przy pierwszym stuknięciu.
   */
  prewarm(): void {
    this.colorPopup();
    this.cardPopup('bri-popup');
    this.cardPopup('light-details');
  }

  private colorPopup(): HTMLElement {
    const { el: pop, fresh } = overlay('color-popup', `
      <div class="popup-card">
        <div class="popup-header">
          <h3>${esc(t('color.title'))}</h3>
          <span class="popup-bulb-wrap"><span class="popup-bulb">${svg(ICONS.lightbulb)}</span><span class="target"></span></span>
        </div>
        <div class="color-wheel-wrap"><div class="color-wheel"><div class="marker"></div></div></div>
        <div class="popup-divider">${esc(t('color.presets'))}</div>
        <div class="popup-grid"></div>
        <div class="popup-hint"></div>
      </div>`);
    if (fresh) {
      pop.addEventListener('click', e => { if (e.target === pop) this.closeColor(); });
      bindWheel($('.color-wheel', pop), (c, final) => {
        const now = Date.now();
        if (final || now - this.wheelSent > 150) { this.wheelSent = now; this.setColor(c); }   // nie zalewaj HA
      });
    }
    return pop;
  }
  openColor(eid: string): void {
    const pop = this.colorPopup();
    this.colorEid = eid;
    const ctx = this.host.context(eid);
    $('.popup-card', pop).style.setProperty('--accent', ctx.accent);
    $('.target', pop).textContent = ctx.label;
    $('.marker', pop).style.display = 'none';
    this.picked = null;
    $('.popup-hint', pop).textContent = '';
    this.renderPresets(pop);
    this.syncBulb();
    requestAnimationFrame(() => pop.classList.add('show'));
  }
  private closeColor(): void { document.getElementById('color-popup')?.classList.remove('show'); this.colorEid = null; }

  /** Kolor wybrany w tym oknie (koło albo preset) — to on trafia do presetu przy przytrzymaniu, zanim lampa zdąży go zgłosić. */
  private picked: Rgb | null = null;
  private hintTimer = 0;
  /** Komunikat w samym oknie koloru (nie pod nim). */
  private colorHint(pop: HTMLElement, text: string): void {
    const h = $('.popup-hint', pop);
    h.textContent = text;
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => { h.textContent = ''; }, 3000);
  }
  private setColor(c: Rgb): void {
    if (!this.colorEid) return;
    this.picked = c;
    this.syncBulb(c);
    this.host.lightOn(this.colorEid, { rgb_color: [c.r, c.g, c.b] });
  }

  private renderPresets(pop: HTMLElement): void {
    const grid = $('.popup-grid', pop);
    grid.innerHTML = this.presets().map((c, i) =>
      `<div class="popup-color" data-i="${i}"><div class="swatch" style="background:rgb(${c.r},${c.g},${c.b})"></div></div>`).join('');
    grid.querySelectorAll<HTMLElement>('.popup-color').forEach(el => {
      const i = +el.dataset.i!;
      let hold = 0, saved = false;
      el.addEventListener('contextmenu', e => e.preventDefault());
      el.addEventListener('pointerdown', () => {
        saved = false;
        el.classList.add('editing');             // widać, że trwa przytrzymanie
        hold = window.setTimeout(() => {          // przytrzymanie = zapisz w tym miejscu kolor wybrany w oknie (albo bieżący kolor lampy)
          hold = 0; saved = true;
          const lamp: number[] | undefined = this.st(this.colorEid!)?.attributes.rgb_color;
          const c = this.picked ?? (lamp ? { r: lamp[0], g: lamp[1], b: lamp[2] } : null);
          if (!c) { el.classList.remove('editing'); this.colorHint(pop, t('color.noColor')); return; }
          const list = this.presets();
          list[i] = c;
          this.host.edit(s => { s.colorPresets = list; });
          this.renderPresets(pop);
          grid.querySelector(`[data-i="${i}"]`)?.classList.add('picked');
          this.colorHint(pop, t('color.saved'));
          try { navigator.vibrate?.(40); } catch { /* brak */ }
        }, 600);
      });
      el.addEventListener('pointerup', () => {
        if (hold && !saved) {
          clearTimeout(hold);
          el.classList.remove('editing');
          this.setColor(this.presets()[i]);
          grid.querySelectorAll('.picked').forEach(x => x.classList.remove('picked'));
          el.classList.add('picked');
        }
        hold = 0;
      });
      el.addEventListener('pointerleave', () => { clearTimeout(hold); hold = 0; el.classList.remove('editing'); });
      el.addEventListener('pointercancel', () => { clearTimeout(hold); hold = 0; el.classList.remove('editing'); });
    });
  }

  private syncBulb(override?: Rgb): void {
    const pop = document.getElementById('color-popup');
    if (!pop || !this.colorEid) return;
    const bulb = $('.popup-bulb', pop), st = this.st(this.colorEid);
    const on = st?.state === 'on';
    const rgb: number[] | undefined = override ? [override.r, override.g, override.b] : st?.attributes.rgb_color;
    bulb.classList.toggle('off', !on && !override);
    if (rgb && (on || override)) bulb.style.setProperty('--bulb', `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`);
    else bulb.style.removeProperty('--bulb');
  }

  // ===== wspólne dla okien karty =====
  private cardPopup(id: string): HTMLElement {
    const { el: pop, fresh } = overlay(id, `
      <div class="popup-card">
        ${id === 'light-details'
          // szczegóły lampy: nagłówek „pokój | nazwa światła … ✕” — zamykanie krzyżykiem, bez przycisku na dole
          ? `<div class="popup-header cc-head-x"><span class="target"></span><i class="hdr-sep"></i><h3></h3>
              <button class="cc-x" type="button" data-close title="${esc(t('common.close'))}" aria-label="${esc(t('common.close'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></button></div>
            <div class="cc-body"></div>`
          : `<div class="popup-header"><h3></h3><span class="target"></span></div>
            <div class="cc-body"></div>
            <div class="modal-actions"><button class="modal-btn" type="button" data-close>${esc(t('common.close'))}</button></div>`}
      </div>`, 'cc-pop');
    if (fresh) {
      pop.addEventListener('click', e => { if (e.target === pop) this.closeCard(id); });
      $('[data-close]', pop).addEventListener('click', () => this.closeCard(id));
    }
    return pop;
  }
  private closeCard(id: string): void {
    document.getElementById(id)?.classList.remove('show');
    if (id === 'bri-popup') this.briEid = null; else this.detEid = null;
  }
  /** Kolory okna z lampy, akcent z pokoju. */
  private styleCard(pop: HTMLElement, eid: string): void {
    const st = this.st(eid), c = cardRgb(eid, st);
    const card = $('.popup-card', pop);
    card.style.setProperty('--accent', this.host.context(eid).accent);
    card.style.setProperty('--c', c.join(','));
    // biały/bardzo jasny suwak zlewałby się z tłem → pomarańcz
    card.style.setProperty('--sw', ((0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 > 0.8 ? CARD_ACCENT : c).join(','));
    card.classList.toggle('lit', st?.state === 'on');
  }

  private sliderHtml(id: string, label: string, min: number, max: number, step: number, unit: string, cls = ''): string {
    return `<div class="cc-slider ${cls}" data-id="${esc(id)}" data-unit="${esc(unit)}">
      <div class="cc-slider-head"><span>${esc(label)}</span><b class="v"></b></div>
      <input type="range" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}"></div>`;
  }
  private numberSliders(list: Companion[], cls = ''): string {
    return list.map(p => {
      const a = this.st(p.eid)!.attributes;
      return this.sliderHtml(p.eid, p.label, a.min ?? 0, a.max ?? 100, a.step ?? 1, a.unit_of_measurement || '', cls);
    }).join('');
  }
  // Wartość leci do HA dopiero po puszczeniu suwaka; w trakcie tylko podgląd.
  private bindSliders(box: HTMLElement, eid: string): void {
    box.querySelectorAll<HTMLElement>('.cc-slider').forEach(sl => {
      const inp = $<HTMLInputElement>('input', sl), id = sl.dataset.id!;
      inp.addEventListener('pointerdown', () => { sl.dataset.drag = '1'; });
      inp.addEventListener('input', () => { delete sl.dataset.off; this.showSlider(sl); });
      inp.addEventListener('change', () => {
        delete sl.dataset.drag;
        if (id === 'brightness') this.host.lightOn(eid, { brightness_pct: +inp.value });
        else this.host.call('number', 'set_value', { value: +inp.value }, { entity_id: id });
      });
    });
  }
  private showSlider(sl: HTMLElement): void {
    const inp = $<HTMLInputElement>('input', sl), off = sl.dataset.off === '1';
    const p = off ? 0 : (+inp.value - +inp.min) / ((+inp.max - +inp.min) || 1) * 100;
    inp.style.setProperty('--p', p + '%');
    const u = sl.dataset.unit;
    $('.v', sl).textContent = off ? t('bri.off') : (+inp.value).toLocaleString(locale) + (u ? (u === '%' ? '%' : ' ' + u) : '');
  }
  // Suwak jasności przy zgaszonej lampie pokazuje „Wył.”; przesunięcie go włącza lampę.
  private syncSliders(box: HTMLElement, eid: string): void {
    const st = this.st(eid), on = st?.state === 'on';
    box.querySelectorAll<HTMLElement>('.cc-slider').forEach(sl => {
      if (sl.dataset.drag) return;
      const inp = $<HTMLInputElement>('input', sl), id = sl.dataset.id!;
      if (id === 'brightness') {
        if (on) delete sl.dataset.off; else sl.dataset.off = '1';
        inp.disabled = !st || st.state === 'unavailable';
        inp.value = on && typeof st.attributes.brightness === 'number' ? String(Math.max(1, Math.round(st.attributes.brightness / 2.55))) : inp.min;
      } else {
        const n = parseFloat(this.st(id)?.state ?? '');
        inp.disabled = isNaN(n);
        if (!isNaN(n)) inp.value = String(n);
      }
      this.showSlider(sl);
    });
  }

  // ===== jasność i moc =====
  powerList(eid: string): Companion[] {
    return powerEntities(eid, this.host.entReg(), this.host.states())
      .map(p => ({ eid: p.eid, label: p.member ? t('bri.powerOf', { name: this.host.name(p.member) }) : t('bri.power') }));
  }
  openBrightness(eid: string): void {
    const pop = this.cardPopup('bri-popup');
    this.briEid = eid;
    this.styleCard(pop, eid);
    $('h3', pop).textContent = t('bri.title');
    $('.target', pop).textContent = this.host.context(eid).label;
    const power = this.powerList(eid);
    const bri = lightCaps(eid, this.st(eid)).brightness ? this.sliderHtml('brightness', t('bri.brightness'), 1, 100, 1, '%', 'big') : '';
    const body = $('.cc-body', pop);
    body.innerHTML = bri + (bri && power.length ? '<div class="cc-pop-sep"></div>' : '') + this.numberSliders(power, 'big');
    this.bindSliders(body, eid);
    this.syncSliders(body, eid);
    requestAnimationFrame(() => pop.classList.add('show'));
  }
  private syncBri(): void {
    const pop = document.getElementById('bri-popup');
    if (!pop || !this.briEid) return;
    this.styleCard(pop, this.briEid);
    this.syncSliders($('.cc-body', pop), this.briEid);
  }

  // ===== szczegóły =====
  openDetails(eid: string): void {
    const pop = this.cardPopup('light-details');
    this.detEid = eid;
    this.styleCard(pop, eid);
    const ctx = this.host.context(eid), states = this.host.states(), reg = this.host.entReg();
    $('h3', pop).textContent = ctx.label;
    $('.target', pop).textContent = ctx.room;
    const st = this.st(eid), caps = lightCaps(eid, st);
    const effects: string[] = st?.attributes.effect_list || [];
    const sets: Companion[] = settingEntities(eid, reg, states).map(e => ({ eid: e, label: this.host.name(e) }));
    const sens = sensorEntities(eid, reg, states).map(p => ({
      eid: p.eid,
      label: this.host.name(p.eid) + (p.member ? ` · ${this.host.name(p.member)}` : ''),
    }));
    const sec = (title: string, inner: string, cls = '') => `<div class="cc-sec ${cls}"><div class="cc-sec-t">${esc(title)}</div>${inner}</div>`;
    // Kolor i Efekt stoją obok siebie w jednym wierszu (gdy lampa ma oba); efekty w jednym rzędzie, przewijane w bok.
    const colorSec = caps.color ? sec(t('color.title'), `<div class="cc-swatches">
        ${this.presets().map((c, i) => `<span class="cc-sw" data-i="${i}" style="background:rgb(${c.r},${c.g},${c.b})"></span>`).join('')}
        <span class="cc-sw more" title="${esc(t('color.wheel'))}"></span></div>`) : '';
    const effectSec = effects.length > 1 ? sec(t('det.effect'), `<div class="cc-chips">
        ${effects.map(e => `<span class="cc-chip" data-effect="${esc(e)}">${esc(tOr('effect.' + e, e))}</span>`).join('')}</div>`, 'cc-effects') : '';
    const body = $('.cc-body', pop);
    body.innerHTML = `
      <div class="cc-top">
      <div class="cc-hero">
        <div class="cc-hero-ico"></div>
        <div class="cc-hero-txt"><div class="cc-st"></div><div class="cc-ago"></div></div>
        <div class="cc-tgl" role="switch" title="${esc(t('det.toggle'))}"><div class="knob"></div></div>
      </div>
      ${sec(t('tmr.title'), this.host.timers.available() ? timerHtml() : `<p class="mh-hint">${esc(t('tmr.missing'))}</p>`, this.host.timers.available() ? 'cc-timer' : '')}
      </div>
      ${colorSec && effectSec ? `<div class="cc-pair">${colorSec}${effectSec}</div>` : colorSec + effectSec}
      <div class="cc-rest">
      ${sets.length ? sec(t('det.settings'), this.numberSliders(sets), 'cc-sets') : ''}
      ${sec(t('det.look'), `<div class="cc-seg cc-icon-seg" role="radiogroup">
        ${CARD_ICON_LIST.map(k => `<button type="button" data-icon="${k}">${esc(tOr('icon.' + k, k))}</button>`).join('')}</div>`)}
      ${sens.length ? sec(t('det.info'), sens.map(p =>
        `<div class="cc-info" data-sensor="${esc(p.eid)}"><span class="k">${esc(p.label)}</span><span class="v"></span></div>`).join('')) : ''}
      </div>`;

    const hero = $('.cc-hero-ico', body);
    const drawHero = () => { hero.innerHTML = cardGraphicFor(this.iconOf(eid)); };
    drawHero();
    hero.addEventListener('click', e => { if ((e.target as Element).closest('.cc-bulb')) this.host.toggle(eid); });
    $('.cc-tgl', body).addEventListener('click', () => this.host.toggle(eid));
    body.querySelectorAll<HTMLElement>('.cc-sw[data-i]').forEach(sw => sw.addEventListener('click', () => {
      const c = this.presets()[+sw.dataset.i!];
      this.host.lightOn(eid, { rgb_color: [c.r, c.g, c.b] });
    }));
    body.querySelector('.cc-sw.more')?.addEventListener('click', () => { this.closeCard('light-details'); this.openColor(eid); });
    // kółko myszy przewija rząd efektów w bok
    body.querySelector<HTMLElement>('.cc-pair .cc-effects .cc-chips')?.addEventListener('wheel', e => {
      const el = e.currentTarget as HTMLElement;
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }, { passive: false });
    body.querySelectorAll<HTMLElement>('.cc-chip[data-effect]').forEach(ch =>
      ch.addEventListener('click', () => this.host.lightOn(eid, { effect: ch.dataset.effect })));
    const seg = $('.cc-icon-seg', body);
    const syncIcon = () => seg.querySelectorAll<HTMLElement>('button').forEach(b => b.classList.toggle('active', b.dataset.icon === this.iconOf(eid)));
    seg.addEventListener('click', e => {
      const b = (e.target as Element).closest<HTMLElement>('[data-icon]');
      if (!b) return;
      this.host.edit(s => setCardIcon(s, eid, b.dataset.icon!, defaultCardIcon(eid, this.host.states())));
      drawHero();
      syncIcon();
    });
    syncIcon();
    const tsec = body.querySelector<HTMLElement>('.cc-timer');
    if (tsec) bindTimer(tsec, this.host.timers, () => ({ key: eid, ents: [eid], canStart: this.st(eid)?.state === 'on' }), () => this.syncDetails());
    this.bindSliders(body, eid);
    this.syncDetails();
    requestAnimationFrame(() => pop.classList.add('show'));
  }
  private iconOf(eid: string): string {
    const chosen = this.host.settings().cardIcon[eid];
    return (CARD_ICON_LIST as string[]).includes(chosen) ? chosen : defaultCardIcon(eid, this.host.states());
  }
  private syncDetails(): void {
    const pop = document.getElementById('light-details');
    if (!pop || !this.detEid) return;
    const eid = this.detEid, st = this.st(eid), on = st?.state === 'on';
    this.styleCard(pop, eid);
    const body = $('.cc-body', pop);
    $('.cc-st', body).textContent = isUnavailable(st) ? t('state.unavailable') : on ? t('state.on') : t('state.off');
    $('.cc-ago', body).textContent = st ? t('det.changed', { ago: ago(st.last_changed) }) : '';
    this.syncSliders(body, eid);
    syncTimer(body.querySelector<HTMLElement>('.cc-timer'), this.host.timers, eid, on, t('tmr.idle'));
    const rgb: number[] | false | undefined = on && st.attributes.rgb_color;
    body.querySelectorAll<HTMLElement>('.cc-sw[data-i]').forEach(sw => {
      const c = this.presets()[+sw.dataset.i!];
      sw.classList.toggle('sel', !!rgb && !st!.attributes.effect && Math.abs(c.r - rgb[0]) + Math.abs(c.g - rgb[1]) + Math.abs(c.b - rgb[2]) < 15);
    });
    const eff = on ? (st.attributes.effect || 'None') : null;
    body.querySelectorAll<HTMLElement>('.cc-chip[data-effect]').forEach(ch => ch.classList.toggle('sel', ch.dataset.effect === eff));
    body.querySelectorAll<HTMLElement>('.cc-info').forEach(row => {
      const s = this.st(row.dataset.sensor!), n = parseFloat(s?.state ?? '');
      const u: string = s?.attributes.unit_of_measurement || '';
      $('.v', row).textContent = !s || isNaN(n) ? (s && !isUnavailable(s) ? s.state : '—')
        : n.toLocaleString(locale, { maximumFractionDigits: 1 }) + (u ? (u === '%' || u === '°C' ? u : ' ' + u) : '');
    });
  }
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t('ago.now');
  if (s < 3600) return t('ago.min', { n: Math.floor(s / 60) });
  if (s < 86400) return t('ago.hour', { n: Math.floor(s / 3600) });
  return t('ago.day', { n: Math.floor(s / 86400) });
}

// ===== koło kolorów =====
function hslToRgb(h: number, s: number, l: number): number[] {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (x: number) => { x = (x + 1) % 1; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(v => Math.round(v * 255));
}
/** Kąt = barwa, odległość od środka = nasycenie (środek to ciepła biel). */
function wheelPick(wheel: HTMLElement, e: PointerEvent): Rgb {
  const rect = wheel.getBoundingClientRect();
  const cx = rect.width / 2, cy = rect.height / 2;
  const x = e.clientX - rect.left - cx, y = e.clientY - rect.top - cy;
  const r2 = Math.hypot(x, y), dist = Math.min(1, r2 / cx);
  const h = ((Math.atan2(y, x) * 180 / Math.PI + 90 + 360) % 360) / 360;
  const [pr, pg, pb] = hslToRgb(h, 1, 0.5);
  const mix = (a: number, b: number) => Math.round(a + (b - a) * dist);
  const c = { r: mix(IVORY.r, pr), g: mix(IVORY.g, pg), b: mix(IVORY.b, pb) };
  const m = $('.marker', wheel), k = r2 > cx ? cx / r2 : 1;
  m.style.display = 'block';
  m.style.left = (cx + x * k) + 'px';
  m.style.top = (cy + y * k) + 'px';
  m.style.background = `rgb(${c.r},${c.g},${c.b})`;
  return c;
}
/** onColor(c, final) — final = true przy puszczeniu palca. */
export function bindWheel(wheel: HTMLElement, onColor: (c: Rgb, final: boolean) => void): void {
  let drag = false;
  wheel.addEventListener('pointerdown', e => { drag = true; wheel.setPointerCapture(e.pointerId); onColor(wheelPick(wheel, e), false); });
  wheel.addEventListener('pointermove', e => { if (drag) onColor(wheelPick(wheel, e), false); });
  const end = (e: PointerEvent) => { if (!drag) return; drag = false; onColor(wheelPick(wheel, e), true); };
  wheel.addEventListener('pointerup', end);
  wheel.addEventListener('pointercancel', end);
}
