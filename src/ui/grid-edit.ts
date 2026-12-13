// Przeciąganie i zmiana rozmiaru kafelków w trybie edycji (pointer events).
// Kafelek płynie za palcem, a ramka pokazuje komórkę, w którą trafi po puszczeniu.
import type { Widget } from '../model/types';

interface Metrics { cols: number; gap: number; rowH: number; colW: number; rect: DOMRect }
const MAX_H = 3;

export function gridMetrics(grid: HTMLElement, cols: number): Metrics {
  const cs = getComputedStyle(grid);
  const gap = parseFloat(cs.columnGap) || 12, rowH = parseFloat(cs.gridAutoRows) || 32;
  return { cols, gap, rowH, colW: (grid.clientWidth - gap * (cols - 1)) / cols, rect: grid.getBoundingClientRect() };
}

/** Liczba komórek tła pod siatką: tyle połówek, ile zajmuje układ, plus jeden zapasowy wiersz. */
export const cellCount = (maxRow: number, cols: number) => (Math.max(2, maxRow) + 2) * cols;

function track(handle: HTMLElement, e: PointerEvent, move: (ev: PointerEvent) => void, end: () => void): void {
  e.preventDefault();
  e.stopPropagation();
  handle.setPointerCapture(e.pointerId);
  const up = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', up);
    end();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
}

export function startDrag(e: PointerEvent, w: Widget, cols: number, start: [number, number], onDrop: (pos: [number, number]) => void): void {
  const handle = e.currentTarget as HTMLElement;
  const el = handle.closest<HTMLElement>('.tile, .mh-sep')!;
  const grid = el.parentElement!, wrap = grid.parentElement!;
  const m = gridMetrics(grid, cols);
  const tr = el.getBoundingClientRect();
  const offX = e.clientX - tr.left, offY = e.clientY - tr.top;
  const sep = w.type === 'separator';
  const wd = Math.min(w.w, cols), rows = sep ? 1 : w.h * 2;
  let target = start;
  const drop = document.createElement('div');
  drop.className = 'mh-drop' + (sep ? ' sep' : '');
  drop.style.width = (wd * m.colW + (wd - 1) * m.gap) + 'px';
  drop.style.height = (rows * m.rowH + (rows - 1) * m.gap) + 'px';
  wrap.appendChild(drop);
  const place = ([x, y]: [number, number]) => { drop.style.transform = `translate(${(x - 1) * (m.colW + m.gap)}px, ${(y - 1) * (m.rowH + m.gap)}px)`; };
  place(target);
  el.classList.add('dragging');
  track(handle, e, ev => {
    el.style.transform = `translate(${ev.clientX - e.clientX}px, ${ev.clientY - e.clientY}px)`;
    const left = ev.clientX - offX - m.rect.left, top = ev.clientY - offY - m.rect.top;
    const x = Math.max(1, Math.min(m.cols - wd + 1, Math.round(left / (m.colW + m.gap)) + 1));
    const y = Math.max(1, Math.round(top / (m.rowH + m.gap)) + 1);
    if (x !== target[0] || y !== target[1]) { target = [x, y]; place(target); }
  }, () => {
    el.classList.remove('dragging');
    el.style.transform = '';
    drop.remove();
    if (target[0] !== start[0] || target[1] !== start[1]) onDrop(target);     // samo stuknięcie w uchwyt niczego nie zapisuje
  });
}

export function startResize(e: PointerEvent, w: Widget, cols: number, minSize: [number, number],
  onSize: (w: number, h: number) => void, onEnd: () => void, maxH = MAX_H): void {
  const handle = e.currentTarget as HTMLElement;
  const el = handle.closest<HTMLElement>('.tile, .mh-sep')!;
  const m = gridMetrics(el.parentElement!, cols);
  const rect = el.getBoundingClientRect();
  const sep = w.type === 'separator';
  let cw = Math.min(w.w, cols), ch = w.h;
  el.classList.add('resizing');
  track(handle, e, ev => {
    const nw = Math.max(minSize[0], Math.min(m.cols, Math.round((ev.clientX - rect.left + m.gap) / (m.colW + m.gap))));
    const halves = Math.round((ev.clientY - rect.top + m.gap) / (m.rowH + m.gap));
    const nh = sep ? 1 : Math.max(minSize[1], Math.min(maxH, Math.round(halves / 2)));
    if (nw === cw && nh === ch) return;
    cw = nw; ch = nh;
    onSize(cw, ch);
  }, () => { el.classList.remove('resizing'); onEnd(); });
}
