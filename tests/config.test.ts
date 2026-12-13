import { describe, expect, it } from 'vitest';
import type { HassEntities } from 'home-assistant-js-websocket';
// @ts-expect-error — wspólny zestaw testowy w czystym JS
import { AREAS, DEVICES, ENTITIES, SETTINGS, STATES } from '../mock/fixture.mjs';
import { addRoom, deleteRoom, renameRoom, setRoomHidden, setRoomIcon } from '../src/model/edit';
import { buildDashboard, type HaSnapshot, type RegEntry } from '../src/model/generate';
import { CONFIG_SCHEMA, exportConfig, migrateSettings, parseConfig, schemaOf, type Settings } from '../src/model/legacy';

const ha: HaSnapshot = {
  areas: AREAS,
  devArea: Object.fromEntries(DEVICES.map((d: { id: string; area_id: string }) => [d.id, d.area_id])),
  entReg: Object.fromEntries((ENTITIES as RegEntry[]).map(e => [e.entity_id, e])),
  states: Object.fromEntries(Object.entries(STATES as Record<string, { s: string; a: object }>)
    .map(([id, st]) => [id, { entity_id: id, state: st.s, attributes: st.a, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }])) as HassEntities,
};
const dash = (s: Settings) => buildDashboard(ha, s, 'pl');

