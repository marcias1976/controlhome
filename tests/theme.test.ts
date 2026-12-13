import { describe, expect, it } from 'vitest';
import { normalizeLegacy } from '../src/model/legacy';
import {
  DEFAULT_THEME, THEMES, applyLook, captureLook, matchingTheme, normHex, normalizeLook, normalizeTheme, parseLook, themeVars,
} from '../src/model/theme';

describe('motyw', () => {
  it('domyślny motyw nie ustawia żadnej zmiennej CSS (ekran jak w ControlHome 1)', () => {
    expect(themeVars(DEFAULT_THEME)).toEqual({});
    expect(normalizeLegacy(null).theme).toBeNull();
  });

  it('ustawia tylko zmienne tokenów, które się różnią', () => {
    const v = themeVars({ ...DEFAULT_THEME, accent: '#38bdf8', radius: 11 });
    expect(Object.keys(v).sort()).toEqual(['--accent', '--accent-dim', '--ch-radius-narrow', '--radius', '--tile-in-r']);
    expect(v['--radius']).toBe('11px');
    expect(v['--tile-in-r']).toBe('7px');
    expect(themeVars({ ...DEFAULT_THEME, uiRadius: 6 })).toEqual({ '--ui-r': '6px' });
    expect(v['--ch-radius-narrow']).toBe('9px');
  });

  it('każdy gotowy motyw jest poprawny, ma unikalny identyfikator i rozpoznaje sam siebie', () => {
    expect(new Set(THEMES.map(t => t.base)).size).toBe(THEMES.length);
    for (const th of THEMES) {
      expect(normalizeTheme(th)).toEqual(th);
      expect(matchingTheme(th)).toBe(th.base);
    }
    expect(matchingTheme({ ...DEFAULT_THEME, accent: '#123456' })).toBeNull();
  });

  it('normHex przyjmuje zapisy skrócone i odrzuca śmieci', () => {
    expect(normHex('#ABC')).toBe('#aabbcc');
    expect(normHex('F2C94C')).toBe('#f2c94c');
    for (const bad of ['', '#12', 'red', '#gggggg', 'url(x)', null, 5]) expect(normHex(bad)).toBeNull();
  });

  it('zepsuty zapis motywu jest naprawiany, a wartości przycinane do zakresów', () => {
    const th = normalizeTheme({ accent: 'javascript:1', surface: '#000', aurora: ['#fff', 7], radius: 999, textScale: 'x', font: 'comic', glow: -5 })!;
    expect(th.accent).toBe(DEFAULT_THEME.accent);
    expect(th.surface).toBe('#000000');
    expect(th.aurora).toEqual(['#ffffff', ...DEFAULT_THEME.aurora.slice(1)]);
    expect(th).toMatchObject({ radius: 32, textScale: 100, font: 'inter', glow: 0 });
    expect(normalizeTheme('x')).toBeNull();
  });
});

describe('wygląd (zapis / eksport / import)', () => {
  const settings = () => normalizeLegacy({
    accents: { salon: '#ff0000', kuchnia: '#00ff00' }, transp: { salon: 20 }, transpAll: 10,
    bg: { blur: 30, dim: 0.5 }, glow: false, tileStyle: 'card', theme: THEMES[1],
    layoutCard: { salon: { q8: { 'light.a': [1, 1] } } }, vis: { 'light.x': false },
  });
  const rooms = [{ id: 'salon', accent: '#ff0000' }, { id: 'kuchnia', accent: '#00ff00' }];

  it('eksport → plik → import odtwarza ten sam wygląd', () => {
    const look = captureLook(settings(), rooms, 'Mój');
    const back = parseLook(JSON.stringify(look))!;
    expect(back).toEqual(look);
    const target = normalizeLegacy(null);
    applyLook(target, back, ['salon', 'kuchnia']);
    expect(target).toMatchObject({ accents: { salon: '#ff0000', kuchnia: '#00ff00' }, transp: { salon: 20 }, glow: false, tileStyle: 'card', bg: { blur: 30, dim: 0.5 } });
    expect(target.theme).toEqual(THEMES[1]);
  });

  it('wygląd nie rusza układu ani widoczności encji', () => {
    const s = settings();
    applyLook(s, captureLook(normalizeLegacy(null), []), ['salon']);
    expect(s.layoutCard.salon.q8).toEqual({ 'light.a': [1, 1] });
    expect(s.vis).toEqual({ 'light.x': false });
    expect(s.theme).toBeNull();                 // domyślny motyw zapisuje się jako „brak”
  });

  it('w innym domu pokoje dostają kolory z palety po kolei', () => {
    const target = normalizeLegacy(null);
    applyLook(target, captureLook(settings(), rooms), ['a', 'b', 'c']);
    expect(target.accents).toEqual({ a: '#ff0000', b: '#00ff00', c: '#ff0000' });
    expect(target.transp).toEqual({ a: 10, b: 10, c: 10 });
  });

  it('odrzuca pliki, które nie są wyglądem, i czyści niebezpieczne pola', () => {
    expect(parseLook('nie json')).toBeNull();
    expect(parseLook('{"format":"cos-innego","version":1}')).toBeNull();
    expect(parseLook('{"format":"controlhome-look","version":2}')).toBeNull();
    const look = normalizeLook({
      format: 'controlhome-look', version: 1, wallpaper: 'https://evil.example/x.png',
      accents: { salon: 'red', kuchnia: '#0f0' }, transp: { salon: 500 }, palette: ['#fff', 'x'], bg: { blur: -3, dim: 9 },
    })!;
    expect(look.wallpaper).toBeUndefined();     // tylko obraz osadzony w pliku, żadnych adresów
    expect(look.accents).toEqual({ kuchnia: '#00ff00' });
    expect(look.transp).toEqual({ salon: 80 });
    expect(look.palette).toEqual(['#ffffff']);
    expect(look.bg).toEqual({ blur: 0, dim: 0.8 });
    expect(normalizeLook({ format: 'controlhome-look', version: 1, wallpaper: 'data:image/svg+xml;base64,AAAA' })!.wallpaper).toBeUndefined();
    expect(normalizeLook({ format: 'controlhome-look', version: 1, wallpaper: 'data:image/jpeg;base64,AAAA' })!.wallpaper).toBe('data:image/jpeg;base64,AAAA');
  });

  it('zapisane wyglądy przechodzą przez normalizację ustawień', () => {
    const look = captureLook(settings(), rooms);
    const s = normalizeLegacy({ looks: [{ id: 'l1', name: 'A', look }, { id: 'l2', name: 'B', look: { format: 'x' } }, null] });
    expect(s.looks).toEqual([{ id: 'l1', name: 'A', look }]);
  });
});
