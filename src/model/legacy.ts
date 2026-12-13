// Konfiguracja ControlHome 2 i jej migracja z ustawień ControlHome 1.
// Pokoje i encje przychodzą na żywo z Home Assistanta; konfiguracja trzyma tylko to, co użytkownik
// zmienił: układ, kolory, widoczność, własne pokoje, sceny, motyw. Kształt wywodzi się z v1
// (stąd nazwa pliku), ale od schematu 2 jest własnym formatem wersji 2:
//   schemat 1 = surowe ustawienia v1 (klucz `controlhome`, tylko odczyt — żyją z niego v1 i iOS),
//   schemat 2 = zapis v2 pod kluczem `controlhome2` — patrz model/store.ts,
//   schemat 3 = nowe widżety (termostat, roleta, odtwarzacz, kamera, pilot), timery, wiadomości głosowe.
// Każdy odczyt przechodzi przez migrateSettings(): stary zapis jest podnoszony do bieżącego schematu.
import { normalizeLook, normalizeTheme, type SavedLook, type ThemeTokens } from './theme';

export type Pos = [number, number];
export interface LegacyLayout {
  order?: string[];
  size?: Record<string, [number, number]>;
  q8?: Record<string, Pos>;
  q4?: Record<string, Pos>;
  seps?: { id: string; label?: string }[];
}

export interface Rgb { r: number; g: number; b: number }
/** Zapamiętany stan urządzeń pokoju: entity_id → stan (+ jasność i kolor świateł). */
export type Snapshot = Record<string, { state: 'on' | 'off'; brightness?: number; rgb?: number[] }>;
export interface Scene { id: string; name: string; snap?: Snapshot }

/** Bieżący schemat zapisu. Podbij przy zmianie niezgodnej wstecz i dopisz krok w migrateSettings(). */
export const CONFIG_SCHEMA = 3;

/**
 * Przycisk pilota. `a` = akcja:
 *   'cmd:<komenda>'  → komenda do encji pilota (remote.send_command; dla media_player — usługa odtwarzacza),
 *   'ent:<encja>'    → uruchom skrypt/scenę/przycisk albo przełącz encję,
 *   'svc:<domena.usługa>|<dane JSON>' → dowolna usługa HA (np. mqtt.publish z kodem IR),
 *   ''               → puste pole.
 * `i` = ikona MDI, `s` = styl: '' | 'nav' (akcent) | 'ok' | 'power' (czerwony).
 */
/** `v` — co widać na tym jednym przycisku (bez pola = tak, jak ustawiono dla całego pilota). */
export interface PadButton { l?: string; i?: string; a: string; s?: string; v?: PadShow }
/** `icon` — rozmiar ikon na przyciskach w px (bez pola = domyślne 26). */
export interface Pad { id: string; room: string; name: string; entity?: string; cols: number; icon?: number; show?: PadShow; bare?: boolean; items: PadButton[] }
/** Co widać na przycisku: sama ikona (domyślnie; bez ikony — tekst), sam tekst (bez tekstu — ikona) albo jedno i drugie. */
export type PadShow = 'icon' | 'text' | 'both';
export const PAD_SHOWS: PadShow[] = ['icon', 'text', 'both'];
export const PAD_ICON_SIZES = [20, 26, 40, 56, 72] as const;
export const PAD_ICON_DEFAULT = 26;
export interface TtsPrefs { engine: string | null; target: Record<string, string>; volume: Record<string, number> }

