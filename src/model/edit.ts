// Operacje edycji układu. Każda zmienia ustawienia w miejscu; rysowanie i zapis robi wywołujący.
// Pozycje są w połówkach wierszy, osobno dla ekranu szerokiego (q8) i wąskiego (q4);
// układy kafelków poziomych i kart są rozdzielne (layout / layoutCard).
import type { LegacyLayout, Pad, PadButton, Pos, Settings } from './legacy';
import { PAD_ICON_DEFAULT, type PadShow } from './legacy';
import { layoutWidgets } from './layout';
import { SLOT_OF, type Screen, type View, type Widget } from './types';

const qKey = (screen: Screen) => (screen === 'wide' ? 'q8' : 'q4') as 'q8' | 'q4';
const isSep = (w: Widget) => w.type === 'separator';
const rowsOf = (w: Widget) => (isSep(w) ? 1 : w.h * 2);
export const gridOf = (v: View) => v.widgets.filter(w => SLOT_OF[w.type] === 'grid');

/** Układ pokoju w bieżącym trybie kafelków (tworzy pusty). */
export function layoutOf(s: Settings, viewId: string): LegacyLayout & { size: Record<string, [number, number]>; seps: { id: string; label?: string }[] } {
  const store = s.tileStyle === 'card' ? s.layoutCard : s.layout;
  const l = (store[viewId] ??= {});
  l.size ??= {};
  l.seps ??= [];
  return l as ReturnType<typeof layoutOf>;
}

/**
 * Utrwala to, co widać: wylicza układ widoku i zapisuje pozycję każdego elementu.
 * Element `fixedId` (właśnie upuszczony / rozciągnięty) zostaje, reszta ustępuje mu miejsca.
 */
export function commitPositions(s: Settings, view: View, screen: Screen, fixedId?: string, hideSeparators = false): void {
  const P = (layoutOf(s, view.id)[qKey(screen)] ??= {});
  for (const [id, p] of layoutWidgets(gridOf(view), screen, { fixedId, hideSeparators, collapse: false })) P[id] = [p.x, p.y];
}

export function setPosition(s: Settings, viewId: string, screen: Screen, id: string, pos: Pos): void {
  (layoutOf(s, viewId)[qKey(screen)] ??= {})[id] = pos;
}

export function setSize(s: Settings, viewId: string, id: string, w: number, h: number): void {
  layoutOf(s, viewId).size[id] = [w, h];
}

/** × na kafelku: znika z pokoju (wraca przez „+ Dodaj”). */
export function hideEntity(s: Settings, eid: string): void {
  s.vis[eid] = false;
}
/** × na czujniku: dodany ręcznie wraca do swojego obszaru, pozostałe są ukrywane. */
export function removeFromRoom(s: Settings, eid: string): void {
  if (s.extra[eid]) { delete s.extra[eid]; delete s.vis[eid]; } else s.vis[eid] = false;
}
export function addEntity(s: Settings, eid: string, viewId: string): void {
  s.extra[eid] = viewId;
  s.vis[eid] = true;
}
export function toggleBadge(s: Settings, eid: string): void {
  if (s.badges[eid]) delete s.badges[eid]; else s.badges[eid] = true;
}

/** Nowy separator na końcu układu: pierwsza wolna połówka pod wszystkim. */
export function addSeparator(s: Settings, view: View, screen: Screen): string {
  const lay = layoutOf(s, view.id);
  const id = Date.now().toString(36);
  const placed = layoutWidgets(gridOf(view), screen);
  const bottom = Math.max(0, ...[...placed.values()].map(p => p.y + p.rows - 1));
  lay.seps.push({ id, label: '' });
  (lay[qKey(screen)] ??= {})['sep:' + id] = [1, bottom + 1];
  return 'sep:' + id;
}

export function renameSeparator(s: Settings, viewId: string, widgetId: string, label: string): void {
  const sep = layoutOf(s, viewId).seps.find(x => 'sep:' + x.id === widgetId);
  if (sep) sep.label = label;
}

/** Usuwa separator i zamyka połówkę po nim w obu siatkach (jeśli nic innego jej nie zajmuje). */
export function deleteSeparator(s: Settings, view: View, widgetId: string): void {
  const lay = layoutOf(s, view.id);
  lay.seps = lay.seps.filter(x => 'sep:' + x.id !== widgetId);
  const rows = new Map(gridOf(view).map(w => [w.id, rowsOf(w)]));
  for (const k of ['q8', 'q4'] as const) {
    const P = lay[k];
    if (!P) continue;
    const mine = P[widgetId];
    delete P[widgetId];
    if (!mine) continue;
    const y0 = mine[1];
    const busy = Object.entries(P).some(([id, [, y]]) => y <= y0 && y0 < y + (rows.get(id) ?? (id.startsWith('sep:') ? 1 : 2)));
    if (!busy) for (const id of Object.keys(P)) if (P[id][1] > y0) P[id] = [P[id][0], P[id][1] - 1];
  }
  delete lay.size[widgetId];
}

