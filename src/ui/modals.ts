// Okna dialogowe: potwierdzenie, pole tekstowe, lista wyboru. Każde zwraca obietnicę z wynikiem.
// Budowane wprost w DOM (jedno okno na rodzaj, używane wielokrotnie) — style z arkusza v1.
import { t } from '../i18n';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector<T>(sel)!;

/** Nakładka okna o danym id — tworzona raz, przy każdym otwarciu przenoszona na wierzch. */
export function overlay(id: string, inner: string, cls = ''): { el: HTMLElement; fresh: boolean } {
  let el = document.getElementById(id);
  const fresh = !el;
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.className = 'popup-overlay' + (cls ? ' ' + cls : '');
    el.innerHTML = inner;
  }
  document.body.appendChild(el);
  return { el, fresh };
}
export const anyPopupOpen = () => !!document.querySelector('.popup-overlay.show');

export function confirmModal(o: { title: string; message?: string; confirm?: string; cancel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise(resolve => {
    const { el: m } = overlay('app-modal', `<div class="popup-card"><div class="modal-title"></div><div class="modal-msg"></div>
      <div class="modal-actions"><button class="modal-btn cancel" type="button"></button><button class="modal-btn confirm" type="button"></button></div></div>`);
    $('.modal-title', m).textContent = o.title;
    $('.modal-msg', m).textContent = o.message || '';
    $('.modal-msg', m).style.display = o.message ? '' : 'none';
    const yes = $<HTMLButtonElement>('.confirm', m), no = $<HTMLButtonElement>('.cancel', m);
    yes.textContent = o.confirm || t('common.ok');
    no.textContent = o.cancel || t('common.cancel');
    yes.className = 'modal-btn confirm ' + (o.danger ? 'danger' : 'primary');
    const done = (v: boolean) => {
      m.classList.remove('show');
      document.removeEventListener('keydown', onKey, true);
      m.onclick = yes.onclick = no.onclick = null;
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); done(false); }
      else if (e.key === 'Enter') { e.stopImmediatePropagation(); e.preventDefault(); if (!o.danger) done(true); }
    };
    yes.onclick = () => done(true);
    no.onclick = () => done(false);
    m.onclick = e => { if (e.target === m) done(false); };
    document.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => m.classList.add('show'));
    if (o.danger) no.focus({ preventScroll: true });
  });
}

export function promptModal(o: {
  title: string; message?: string; value?: string; placeholder?: string; confirm?: string; maxLength?: number;
  /** Zwraca komunikat błędu albo null. Domyślnie: wartość nie może być pusta. */
  validate?: (v: string) => string | null;
}): Promise<string | null> {
  return new Promise(resolve => {
    const { el: m } = overlay('prompt-modal', `<div class="popup-card"><div class="modal-title"></div><div class="modal-msg"></div>
      <input class="modal-input" type="text" spellcheck="false" autocomplete="off"><div class="modal-error"></div>
      <div class="modal-actions"><button class="modal-btn cancel" type="button"></button><button class="modal-btn primary confirm" type="button"></button></div></div>`);
    const input = $<HTMLInputElement>('input', m), err = $('.modal-error', m);
    $('.modal-title', m).textContent = o.title;
    $('.modal-msg', m).textContent = o.message || '';
    $('.modal-msg', m).style.display = o.message ? '' : 'none';
    $('.confirm', m).textContent = o.confirm || t('common.ok');
    $('.cancel', m).textContent = t('common.cancel');
    input.value = o.value || ''; input.placeholder = o.placeholder || ''; input.maxLength = o.maxLength ?? 24;
    input.classList.remove('invalid'); err.textContent = '';
    const done = (v: string | null) => { m.classList.remove('show'); document.removeEventListener('keydown', onKey, true); input.blur(); resolve(v); };
    const ok = () => {
      const v = input.value.trim().replace(/\s+/g, ' ');
      const e = o.validate ? o.validate(v) : (v ? null : t('common.nameRequired'));
      if (e) { err.textContent = e; input.classList.add('invalid'); input.focus(); return; }
      done(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); done(null); }
      else if (e.key === 'Enter' && document.activeElement === input) { e.stopImmediatePropagation(); e.preventDefault(); ok(); }
    };
    $('.confirm', m).onclick = ok;
    $('.cancel', m).onclick = () => done(null);
    m.onclick = e => { if (e.target === m) done(null); };
    input.oninput = () => { err.textContent = ''; input.classList.remove('invalid'); };
    document.addEventListener('keydown', onKey, true);
    m.classList.add('show');
    input.focus(); input.select();   // synchronicznie w geście — iOS pokaże klawiaturę
  });
}

export function choiceModal<T>(o: { title: string; message?: string; buttons: { label: string; value: T | null; cls?: string }[] }): Promise<T | null> {
  return new Promise(resolve => {
    const { el: m } = overlay('choice-modal', '<div class="popup-card"><div class="modal-title"></div><div class="modal-msg"></div><div class="choice-actions"></div></div>');
    $('.modal-title', m).textContent = o.title;
    $('.modal-msg', m).textContent = o.message || '';
    const box = $('.choice-actions', m);
    box.innerHTML = '';
    const done = (v: T | null) => { m.classList.remove('show'); document.removeEventListener('keydown', onKey, true); resolve(v); };
    for (const b of o.buttons) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'modal-btn' + (b.cls ? ' ' + b.cls : '');
      el.textContent = b.label;
      el.onclick = () => done(b.value);
      box.appendChild(el);
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); done(null); } };
    m.onclick = e => { if (e.target === m) done(null); };
    document.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => m.classList.add('show'));
  });
}

/** Krótki klik vs przytrzymanie 600 ms (także na dotyku); przesunięcie palca anuluje oba. */
export function bindLongPress(el: HTMLElement, onClick: () => void, onLong: () => void): void {
  let timer = 0, moved = false, sx = 0, sy = 0;
  const clear = () => { clearTimeout(timer); timer = 0; el.classList.remove('saving'); };
  el.addEventListener('pointerdown', e => {
    moved = false; sx = e.clientX; sy = e.clientY;
    el.classList.add('saving');
    timer = window.setTimeout(() => { timer = 0; el.classList.remove('saving'); try { navigator.vibrate?.(30); } catch { /* brak */ } onLong(); }, 600);
  });
  el.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) { moved = true; clear(); } });
  el.addEventListener('pointerup', () => { const was = timer; clear(); if (was && !moved) onClick(); });
  el.addEventListener('pointercancel', clear);
  el.addEventListener('pointerleave', clear);
}
