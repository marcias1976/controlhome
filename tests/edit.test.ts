import { describe, expect, it } from 'vitest';
import type { HassEntities } from 'home-assistant-js-websocket';
// @ts-expect-error — wspólny zestaw testowy w czystym JS
import { AREAS, DEVICES, ENTITIES, SETTINGS, STATES } from '../mock/fixture.mjs';
import {
  addEntity, addSeparator, commitPositions, compactLayout, deleteSeparator, hideEntity, layoutOf, removeFromRoom,
  renameSeparator, resetLayout, setCardIcon, setPosition, setRoomOrder, setSize, toggleBadge,
} from '../src/model/edit';
import { buildDashboard, type HaSnapshot, type RegEntry } from '../src/model/generate';
import { normalizeLegacy, type Settings } from '../src/model/legacy';

const ha: HaSnapshot = {
  areas: AREAS,
  devArea: Object.fromEntries(DEVICES.map((d: { id: string; area_id: string }) => [d.id, d.area_id])),
  entReg: Object.fromEntries((ENTITIES as RegEntry[]).map(e => [e.entity_id, e])),
  states: Object.fromEntries(Object.entries(STATES as Record<string, { s: string; a: object }>)
    .map(([id, st]) => [id, { entity_id: id, state: st.s, attributes: st.a, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }])) as HassEntities,
};
const fresh = (v: unknown = SETTINGS.card): Settings => normalizeLegacy(v);
const view = (s: Settings, id = 'salon') => buildDashboard(ha, s, 'pl').views.find(v => v.id === id)!;
const widget = (s: Settings, id: string, room = 'salon') => view(s, room).widgets.find(w => w.id === id);

