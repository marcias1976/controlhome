// Budowa dashboardu z danych Home Assistanta: pokoje = obszary HA, kafelki = światła
// i przełączniki, kapsułki = czujniki, chipy = sceny. Ustawienia ControlHome 1 (układ,
// kolory, widoczność, własne pokoje) są nakładane na wynik — to jest importer.
// Czysta funkcja: te same dane wejściowe → ten sam dashboard.
import { themeOf } from './theme';
import type { HassEntities } from 'home-assistant-js-websocket';
import {
  ACTION_SVC, CARD_DOMAINS, PRESENCE_CLASSES, RICH_TYPE, SENSOR_CLASSES, TILE_DOMAINS, TOGGLE_DOMAINS,
  domainOf, lightCaps, lightMembers,
} from '../ha/entity';
import type { LegacyLayout, LegacySettings, Pos } from './legacy';
import { SCHEMA_VERSION, type CardIcon, type Dashboard, type RoomInfo, type View, type Widget } from './types';

export interface Area { area_id: string; name: string; icon?: string | null }
export interface RegEntry {
  entity_id: string; area_id?: string | null; device_id?: string | null;
  hidden_by?: string | null; disabled_by?: string | null; entity_category?: string | null; platform?: string;
}
export interface HaSnapshot {
  areas: Area[];
  devArea: Record<string, string | null | undefined>;
  entReg: Record<string, RegEntry>;
  states: HassEntities;
}

