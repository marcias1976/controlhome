// Timer „wyłącz za”. Odlicza Home Assistant (przeglądarkę można zamknąć), a koniec odliczania leży
// w konfiguracji, więc widać go na każdym urządzeniu. Dwa możliwe zaplecza:
//   • integracja ControlHome: usługi controlhome.off_timer / controlhome.cancel_off_timer,
//   • skrypt z ControlHome 1: script.controlhome_off_timer + zdarzenie controlhome_timer_cancel.
// Bez żadnego z nich timerów nie ma (okno szczegółów mówi, czego brakuje).
import type { HassEntities } from 'home-assistant-js-websocket';
import { t } from '../i18n';
import type { Settings } from '../model/legacy';
import { esc } from './modals';
import { mmss } from './widgets';

export const OFF_TIMER_MIN = [5, 10, 15, 30];
const SCRIPT = 'script.controlhome_off_timer';
export const roomKey = (roomId: string) => 'room:' + roomId;

export interface TimerHost {
  states(): HassEntities;
  settings(): Settings;
  call(domain: string, service: string, data: object, target?: { entity_id: string | string[] }): void;
  fireEvent(type: string, data: object): void;
  edit(fn: (s: Settings) => void): void;
  /** Encje, które gasi timer pokoju. */
  powerIds(roomId: string): string[];
}

export class Timers {
  private backend: 'integration' | 'script' | null = null;
  constructor(private host: TimerHost) {}

  /** Wołane po połączeniu: sprawdza, czym HA może odliczać. */
  detect(services: Record<string, Record<string, unknown>>): void {
    this.backend = services.controlhome?.off_timer ? 'integration' : this.host.states()[SCRIPT] ? 'script' : null;
  }
  available(): boolean { return this.backend !== null; }
  left(key: string): number { return Math.max(0, (this.host.settings().offTimers[key] || 0) - Date.now()); }
  anyActive(): boolean { return Object.keys(this.host.settings().offTimers).length > 0; }

  start(key: string, ents: string[], minutes: number): void {
    if (!this.backend || !ents.length || !(minutes >= 1 && minutes <= 1440)) return;
    this.stopInHa(key);                      // nowy czas zastępuje poprzedni
    if (this.backend === 'integration') this.host.call('controlhome', 'off_timer', { key, entity_id: ents, minutes });
    else this.host.call('script', 'turn_on', { variables: { entity_id: ents, minutes, key } }, { entity_id: SCRIPT });
    this.host.edit(s => { s.offTimers[key] = Date.now() + minutes * 60_000; });
  }
  cancel(key: string): void {
    this.stopInHa(key);
    if (this.host.settings().offTimers[key]) this.host.edit(s => { delete s.offTimers[key]; });
  }
  private stopInHa(key: string): void {
    if (this.backend === 'integration') this.host.call('controlhome', 'cancel_off_timer', { key });
    else if (this.backend === 'script') this.host.fireEvent('controlhome_timer_cancel', { key });
  }
  /** Sprzątanie: czas minął albo ktoś zgasił ręcznie (wtedy odliczanie w HA też się kończy). */
  prune(): void {
    const timers = this.host.settings().offTimers, states = this.host.states(), drop: string[] = [];
    for (const [key, end] of Object.entries(timers)) {
      const ents = key.startsWith('room:') ? this.host.powerIds(key.slice(5)) : [key];
      const allOff = ents.length > 0 && ents.every(e => states[e] && states[e].state === 'off');
      if (Date.now() > end + 5000) drop.push(key);
      else if (allOff) { this.stopInHa(key); drop.push(key); }
    }
    if (drop.length) this.host.edit(s => { for (const k of drop) delete s.offTimers[k]; });
  }
}

/** Wnętrze sekcji timera: gotowe czasy, własny czas, „Anuluj” i odliczanie. */
export const timerHtml = (hint = '') => `<div class="cc-chips">
  ${OFF_TIMER_MIN.map(m => `<span class="cc-chip" data-min="${m}">${esc(t('tmr.min', { n: m }))}</span>`).join('')}
  <span class="cc-tin-wrap"><input class="cc-tin" type="number" inputmode="numeric" min="1" max="1440" placeholder="…" aria-label="${esc(t('tmr.custom'))}"><span class="cc-chip" data-go>${esc(t('tmr.set'))}</span></span>
  <span class="cc-chip cc-chip-x" data-cancel hidden>${esc(t('common.cancel'))}</span></div>
  <div class="cc-timer-left"></div>${hint ? `<p class="mh-hint">${esc(hint)}</p>` : ''}`;

/** `target()` mówi, co gasimy teraz (okno jest wspólne dla wielu encji / pokoi); null = nic. */
export function bindTimer(sec: HTMLElement, timers: Timers, target: () => { key: string; ents: string[]; canStart: boolean } | null, after: () => void): void {
  const start = (min: number) => {
    const tg = target();
    if (!tg || !tg.canStart) return;
    timers.start(tg.key, tg.ents, min);
    after();
  };
  sec.querySelectorAll<HTMLElement>('[data-min]').forEach(ch => ch.addEventListener('click', () => start(+ch.dataset.min!)));
  const inp = sec.querySelector<HTMLInputElement>('.cc-tin')!;
  const go = () => {
    const v = Math.round(parseFloat(inp.value));
    if (!(v >= 1 && v <= 1440) || inp.disabled) return;
    start(v);
    inp.value = '';
    inp.blur();
  };
  sec.querySelector('[data-go]')!.addEventListener('click', go);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  sec.querySelector('[data-cancel]')!.addEventListener('click', () => { const tg = target(); if (tg) { timers.cancel(tg.key); after(); } });
}
export function syncTimer(sec: HTMLElement | null, timers: Timers, key: string, canStart: boolean, idleText: string): void {
  if (!sec) return;
  const left = timers.left(key);
  sec.querySelector('.cc-timer-left')!.textContent = left > 0 ? t('tmr.left', { time: mmss(left) }) : canStart ? '' : idleText;
  sec.querySelectorAll('[data-min], [data-go]').forEach(ch => ch.classList.toggle('dis', !canStart));
  sec.querySelector<HTMLInputElement>('.cc-tin')!.disabled = !canStart;
  sec.querySelector<HTMLElement>('[data-cancel]')!.hidden = !(left > 0);
}
