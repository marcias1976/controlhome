// Kreator pierwszego uruchomienia: 4 krótkie kroki dla kogoś, kto widzi aplikację pierwszy raz
// (witaj → pokoje → wygląd → wskazówki). Zmiany widać od razu w tle; zapis następuje na końcu.
// Pojawia się sam, gdy w Home Assistancie nie ma żadnej konfiguracji ControlHome; można go też
// uruchomić ponownie z ☰ → Pokoje → Konfiguracja.
import { t, type MsgKey } from '../i18n';
import { setRoomHidden } from '../model/edit';
import { THEMES, auroraCss, matchingTheme, themeOf } from '../model/theme';
import { esc, overlay } from './modals';
import type { SettingsHost } from './settings';

const STEPS = 4;
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector<T>(sel)!;

export class Wizard {
  private step = 0;
  constructor(private host: Pick<SettingsHost, 'settings' | 'rooms' | 'edit' | 'save'>) {}

  get isOpen(): boolean { return !!document.getElementById('wizard')?.classList.contains('show'); }

  open(): void {
    const { el: pop, fresh } = overlay('wizard', `
      <div class="popup-card" role="dialog" aria-modal="true" aria-labelledby="wiz-title">
        <div class="ch-wiz-dots" aria-hidden="true">${'<i></i>'.repeat(STEPS)}</div>
        <div class="ch-wiz-body"></div>
        <div class="modal-actions">
          <button class="modal-btn" type="button" data-act="back"></button>
          <button class="modal-btn primary" type="button" data-act="next"></button>
        </div>
      </div>`);
    if (fresh) {
      $('[data-act="back"]', pop).addEventListener('click', () => (this.step === 0 ? this.finish() : this.go(this.step - 1)));
      $('[data-act="next"]', pop).addEventListener('click', () => (this.step === STEPS - 1 ? this.finish() : this.go(this.step + 1)));
      // Esc i klik w tło nie zamykają: kreator kończy się przyciskiem, żeby nie zniknął przez przypadek
      pop.addEventListener('keydown', e => { if (e.key === 'Escape') e.stopPropagation(); });
    }
    this.go(0);
    requestAnimationFrame(() => pop.classList.add('show'));
  }

  private finish(): void {
    document.getElementById('wizard')?.classList.remove('show');
    this.host.save();          // także po „Pomiń”: zapis oznacza, że kreator już był
  }

  private go(step: number): void {
    this.step = step;
    const pop = document.getElementById('wizard')!, body = $('.ch-wiz-body', pop);
    pop.querySelectorAll('.ch-wiz-dots i').forEach((d, i) => d.classList.toggle('on', i <= step));
    $('[data-act="back"]', pop).textContent = t(step === 0 ? 'wiz.skip' : 'wiz.back');
    $('[data-act="next"]', pop).textContent = t(step === STEPS - 1 ? 'wiz.finish' : 'wiz.next');
    const head = (title: MsgKey, text?: string) => `
      <div class="ch-wiz-step">${esc(t('wiz.step', { n: step + 1, all: STEPS }))}</div>
      <h3 id="wiz-title">${esc(t(title))}</h3>${text ? `<p class="ch-wiz-text">${esc(text)}</p>` : ''}`;
    [this.hello, this.rooms, this.look, this.done][step].call(this, body, head);
    body.scrollTop = 0;
    $<HTMLElement>('[data-act="next"]', pop).focus({ preventScroll: true });
  }

  private hello(body: HTMLElement, head: (title: MsgKey, text?: string) => string): void {
    const rooms = this.host.rooms().filter(r => r.count > 0);
    const entities = rooms.reduce((n, r) => n + r.count, 0);
    body.innerHTML = `
      <img class="ch-wiz-logo" src="logo.svg" alt="" width="56" height="56">
      ${head('wiz.hiTitle', t('wiz.hiText'))}
      <p class="ch-wiz-note">${esc(rooms.length ? t('wiz.found', { rooms: rooms.length, entities }) : t('wiz.noAreas'))}</p>`;
  }

