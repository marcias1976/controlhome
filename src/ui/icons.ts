// Ikony interfejsu (ścieżki SVG 24×24) i biblioteka Material Design Icons dla ikon z HA.
import { html, type TemplateResult } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';

export const ICONS: Record<string, string> = {
  thermometer: '<path d="M15 13V5a3 3 0 0 0-6 0v8a5 5 0 1 0 6 0zm-3-9c.55 0 1 .45 1 1v7.81a3 3 0 1 1-2 0V5c0-.55.45-1 1-1z"/>',
  humidity: '<path d="M12 2C8 8 5 11.3 5 14.5a7 7 0 0 0 14 0C19 11.3 16 8 12 2zm0 17a4.5 4.5 0 0 1-4.5-4.5c0-2 2-4.7 4.5-8 2.5 3.3 4.5 6 4.5 8A4.5 4.5 0 0 1 12 19z"/>',
  pressure: '<path d="M12 4a8 8 0 0 0-8 8h2a6 6 0 0 1 12 0h2a8 8 0 0 0-8-8zm0 5a3 3 0 0 0-3 3c0 1.3.8 2.4 2 2.8V20h2v-5.2c1.2-.4 2-1.5 2-2.8a3 3 0 0 0-3-3z"/>',
  motion: '<path d="M13.5 5.5a2 2 0 1 1 4 0 2 2 0 0 1-4 0zM12 14.5L9 23H7l2.5-7L7 13v-3l3.5-1.5a3.5 3.5 0 0 1 3 .5l1.5 1L17 12v3l-2 5h-2l1.5-4-2.5-1.5z"/>',
  lux: '<path d="M12 5V1l3 3-3 3zm0 14v4l-3-3 3-1zm-7-7H1l3-3 1 3zm18 0h4l-3 3-1-3zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10z"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
  lightbulb: '<path d="M12 2a7 7 0 0 0-4 12.7V17a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-2.3A7 7 0 0 0 12 2zm-2 19a2 2 0 0 0 4 0h-4z"/>',
  power: '<path d="M13 3h-2v10h2V3zm4.83 2.17l-1.42 1.42A6.92 6.92 0 0 1 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.26 1.07-4.27 2.74-5.55L6.34 5.04C4.31 6.69 3 9.19 3 12c0 4.97 4.03 9 9 9s9-4.03 9-9c0-2.73-1.21-5.18-3.17-6.83z"/>',
  palette: '<path d="M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.51-.2-.97-.51-1.32a1.83 1.83 0 0 1-.49-1.24c0-1.06.84-1.9 1.9-1.9H17a5 5 0 0 0 5-5c0-4.96-4.49-8.54-10-8.54zM6.5 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/>',
  moon: '<path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.4 5.4 0 0 1-7.54-7.54A9.04 9.04 0 0 0 12 3z"/>',
  sun: '<path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1v3M12 20v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M1 12h3M20 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>',
  reset: '<path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/>',
  bell: '<path d="M12 22a2.4 2.4 0 0 0 2.4-2.4H9.6A2.4 2.4 0 0 0 12 22zm7-5.3V11a7 7 0 0 0-5.3-6.8V3.3a1.7 1.7 0 0 0-3.4 0v0.9A7 7 0 0 0 5 11v5.7L3.4 18.3v0.9h17.2v-0.9L19 16.7z"/>',
  speaker: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.23v2.06A7 7 0 0 1 19 12a7 7 0 0 1-5 6.71v2.06A9 9 0 0 0 21 12a9 9 0 0 0-7-8.77z"/>',
  brightness: '<path d="M12,18V6A6,6 0 0,1 18,12A6,6 0 0,1 12,18M20,15.31L23.31,12L20,8.69V4H15.31L12,0.69L8.69,4H4V8.69L0.69,12L4,15.31V20H8.69L12,23.31L15.31,20H20V15.31Z"/>',
  timer: '<path d="M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42A8.96 8.96 0 0 0 12 4a9 9 0 1 0 9 9c0-2.12-.74-4.07-1.97-5.61zM12 20a7 7 0 1 1 0-14 7 7 0 0 1 0 14z"/>',
  drop: '<path d="M17.66,8L12,2.35L6.34,8C4.78,9.56 4,11.64 4,13.64C4,15.64 4.78,17.75 6.34,19.31C7.9,20.87 9.95,21.66 12,21.66C14.05,21.66 16.1,20.87 17.66,19.31C19.22,17.75 20,15.64 20,13.64C20,11.64 19.22,9.56 17.66,8M6,14C6,12 6.62,10.73 7.76,9.6L12,5.27L16.24,9.65C17.38,10.77 18,12 18,14H6Z"/>',
  dashboard: '<path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z"/>',
  menu: '<path d="M3 6h18v2H3V6zm0 5h18v2H3v-2zm0 5h18v2H3v-2z"/>',
  weather: '<path d="M6.5 19A4.5 4.5 0 0 1 6 10.06 6 6 0 0 1 17.7 9.2 4.4 4.4 0 0 1 17.5 19h-11z"/><circle cx="8" cy="6.6" r="2.4"/>',
  edit: '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>',
  check: '<path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>',
  chevron: '<path d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z"/>',
  up: '<path d="M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z"/>',
  stop: '<path d="M7 7h10v10H7z"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>',
  next: '<path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/>',
  prev: '<path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/>',
  plus: '<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z"/>',
  minus: '<path d="M5 11h14v2H5z"/>',
  volDown: '<path d="M18.5 12A4.5 4.5 0 0 0 16 7.97v8.05A4.5 4.5 0 0 0 18.5 12zM5 9v6h4l5 5V4L9 9H5z"/>',
  volUp: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z"/>',
  camera: '<path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z"/>',
  swap: '<path d="M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z"/>',
};

