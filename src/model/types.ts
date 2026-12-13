import type { Pad } from './legacy';
import type { ThemeTokens } from './theme';
// Model dashboardu ControlHome 2.
// Dashboard → widoki (pokoje) → widżety. Każdy widżet ma jawny typ, rozmiar i pozycję
// per rodzaj ekranu — nic nie wynika „po cichu” z domeny encji w chwili rysowania.

export const SCHEMA_VERSION = 2;

/** Rodzaj ekranu: szeroki = 8 kolumn (komputer, tablet), wąski = 4 kolumny (telefon). */
export type Screen = 'wide' | 'narrow';
export const COLS: Record<Screen, number> = { wide: 8, narrow: 4 };

export type WidgetType =
  | 'tile'        // kafelek poziomy: włącz/wyłącz (+ noc/dzień/kolor dla świateł)
  | 'light-card'  // karta z grafiką (żarówka, włącznik, taśma…)
  | 'sensor'      // kapsułka w nagłówku pokoju
  | 'scene'       // chip pod nagłówkiem (scena/skrypt/przycisk HA albo własna scena)
  | 'separator'   // pozioma linia w siatce
  | 'climate'     // termostat: temperatura, cel −/+, tryb
  | 'cover'       // roleta / brama: góra, stop, dół, pozycja
  | 'media'       // odtwarzacz: okładka, tytuł, sterowanie
  | 'camera'      // kamera: podgląd odświeżany, stuknięcie = obraz na żywo
  | 'remote';     // pilot: własna siatka przycisków

/** Miejsce w widoku, w którym widżet się rysuje. */
export type Slot = 'grid' | 'header' | 'scenes';
export const SLOT_OF: Record<WidgetType, Slot> = {
  tile: 'grid', 'light-card': 'grid', separator: 'grid', sensor: 'header', scene: 'scenes',
  climate: 'grid', cover: 'grid', media: 'grid', camera: 'grid', remote: 'grid',
};

export type CardIcon = 'bulb' | 'switch' | 'strip' | 'lamp' | 'group' | 'lampgroup' | 'stripgroup' | 'orb' | 'mushroom';

export interface Widget {
  /** Unikalny w widoku. Dla encji = entity_id, dla separatora `sep:<id>`. */
  id: string;
  type: WidgetType;
  entity?: string;
  /** Podpis: nazwa kafelka, tekst separatora, nazwa sceny. Brak = nazwa z HA. */
  label?: string;
  /** Szerokość w kolumnach (1–8) i wysokość w wierszach (1–3). */
  w: number;
  h: number;
  /** Pozycja [kolumna, połówka wiersza] od 1; brak = ułóż automatycznie. */
  pos: Partial<Record<Screen, [number, number]>>;
  options?: {
    icon?: CardIcon;                       // light-card
    kind?: 'sensor' | 'presence' | 'info'; // sensor
    timedBadge?: boolean;                  // sensor: godzina ostatniego zdarzenia, czerwona 15 min
    active?: boolean;                      // scene: własna scena jest włączona
    custom?: boolean;                      // scene: scena ControlHome (nie encja HA)
    empty?: boolean;                       // scene: własna scena bez zapisanego stanu
    pad?: Pad;                             // remote: przyciski pilota
    plainable?: boolean;                   // roleta / odtwarzacz: da się pokazać jako zwykły kafelek (i odwrotnie)
  };
}

export interface View {
  id: string;
  name: string;
  icon?: string;          // 'mdi:sofa'
  accent: string;         // '#RRGGBB'
  /** Przezroczystość kafelków 0–80 (%). */
  transparency: number;
  /** Głośniki pokoju (media_player) — cele wiadomości głosowych, także gdy nie są widżetami. */
  speakers: string[];
  /** Obszar HA, z którego widok powstał; brak = pokój własny. */
  areaId?: string;
  widgets: Widget[];
}

export interface Theme {
  wallpaper: { blur: number; dim: number };
  /** Poświata kart i tła w kolorach świecących świateł. */
  glow: boolean;
  tileStyle: 'classic' | 'card';
  tokens: ThemeTokens;
}

/** Pokój na liście zarządzania — także ukryty albo pusty (takich nie ma wśród widoków). */
export interface RoomInfo {
  id: string; name: string; icon?: string;
  /** Pokój utworzony w aplikacji (nie obszar HA). */
  custom: boolean;
  hidden: boolean;
  /** Nazwa obszaru w HA, gdy w aplikacji nadano inną. */
  haName?: string;
  /** Ile widocznych encji trafia do pokoju. */
  count: number;
}

export interface Dashboard {
  version: typeof SCHEMA_VERSION;
  views: View[];
  rooms: RoomInfo[];
  theme: Theme;
}
