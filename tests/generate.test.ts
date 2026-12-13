import { describe, expect, it } from 'vitest';
import type { HassEntities } from 'home-assistant-js-websocket';
// @ts-expect-error — wspólny zestaw testowy w czystym JS (używa go też serwer mock)
import { AREAS, DEVICES, ENTITIES, SETTINGS, STATES } from '../mock/fixture.mjs';
import { buildDashboard, hashAccent, type HaSnapshot, type RegEntry } from '../src/model/generate';
import { normalizeLegacy } from '../src/model/legacy';

const snapshot = (): HaSnapshot => ({
  areas: AREAS,
  devArea: Object.fromEntries(DEVICES.map((d: { id: string; area_id: string }) => [d.id, d.area_id])),
  entReg: Object.fromEntries((ENTITIES as RegEntry[]).map(e => [e.entity_id, e])),
  states: Object.fromEntries(Object.entries(STATES as Record<string, { s: string; a: object }>)
    .map(([id, st]) => [id, { entity_id: id, state: st.s, attributes: st.a, last_changed: '', last_updated: '', context: { id: '', parent_id: null, user_id: null } }])) as HassEntities,
});
const build = (settings: unknown = null) => buildDashboard(snapshot(), normalizeLegacy(settings), 'pl');
const ids = (ws: { id: string }[]) => ws.map(w => w.id);

describe('buildDashboard — bez ustawień (nowy użytkownik)', () => {
  const d = build();
  it('pokoje z obszarów HA, alfabetycznie', () => {
    expect(ids(d.views)).toEqual(['kuchnia', 'salon', 'sypialnia']);
  });
  it('encje bez obszaru i diagnostyczne są pominięte', () => {
    const all = d.views.flatMap(v => ids(v.widgets));
    expect(all).not.toContain('light.bez_obszaru');
    expect(all).not.toContain('sensor.kuchnia_czajnik_rssi');
  });
  it('termostat, roleta, odtwarzacz i kamera z obszarów dostają własne widżety', () => {
    const types = Object.fromEntries(d.views.flatMap(v => v.widgets).map(w => [w.id, w.type]));
    expect(types).toMatchObject({ 'climate.salon': 'climate', 'cover.salon_roleta': 'cover', 'media_player.salon_tv': 'media', 'camera.sypialnia_kamera': 'camera' });
    const w = d.views.find(v => v.id === 'salon')!.widgets;
    expect(w.find(x => x.id === 'media_player.salon_tv')).toMatchObject({ w: 4, h: 2, options: { plainable: true } });
    expect(w.find(x => x.id === 'climate.salon')!.options).toBeUndefined();     // termostat nie ma postaci „zwykły kafelek”
    expect(types['weather.dom']).toBeUndefined();
    expect(types['remote.salon_tv']).toBeUndefined();
  });
  it('głośniki pokoju to jego odtwarzacze — także niewidoczne jako widżet', () => {
    expect(d.views.find(v => v.id === 'salon')!.speakers).toEqual(['media_player.salon_tv']);
    expect(build({ schema: 3, vis: { 'media_player.salon_tv': false } }).views.find(v => v.id === 'salon')!.speakers).toEqual(['media_player.salon_tv']);
    expect(d.views.find(v => v.id === 'kuchnia')!.speakers).toEqual([]);
  });
  it('obszar encji bierze się z urządzenia', () => {
    const kuchnia = d.views.find(v => v.id === 'kuchnia')!;
    expect(ids(kuchnia.widgets)).toContain('switch.kuchnia_czajnik');
    expect(kuchnia.widgets.find(w => w.id === 'sensor.kuchnia_czajnik_moc')?.type).toBe('sensor');
  });
  it('nazwa bez nazwy pokoju na początku', () => {
    const salon = d.views.find(v => v.id === 'salon')!;
    expect(salon.widgets.find(w => w.id === 'light.salon_tasma_led')?.label).toBe('Taśma LED');
  });
  it('kafelki poziome: światło z jasnością 4×1, reszta 2×1; światła przed przełącznikami', () => {
    const salon = d.views.find(v => v.id === 'salon')!;
    const grid = salon.widgets.filter(w => w.type === 'tile');
    expect(ids(grid)).toEqual(['light.salon_lampka', 'light.salon_sufit', 'light.salon_tasma_led', 'switch.salon_gniazdko']);
    expect([grid[0].w, grid[0].h]).toEqual([4, 1]);
    expect([grid[3].w, grid[3].h]).toEqual([2, 1]);
  });
  it('czujniki: znane klasy w stałej kolejności, obecność na końcu; scena HA jako chip', () => {
    const salon = d.views.find(v => v.id === 'salon')!;
    expect(ids(salon.widgets.filter(w => w.type === 'sensor')))
      .toEqual(['sensor.salon_temperatura', 'sensor.salon_wilgotnosc', 'binary_sensor.salon_ruch']);
    expect(salon.widgets.find(w => w.id === 'scene.salon_film')?.type).toBe('scene');
  });
  it('kolor pokoju zależy od id, nie od kolejności', () => {
    expect(d.views.find(v => v.id === 'salon')!.accent).toBe(hashAccent('salon'));
  });
});

