// Motyw: zestaw „tokenów” wyglądu (kolory, zaokrąglenia, czcionka), gotowe motywy oraz
// „wygląd” — paczka do zapisania, wyeksportowania i przeniesienia do innego domu.
// Motyw domyślny nie ustawia żadnej zmiennej CSS: ekran jest wtedy dokładnie taki jak w ControlHome 1.
import type { LegacySettings } from './legacy';

export type FontId = 'inter' | 'fira' | 'system' | 'rounded';
export interface ThemeTokens {
  /** Gotowy motyw, od którego zaczęto (do podświetlenia na liście). */
  base: string;
  /** Akcent aplikacji: nagłówek, przyciski, okna. Pokoje mają własne akcenty. */
  accent: string;
  /** Kolor powierzchni: okna i tło kafelków. */
  surface: string;
  text: string;
  /** Cztery plamy tła widocznego, gdy nie ma tapety (rogi ekranu: ↖ ↗ ↘ ↙). */
  aurora: [string, string, string, string];
  /** Zaokrąglenie kafelków w px (także pól i przycisków na kafelku). */
  radius: number;
  /** Zaokrąglenie reszty interfejsu w px: przyciski nagłówka, menu, okna, pigułki. */
  uiRadius: number;
  /** Zaokrąglenie przycisków w nagłówku — osobno od reszty interfejsu. */
  hdrRadius: number;
  /** Rozmiar tekstu w procentach. */
  textScale: number;
  font: FontId;
  /** Siła poświaty świateł w tle, w procentach. */
  glow: number;
}

export const DEFAULT_THEME: ThemeTokens = {
  base: 'controlhome', accent: '#f2c94c', surface: '#18181c', text: '#f4f4f5',
  aurora: ['#4338ca', '#a855f7', '#ec4899', '#6366f1'],
  radius: 22, uiRadius: 12, hdrRadius: 10, textScale: 100, font: 'inter', glow: 100,
};

const theme = (base: string, t: Partial<ThemeTokens>): ThemeTokens => ({ ...DEFAULT_THEME, ...t, base });
/** Gotowe motywy. Nazwy w i18n pod `theme.<id>`. */
export const THEMES: ThemeTokens[] = [
  DEFAULT_THEME,
  theme('ocean', { accent: '#38bdf8', surface: '#111a22', aurora: ['#0e7490', '#2563eb', '#0ea5e9', '#1e3a8a'] }),
  theme('forest', { accent: '#4ade80', surface: '#121a15', aurora: ['#166534', '#0f766e', '#65a30d', '#14532d'] }),
  theme('ember', { accent: '#fb923c', surface: '#1c1512', aurora: ['#b91c1c', '#c2410c', '#d97706', '#7c2d12'] }),
  theme('rose', { accent: '#f472b6', surface: '#1c141a', aurora: ['#9d174d', '#7e22ce', '#e11d48', '#6d28d9'], radius: 26, font: 'rounded' }),
  theme('graphite', { accent: '#e5e7eb', surface: '#1a1a1c', aurora: ['#3f3f46', '#52525b', '#27272a', '#404040'], radius: 12, glow: 60 }),
];

export const LIMITS = { radius: [6, 32], uiRadius: [2, 22], hdrRadius: [0, 22], textScale: [85, 120], glow: [0, 150] } as const;
/** Rodziny czcionek do wyboru; wszystkie pliki są w paczce aplikacji (nic nie jest pobierane z internetu). */
export const FONTS: Record<FontId, string> = {
  inter: "'Inter', -apple-system, system-ui, sans-serif",
  fira: "'Fira Sans', -apple-system, system-ui, sans-serif",
  system: "-apple-system, system-ui, 'Segoe UI', Roboto, sans-serif",
  rounded: "'Nunito', ui-rounded, system-ui, sans-serif",
};
export const FONT_IDS = Object.keys(FONTS) as FontId[];

const HEX = /^#[0-9a-f]{6}$/;
/** '#ABC' / 'abcdef' / '#AbCdEf' → '#abcdef'; śmieci → null. */
export function normHex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  let h = v.trim().toLowerCase().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/.test(h)) h = h.replace(/./g, c => c + c);
  return HEX.test('#' + h) ? '#' + h : null;
}
const clamp = (v: unknown, [lo, hi]: readonly [number, number], d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n))) : d;
};