export const NO_AREA = '_none';
const ACCENT_CYCLE = ['#C9B68C', '#C9A66B', '#D092BD', '#6EC2B6', '#6FB2EF', '#F4978E', '#A7C957', '#B8A1E3'];
const CARD_ICON_NAMES = ['bulb', 'switch', 'strip', 'lamp', 'group', 'lampgroup', 'stripgroup', 'orb', 'mushroom'];
const MAX_H = 3;
const MAX_H_RICH = 8;
/** Domyślny i najmniejszy rozmiar bogatych widżetów [kolumny, wiersze]. */
export const RICH_SIZE: Record<string, { def: [number, number]; min: [number, number] }> = {
  climate: { def: [2, 2], min: [2, 2] }, cover: { def: [2, 2], min: [2, 1] }, media: { def: [4, 2], min: [2, 2] },
  camera: { def: [4, 3], min: [2, 2] }, remote: { def: [3, 4], min: [2, 2] },
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

type Kind = 'tile' | 'rich' | 'scene' | 'sensor' | 'presence' | 'info' | null;

export function buildDashboard(ha: HaSnapshot, s: LegacySettings, locale = 'pl', noAreaName = 'Bez obszaru'): Dashboard {
  const { areas, devArea, entReg, states } = ha;
  const cmp = (a: string, b: string) => a.localeCompare(b, locale);

  const areaOf = (eid: string) => {
    const r = entReg[eid];
    if (!r) return NO_AREA;
    return r.area_id || (r.device_id && devArea[r.device_id]) || NO_AREA;
  };
  // Ręczne przypisanie (+) ma pierwszeństwo przed obszarem z HA
  const roomOf = (eid: string) => s.extra[eid] || areaOf(eid);

  const kindOf = (eid: string): Kind => {
    const st = states[eid];
    if (!st) return null;
    const extra = !!s.extra[eid];
    const r = entReg[eid];
    if (!extra && r && (r.hidden_by || r.disabled_by || r.entity_category)) return null;
    const domain = domainOf(eid);
    if (RICH_TYPE[domain] && !s.plain[eid] && (extra || s.autoRich)) return 'rich';
    if (TOGGLE_DOMAINS.includes(domain)) return TILE_DOMAINS.includes(domain) || extra ? 'tile' : null;
    if (ACTION_SVC[domain]) return domain === 'scene' || extra ? 'scene' : null;
    const dc: string = st.attributes.device_class || '';
    if (domain === 'sensor' && SENSOR_CLASSES[dc]) return 'sensor';
    if (domain === 'binary_sensor' && PRESENCE_CLASSES.includes(dc)) return 'presence';
    return extra ? 'info' : null;
  };
  // Dodane ręcznie i encje z obszarem — widoczne; bez obszaru — ukryte; settings.vis nadpisuje.
  const isVisible = (eid: string) => {
    const v = s.vis[eid];
    if (typeof v === 'boolean') return v;
    return !!s.extra[eid] || areaOf(eid) !== NO_AREA;
  };
  const displayName = (eid: string, areaName?: string) => {
    let n: string = states[eid]?.attributes.friendly_name || eid;
    if (areaName && n.toLocaleLowerCase(locale).startsWith(areaName.toLocaleLowerCase(locale) + ' ')) {
      n = n.slice(areaName.length + 1);
      n = n.charAt(0).toUpperCase() + n.slice(1);
    }
    return n;
  };

  // Pokoje: obszary HA + własne, w zapisanej kolejności; nowe alfabetycznie; „Bez obszaru” na końcu
  const ord = s.roomOrder;
  const rank = (id: string) => { const i = ord.indexOf(id); return i < 0 ? 1e6 : i; };
  const defs = [
    ...[...areas.map(a => ({ ...a, custom: false })), ...s.customRooms.map(c => ({ area_id: c.id, name: c.name, icon: c.icon, custom: true }))]
      .sort((a, b) => rank(a.area_id) - rank(b.area_id) || cmp(a.name, b.name)),
    { area_id: NO_AREA, name: noAreaName, icon: 'mdi:help-circle-outline', custom: false },
  ];

  const speakers: Record<string, string[]> = {};
  for (const eid of Object.keys(states)) {
    if (!eid.startsWith('media_player.')) continue;
    const r = entReg[eid];
    if (r && (r.hidden_by || r.disabled_by)) continue;
    (speakers[roomOf(eid)] ??= []).push(eid);
  }
  const padsIn = (room: string) => s.pads.filter(p => p.room === room);
  const byRoom: Record<string, { tiles: string[]; sensors: string[]; scenes: string[] }> = {};
  for (const eid of Object.keys(states)) {
    const kd = kindOf(eid);
    if (!kd || !isVisible(eid)) continue;
    const g = (byRoom[roomOf(eid)] ??= { tiles: [], sensors: [], scenes: [] });
    g[kd === 'tile' || kd === 'rich' ? 'tiles' : kd === 'scene' ? 'scenes' : 'sensors'].push(eid);
  }

  const card = s.tileStyle === 'card';
  const layouts = card ? s.layoutCard : s.layout;
  const domOrder: Record<string, number> = { light: 0, switch: 1, fan: 2, input_boolean: 3 };

  const views: View[] = [];
  const rooms: RoomInfo[] = [];
  for (const def of defs) {
    const g = byRoom[def.area_id];
    // Własna nazwa pokoju-obszaru żyje tylko w aplikacji; nazwy encji skracamy po obu nazwach.
    const a = { ...def, name: (!def.custom && s.roomNames[def.area_id]) || def.name };
    const count = (g ? g.tiles.length + g.sensors.length + g.scenes.length : 0) + padsIn(a.area_id).length;
    // Pusty obszar HA jest domyślnie ukryty (żeby nie zaśmiecać nagłówka); „Pokaż” na liście pokoi zapisuje false i wtedy widać go mimo to.
    const hidden = s.roomHidden[a.area_id] === true || (!count && !a.custom && s.roomHidden[a.area_id] !== false);
    if (a.area_id !== NO_AREA || g) {
      rooms.push({
        id: a.area_id, name: a.name, icon: s.roomIcons[a.area_id] || a.icon || undefined, custom: a.custom, hidden,
        ...(a.name !== def.name ? { haName: def.name } : {}),
        count,
      });
    }
    if (hidden) continue;      // własny pokój widać zawsze, także pusty
    const { tiles = [], sensors = [], scenes = [] } = g || {};
    const lay: LegacyLayout = layouts[a.area_id] || {};
    const saved = lay.order || [];
    const posIn = (eid: string) => { const i = saved.indexOf(eid); return i < 0 ? 1e6 : i; };
    tiles.sort((x, y) => posIn(x) - posIn(y)
      || ((domOrder[domainOf(x)] ?? 9) - (domOrder[domainOf(y)] ?? 9))
      || cmp(displayName(x, def.name), displayName(y, def.name)));
    const classRank = (eid: string) => {
      if (kindOf(eid) === 'presence') return 50;
      const i = Object.keys(SENSOR_CLASSES).indexOf(states[eid].attributes.device_class || '');
      return i < 0 ? 99 : i;
    };
    sensors.sort((x, y) => classRank(x) - classRank(y));
    scenes.sort((x, y) => cmp(displayName(x, def.name), displayName(y, def.name)));

    const widgets: Widget[] = [];
    const pos = (id: string) => {
      const p: Widget['pos'] = {};
      if (isPos(lay.q8?.[id])) p.wide = lay.q8![id];
      if (isPos(lay.q4?.[id])) p.narrow = lay.q4![id];
      return p;
    };
    for (const eid of sensors) {
      widgets.push({ id: eid, type: 'sensor', entity: eid, label: displayName(eid), w: 1, h: 1, pos: {},
        options: { kind: kindOf(eid) as 'sensor' | 'presence' | 'info', timedBadge: !!s.badges[eid] } });
    }
    for (const sc of s.scenes[a.area_id] || []) {
      widgets.push({ id: 'scene:' + sc.id, type: 'scene', label: sc.name, w: 1, h: 1, pos: {},
        options: { custom: true, active: s.sceneState[a.area_id]?.active === sc.id, empty: !sc.snap || !Object.keys(sc.snap).length } });
    }
    for (const eid of scenes) {
      widgets.push({ id: eid, type: 'scene', entity: eid, label: displayName(eid, def.name), w: 1, h: 1, pos: {} });
    }
    for (const eid of tiles) {
      const rich = kindOf(eid) === 'rich' ? RICH_TYPE[domainOf(eid)] : null;
      if (rich) {
        const { def: d, min } = RICH_SIZE[rich], sz = lay.size?.[eid];
        const [w, h] = Array.isArray(sz) ? [clamp(sz[0] | 0, min[0], 8), clamp(sz[1] | 0, min[1], MAX_H_RICH)] : d;
        widgets.push({ id: eid, type: rich, entity: eid, label: displayName(eid, def.name), w, h, pos: pos(eid),
          ...(TOGGLE_DOMAINS.includes(domainOf(eid)) ? { options: { plainable: true } } : {}) });
        continue;
      }
      const isCard = card && CARD_DOMAINS.includes(domainOf(eid));
      const sz = lay.size?.[eid];
      let w: number, h: number;
      if (isCard) {         // karta: min. 2×2 (niżej nie zmieści grafiki), domyślnie 2×3
        [w, h] = Array.isArray(sz) ? [clamp(sz[0] | 0, 2, 8), clamp(sz[1] | 0, 2, MAX_H)] : [2, 3];
      } else {
        [w, h] = Array.isArray(sz) ? [clamp(sz[0] | 0, 1, 8), clamp(sz[1] | 0, 1, MAX_H)]
          : [lightCaps(eid, states[eid]).brightness ? 4 : 2, 1];
      }
      const widget: Widget = { id: eid, type: isCard ? 'light-card' : 'tile', entity: eid, label: displayName(eid, def.name), w, h, pos: pos(eid) };
      if (RICH_TYPE[domainOf(eid)]) widget.options = { plainable: true };
      if (isCard) {
        const chosen = s.cardIcon[eid];
        widget.options = { icon: CARD_ICON_NAMES.includes(chosen) ? chosen as CardIcon : defaultCardIcon(eid, states) };
      }
      widgets.push(widget);
    }
    for (const pad of padsIn(a.area_id)) {
      const id = 'pad:' + pad.id, sz = lay.size?.[id], { min } = RICH_SIZE.remote;
      const rows = Math.ceil((pad.items.length || 1) / pad.cols);
      const [w, h] = Array.isArray(sz) ? [clamp(sz[0] | 0, min[0], 8), clamp(sz[1] | 0, min[1], MAX_H_RICH)] : [Math.min(4, Math.max(2, pad.cols)), clamp(rows + 1, 2, MAX_H_RICH)];
      widgets.push({ id, type: 'remote', label: pad.name, entity: pad.entity, w, h, pos: pos(id), options: { pad } });
    }
    for (const sp of lay.seps || []) {
      const id = 'sep:' + sp.id, sz = lay.size?.[id];
      widgets.push({ id, type: 'separator', label: sp.label || undefined, w: Array.isArray(sz) ? clamp(sz[0] | 0, 1, 8) : 8, h: 1, pos: pos(id) });
    }

    views.push({
      id: a.area_id, name: a.name, icon: s.roomIcons[a.area_id] || a.icon || undefined,
      accent: s.accents[a.area_id] || hashAccent(a.area_id),
      transparency: clamp(Number(s.transp[a.area_id]) || 0, 0, 80),
      areaId: a.custom ? undefined : a.area_id,
      speakers: (speakers[a.area_id] || []).sort((x, y) => cmp(displayName(x, def.name), displayName(y, def.name))),
      widgets,
    });
  }

  return {
    version: SCHEMA_VERSION, views, rooms,
    theme: {
      wallpaper: { blur: clamp(Number(s.bg.blur) || 0, 0, 80), dim: clamp(Number(s.bg.dim) || 0, 0, 0.8) },
      glow: s.glow, tileStyle: s.tileStyle, tokens: themeOf(s),
    },
  };
}

/** Grafika karty, gdy użytkownik nie wybrał innej: przełącznik → włącznik, grupa świateł → grupa. */
export function defaultCardIcon(eid: string, states: HassEntities): CardIcon {
  return !eid.startsWith('light.') ? 'switch' : lightMembers(eid, states)[0] !== eid ? 'group' : 'bulb';
}
export const CARD_ICON_LIST = CARD_ICON_NAMES as CardIcon[];

const isPos = (p: unknown): p is Pos => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number');

/** Domyślny kolor z identyfikatora pokoju (nie z kolejności) — dodanie pokoju nie przestawia kolorów. */
export function hashAccent(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ACCENT_CYCLE[h % ACCENT_CYCLE.length];
}