/** „Dociśnij”: usuwa puste połówki wierszy; zwraca false, gdy nie było czego usuwać. */
export function compactLayout(s: Settings, view: View, screen: Screen, hideSeparators = false): boolean {
  const placed = layoutWidgets(gridOf(view), screen, { hideSeparators, collapse: false });
  const used = new Set<number>();
  for (const p of placed.values()) for (let j = 0; j < p.rows; j++) used.add(p.y + j);
  const shift: number[] = [];
  let empty = 0;
  for (let y = 1, max = Math.max(0, ...used); y <= max; y++) { if (!used.has(y)) empty++; shift[y] = empty; }
  if (!empty) return false;
  const P = (layoutOf(s, view.id)[qKey(screen)] ??= {});
  for (const [id, p] of placed) P[id] = [p.x, p.y - shift[p.y]];
  return true;
}

/** „Ułóż od nowa”: kasuje pozycje bieżącej siatki — układ odtworzy się w kolejności z drugiej. */
export function resetLayout(s: Settings, viewId: string, screen: Screen): void {
  delete layoutOf(s, viewId)[qKey(screen)];
}

export function setRoomOrder(s: Settings, ids: string[]): void {
  s.roomOrder = ids;
}

export function setCardIcon(s: Settings, eid: string, icon: string, defaultIcon: string): void {
  if (icon === defaultIcon) delete s.cardIcon[eid]; else s.cardIcon[eid] = icon;
}

// ===== pokoje =====
/** Nowy pokój istniejący tylko w aplikacji; zwraca jego identyfikator. */
export function addRoom(s: Settings, name: string, icon = 'mdi:home-outline', id = 'c' + Date.now().toString(36)): string {
  s.customRooms = [...s.customRooms, { id, name, icon }];
  return id;
}

/** Nazwa pokoju. Dla obszaru HA to nazwa tylko w aplikacji; pusta przywraca nazwę z HA. */
export function renameRoom(s: Settings, id: string, name: string): void {
  const c = s.customRooms.find(x => x.id === id);
  if (c) { if (name) c.name = name; }
  else if (name) s.roomNames[id] = name;
  else delete s.roomNames[id];
}

/** Ikona pokoju; `null` przywraca domyślną (z HA albo domek). */
export function setRoomIcon(s: Settings, id: string, icon: string | null): void {
  const c = s.customRooms.find(x => x.id === id);
  if (c) c.icon = icon || 'mdi:home-outline';
  else if (icon) s.roomIcons[id] = icon;
  else delete s.roomIcons[id];
}

export function setRoomHidden(s: Settings, id: string, hidden: boolean, empty = false): void {
  if (hidden) s.roomHidden[id] = true;
  else if (empty) s.roomHidden[id] = false;      // pusty obszar HA: pokaż mimo braku encji
  else delete s.roomHidden[id];
}

/** Usuwa własny pokój: encje dodane do niego wracają do swoich obszarów HA, jego sceny i układ znikają. */
export function deleteRoom(s: Settings, id: string): void {
  if (!s.customRooms.some(x => x.id === id)) return;       // obszaru HA nie da się usunąć — można go ukryć
  s.customRooms = s.customRooms.filter(x => x.id !== id);
  for (const [eid, room] of Object.entries(s.extra)) if (room === id) { delete s.extra[eid]; delete s.vis[eid]; }
  for (const map of [s.scenes, s.sceneState, s.accents, s.transp, s.roomIcons, s.roomHidden, s.ttsOff, s.layout, s.layoutCard] as Record<string, unknown>[]) delete map[id];
  s.roomOrder = s.roomOrder.filter(x => x !== id);
}

// ===== etap 6: zwykły kafelek ↔ bogaty widżet, piloty =====
/** Roleta / odtwarzacz: przełącza między zwykłym kafelkiem a bogatym widżetem. Rozmiar wraca do domyślnego. */
export function setPlain(s: Settings, eid: string, plain: boolean): void {
  if (plain) s.plain[eid] = true; else delete s.plain[eid];
  for (const store of [s.layout, s.layoutCard]) for (const l of Object.values(store)) delete l.size?.[eid];
}