/** Zapisany motyw → poprawne tokeny; `null`, gdy nic nie zapisano (motyw domyślny). */
export function normalizeTheme(v: unknown): ThemeTokens | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const t = v as Partial<Record<keyof ThemeTokens, unknown>>, d = DEFAULT_THEME;
  const aurora = Array.isArray(t.aurora) ? t.aurora : [];
  return {
    base: typeof t.base === 'string' ? t.base.slice(0, 40) : d.base,
    accent: normHex(t.accent) ?? d.accent,
    surface: normHex(t.surface) ?? d.surface,
    text: normHex(t.text) ?? d.text,
    aurora: d.aurora.map((c, i) => normHex(aurora[i]) ?? c) as ThemeTokens['aurora'],
    radius: clamp(t.radius, LIMITS.radius, d.radius),
    uiRadius: clamp(t.uiRadius, LIMITS.uiRadius, d.uiRadius),
    hdrRadius: clamp(t.hdrRadius, LIMITS.hdrRadius, d.hdrRadius),
    textScale: clamp(t.textScale, LIMITS.textScale, d.textScale),
    font: FONT_IDS.includes(t.font as FontId) ? t.font as FontId : d.font,
    glow: clamp(t.glow, LIMITS.glow, d.glow),
  };
}

export const themeOf = (s: Pick<LegacySettings, 'theme'>): ThemeTokens => s.theme ?? DEFAULT_THEME;
const sameTokens = (a: ThemeTokens, b: ThemeTokens) =>
  (Object.keys(DEFAULT_THEME) as (keyof ThemeTokens)[]).every(k => k === 'base' || String(a[k]) === String(b[k]));
/** Gotowy motyw, któremu tokeny dokładnie odpowiadają (albo nic — motyw własny). */
export const matchingTheme = (t: ThemeTokens): string | null => THEMES.find(x => sameTokens(x, t))?.base ?? null;

/**
 * Zmienne CSS dla motywu — tylko te, które różnią się od domyślnych. Reszta arkusza ma
 * wartości domyślne wpisane jako zapas w `var(…, zapas)`.
 */
export function themeVars(t: ThemeTokens): Record<string, string> {
  const d = DEFAULT_THEME, v: Record<string, string> = {};
  if (t.accent !== d.accent) {
    v['--accent'] = t.accent;
    v['--accent-dim'] = `color-mix(in srgb, ${t.accent} 18%, transparent)`;
  }
  if (t.surface !== d.surface) {
    v['--card'] = t.surface;
    v['--card-hover'] = `color-mix(in srgb, ${t.surface} 92%, white)`;
  }
  if (t.text !== d.text) {
    v['--text'] = t.text;
    v['--text-dim'] = `color-mix(in srgb, ${t.text} 55%, transparent)`;
  }
  if (t.aurora.join() !== d.aurora.join()) {
    t.aurora.forEach((c, i) => { v[`--ch-aurora-${i + 1}`] = c; });
    v['--ch-aurora-tint'] = `color-mix(in srgb, ${t.aurora[0]} 70%, ${t.aurora[1]})`;   // szkło panelu ☰ w barwie tła
  }
  if (t.radius !== d.radius) {
    v['--radius'] = t.radius + 'px';
    v['--ch-radius-narrow'] = Math.round(t.radius * 18 / 22) + 'px';     // telefon: te same proporcje co domyślne 22 → 18
    v['--tile-in-r'] = Math.round(t.radius * 0.6) + 'px';                // pola i przyciski na kafelku (KOLOR, jasność, +/−)
  }
  if (t.uiRadius !== d.uiRadius) v['--ui-r'] = t.uiRadius + 'px';
  if (t.hdrRadius !== d.hdrRadius) v['--hdr-r'] = t.hdrRadius + 'px';
  if (t.textScale !== d.textScale) v['--ch-font-size'] = t.textScale + '%';
  if (t.font !== d.font) v['--ch-font'] = FONTS[t.font];
  return v;
}

/** Tło miniatury motywu — te same cztery plamy co na ekranie. */
export const auroraCss = (a: readonly string[]): string => [
  `radial-gradient(ellipse at 0% 0%, ${a[0]}cc, transparent 70%)`,
  `radial-gradient(ellipse at 100% 0%, ${a[1]}aa, transparent 70%)`,
  `radial-gradient(ellipse at 100% 100%, ${a[2]}88, transparent 70%)`,
  `radial-gradient(ellipse at 0% 100%, ${a[3]}88, transparent 70%)`,
  '#0a0a0c',
].join(', ');

// ===== wygląd: paczka do zapisania / eksportu =====
export const LOOK_FORMAT = 'controlhome-look';
const WALLPAPER_MAX = 1_500_000;      // znaków data-URL; aplikacja sama zapisuje poniżej ~900 KB