  private rooms(body: HTMLElement, head: (title: MsgKey, text?: string) => string): void {
    const rooms = this.host.rooms();
    body.innerHTML = `
      ${head('wiz.roomsTitle', t('wiz.roomsText'))}
      ${rooms.length ? `<div class="ch-wiz-list">${rooms.map(r => `
        <label class="mh-ent">
          <input type="checkbox" data-room="${esc(r.id)}"${r.hidden ? '' : ' checked'}>
          <span class="mh-switch"></span>
          <span class="mh-ent-name">${esc(r.name)}</span>
          <span class="ch-wiz-count">${esc(t('rooms.count', { n: r.count }))}</span>
        </label>`).join('')}</div>` : `<p class="ch-wiz-note">${esc(t('wiz.noAreas'))}</p>`}
      <p class="mh-hint">${esc(t('wiz.roomsHint'))}</p>`;
    body.querySelectorAll<HTMLInputElement>('input[data-room]').forEach(cb => cb.addEventListener('change', () =>
      this.host.edit(s => setRoomHidden(s, cb.dataset.room!, !cb.checked), false)));
  }

  private look(body: HTMLElement, head: (title: MsgKey, text?: string) => string): void {
    body.innerHTML = `
      ${head('wiz.lookTitle', t('wiz.lookText'))}
      <div class="ch-seg-title">${esc(t('wiz.tiles'))}</div>
      <div class="cc-seg" role="radiogroup">
        <button type="button" data-style="card">${esc(t('acc.card'))}</button>
        <button type="button" data-style="classic">${esc(t('acc.classic'))}</button>
      </div>
      <div class="ch-seg-title">${esc(t('wiz.theme'))}</div>
      <div class="bg-presets ch-themes">${THEMES.map(th => `
        <div class="bg-preset" data-theme="${th.base}" role="button" tabindex="0">
          <div class="thumb" style="background:${auroraCss(th.aurora)};--a:${th.accent};--s:${th.surface};--r:${Math.round(th.radius / 3.5)}px"><i></i><i></i><i></i></div>
          <div class="name">${esc(t(`theme.${th.base}` as MsgKey))}</div>
        </div>`).join('')}</div>`;
    const sync = () => {
      const s = this.host.settings(), match = matchingTheme(themeOf(s));
      body.querySelectorAll<HTMLElement>('[data-style]').forEach(b => {
        b.classList.toggle('active', b.dataset.style === s.tileStyle);
        b.setAttribute('aria-checked', String(b.dataset.style === s.tileStyle));
      });
      body.querySelectorAll<HTMLElement>('[data-theme]').forEach(p => p.classList.toggle('active', p.dataset.theme === match));
    };
    body.querySelectorAll<HTMLElement>('[data-style]').forEach(b => b.addEventListener('click', () => {
      this.host.edit(s => { s.tileStyle = b.dataset.style as 'card' | 'classic'; }, false);
      sync();
    }));
    const pick = (el: HTMLElement) => {
      const th = THEMES.find(x => x.base === el.dataset.theme)!;
      this.host.edit(s => { s.theme = th.base === THEMES[0].base ? null : { ...th, aurora: [...th.aurora] }; }, false);
      sync();
    };
    body.querySelectorAll<HTMLElement>('[data-theme]').forEach(p => {
      p.addEventListener('click', () => pick(p));
      p.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(p); } });
    });
    sync();
  }

  private done(body: HTMLElement, head: (title: MsgKey, text?: string) => string): void {
    body.innerHTML = `
      ${head('wiz.doneTitle')}
      <ul class="ch-wiz-tips">${(['wiz.tipEdit', 'wiz.tipPanel', 'wiz.tipLight', 'wiz.tipScene'] as MsgKey[]).map(k => `<li>${esc(t(k))}</li>`).join('')}</ul>`;
  }
}