describe('buildDashboard — import ustawień ControlHome 1 (tryb kart)', () => {
  const d = build(SETTINGS.card);
  const salon = d.views.find(v => v.id === 'salon')!;
  it('kolejność pokoi z ustawień, własny pokój widoczny nawet pusty', () => {
    expect(ids(d.views)).toEqual(['salon', 'sypialnia', 'kuchnia', 'c1']);
    expect(d.views[3]).toMatchObject({ name: 'Ogród', icon: 'mdi:flower', areaId: undefined, widgets: [] });
  });
  it('akcent, przezroczystość i motyw', () => {
    expect(d.views.find(v => v.id === 'kuchnia')!.accent).toBe('#6EC2B6');
    expect(salon.transparency).toBe(30);
    expect(d.theme).toMatchObject({ tileStyle: 'card', glow: true });
  });
  it('światła i przełączniki jako karty z grafiką; wentylator zostaje kafelkiem', () => {
    const card = (id: string) => salon.widgets.find(w => w.id === id)!;
    expect(card('light.salon_sufit')).toMatchObject({ type: 'light-card', w: 2, h: 3, options: { icon: 'bulb' } });
    expect(card('light.salon_tasma_led').options?.icon).toBe('strip');
    expect(card('switch.salon_gniazdko')).toMatchObject({ type: 'light-card', w: 2, h: 2, options: { icon: 'switch' } });
    expect(d.views.find(v => v.id === 'kuchnia')!.widgets.find(w => w.id === 'fan.kuchnia_okap')?.type).toBe('tile');
    expect(d.views.find(v => v.id === 'sypialnia')!.widgets.find(w => w.id === 'light.sypialnia_lampki')?.options?.icon).toBe('group');
  });
  it('pozycje i separator z układu kart', () => {
    expect(salon.widgets.find(w => w.id === 'light.salon_tasma_led')!.pos.wide).toEqual([3, 1]);
    expect(salon.widgets.find(w => w.id === 'sep:a1')).toMatchObject({ type: 'separator', label: 'Gniazdka', w: 8, pos: { wide: [1, 7] } });
  });
  it('encje dodane ręcznie trafiają do pokoju; plakietka czasowa i własna scena', () => {
    expect(salon.widgets.find(w => w.id === 'binary_sensor.dzwonek')).toMatchObject({ type: 'sensor', options: { kind: 'info', timedBadge: true } });
    expect(salon.widgets.find(w => w.id === 'climate.salon')?.type).toBe('sensor');
    expect(salon.widgets.find(w => w.id === 'scene:s1')).toMatchObject({ label: 'Wieczór', options: { custom: true, active: true } });
  });
});

describe('buildDashboard — odporność', () => {
  it('stary zapis pozycji w pełnych wierszach przelicza na połówki', () => {
    const d = build({ layout: { salon: { pos8: { 'light.salon_sufit': [3, 2] } } } });
    expect(d.views.find(v => v.id === 'salon')!.widgets.find(w => w.id === 'light.salon_sufit')!.pos.wide).toEqual([3, 3]);
  });
  it('śmieci w ustawieniach nie wywracają budowania', () => {
    expect(() => build({ layout: 'x', customRooms: 5, roomOrder: null, bg: 'y', vis: [] })).not.toThrow();
    expect(() => build('zepsute')).not.toThrow();
  });
  it('ukrycie encji w ustawieniach działa', () => {
    const d = build({ vis: { 'light.salon_sufit': false, 'light.bez_obszaru': true } });
    expect(d.views.flatMap(v => ids(v.widgets))).not.toContain('light.salon_sufit');
    expect(d.views.at(-1)).toMatchObject({ id: '_none', name: 'Bez obszaru' });
  });
});

