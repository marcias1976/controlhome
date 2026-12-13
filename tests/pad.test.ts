import { describe, expect, it } from 'vitest';
import type { HassEntities } from 'home-assistant-js-websocket';
import { PAD_TEMPLATES, addPad, deletePad, movePadButton, setPadButton, setPadMeta, setPlain } from '../src/model/edit';
import { migrateSettings } from '../src/model/legacy';
import { padCall, padKind } from '../src/model/pad';

const states = { 'media_player.tv': { state: 'playing', attributes: { is_volume_muted: true } } } as unknown as HassEntities;

describe('pilot — przycisk → usługa HA', () => {
  it('komenda idzie do encji pilota przez remote.send_command', () => {
    expect(padCall({ entity: 'remote.tv' }, { a: 'cmd:DPAD_UP' }, states)).toEqual({ domain: 'remote', service: 'send_command', data: { command: 'DPAD_UP' }, entity: 'remote.tv' });
  });
  it('dla odtwarzacza komendy są tłumaczone na jego usługi', () => {
    expect(padCall({ entity: 'media_player.tv' }, { a: 'cmd:play_pause' }, states)).toMatchObject({ domain: 'media_player', service: 'media_play_pause', entity: 'media_player.tv' });
    expect(padCall({ entity: 'media_player.tv' }, { a: 'cmd:mute' }, states)).toMatchObject({ service: 'volume_mute', data: { is_volume_muted: false } });
    expect(padCall({ entity: 'media_player.tv' }, { a: 'cmd:DPAD_UP' }, states)).toBe('badCommand');
  });
  it('komenda bez encji pilota to błąd, a nie wywołanie', () => {
    expect(padCall({}, { a: 'cmd:home' }, states)).toBe('noEntity');
    expect(padCall({ entity: 'light.x' }, { a: 'cmd:home' }, states)).toBe('badCommand');
  });
  it('encja: skrypt/scena/przycisk = uruchom, automatyzacja = wyzwól, reszta = przełącz', () => {
    expect(padCall({}, { a: 'ent:script.film' }, states)).toMatchObject({ domain: 'script', service: 'turn_on', entity: 'script.film' });
    expect(padCall({}, { a: 'ent:button.x' }, states)).toMatchObject({ domain: 'button', service: 'press' });
    expect(padCall({}, { a: 'ent:automation.x' }, states)).toMatchObject({ domain: 'automation', service: 'trigger' });
    expect(padCall({}, { a: 'ent:switch.x' }, states)).toMatchObject({ domain: 'homeassistant', service: 'toggle', entity: 'switch.x' });
    expect(padCall({}, { a: 'ent:zle' }, states)).toBe('noEntity');
  });
  it('dowolna usługa z danymi JSON; śmieci są odrzucane', () => {
    expect(padCall({}, { a: 'svc:mqtt.publish|{"topic":"ir/set","payload":"{\\"code\\":\\"A|B\\"}"}' }, states))
      .toEqual({ domain: 'mqtt', service: 'publish', data: { topic: 'ir/set', payload: '{"code":"A|B"}' } });
    expect(padCall({}, { a: 'svc:script.reload' }, states)).toEqual({ domain: 'script', service: 'reload', data: {} });
    for (const a of ['svc:zle', 'svc:a.b|{zle', 'svc:a.b|[1]', 'svc:A.b', 'svc:a.b c']) expect(padCall({}, { a }, states)).toBe('badService');
  });
  it('puste pole nic nie robi', () => {
    expect(padCall({ entity: 'remote.tv' }, { a: '' }, states)).toBe('empty');
    expect([padKind('cmd:x'), padKind('ent:a.b'), padKind('svc:a.b'), padKind('')]).toEqual(['cmd', 'ent', 'svc', 'empty']);
  });
  it('każdy przycisk gotowych układów daje poprawne wywołanie', () => {
    for (const [name, tpl] of Object.entries(PAD_TEMPLATES)) {
      const entity = name === 'media' ? 'media_player.tv' : 'remote.tv';
      for (const b of tpl.items) if (b.a) expect(typeof padCall({ entity }, b, states), `${name} ${b.a}`).toBe('object');
    }
  });
});