export interface LegacySettings {
  schema: typeof CONFIG_SCHEMA;
  accents: Record<string, string>;
  transp: Record<string, number>;
  transpAll: number;
  vis: Record<string, boolean>;
  bg: { blur: number; dim: number };
  scenes: Record<string, Scene[]>;
  sceneState: Record<string, { active?: string; backup?: Snapshot }>;
  /** 6 zapisanych kolorów w oknie koloru; null = domyślne. */
  colorPresets: Rgb[] | null;
  extra: Record<string, string>;
  customRooms: { id: string; name: string; icon?: string }[];
  roomIcons: Record<string, string>;
  layout: Record<string, LegacyLayout>;
  layoutCard: Record<string, LegacyLayout>;
  tileStyle: 'classic' | 'card';
  /** Pasek pokoi na komputerze: w nagłówku u góry albo jako dock z lewej strony. */
  navDock: 'top' | 'side' | 'right' | 'above' | 'below';
  /** Przezroczystość tła docka bocznego, 0–100 %. */
  dockTransp: number;
  /** Dock boczny: położenie w pionie, tło, rozmiar przycisków (px) i odstęp między nimi (px). */
  dockPos: 'top' | 'mid' | 'bottom' | 'fill';
  dockBare: boolean;
  /** Dock: podpisy pod ikonami, licznik włączonych na ikonie pokoju. */
  dockLabels: 'off' | 'under' | 'side';
  /** Wyrównanie zawartości przycisku, gdy podpis stoi obok ikony. */
  dockAlign: 'left' | 'mid' | 'right';
  dockCount: boolean;
  dockSize: number;
  /** Zaokrąglenie docka i jego ikon (px), niezależne od reszty interfejsu. */
  dockRadius: number;
  dockGap: number;
  glow: boolean;
  cardIcon: Record<string, string>;
  roomOrder: string[];
  badges: Record<string, boolean>;
  /** Od schematu 2: własne nazwy pokoi-obszarów (w HA nazwa zostaje), pokoje ukryte, motyw, zapisane wyglądy. */
  roomNames: Record<string, string>;
  roomHidden: Record<string, boolean>;
  /** Pokoje, w których ikona komunikatu głosowego jest wyłączona (mimo że pokój ma odtwarzacz). */
  ttsOff: Record<string, boolean>;
  theme: ThemeTokens | null;
  looks: SavedLook[];
  /** Od schematu 3: termostaty, rolety, odtwarzacze i kamery z obszarów pojawiają się same. */
  autoRich: boolean;
  /** Encje pokazywane po staremu (kafelek / kapsułka) zamiast bogatego widżetu. */
  plain: Record<string, boolean>;
  /** Timery „wyłącz za”: klucz (encja albo `room:<id>`) → koniec (ms). Odlicza Home Assistant. */
  offTimers: Record<string, number>;
  tts: TtsPrefs;
  pads: Pad[];
  /** Wybrana encja pogody; null = pierwsza z HA. */
  weather: string | null;
}

export const LEGACY_DEFAULTS: LegacySettings = {
  schema: CONFIG_SCHEMA, accents: {}, transp: {}, transpAll: 0, vis: {}, bg: { blur: 12, dim: 0.35 },
  scenes: {}, sceneState: {}, colorPresets: null, extra: {}, customRooms: [], roomIcons: {},
  layout: {}, layoutCard: {}, tileStyle: 'classic', navDock: 'top', dockTransp: 30, dockPos: 'top', dockBare: false, dockLabels: 'off', dockAlign: 'left', dockCount: false, dockSize: 48, dockRadius: 22, dockGap: 8, glow: true, cardIcon: {},
  roomOrder: [], badges: {}, roomNames: {}, roomHidden: {}, ttsOff: {}, theme: null, looks: [],
  autoRich: true, plain: {}, offTimers: {}, tts: { engine: null, target: {}, volume: {} }, pads: [], weather: null,
};

export type Settings = LegacySettings;

/** Schemat zapisanej wartości: brak pola = ustawienia ControlHome 1. */
export function schemaOf(v: unknown): number {
  const n = v && typeof v === 'object' ? Number((v as { schema?: unknown }).schema) : NaN;
  return Number.isInteger(n) && n > 0 ? n : 1;
}

const isPos = (p: unknown): p is Pos => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && Number.isFinite(n));
const RICH_DOMAINS = ['climate', 'cover', 'media_player', 'camera'];
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** Układ pokoju: tylko znane pola; bardzo stary zapis v1 w pełnych wierszach (pos8/pos4) → połówki (q8/q4). */
function migrateLayout(v: unknown): LegacyLayout {
  const l = isObj(v) ? v : {}, out: LegacyLayout = {};
  if (Array.isArray(l.order)) out.order = l.order.filter((x): x is string => typeof x === 'string');
  if (isObj(l.size)) out.size = Object.fromEntries(Object.entries(l.size).filter(([, z]) => isPos(z))) as LegacyLayout['size'];
  for (const n of [8, 4] as const) {
    const q = l[`q${n}`], old = l[`pos${n}`];
    const src = isObj(q) ? Object.entries(q).filter(([, p]) => isPos(p))
      : isObj(old) ? Object.entries(old).filter(([, p]) => isPos(p)).map(([id, p]) => [id, [(p as Pos)[0], ((p as Pos)[1] - 1) * 2 + 1]]) : null;
    if (src) out[`q${n}`] = Object.fromEntries(src) as Record<string, Pos>;
  }
  if (Array.isArray(l.seps)) {
    out.seps = l.seps.filter(isObj).filter(x => typeof x.id === 'string')
      .map(x => ({ id: x.id as string, ...(typeof x.label === 'string' && x.label ? { label: x.label } : {}) }));
  }
  return out;
}

