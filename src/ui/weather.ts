// Widok pogody. Dane wyłącznie z Home Assistanta: bieżące warunki z encji weather.*, prognoza
// godzinowa i dzienna z subskrypcji weather/subscribe_forecast, wschód i zachód z sun.sun.
// (ControlHome 1 pytał zewnętrzny serwis pogodowy — tutaj nic nie wychodzi poza HA.)
import { html, nothing, type TemplateResult } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { locale, t, tOr } from '../i18n';
import { ICONS, icon } from './icons';

export interface Forecast {
  datetime: string; condition?: string; temperature?: number; templow?: number;
  precipitation?: number; precipitation_probability?: number; wind_speed?: number; is_daytime?: boolean;
}
export interface WeatherHost {
  states(): HassEntities;
  subscribe<T>(message: { type: string } & Record<string, unknown>, cb: (event: T) => void): Promise<() => void>;
  redraw(): void;
}

const WX: Record<string, string> = {
  sun: '<circle cx="12" cy="12" r="5"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="1" x2="12" y2="3.4"/><line x1="12" y1="20.6" x2="12" y2="23"/><line x1="1" y1="12" x2="3.4" y2="12"/><line x1="20.6" y1="12" x2="23" y2="12"/><line x1="4" y1="4" x2="5.7" y2="5.7"/><line x1="18.3" y1="18.3" x2="20" y2="20"/><line x1="4" y1="20" x2="5.7" y2="18.3"/><line x1="18.3" y1="5.7" x2="20" y2="4"/></g>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  cloud: '<path d="M6.5 19a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 17.7 9.2 4.4 4.4 0 0 1 17.5 19h-11z"/>',
  partly: '<g stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><line x1="8" y1="2" x2="8" y2="3.6"/><line x1="2.2" y1="7.6" x2="3.8" y2="7.6"/><line x1="3.6" y1="3.2" x2="4.8" y2="4.4"/><line x1="12.4" y1="3.2" x2="11.2" y2="4.4"/></g><circle cx="8" cy="7.6" r="2.8"/><path d="M8.5 20a3.8 3.8 0 0 1-.4-7.57A5 5 0 0 1 17.8 11a3.7 3.7 0 0 1-.2 9h-9.1z"/>',
  fog: '<g stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="7" x2="21" y2="7"/><line x1="3" y1="11" x2="21" y2="11"/><line x1="3" y1="15" x2="17" y2="15"/><line x1="6" y1="19" x2="21" y2="19"/></g>',
  rain: '<path d="M6.5 14a4.3 4.3 0 0 1-.5-8.57A5.8 5.8 0 0 1 17.5 4.4 4.2 4.2 0 0 1 17.3 14h-10.8z"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="17" x2="7" y2="21"/><line x1="12" y1="17" x2="11" y2="21"/><line x1="16" y1="17" x2="15" y2="21"/></g>',
  snow: '<path d="M6.5 13.5a4.3 4.3 0 0 1-.5-8.57A5.8 5.8 0 0 1 17.5 3.9 4.2 4.2 0 0 1 17.3 13.5h-10.8z"/><g fill="currentColor"><circle cx="8" cy="18" r="1.1"/><circle cx="12" cy="20.4" r="1.1"/><circle cx="16" cy="18" r="1.1"/></g>',
  thunder: '<path d="M6.5 14a4.3 4.3 0 0 1-.5-8.57A5.8 5.8 0 0 1 17.5 4.4 4.2 4.2 0 0 1 17.3 14h-10.8z"/><path d="M12.8 13l-3.3 5.2H12l-1 4 4.2-6.2H12.6l1.4-3z" fill="currentColor"/>',
  wind: '<g stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"><path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 12h15a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 16h8a2 2 0 1 1-2 2"/></g>',
  drop: '<path d="M12 3.5C8.5 9 6.5 11.7 6.5 14a5.5 5.5 0 0 0 11 0c0-2.3-2-5-5.5-10.5z"/>',
  sunrise: '<path d="M7 17a5 5 0 0 1 10 0z"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"><line x1="3" y1="20" x2="21" y2="20"/><line x1="12" y1="3.5" x2="12" y2="9"/><path d="M9 6l3-3 3 3" stroke-linejoin="round"/></g>',
  sunset: '<path d="M7 17a5 5 0 0 1 10 0z"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"><line x1="3" y1="20" x2="21" y2="20"/><line x1="12" y1="2.5" x2="12" y2="8"/><path d="M9 5.5l3 3 3-3" stroke-linejoin="round"/></g>',
};
/** Stan encji weather.* z HA → ikona. */
const CONDITION_ICON: Record<string, string> = {
  sunny: 'sun', 'clear-night': 'moon', partlycloudy: 'partly', cloudy: 'cloud', fog: 'fog', rainy: 'rain', pouring: 'rain',
  snowy: 'snow', 'snowy-rainy': 'snow', hail: 'snow', lightning: 'thunder', 'lightning-rainy': 'thunder',
  windy: 'wind', 'windy-variant': 'wind', exceptional: 'cloud',
};
const wx = (name: string) => html`<svg viewBox="0 0 24 24">${unsafeSVG(WX[name] || WX.cloud)}</svg>`;
export const conditionIcon = (c?: string) => CONDITION_ICON[c || ''] || 'cloud';
export const conditionName = (c?: string) => tOr('wx.c.' + (c || ''), c || '—');
const round = (n: unknown) => (typeof n === 'number' ? String(Math.round(n)) : '—');
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function windDir(bearing: unknown): string {
  if (typeof bearing === 'string' && bearing && isNaN(+bearing)) return bearing;
  const n = Number(bearing);
  return bearing == null || bearing === '' || isNaN(n) ? '' : tOr('wx.dir.' + DIRS[Math.round(n / 45) % 8], DIRS[Math.round(n / 45) % 8]);
}