export interface Look {
  format: typeof LOOK_FORMAT;
  version: 1;
  name?: string;
  theme: ThemeTokens;
  bg: { blur: number; dim: number };
  glow: boolean;
  tileStyle: 'classic' | 'card';
  transpAll: number;
  /** Akcenty i przezroczystość pokoi po identyfikatorze — pasują w tym samym domu. */
  accents: Record<string, string>;
  transp: Record<string, number>;
  /** Akcenty w kolejności pokoi — dla innego domu, gdzie identyfikatory są inne. */
  palette: string[];
  /** Tapeta jako data-URL; '' = bez tapety; brak pola = nie ruszaj tapety. */
  wallpaper?: string;
}
export interface SavedLook { id: string; name: string; look: Look }

type LookSource = Pick<LegacySettings, 'theme' | 'bg' | 'glow' | 'tileStyle' | 'transpAll' | 'accents' | 'transp'>;
/** Obecny wygląd jako paczka. `rooms` — pokoje w kolejności paska, z wyliczonym akcentem. */
export function captureLook(s: LookSource, rooms: { id: string; accent: string }[], name?: string): Look {
  return {
    format: LOOK_FORMAT, version: 1, ...(name ? { name } : {}),
    theme: { ...themeOf(s), aurora: [...themeOf(s).aurora] },
    bg: { ...s.bg }, glow: s.glow, tileStyle: s.tileStyle, transpAll: s.transpAll,
    accents: { ...s.accents }, transp: { ...s.transp },
    palette: rooms.map(r => r.accent),
  };
}

/**
 * Nakłada wygląd na ustawienia. Pokój znany z identyfikatora dostaje swój zapisany akcent;
 * nieznany (inny dom) — kolejny kolor z palety. Układ kafelków i encje zostają nietknięte.
 */
export function applyLook(s: LegacySettings, look: Look, roomIds: string[]): void {
  s.theme = sameTokens(look.theme, DEFAULT_THEME) ? null : { ...look.theme, aurora: [...look.theme.aurora] };
  s.bg = { ...look.bg };
  s.glow = look.glow;
  s.tileStyle = look.tileStyle;
  s.transpAll = look.transpAll;
  const known = roomIds.some(id => id in look.accents || id in look.transp);
  s.accents = {};
  s.transp = {};
  roomIds.forEach((id, i) => {
    if (known) {
      if (look.accents[id]) s.accents[id] = look.accents[id];
      if (id in look.transp) s.transp[id] = look.transp[id];
    } else {
      if (look.palette.length) s.accents[id] = look.palette[i % look.palette.length];
      if (look.transpAll) s.transp[id] = look.transpAll;
    }
  });
}

/** Sprawdza paczkę z pliku lub zapisu; zwraca poprawioną albo `null`, gdy to nie jest wygląd ControlHome. */
export function normalizeLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (o.format !== LOOK_FORMAT || o.version !== 1) return null;
  const rec = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
  const bg = rec(o.bg);
  const accents: Record<string, string> = {}, transp: Record<string, number> = {};
  for (const [id, c] of Object.entries(rec(o.accents))) { const h = normHex(c); if (h) accents[id] = h; }
  for (const [id, n] of Object.entries(rec(o.transp))) transp[id] = clamp(n, [0, 80], 0);
  const look: Look = {
    format: LOOK_FORMAT, version: 1,
    theme: normalizeTheme(o.theme) ?? { ...DEFAULT_THEME },
    bg: { blur: clamp(bg.blur, [0, 80], 12), dim: Math.max(0, Math.min(0.8, Number(bg.dim) || 0)) },
    glow: o.glow !== false,
    tileStyle: o.tileStyle === 'card' ? 'card' : 'classic',
    transpAll: clamp(o.transpAll, [0, 80], 0),
    accents, transp,
    palette: (Array.isArray(o.palette) ? o.palette : []).map(normHex).filter((h): h is string => !!h).slice(0, 64),
  };
  if (typeof o.name === 'string' && o.name.trim()) look.name = o.name.trim().slice(0, 60);
  if (o.wallpaper === '') look.wallpaper = '';
  else if (typeof o.wallpaper === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(o.wallpaper) && o.wallpaper.length <= WALLPAPER_MAX) look.wallpaper = o.wallpaper;
  return look;
}
export function parseLook(text: string): Look | null {
  try { return normalizeLook(JSON.parse(text)); } catch { return null; }
}
