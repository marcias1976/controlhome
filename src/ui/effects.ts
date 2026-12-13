// Efekty wizualne: fala po stuknięciu, drgnienie, odcień szkła liczony z tapety.

export const haptic = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* brak wsparcia */ } };
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Ciemne koło rozchodzące się od palca — tak samo przy włączaniu i gaszeniu. */
export function tileRipple(el: HTMLElement | null, ev?: MouseEvent): void {
  if (!el || lessMotion()) return;
  const r = el.getBoundingClientRect();
  const x = (ev?.clientX ?? r.left + r.width / 2) - r.left;
  const y = (ev?.clientY ?? r.top + r.height / 2) - r.top;
  // Promień do najdalszego rogu — fala zawsze przykrywa cały kafelek.
  const rad = Math.max(Math.hypot(x, y), Math.hypot(r.width - x, y), Math.hypot(x, r.height - y), Math.hypot(r.width - x, r.height - y));
  const w = document.createElement('div');
  w.className = 'tile-ripple';
  w.style.left = x + 'px';
  w.style.top = y + 'px';
  w.style.width = w.style.height = (rad * 2) + 'px';
  el.appendChild(w);
  w.addEventListener('animationend', () => w.remove());
}

/**
 * Dominujący kolor tapety → szkło paneli (--drawer-tint) i siła podświetleń wg jasności.
 * Bez tapety zmienne znikają i arkusz wraca do domyślnego fioletu aurory.
 */
let tintKey: string | null = null;
export function updateTint(image: string, dim: number): void {
  const root = document.documentElement.style;
  if (!image) { ['--drawer-tint', '--hover-tint', '--hover-alpha'].forEach(p => root.removeProperty(p)); tintKey = null; return; }
  const key = image.length + '|' + image.slice(-64) + '|' + dim;
  if (key === tintKey) return;
  tintKey = key;
  const img = new Image();
  img.onload = () => {
    if (tintKey !== key) return;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 24;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    if (!cx) return;
    cx.drawImage(img, 0, 0, 24, 24);
    const d = cx.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4; r /= n; g /= n; b /= n;
    const avg = (r + g + b) / 3, c = (v: number) => Math.max(0, Math.min(255, Math.round(avg + (v - avg) * 1.6)));
    root.setProperty('--drawer-tint', `rgb(${c(r)}, ${c(g)}, ${c(b)})`);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 * (1 - dim);
    const k = Math.max(0, Math.min(1, (lum - 0.2) / 0.5));
    root.setProperty('--hover-tint', Math.round(26 - k * 12) + '%');
    root.setProperty('--hover-alpha', (0.82 + k * 0.13).toFixed(2));
  };
  img.src = image;
}