/**
 * Dowolny zapis (ustawienia v1, starszy lub bieżący schemat v2, śmieci) → poprawna konfiguracja
 * w bieżącym schemacie, zawsze na kopii. Pola nieznane wersji 2 (np. timery i presety v1) odpadają.
 */
export function migrateSettings(v: unknown): LegacySettings {
  const s = (isObj(v) ? structuredClone(v) : {}) as Partial<LegacySettings> & Record<string, unknown>;
  const obj = <T extends object>(x: unknown, d: T): T => (isObj(x) ? x as T : d);
  const layouts = (x: unknown) => Object.fromEntries(Object.entries(obj(x, {})).map(([id, l]) => [id, migrateLayout(l)]));
  // Zapis sprzed schematu 3 (także ustawienia v1): ekran ma zostać taki, jaki był — nowe typy encji
  // nie pojawiają się same, a dodane ręcznie rolety, odtwarzacze, termostaty i kamery zostają po staremu.
  const old = isObj(v) && schemaOf(v) < 3;
  const extraIds = Object.keys(obj(s.extra, {}));
  const plain = old ? Object.fromEntries(extraIds.filter(e => RICH_DOMAINS.includes(e.split('.')[0])).map(e => [e, true]))
    : Object.fromEntries(Object.entries(obj(s.plain, {})).filter(([, on]) => on === true)) as Record<string, boolean>;
  const tts = obj<Partial<TtsPrefs>>(s.tts, {});
  const strings = (x: unknown) => Object.fromEntries(Object.entries(obj(x, {})).filter(([, n]) => typeof n === 'string' && n)) as Record<string, string>;
  return {
    schema: CONFIG_SCHEMA,
    accents: obj(s.accents, {}), transp: obj(s.transp, {}), transpAll: Number(s.transpAll) || 0, vis: obj(s.vis, {}),
    bg: { ...LEGACY_DEFAULTS.bg, ...obj(s.bg, {}) },
    scenes: obj(s.scenes, {}), sceneState: obj(s.sceneState, {}), extra: strings(s.extra),
    colorPresets: Array.isArray(s.colorPresets) ? s.colorPresets : null,
    customRooms: (Array.isArray(s.customRooms) ? s.customRooms : []).filter(c => isObj(c) && typeof c.id === 'string' && typeof c.name === 'string'),
    roomIcons: strings(s.roomIcons), layout: layouts(s.layout), layoutCard: layouts(s.layoutCard),
    tileStyle: s.tileStyle === 'card' ? 'card' : 'classic',
    navDock: s.navDock === 'side' || s.navDock === 'right' || s.navDock === 'above' || s.navDock === 'below' ? s.navDock : 'top',
    dockPos: s.dockPos === 'mid' || s.dockPos === 'bottom' || s.dockPos === 'fill' ? s.dockPos : 'top',
    dockBare: s.dockBare === true,
    dockLabels: s.dockLabels === 'under' || (s.dockLabels as unknown) === true ? 'under' : s.dockLabels === 'side' ? 'side' : 'off',
    dockAlign: s.dockAlign === 'mid' || s.dockAlign === 'right' ? s.dockAlign : 'left',
    dockCount: s.dockCount === true,
    dockSize: typeof s.dockSize === 'number' && s.dockSize >= 36 && s.dockSize <= 80 ? Math.round(s.dockSize) : 48,
    dockRadius: typeof s.dockRadius === 'number' && s.dockRadius >= 0 && s.dockRadius <= 40 ? Math.round(s.dockRadius) : 22,
    dockGap: typeof s.dockGap === 'number' && s.dockGap >= 0 && s.dockGap <= 32 ? Math.round(s.dockGap) : 8,
    dockTransp: typeof s.dockTransp === 'number' && s.dockTransp >= 0 && s.dockTransp <= 100 ? Math.round(s.dockTransp) : 30,
    glow: s.glow !== false,
    cardIcon: strings(s.cardIcon), roomOrder: Array.isArray(s.roomOrder) ? s.roomOrder.filter(x => typeof x === 'string') : [],
    badges: obj(s.badges, {}),
    roomNames: strings(s.roomNames), roomHidden: obj(s.roomHidden, {}), ttsOff: obj(s.ttsOff, {}),
    theme: normalizeTheme(s.theme),
    looks: (Array.isArray(s.looks) ? s.looks : []).flatMap(l => {
      const look = normalizeLook(l?.look);
      return look && typeof l.id === 'string' && typeof l.name === 'string' ? [{ id: l.id, name: l.name, look }] : [];
    }),
    autoRich: old ? false : s.autoRich !== false,
    plain,
    offTimers: Object.fromEntries(Object.entries(obj(s.offTimers, {})).filter(([, n]) => typeof n === 'number' && Number.isFinite(n))) as Record<string, number>,
    tts: {
      engine: typeof tts.engine === 'string' ? tts.engine : null,
      target: strings(tts.target),
      volume: Object.fromEntries(Object.entries(obj(tts.volume, {})).filter(([, n]) => typeof n === 'number')) as Record<string, number>,
    },
    pads: cleanPads(s.pads),
    weather: typeof s.weather === 'string' && s.weather ? s.weather : null,
  };
}
/** Dawna nazwa — zostaje dla czytelności testów importu v1. */
export const normalizeLegacy = migrateSettings;

