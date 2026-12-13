// Drobne, czyste pomocniki do stanów encji HA.
import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

export const TILE_DOMAINS = ['light', 'switch', 'input_boolean', 'fan'];            // automatycznie jako kafelki
export const TOGGLE_DOMAINS = [...TILE_DOMAINS, 'cover', 'media_player', 'automation', 'siren', 'humidifier', 'valve'];
export const POWER_DOMAINS = TILE_DOMAINS;                                          // ⏻ pokoju — bez rolet i mediów
export const CARD_DOMAINS = ['light', 'switch', 'input_boolean'];
export const ACTION_SVC: Record<string, [string, string]> = {
  scene: ['scene', 'turn_on'], script: ['script', 'turn_on'], button: ['button', 'press'], input_button: ['input_button', 'press'],
};
export const SENSOR_CLASSES: Record<string, { icon: string; dec: number }> = {
  temperature: { icon: 'thermometer', dec: 1 },
  humidity: { icon: 'humidity', dec: 0 },
  pressure: { icon: 'pressure', dec: 0 },
  atmospheric_pressure: { icon: 'pressure', dec: 0 },
  illuminance: { icon: 'lux', dec: 0 },
  power: { icon: 'bolt', dec: 0 },
};
/** Encje z własnym, bogatszym widżetem w siatce (etap 6). */
export const RICH_TYPE: Record<string, 'climate' | 'cover' | 'media' | 'camera'> = {
  climate: 'climate', cover: 'cover', media_player: 'media', camera: 'camera',
};
export const PRESENCE_CLASSES = ['motion', 'occupancy', 'presence'];
const COLOR_MODES = ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'];
const ON_STATES = ['on', 'open', 'opening', 'playing', 'unlocked'];

export const domainOf = (eid: string) => eid.split('.')[0];
export const isOn = (st?: HassEntity) => !!st && ON_STATES.includes(st.state);
export const isUnavailable = (st?: HassEntity) => !st || st.state === 'unavailable' || st.state === 'unknown';

export function lightCaps(eid: string, st?: HassEntity) {
  if (!st || !eid.startsWith('light.')) return { brightness: false, color: false };
  const modes: string[] = st.attributes.supported_color_modes || [];
  return { brightness: modes.some(m => m !== 'onoff'), color: modes.some(m => COLOR_MODES.includes(m)) };
}

/** Grupa świateł podaje członków w atrybucie entity_id; zwykłe światło = ono samo. */
export function lightMembers(eid: string, states: HassEntities): string[] {
  const m = states[eid]?.attributes.entity_id;
  return Array.isArray(m) && m.length ? m : [eid];
}

/** Siła poświaty 0–1: zgaszone 0, bez regulacji jasności 1, inaczej 0.35 + 0.65 × jasność. */
export function glowIntensity(eid: string, st?: HassEntity): number {
  if (!st || st.state !== 'on') return 0;
  const b = st.attributes.brightness;
  if (typeof b !== 'number' || !lightCaps(eid, st).brightness) return 1;
  return 0.35 + 0.65 * Math.max(0, Math.min(1, b / 255));
}

/** Czy encja ma daną funkcję (bit z supported_features). */
export const supports = (st: HassEntity | undefined, bit: number) => !!st && (Number(st.attributes.supported_features) & bit) !== 0;
export const COVER = { OPEN: 1, CLOSE: 2, SET_POSITION: 4, STOP: 8 };
export const MEDIA = { PAUSE: 1, VOLUME_SET: 4, VOLUME_MUTE: 8, PREVIOUS: 16, NEXT: 32, TURN_ON: 128, TURN_OFF: 256, VOLUME_STEP: 1024, SELECT_SOURCE: 2048, STOP: 4096, PLAY: 16384 };
export const CLIMATE = { TARGET: 1, RANGE: 2, FAN: 8, PRESET: 16 };