const B = (l: string, i: string, a: string, st = ''): PadButton => ({ l, i, a, ...(st ? { s: st } : {}) });
const E: PadButton = { a: '' };
/** Gotowe układy przycisków. Komendy `cmd:` idą do encji pilota wybranej przy dodawaniu. */
export const PAD_TEMPLATES: Record<string, { cols: number; items: PadButton[] }> = {
  // nazwy komend integracji Apple TV
  appletv: { cols: 3, items: [
    B('Home', 'home', 'cmd:home'), B('', 'chevron-up', 'cmd:up', 'nav'), B('Vol +', 'volume-plus', 'cmd:volume_up'),
    B('', 'chevron-left', 'cmd:left', 'nav'), B('OK', 'circle-medium', 'cmd:select', 'ok'), B('', 'chevron-right', 'cmd:right', 'nav'),
    B('Menu', 'arrow-u-left-top', 'cmd:menu'), B('', 'chevron-down', 'cmd:down', 'nav'), B('Vol −', 'volume-minus', 'cmd:volume_down'),
    B('', 'rewind', 'cmd:skip_backward'), B('', 'play-pause', 'cmd:play_pause'), B('', 'fast-forward', 'cmd:skip_forward'),
  ] },
  // nazwy komend integracji Android TV Remote
  androidtv: { cols: 3, items: [
    B('Home', 'home', 'cmd:HOME'), B('', 'chevron-up', 'cmd:DPAD_UP', 'nav'), B('Vol +', 'volume-plus', 'cmd:VOLUME_UP'),
    B('', 'chevron-left', 'cmd:DPAD_LEFT', 'nav'), B('OK', 'circle-medium', 'cmd:DPAD_CENTER', 'ok'), B('', 'chevron-right', 'cmd:DPAD_RIGHT', 'nav'),
    B('Back', 'arrow-u-left-top', 'cmd:BACK'), B('', 'chevron-down', 'cmd:DPAD_DOWN', 'nav'), B('Vol −', 'volume-minus', 'cmd:VOLUME_DOWN'),
    B('', 'power', 'cmd:POWER', 'power'), B('', 'play-pause', 'cmd:MEDIA_PLAY_PAUSE'), B('', 'volume-mute', 'cmd:MUTE'),
  ] },
  // odtwarzacz (media_player) — komendy tłumaczone na usługi odtwarzacza
  media: { cols: 3, items: [
    B('', 'power', 'cmd:power', 'power'), E, B('Vol +', 'volume-plus', 'cmd:volume_up'),
    B('', 'skip-previous', 'cmd:previous'), B('', 'play-pause', 'cmd:play_pause', 'ok'), B('', 'skip-next', 'cmd:next'),
    B('', 'stop', 'cmd:stop'), B('', 'volume-mute', 'cmd:mute'), B('Vol −', 'volume-minus', 'cmd:volume_down'),
  ] },
  empty: { cols: 3, items: [] },
};
export function addPad(s: Settings, room: string, name: string, template: string, entity?: string): string {
  const id = Date.now().toString(36), tpl = PAD_TEMPLATES[template] || PAD_TEMPLATES.empty;
  s.pads.push({ id, room, name, ...(entity ? { entity } : {}), cols: tpl.cols, items: structuredClone(tpl.items) });
  return 'pad:' + id;
}
/** Dokłada piloty z pliku. Pokój: zgodny identyfikator albo nazwa, inaczej pierwszy z listy. Zwraca liczbę dodanych. */
export function importPads(s: Settings, pads: Pad[], rooms: { id: string; name: string }[]): number {
  if (!rooms.length) return 0;
  pads.forEach((p, n) => {
    const want = p.room.trim().toLowerCase();
    const room = rooms.find(r => r.id.toLowerCase() === want) || rooms.find(r => r.name.trim().toLowerCase() === want) || rooms[0];
    s.pads.push({ ...structuredClone(p), id: Date.now().toString(36) + n, room: room.id });
  });
  return pads.length;
}
const padOf = (s: Settings, widgetId: string) => s.pads.find(p => 'pad:' + p.id === widgetId);
export function deletePad(s: Settings, widgetId: string): void {
  s.pads = s.pads.filter(p => 'pad:' + p.id !== widgetId);
  for (const store of [s.layout, s.layoutCard]) for (const l of Object.values(store)) { delete l.size?.[widgetId]; delete l.q8?.[widgetId]; delete l.q4?.[widgetId]; }
}
/** Zapisuje przycisk na pozycji `index` (−1 = dopisz na końcu); `null` usuwa. */
export function setPadButton(s: Settings, widgetId: string, index: number, button: PadButton | null): void {
  const pad = padOf(s, widgetId);
  if (!pad) return;
  if (button === null) pad.items.splice(index, 1);
  else if (index < 0 || index >= pad.items.length) pad.items.push(button);
  else pad.items[index] = button;
}
export function movePadButton(s: Settings, widgetId: string, index: number, by: number): number {
  const pad = padOf(s, widgetId), to = index + by;
  if (!pad || to < 0 || to >= pad.items.length) return index;
  [pad.items[index], pad.items[to]] = [pad.items[to], pad.items[index]];
  return to;
}
export function setPadMeta(s: Settings, widgetId: string, meta: { name?: string; cols?: number; entity?: string; icon?: number; show?: PadShow; bare?: boolean }): void {
  const pad = padOf(s, widgetId);
  if (!pad) return;
  if (meta.name !== undefined) pad.name = meta.name;
  if (meta.show) { if (meta.show === 'icon') delete pad.show; else pad.show = meta.show; }
  if (meta.bare !== undefined) { if (meta.bare) pad.bare = true; else delete pad.bare; }
  if (meta.cols) pad.cols = Math.max(1, Math.min(6, meta.cols | 0));
  if (meta.icon) { if (meta.icon === PAD_ICON_DEFAULT) delete pad.icon; else pad.icon = Math.max(16, Math.min(96, Math.round(meta.icon))); }
  if (meta.entity !== undefined) { if (meta.entity) pad.entity = meta.entity; else delete pad.entity; }
}