describe('etap 6 — nowe widżety a stare ustawienia', () => {
  const widget = (d: ReturnType<typeof build>, id: string) => d.views.flatMap(v => v.widgets).find(w => w.id === id);
  it('ustawienia ControlHome 1: nic nowego nie pojawia się samo, dodane ręcznie zostają po staremu', () => {
    const d = build({ ...SETTINGS.card, extra: { ...SETTINGS.card.extra, 'cover.salon_roleta': 'salon' } });
    expect(widget(d, 'media_player.salon_tv')).toBeUndefined();
    expect(widget(d, 'camera.sypialnia_kamera')).toBeUndefined();
    expect(widget(d, 'climate.salon')).toMatchObject({ type: 'sensor', options: { kind: 'info' } });
    expect(widget(d, 'cover.salon_roleta')).toMatchObject({ type: 'tile', options: { plainable: true } });
  });
  it('encja oznaczona jako „po staremu” zostaje kafelkiem, bez oznaczenia jest widżetem', () => {
    const s = { schema: 3, extra: { 'cover.salon_roleta': 'kuchnia' } };
    expect(widget(build(s), 'cover.salon_roleta')).toMatchObject({ type: 'cover', w: 2, h: 2 });
    expect(widget(build({ ...s, plain: { 'cover.salon_roleta': true } }), 'cover.salon_roleta')!.type).toBe('tile');
    // roleta z obszaru oznaczona „po staremu” i niedodana ręcznie znika (tak było przed etapem 6)
    expect(widget(build({ schema: 3, plain: { 'cover.salon_roleta': true } }), 'cover.salon_roleta')).toBeUndefined();
  });
  it('wyłączone „pokazuj same”: tylko encje dodane ręcznie', () => {
    const d = build({ schema: 3, autoRich: false, extra: { 'camera.sypialnia_kamera': 'salon' } });
    expect(widget(d, 'climate.salon')).toBeUndefined();
    expect(widget(d, 'camera.sypialnia_kamera')).toMatchObject({ type: 'camera', w: 4, h: 3 });
    expect(d.views.find(v => v.id === 'salon')!.widgets.some(w => w.id === 'camera.sypialnia_kamera')).toBe(true);
  });
  it('rozmiar widżetu: zapisany jest przycinany do minimum typu, wysokość do 8 wierszy', () => {
    const d = build({ schema: 3, layout: { salon: { size: { 'climate.salon': [1, 1], 'media_player.salon_tv': [8, 20] } } } });
    expect(widget(d, 'climate.salon')).toMatchObject({ w: 2, h: 2 });
    expect(widget(d, 'media_player.salon_tv')).toMatchObject({ w: 8, h: 8 });
  });
  it('pilot jest widżetem pokoju; pokój bez encji, ale z pilotem, jest widoczny', () => {
    const pad = { id: 'p1', room: 'salon', name: 'TV', entity: 'remote.salon_tv', cols: 3, items: [{ a: 'cmd:home' }, { a: '' }, { a: 'cmd:up' }, { a: 'cmd:down' }] };
    const d = build({ schema: 3, pads: [pad, { ...pad, id: 'p2', room: 'garaz', name: 'Brama' }], customRooms: [] });
    expect(widget(d, 'pad:p1')).toMatchObject({ type: 'remote', label: 'TV', entity: 'remote.salon_tv', w: 3, h: 3, options: { pad: { cols: 3 } } });
    expect(d.rooms.find(r => r.id === 'salon')!.count).toBeGreaterThan(0);
    expect(widget(d, 'pad:p2')).toBeUndefined();      // pokój nie istnieje (ani obszar, ani własny) — pilot czeka
  });
});