export class WeatherView {
  private entity = '';
  private off: (() => void)[] = [];
  private daily: Forecast[] = [];
  private hourly: Forecast[] = [];

  constructor(private host: WeatherHost) {}

  /** Encje pogody w HA. */
  entities(): string[] { return Object.keys(this.host.states()).filter(e => e.startsWith('weather.')).sort(); }
  /** Wybrana (z ustawień) albo pierwsza. */
  pick(chosen: string | null): string { const all = this.entities(); return chosen && all.includes(chosen) ? chosen : all[0] || ''; }

  /** Włącza prognozę dla encji (bez zmian, gdy już leci); pusta = wyłącz. */
  watch(entity: string): void {
    if (entity === this.entity) return;
    this.stop();
    this.entity = entity;
    if (!entity) return;
    for (const kind of ['daily', 'hourly'] as const) {
      this.host.subscribe<{ forecast: Forecast[] | null }>({ type: 'weather/subscribe_forecast', forecast_type: kind, entity_id: entity }, ev => {
        if (this.entity !== entity) return;
        this[kind] = ev.forecast || [];
        this.host.redraw();
      }).then(off => { if (this.entity === entity) this.off.push(off); else off(); })
        .catch(() => { /* encja bez prognozy tego rodzaju — sekcja się nie pokaże */ });
    }
  }
  stop(): void {
    this.off.forEach(f => f());
    this.off = [];
    this.entity = '';
    this.daily = [];
    this.hourly = [];
  }

