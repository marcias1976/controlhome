// Silnik siatki — czysta funkcja (bez DOM), ta sama logika co layoutRoom w ControlHome 1.
// Siatka: 8 kolumn (telefon 4), w pionie POŁÓWKI wierszy. Kafelek o wysokości h zajmuje
// 2·h połówek, separator jedną. Element z zapisaną pozycją zostaje na miejscu (luki dozwolone);
// przy kolizji szuka najbliższego wolnego miejsca; elementy bez pozycji układają się po kolei.
import { COLS, type Screen, type Widget } from './types';

export interface Placement { x: number; y: number; w: number; rows: number }

export interface LayoutOptions {
  /** Separatory ukryte (telefon, Dashboard): nie zajmują miejsca, a ich puste połówki się zwijają. */
  hideSeparators?: boolean;
  /** Element przeciągany/rozciągany — ma pierwszeństwo przed resztą. */
  fixedId?: string;
  /** false = pozycje do zapisu: bez zwijania połówek po ukrytych separatorach (to tylko wyświetlanie). */
  collapse?: boolean;
}

const isSep = (w: Widget) => w.type === 'separator';

export function layoutWidgets(all: Widget[], screen: Screen, opts: LayoutOptions = {}): Map<string, Placement> {
  const cols = COLS[screen];
  const other: Screen = screen === 'wide' ? 'narrow' : 'wide';
  const list = all.filter(w => !(isSep(w) && opts.hideSeparators));
  const occ = new Set<string>();
  const k = (x: number, y: number) => x + ',' + y;
  const dims = (t: Widget): [number, number] => [Math.min(t.w, cols), isSep(t) ? 1 : t.h * 2];
  const fits = (x: number, y: number, w: number, h: number) => {
    if (x < 1 || y < 1 || x + w - 1 > cols) return false;
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (occ.has(k(x + i, y + j))) return false;
    return true;
  };
  const mark = (x: number, y: number, w: number, h: number) => {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) occ.add(k(x + i, y + j));
  };
  // Kafelki szukają miejsca co 2 połówki (trzymają wyrównanie wierszy), separatory co połówkę.
  const free = (w: number, h: number, y0 = 1, x0 = 1, step = 1): [number, number] => {
    for (let y = y0; ; y += step) {
      for (let x = (y === y0 ? x0 : 1); x <= cols - w + 1; x++) if (fits(x, y, w, h)) return [x, y];
    }
  };

  // Elementy bez pozycji na tym ekranie: kolejność z drugiego ekranu, a gdy jej brak — z listy.
  const srcIdx = new Map(list.map((t, i) => [t.id, i]));
  const rank = (t: Widget) => {
    const o = t.pos[other];
    return o ? o[1] * 100 + o[0] : 1e7 + srcIdx.get(t.id)!;
  };
  const idx = new Map([...list].sort((a, b) => rank(a) - rank(b)).map((t, i) => [t.id, i]));
  const P = (t: Widget) => t.pos[screen];
  const sorted = [...list].sort((a, b) => {
    const fx = (a.id === opts.fixedId ? -1 : b.id === opts.fixedId ? 1 : 0);
    if (fx) return fx;
    const pa = P(a), pb = P(b);
    return ((pa ? 0 : 1) - (pb ? 0 : 1))
      || (pa && pb ? (pa[1] - pb[1]) || (pa[0] - pb[0]) : idx.get(a.id)! - idx.get(b.id)!);
  });

  const out = new Map<string, Placement>();
  let cursor = 1;   // elementy bez pozycji idą po kolei (nie wskakują nad separator)
  for (const t of sorted) {
    const [w, h] = dims(t);
    const saved = P(t);
    let p: [number, number] | undefined = saved
      ? [Math.min(Math.max(1, saved[0]), cols - w + 1), Math.max(1, saved[1])] : undefined;
    const step = isSep(t) ? 1 : 2;
    if (!p || !fits(p[0], p[1], w, h)) p = p ? free(w, h, p[1], p[0], step) : free(w, h, cursor, 1, step);
    if (!saved) cursor = isSep(t) ? p[1] + 1 : p[1];
    mark(p[0], p[1], w, h);
    out.set(t.id, { x: p[0], y: p[1], w, rows: h });
  }

  // Ukryte separatory: zwiń połówki, które po nich zostały puste (tylko wyświetlanie).
  if (opts.hideSeparators && opts.collapse !== false) {
    const rowFree = (y: number) => { for (let x = 1; x <= cols; x++) if (occ.has(k(x, y))) return false; return true; };
    const gone = [...new Set(all.filter(isSep).map(s => s.pos[screen]?.[1]).filter((y): y is number => !!y && rowFree(y)))];
    if (gone.length) for (const pl of out.values()) pl.y -= gone.filter(g => g < pl.y).length;
  }
  return out;
}