describe('migracja ustawień', () => {
  it('ustawienia ControlHome 1 (bez pola schema) → bieżący schemat, na kopii', () => {
    expect(schemaOf(SETTINGS.card)).toBe(1);
    const s = migrateSettings(SETTINGS.card);
    expect(s.schema).toBe(CONFIG_SCHEMA);
    expect(s.layoutCard.salon.q8).toEqual(SETTINGS.card.layoutCard.salon.q8);
    expect(s.customRooms).toEqual(SETTINGS.card.customRooms);
    expect('schema' in SETTINGS.card).toBe(false);
    s.layoutCard.salon.q8!['light.salon_sufit'] = [5, 5];
    expect(SETTINGS.card.layoutCard.salon.q8['light.salon_sufit']).toEqual([1, 1]);
  });

  it('migracja jest stabilna: drugi przebieg niczego nie zmienia, a ekran zostaje ten sam', () => {
    const once = migrateSettings(SETTINGS.card), twice = migrateSettings(once);
    expect(twice).toEqual(once);
    expect(dash(twice)).toEqual(dash(once));
  });

  it('pola, których wersja 2 nie zna (presety v1, piloty v1), odpadają; timery i ustawienia mowy v1 zostają', () => {
    const s = migrateSettings({ ...SETTINGS.card, offTimers: { 'light.x': 1, zle: 'x' }, tts: { engine: 'tts.a', target: { salon: 'media_player.x' }, volume: { salon: 40, zle: 'x' } },
      preset: 'p1', presetBase: 'p1', remotes: { atv: {} }, irCodes: {}, cos: 1 }) as unknown as Record<string, unknown>;
    for (const k of ['preset', 'presetBase', 'remotes', 'irCodes', 'cos']) expect(k in s).toBe(false);
    expect(s.offTimers).toEqual({ 'light.x': 1 });
    expect(s.tts).toEqual({ engine: 'tts.a', target: { salon: 'media_player.x' }, volume: { salon: 40 } });
  });

  it('schemat 2 → 3: ekran zostaje taki sam — nowe typy nie pokazują się same, dodane ręcznie zostają po staremu', () => {
    for (const old of [SETTINGS.card, { ...SETTINGS.card, schema: 2 }]) {
      const s = migrateSettings({ ...old, extra: { 'cover.a': 'salon', 'media_player.b': 'salon', 'climate.c': 'salon', 'camera.d': 'salon', 'sensor.e': 'salon' } });
      expect(s.autoRich).toBe(false);
      expect(s.plain).toEqual({ 'cover.a': true, 'media_player.b': true, 'climate.c': true, 'camera.d': true });
    }
    // nowy użytkownik i zapis w schemacie 3
    expect(migrateSettings(null)).toMatchObject({ autoRich: true, plain: {}, pads: [], offTimers: {}, weather: null });
    const s3 = migrateSettings({ schema: 3, extra: { 'cover.a': 'salon' }, plain: { 'cover.x': true, 'cover.y': false }, autoRich: false, weather: 'weather.dom' });
    expect(s3).toMatchObject({ autoRich: false, plain: { 'cover.x': true }, weather: 'weather.dom' });
    expect(migrateSettings({ schema: 3 }).autoRich).toBe(true);
  });

  it('piloty: zostają tylko poprawne, przyciski bez śmieci', () => {
    const s = migrateSettings({ schema: 3, pads: [
      { id: 'p', room: 'salon', name: 'TV', entity: 'remote.tv', cols: 99, items: [{ a: 'cmd:home', l: 'Home', i: 'home', s: 'nav', x: 1 }, { l: 'bez akcji' }, 'śmieć'] },
      { id: 'bez-pokoju', items: [] }, null, 'x',
    ] });
    expect(s.pads).toEqual([{ id: 'p', room: 'salon', name: 'TV', entity: 'remote.tv', cols: 6, items: [{ a: 'cmd:home', l: 'Home', i: 'home', s: 'nav' }, { a: '', l: 'bez akcji' }] }]);
  });

  it('bardzo stary zapis w pełnych wierszach (pos8/pos4) jest przeliczany raz, przy migracji', () => {
    const s = migrateSettings({ layout: { salon: { pos8: { 'light.a': [3, 2] }, pos4: { 'light.a': [1, 3] } } } });
    expect(s.layout.salon).toEqual({ q8: { 'light.a': [3, 3] }, q4: { 'light.a': [1, 5] } });
    // nowszy zapis w połówkach ma pierwszeństwo przed starym
    expect(migrateSettings({ layout: { salon: { q8: { 'light.a': [2, 2] }, pos8: { 'light.a': [3, 2] } } } }).layout.salon.q8).toEqual({ 'light.a': [2, 2] });
  });

  it('śmieci w zapisie nie wywracają aplikacji', () => {
    for (const bad of [null, 5, 'x', [], { layout: 7, customRooms: [null, { id: 1 }, { id: 'c1', name: 'Ok' }], roomOrder: [1, 'salon'], extra: { a: 5, b: 'salon' }, layoutCard: { salon: { q8: { x: 'zle', y: [1, 2] }, seps: [null, { id: 'a', label: 3 }] } } }]) {
      const s = migrateSettings(bad);
      expect(s.schema).toBe(CONFIG_SCHEMA);
      expect(() => dash(s)).not.toThrow();
    }
    const s = migrateSettings({ customRooms: [null, { id: 1 }, { id: 'c1', name: 'Ok' }], roomOrder: [1, 'salon'], extra: { a: 5, b: 'salon' }, layoutCard: { salon: { q8: { x: 'zle', y: [1, 2] }, seps: [null, { id: 'a', label: 3 }] } } });
    expect(s.customRooms).toEqual([{ id: 'c1', name: 'Ok' }]);
    expect(s.roomOrder).toEqual(['salon']);
    expect(s.extra).toEqual({ b: 'salon' });
    expect(s.layoutCard.salon).toEqual({ q8: { y: [1, 2] }, seps: [{ id: 'a' }] });
  });
});

describe('kopia konfiguracji', () => {
  it('eksport → plik → import daje tę samą konfigurację', () => {
    const s = migrateSettings(SETTINGS.card);
    const file = exportConfig(s, new Date('2026-12-12T10:00:00Z'));
    expect(file).toMatchObject({ format: 'controlhome-config', schema: CONFIG_SCHEMA, exported: '2026-12-12T10:00:00.000Z' });
    expect(parseConfig(JSON.stringify(file))).toEqual(s);
  });
  it('odrzuca obce pliki i kopie z nowszej wersji', () => {
    expect(parseConfig('x')).toBeNull();
    expect(parseConfig('{"format":"controlhome-look","version":1}')).toBeNull();
    expect(parseConfig('{"format":"controlhome-config","settings":[]}')).toBeNull();
    expect(parseConfig(JSON.stringify({ format: 'controlhome-config', settings: { schema: CONFIG_SCHEMA + 1 } }))).toBe('newer');
  });
});