  render(onPick: (entity: string) => void): TemplateResult {
    const states = this.host.states(), st: HassEntity | undefined = states[this.entity];
    if (!st) return html`<main id="weather"><div class="weather-inner"><div class="wx-updated">${t('wx.none')}</div></div></main>`;
    const a = st.attributes, all = this.entities();
    const sun = states['sun.sun']?.attributes;
    const time = (iso: unknown) => (typeof iso === 'string' ? new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : '');
    const unit = (u: unknown, d: string) => (typeof u === 'string' && u ? u : d);
    const now = Date.now();
    const hours = this.hourly.filter(h => new Date(h.datetime).getTime() > now - 3600_000).slice(0, 24);
    const days = this.daily.slice(0, 7);
    const lows = days.map(d => d.templow ?? d.temperature ?? 0), highs = days.map(d => d.temperature ?? 0);
    const min = Math.min(...lows), span = (Math.max(...highs) - min) || 1;
    const dir = windDir(a.wind_bearing);
    return html`<main id="weather"><div class="weather-inner">
      <section class="wx-hero" id="wx-hero">
        <div class="wx-hero-top">
          <div class="wx-hero-icon">${wx(conditionIcon(st.state))}</div>
          <div>
            <div class="wx-temp">${round(a.temperature)}°</div>
            <div class="wx-desc">${conditionName(st.state)}${typeof a.apparent_temperature === 'number' ? ` · ${t('wx.feels', { n: round(a.apparent_temperature) })}` : ''}</div>
            <div class="wx-place">${all.length > 1 ? html`<select class="ch-wx-pick" aria-label=${t('wx.source')}
              @change=${(e: Event) => onPick((e.target as HTMLSelectElement).value)}>${all.map(e => html`
                <option value=${e} ?selected=${e === this.entity}>${states[e].attributes.friendly_name || e}</option>`)}</select>` : a.friendly_name || this.entity}</div>
          </div>
        </div>
        <div class="wx-hero-meta">
          ${typeof a.humidity === 'number' ? html`<span class="wx-chip">${icon(ICONS.humidity)}<span class="k">${t('wx.humidity')}</span> ${round(a.humidity)}%</span>` : nothing}
          ${typeof a.wind_speed === 'number' ? html`<span class="wx-chip">${wx('wind')}<span class="k">${t('wx.wind')}</span> ${round(a.wind_speed)} ${unit(a.wind_speed_unit, 'km/h')}${dir ? ' ' + dir : ''}</span>` : nothing}
          ${typeof a.pressure === 'number' ? html`<span class="wx-chip">${icon(ICONS.pressure)}<span class="k">${t('wx.pressure')}</span> ${round(a.pressure)} ${unit(a.pressure_unit, 'hPa')}</span>` : nothing}
        </div>
        ${sun ? html`<div class="wx-hero-meta wx-sun-row">
          <span class="wx-chip">${wx('sunrise')}<span class="k">${t('wx.sunrise')}</span> ${time(sun.next_rising)}</span>
          <span class="wx-chip">${wx('sunset')}<span class="k">${t('wx.sunset')}</span> ${time(sun.next_setting)}</span></div>` : nothing}
      </section>
      ${hours.length ? html`<section class="wx-section"><h3>${t('wx.hourly')}</h3><div class="wx-hours" id="wx-hours">
        ${hours.map((h, i) => html`<div class="wx-hour ${i === 0 ? 'now' : ''}">
          <span class="h">${i === 0 ? t('wx.now') : time(h.datetime)}</span>
          <span class="ic">${wx(conditionIcon(h.condition))}</span>
          <span class="t">${round(h.temperature)}°</span>
          <span class="p">${(h.precipitation ?? 0) >= 0.1 ? h.precipitation!.toFixed(1) : ''}</span></div>`)}</div></section>` : nothing}
      ${days.length ? html`<section class="wx-section"><h3>${t('wx.daily')}</h3><div class="wx-week" id="wx-week">
        ${days.map((d, i) => {
          const dt = new Date(d.datetime), today = dt.toDateString() === new Date().toDateString();
          const name = today ? t('wx.today') : dt.toLocaleDateString(locale, { weekday: 'short' }).replace(/^./, c => c.toUpperCase());
          return html`<div class="wx-day">
            <span class="d">${name}</span>
            <span class="ic">${wx(conditionIcon(d.condition))}</span>
            <span class="wind">${typeof d.wind_speed === 'number' ? html`${wx('wind')}${round(d.wind_speed)}` : nothing}</span>
            ${(d.precipitation ?? 0) >= 0.1 ? html`<span class="rain">${d.precipitation!.toFixed(1)}</span>` : html`<span class="rain dry">—</span>`}
            <span class="wx-temp-row">
              <span class="lo">${round(lows[i])}°</span>
              <span class="wx-bar"><span style="left:${((lows[i] - min) / span) * 100}%;width:${Math.max(8, ((highs[i] - lows[i]) / span) * 100)}%"></span></span>
              <span class="hi">${round(highs[i])}°</span>
            </span></div>`;
        })}</div></section>` : nothing}
      <div class="wx-updated" id="wx-updated">${hours.length || days.length ? t('wx.from', { name: a.attribution || 'Home Assistant' }) : t('wx.noForecast')}</div>
    </div></main>`;
  }
}
