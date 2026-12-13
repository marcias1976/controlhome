import { describe, expect, it } from 'vitest';
import { layoutWidgets } from '../src/model/layout';
import type { Widget } from '../src/model/types';

const tile = (id: string, w = 2, h = 1, pos: Widget['pos'] = {}): Widget => ({ id, type: 'tile', entity: id, w, h, pos });
const sep = (id: string, pos: Widget['pos'] = {}): Widget => ({ id, type: 'separator', w: 8, h: 1, pos });
const at = (m: Map<string, { x: number; y: number }>, id: string) => [m.get(id)!.x, m.get(id)!.y];

describe('layoutWidgets', () => {
  it('układa elementy bez pozycji po kolei, wiersz = 2 połówki', () => {
    const m = layoutWidgets([tile('a'), tile('b'), tile('c', 4), tile('d', 4)], 'wide');
    expect(at(m, 'a')).toEqual([1, 1]);
    expect(at(m, 'b')).toEqual([3, 1]);
    expect(at(m, 'c')).toEqual([5, 1]);
    expect(at(m, 'd')).toEqual([1, 3]);       // nie mieści się w wierszu → następny wiersz
    expect(m.get('a')!.rows).toBe(2);
  });

  it('zostawia zapisane pozycje (luki dozwolone)', () => {
    const m = layoutWidgets([tile('a', 2, 1, { wide: [5, 3] }), tile('b', 2, 1, { wide: [1, 7] })], 'wide');
    expect(at(m, 'a')).toEqual([5, 3]);
    expect(at(m, 'b')).toEqual([1, 7]);
  });

  it('przy kolizji drugi element szuka najbliższego wolnego miejsca', () => {
    const m = layoutWidgets([tile('a', 2, 1, { wide: [1, 1] }), tile('b', 2, 1, { wide: [1, 1] })], 'wide');
    expect(at(m, 'a')).toEqual([1, 1]);
    expect(at(m, 'b')).toEqual([3, 1]);
  });

  it('element przypięty (przeciągany) ma pierwszeństwo', () => {
    const m = layoutWidgets([tile('a', 2, 1, { wide: [1, 1] }), tile('b', 2, 1, { wide: [1, 1] })], 'wide', { fixedId: 'b' });
    expect(at(m, 'b')).toEqual([1, 1]);
    expect(at(m, 'a')).toEqual([3, 1]);
  });

  it('na telefonie przycina szerokość do 4 kolumn i pozycję do siatki', () => {
    const m = layoutWidgets([tile('a', 8, 1, { narrow: [3, 1] })], 'narrow');
    expect(m.get('a')).toEqual({ x: 1, y: 1, w: 4, rows: 2 });
  });

  it('telefon bez własnego układu przejmuje kolejność z komputera', () => {
    const m = layoutWidgets([tile('a', 2, 1, { wide: [1, 3] }), tile('b', 2, 1, { wide: [1, 1] })], 'narrow');
    expect(at(m, 'b')).toEqual([1, 1]);
    expect(at(m, 'a')).toEqual([3, 1]);
  });

  it('separator zajmuje jedną połówkę, a nowe kafelki nie wskakują nad niego', () => {
    const m = layoutWidgets([tile('a'), sep('sep:1'), tile('b')], 'wide');
    expect(m.get('sep:1')).toEqual({ x: 1, y: 3, w: 8, rows: 1 });
    expect(at(m, 'b')).toEqual([1, 4]);
  });

  it('ukryty separator nie zajmuje miejsca, a jego pusta połówka się zwija', () => {
    const items = [tile('a', 2, 1, { wide: [1, 1] }), sep('sep:1', { wide: [1, 3] }), tile('b', 2, 1, { wide: [1, 4] })];
    const m = layoutWidgets(items, 'wide', { hideSeparators: true });
    expect(m.has('sep:1')).toBe(false);
    expect(at(m, 'a')).toEqual([1, 1]);
    expect(at(m, 'b')).toEqual([1, 3]);
  });

  it('nie zwija połówki separatora, jeśli zajmuje ją kafelek', () => {
    const items = [tile('a', 2, 2, { wide: [1, 1] }), sep('sep:1', { wide: [3, 3] }), tile('b', 2, 1, { wide: [5, 5] })];
    const m = layoutWidgets(items, 'wide', { hideSeparators: true });
    expect(at(m, 'b')).toEqual([5, 5]);
  });
});