/** Domyślne ikony MDI dla kapsułek „info” (encje dowolnego typu dodane ręcznie). */
export const DOMAIN_ICON: Record<string, string> = {
  sensor: 'eye', binary_sensor: 'checkbox-blank-circle-outline', climate: 'thermostat', lock: 'lock',
  person: 'account', device_tracker: 'account', weather: 'weather-partly-cloudy', cover: 'window-shutter', number: 'ray-vertex',
  input_number: 'ray-vertex', select: 'format-list-bulleted', input_select: 'format-list-bulleted', sun: 'white-balance-sunny',
  water_heater: 'water-boiler', vacuum: 'robot-vacuum', camera: 'cctv', alarm_control_panel: 'shield-home', update: 'package-up',
  counter: 'counter', timer: 'timer-outline', event: 'bell-ring-outline', input_text: 'form-textbox', text: 'form-textbox', calendar: 'calendar',
};

export const icon = (inner: string, cls = ''): TemplateResult =>
  html`<svg viewBox="0 0 24 24" class=${cls || ''}>${unsafeSVG(inner)}</svg>`;

let mdi: Map<string, string> | null = null;
/** Cała biblioteka: [nazwa, ścieżka, słowa kluczowe] — do wyszukiwarki ikon. */
export let mdiList: [string, string, string?][] = [];
/** Ładuje bibliotekę MDI (raz). Bez niej ikony pokoi są puste, ale aplikacja działa. */
export const mdiReady: Promise<void> = fetch('mdi/icons.json')
  .then(r => r.json())
  .then((list: [string, string, string?][]) => { mdiList = list; mdi = new Map(list.map(([n, p]) => [n, p])); })
  .catch(() => { mdi = new Map(); });

export function mdiPath(name: string | undefined, fallback = 'home-outline'): string {
  const p = mdi && (mdi.get((name || '').replace(/^mdi:/, '')) || mdi.get(fallback));
  return p ? `<path d="${p}"/>` : '';
}