describe('edycja układu', () => {
  it('normalizeLegacy pracuje na kopii — edycja nie rusza danych źródłowych', () => {
    const s = fresh();
    setSize(s, 'salon', 'light.salon_sufit', 4, 2);
    expect(SETTINGS.card.layoutCard.salon.size['light.salon_sufit']).toEqual([2, 3]);
  });

  it('upuszczenie kafelka na zajęte miejsce: on zostaje, tamten ustępuje, pozycje się utrwalają', () => {
    const s = fresh();
    setPosition(s, 'salon', 'wide', 'light.salon_lampka', [1, 1]);        // na miejsce sufitu
    commitPositions(s, view(s), 'wide', 'light.salon_lampka');
    const q = layoutOf(s, 'salon').q8!;
    expect(q['light.salon_lampka']).toEqual([1, 1]);
    expect(q['light.salon_sufit']).not.toEqual([1, 1]);
    // żadne dwa kafelki nie zajmują tej samej komórki startowej
    const starts = Object.values(q).map(p => p.join());
    expect(new Set(starts).size).toBe(starts.length);
  });

  it('zmiana rozmiaru trafia do widżetu; karta nie zejdzie poniżej 2×2', () => {
    const s = fresh();
    setSize(s, 'salon', 'light.salon_sufit', 4, 2);
    expect(widget(s, 'light.salon_sufit')).toMatchObject({ w: 4, h: 2 });
    setSize(s, 'salon', 'light.salon_sufit', 1, 1);
    expect(widget(s, 'light.salon_sufit')).toMatchObject({ w: 2, h: 2 });
  });

  it('układ kart i kafelków poziomych są rozdzielne', () => {
    const s = fresh();
    setSize(s, 'salon', 'light.salon_sufit', 6, 2);
    s.tileStyle = 'classic';
    expect(widget(s, 'light.salon_sufit')).toMatchObject({ type: 'tile', w: 4, h: 1 });
  });

  it('ukrycie kafelka i przywrócenie przez dodanie', () => {
    const s = fresh();
    hideEntity(s, 'light.salon_sufit');
    expect(widget(s, 'light.salon_sufit')).toBeUndefined();
    addEntity(s, 'light.salon_sufit', 'salon');
    expect(widget(s, 'light.salon_sufit')).toBeDefined();
  });

  it('dodanie encji z innego obszaru przenosi ją do pokoju; usunięcie czujnika dodanego ręcznie cofa przypisanie', () => {
    const s = fresh();
    addEntity(s, 'light.bez_obszaru', 'kuchnia');
    expect(widget(s, 'light.bez_obszaru', 'kuchnia')).toBeDefined();
    removeFromRoom(s, 'binary_sensor.dzwonek');          // był dodany ręcznie do salonu
    expect(s.extra['binary_sensor.dzwonek']).toBeUndefined();
    expect(widget(s, 'binary_sensor.dzwonek')).toBeUndefined();
    removeFromRoom(s, 'sensor.salon_temperatura');       // z obszaru HA → tylko ukryty
    expect(s.vis['sensor.salon_temperatura']).toBe(false);
  });

  it('plakietka czasowa włącza się i wyłącza', () => {
    const s = fresh();
    toggleBadge(s, 'sensor.salon_temperatura');
    expect(widget(s, 'sensor.salon_temperatura')?.options?.timedBadge).toBe(true);
    toggleBadge(s, 'sensor.salon_temperatura');
    expect(widget(s, 'sensor.salon_temperatura')?.options?.timedBadge).toBe(false);
  });

  it('nowy separator ląduje pod wszystkim; podpis; usunięcie zamyka jego połówkę', () => {
    const s = fresh();
    const id = addSeparator(s, view(s), 'wide');
    // gniazdko 2×2 stoi na połówkach 8–11 → separator na 12
    expect(layoutOf(s, 'salon').q8![id]).toEqual([1, 12]);
    renameSeparator(s, 'salon', id, 'Dół');
    expect(widget(s, id)).toMatchObject({ type: 'separator', label: 'Dół' });

    deleteSeparator(s, view(s), 'sep:a1');               // separator „Gniazdka” na połówce 7
    expect(widget(s, 'sep:a1')).toBeUndefined();
    expect(layoutOf(s, 'salon').q8!['switch.salon_gniazdko']).toEqual([1, 7]);   // podjechało o połówkę
    expect(layoutOf(s, 'salon').q8![id]).toEqual([1, 11]);
  });

  it('usunięcie separatora nie przesuwa układu, gdy jego połówkę zajmuje kafelek', () => {
    const s = fresh();
    setPosition(s, 'salon', 'wide', 'sep:a1', [5, 2]);   // obok wysokich kart (połówki 1–6)
    deleteSeparator(s, view(s), 'sep:a1');
    expect(layoutOf(s, 'salon').q8!['switch.salon_gniazdko']).toEqual([1, 8]);
  });

  it('dociśnięcie usuwa puste połówki i zgłasza, gdy nie ma czego usuwać', () => {
    const s = fresh();
    setPosition(s, 'salon', 'wide', 'switch.salon_gniazdko', [1, 14]);
    expect(compactLayout(s, view(s), 'wide')).toBe(true);
    expect(layoutOf(s, 'salon').q8!['switch.salon_gniazdko']).toEqual([1, 8]);
    expect(compactLayout(s, view(s), 'wide')).toBe(false);
  });

  it('ułożenie od nowa kasuje pozycje tylko bieżącego ekranu', () => {
    const s = fresh();
    setPosition(s, 'salon', 'narrow', 'light.salon_sufit', [3, 5]);
    resetLayout(s, 'salon', 'narrow');
    expect(layoutOf(s, 'salon').q4).toBeUndefined();
    expect(layoutOf(s, 'salon').q8!['light.salon_sufit']).toEqual([1, 1]);
  });

  it('kolejność pokoi i grafika karty (domyślna nie jest zapisywana)', () => {
    const s = fresh();
    setRoomOrder(s, ['kuchnia', 'salon', 'sypialnia', 'c1']);
    expect(buildDashboard(ha, s, 'pl').views.map(v => v.id)).toEqual(['kuchnia', 'salon', 'sypialnia', 'c1']);
    setCardIcon(s, 'light.salon_sufit', 'orb', 'bulb');
    expect(widget(s, 'light.salon_sufit')?.options?.icon).toBe('orb');
    setCardIcon(s, 'light.salon_sufit', 'bulb', 'bulb');
    expect(s.cardIcon['light.salon_sufit']).toBeUndefined();
  });
});