describe('pilot — edycja', () => {
  it('dodanie z układu, zmiana przycisków, przesuwanie, usunięcie', () => {
    const s = migrateSettings({ schema: 3 });
    const id = addPad(s, 'salon', 'TV', 'appletv', 'remote.tv');
    expect(s.pads[0]).toMatchObject({ room: 'salon', name: 'TV', entity: 'remote.tv', cols: 3 });
    expect(s.pads[0].items).toHaveLength(12);
    expect(s.pads[0].items).not.toBe(PAD_TEMPLATES.appletv.items);          // kopia, nie wspólna tablica
    setPadButton(s, id, 0, { a: 'ent:script.x', l: 'Film' });
    setPadButton(s, id, -1, { a: 'cmd:top_menu' });
    expect(s.pads[0].items[0]).toEqual({ a: 'ent:script.x', l: 'Film' });
    expect(s.pads[0].items).toHaveLength(13);
    expect(movePadButton(s, id, 0, 1)).toBe(1);
    expect(s.pads[0].items[1].l).toBe('Film');
    expect(movePadButton(s, id, 0, -1)).toBe(0);                             // poza zakresem — bez zmian
    setPadButton(s, id, 1, null);
    expect(s.pads[0].items).toHaveLength(12);
    setPadMeta(s, id, { name: 'Telewizor', cols: 9, entity: '' });
    expect(s.pads[0]).toMatchObject({ name: 'Telewizor', cols: 6 });
    expect('entity' in s.pads[0]).toBe(false);
    s.layout.salon = { size: { [id]: [3, 4] }, q8: { [id]: [1, 1] } };
    deletePad(s, id);
    expect(s.pads).toEqual([]);
    expect(s.layout.salon).toEqual({ size: {}, q8: {} });
    expect(PAD_TEMPLATES.appletv.items[0].a).toBe('cmd:home');               // szablon nietknięty
  });
  it('kafelek ↔ widżet: przełączenie czyści zapisany rozmiar (inne minimum)', () => {
    const s = migrateSettings({ schema: 3, layout: { salon: { size: { 'cover.a': [1, 1] } } } });
    setPlain(s, 'cover.a', true);
    expect(s.plain).toEqual({ 'cover.a': true });
    expect(s.layout.salon.size).toEqual({});
    setPlain(s, 'cover.a', false);
    expect(s.plain).toEqual({});
  });
});

import { parsePads } from '../src/model/legacy';
import { importPads } from '../src/model/edit';
describe('plik z samymi pilotami', () => {
  const file = JSON.stringify({ format: 'controlhome-pads', pads: [
    { id: 'a', room: 'Salon', name: 'TV', cols: 3, items: [{ a: 'svc:mqtt.publish|{"topic":"t","payload":"{\\"x\\":1}"}', l: 'P', zle: 1 }] },
    { id: 'b', room: 'nie ma', name: 'Inny', cols: 3, items: [] }, { bez: 'pól' }] });
  it('przyjmuje tylko swój format i poprawne wpisy', () => {
    expect(parsePads('{"format":"inny","pads":[]}')).toBeNull();
    expect(parsePads('x')).toBeNull();
    const pads = parsePads(file)!;
    expect(pads.map(p => p.name)).toEqual(['TV', 'Inny']);
    expect(pads[0].items[0]).toEqual({ a: 'svc:mqtt.publish|{"topic":"t","payload":"{\\"x\\":1}"}', l: 'P' });
  });
  it('dokłada piloty: pokój po nazwie, nieznany → pierwszy; istniejące zostają', () => {
    const s = migrateSettings({ schema: 3, pads: [{ id: 'old', room: 'kuchnia', name: 'Stary', cols: 3, items: [] }] });
    importPads(s, parsePads(file)!, [{ id: 'kuchnia', name: 'Kuchnia' }, { id: 'salon', name: 'Salon' }]);
    expect(s.pads.map(p => [p.name, p.room])).toEqual([['Stary', 'kuchnia'], ['TV', 'salon'], ['Inny', 'kuchnia']]);
    expect(new Set(s.pads.map(p => p.id)).size).toBe(3);
  });
  it('przycisk z kodem podczerwieni daje mqtt.publish', () => {
    const call = padCall({}, parsePads(file)![0].items[0], {});
    expect(call).toMatchObject({ domain: 'mqtt', service: 'publish', data: { topic: 't', payload: '{"x":1}' } });
  });
});