describe('pokoje', () => {
  const fresh = () => migrateSettings(SETTINGS.card);
  const room = (s: Settings, id: string) => dash(s).rooms.find(r => r.id === id);
  const view = (s: Settings, id: string) => dash(s).views.find(v => v.id === id);

  it('lista pokoi obejmuje obszary HA i pokoje własne, z liczbą encji', () => {
    const rooms = dash(fresh()).rooms;
    expect(rooms.map(r => r.id)).toEqual(['salon', 'sypialnia', 'kuchnia', 'c1']);
    expect(room(fresh(), 'c1')).toMatchObject({ name: 'Ogród', custom: true, hidden: false, count: 0 });
    expect(room(fresh(), 'salon')!.count).toBeGreaterThan(4);
  });

  it('nowy pokój jest widoczny od razu, także pusty', () => {
    const s = fresh();
    const id = addRoom(s, 'Balkon', 'mdi:balcony', 'c9');
    expect(view(s, id)).toMatchObject({ name: 'Balkon', icon: 'mdi:balcony', widgets: [] });
  });

  it('nazwa obszaru HA zmienia się tylko w aplikacji; nazwy kafelków dalej są skracane po nazwie z HA', () => {
    const s = fresh();
    const before = view(s, 'salon')!.widgets.map(w => w.label);
    renameRoom(s, 'salon', 'Pokój dzienny');
    expect(view(s, 'salon')!.name).toBe('Pokój dzienny');
    expect(room(s, 'salon')).toMatchObject({ name: 'Pokój dzienny', haName: 'Salon' });
    expect(view(s, 'salon')!.widgets.map(w => w.label)).toEqual(before);
    renameRoom(s, 'salon', '');                       // puste = wróć do nazwy z HA
    expect(room(s, 'salon')).toMatchObject({ name: 'Salon' });
    expect(room(s, 'salon')!.haName).toBeUndefined();
  });

  it('nazwa i ikona pokoju własnego', () => {
    const s = fresh();
    renameRoom(s, 'c1', 'Taras');
    setRoomIcon(s, 'c1', 'mdi:grill');
    expect(view(s, 'c1')).toMatchObject({ name: 'Taras', icon: 'mdi:grill' });
    setRoomIcon(s, 'c1', null);
    expect(view(s, 'c1')!.icon).toBe('mdi:home-outline');
  });

  it('ikona obszaru HA: własna, potem powrót do domyślnej', () => {
    const s = fresh();
    const original = view(s, 'salon')!.icon;
    setRoomIcon(s, 'salon', 'mdi:sofa-outline');
    expect(view(s, 'salon')!.icon).toBe('mdi:sofa-outline');
    setRoomIcon(s, 'salon', null);
    expect(view(s, 'salon')!.icon).toBe(original);
  });

  it('ukryty pokój znika z widoków, ale zostaje na liście i wraca z całym układem', () => {
    const s = fresh();
    const before = view(s, 'salon');
    setRoomHidden(s, 'salon', true);
    expect(view(s, 'salon')).toBeUndefined();
    expect(room(s, 'salon')).toMatchObject({ hidden: true });
    setRoomHidden(s, 'salon', false);
    expect(view(s, 'salon')).toEqual(before);
  });

  it('usunięcie pokoju własnego sprząta po nim; obszaru HA usunąć się nie da', () => {
    const s = fresh();
    s.extra['light.bez_obszaru'] = 'c1';
    s.scenes.c1 = [{ id: 'x', name: 'S' }];
    s.accents.c1 = '#ffffff';
    s.roomOrder.push('c1');
    deleteRoom(s, 'c1');
    expect(room(s, 'c1')).toBeUndefined();
    expect(s.extra['light.bez_obszaru']).toBeUndefined();
    expect(s.scenes.c1).toBeUndefined();
    expect(s.accents.c1).toBeUndefined();
    expect(s.roomOrder).not.toContain('c1');
    deleteRoom(s, 'salon');
    expect(view(s, 'salon')).toBeDefined();
  });
});
