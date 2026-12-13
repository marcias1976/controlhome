// Encje towarzyszące światłu na tym samym urządzeniu: suwaki (number.*) i czujniki.
// Konwencja: `number.*max_power*` to moc taśmy LED (sterowniki ESPHome/WLED-podobne) —
// trafia do okna „Jasność i moc”; pozostałe liczby urządzenia do „Ustawień” w szczegółach.
import type { HassEntities } from 'home-assistant-js-websocket';
import type { RegEntry } from '../model/generate';
import { lightMembers } from './entity';

export interface Companion { eid: string; label: string }
type Reg = Record<string, RegEntry>;
const POWER_RE = /max_power(_\d+)?$/;

const numbersOf = (dev: string, reg: Reg, states: HassEntities) =>
  Object.keys(reg).filter(e => e.startsWith('number.') && reg[e].device_id === dev && states[e]);

/** Urządzenie z kilkoma taśmami (max_power_1/2/3): dobór po numerze na końcu encji światła. */
function maxPowerOf(light: string, reg: Reg, states: HassEntities): string[] {
  const dev = reg[light]?.device_id;
  if (!dev) return [];
  const all = numbersOf(dev, reg, states).filter(e => POWER_RE.test(e));
  if (all.length <= 1) return all;
  const m = light.match(/_(\d+)$/);
  const hit = m && all.find(e => e.endsWith('max_power_' + m[1]));
  return hit ? [hit] : all;
}

/** Suwaki mocy; grupa świateł → osobny suwak na każdą taśmę. `name(eid)` daje podpis taśmy. */
export function powerEntities(eid: string, reg: Reg, states: HassEntities): { eid: string; member: string | null }[] {
  const members = lightMembers(eid, states), group = members.length > 1 || members[0] !== eid;
  const out: { eid: string; member: string | null }[] = [];
  for (const m of members) for (const n of maxPowerOf(m, reg, states)) {
    if (!out.some(o => o.eid === n)) out.push({ eid: n, member: group ? m : null });
  }
  return out;
}

/** Pozostałe liczby urządzenia (np. prędkość efektu) — tylko dla pojedynczego światła. */
export function settingEntities(eid: string, reg: Reg, states: HassEntities): string[] {
  const dev = reg[eid]?.device_id;
  if (!dev || lightMembers(eid, states)[0] !== eid) return [];
  return numbersOf(dev, reg, states).filter(e => !POWER_RE.test(e));
}

/** Czujniki urządzeń światła (temperatura, moc…; bez siły sygnału). `member` ustawione, gdy urządzeń jest kilka. */
export function sensorEntities(eid: string, reg: Reg, states: HassEntities): { eid: string; member: string | null }[] {
  const out: { eid: string; member: string | null }[] = [], seen = new Set<string>();
  const members = lightMembers(eid, states);
  const multi = new Set(members.map(m => reg[m]?.device_id).filter(Boolean)).size > 1;
  for (const m of members) {
    const dev = reg[m]?.device_id;
    if (!dev || seen.has(dev)) continue;
    seen.add(dev);
    for (const e of Object.keys(reg)) {
      // siła sygnału Wi-Fi to diagnostyka — w szczegółach lampy tylko zaśmieca
      if (e.startsWith('sensor.') && reg[e].device_id === dev && states[e] && states[e].attributes.device_class !== 'signal_strength' && !/(_rssi|_wifi_signal|_signal_strength|_linkquality)$/.test(e)) out.push({ eid: e, member: multi ? m : null });
    }
  }
  return out;
}