// ===== kopia konfiguracji w pliku =====
export const CONFIG_FORMAT = 'controlhome-config';
export interface ConfigFile { format: typeof CONFIG_FORMAT; schema: number; exported: string; settings: LegacySettings }
export const exportConfig = (s: LegacySettings, now = new Date()): ConfigFile =>
  ({ format: CONFIG_FORMAT, schema: CONFIG_SCHEMA, exported: now.toISOString(), settings: migrateSettings(s) });
/** Plik kopii → konfiguracja; 'newer' = plik z nowszej wersji aplikacji; null = to nie jest kopia ControlHome. */
/** Piloty z zapisu albo pliku: tylko poprawne wpisy i tylko znane pola. */
function cleanPads(v: unknown): Pad[] {
  return (Array.isArray(v) ? v : []).filter(isObj).filter(p => typeof p.id === 'string' && typeof p.room === 'string' && Array.isArray(p.items)).map(p => ({
    id: p.id as string, room: p.room as string, name: typeof p.name === 'string' ? p.name : '',
    ...(typeof p.entity === 'string' && p.entity ? { entity: p.entity } : {}),
    cols: Math.max(1, Math.min(6, Number(p.cols) | 0 || 3)),
    ...(Number(p.icon) >= 16 && Number(p.icon) <= 96 && Number(p.icon) !== PAD_ICON_DEFAULT ? { icon: Math.round(Number(p.icon)) } : {}),
    ...(p.show === 'text' || p.show === 'both' ? { show: p.show } : {}),
    ...(p.bare === true ? { bare: true } : {}),
    items: (p.items as unknown[]).filter(isObj).map(b => ({
      a: typeof b.a === 'string' ? b.a : '',
      ...(typeof b.l === 'string' && b.l ? { l: b.l } : {}), ...(typeof b.i === 'string' && b.i ? { i: b.i } : {}), ...(typeof b.s === 'string' && b.s ? { s: b.s } : {}),
      ...(b.v === 'icon' || b.v === 'text' || b.v === 'both' ? { v: b.v as PadShow } : {}),
    })),
  }));
}
export const PADS_FORMAT = 'controlhome-pads';
/** Plik z samymi pilotami — dokłada je do bieżącej konfiguracji, niczego nie zastępuje. */
export function parsePads(text: string): Pad[] | null {
  let o: unknown;
  try { o = JSON.parse(text); } catch { return null; }
  if (!isObj(o) || o.format !== PADS_FORMAT) return null;
  const pads = cleanPads(o.pads);
  return pads.length ? pads : null;
}
export function parseConfig(text: string): LegacySettings | 'newer' | null {
  let o: unknown;
  try { o = JSON.parse(text); } catch { return null; }
  if (!isObj(o) || o.format !== CONFIG_FORMAT || !isObj(o.settings)) return null;
  if (schemaOf(o.settings) > CONFIG_SCHEMA) return 'newer';
  return migrateSettings(o.settings);
}
