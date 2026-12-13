// Panel ☰. Zakładki: Motyw (kolory aplikacji, tło, kształt, czcionka, zapisane wyglądy,
// import/eksport), Akcenty (kolory i przezroczystość pokoi, rodzaj kafelków), Tapeta (zdjęcie
// w tle i jego efekty) oraz Pokoje (nazwy, ikony, ukrywanie, własne pokoje, kopia konfiguracji).
// Akcenty i Tapeta mają układ z ControlHome 1.
import { t, type MsgKey } from '../i18n';
import { addRoom, deleteRoom, importPads, renameRoom, setRoomHidden, setRoomIcon } from '../model/edit';
import { exportConfig, migrateSettings, parseConfig, parsePads, type Settings } from '../model/legacy';
import {
  DEFAULT_THEME, FONTS, FONT_IDS, LIMITS, THEMES, applyLook, auroraCss, captureLook, matchingTheme, normHex, parseLook, themeOf,
  type Look, type ThemeTokens,
} from '../model/theme';
import type { RoomInfo, View } from '../model/types';
import { iconPicker } from './icon-picker';
import { ICONS, mdiPath } from './icons';
import { confirmModal, esc, overlay, promptModal } from './modals';
import { bindWheel } from './popups';

export interface SettingsHost {
  settings(): Settings;
  views(): View[];
  /** Wszystkie pokoje — także ukryte i puste. */
  rooms(): RoomInfo[];
  /** Skąd pochodzi konfiguracja: własny zapis v2, ustawienia v1, tryb tylko do odczytu. */
  source(): { hasOwn: boolean; hasV1: boolean; readOnly: boolean };
  /** Podmienia całą konfigurację (import kopii, start od zera). */
  replace(s: Settings): void;
  /** Usuwa własny zapis i tapetę v2 — wracają ustawienia ControlHome 1. */
  resetToV1(): Promise<void>;
  showView(id: string): void;
  wallpaper(): string;
  setWallpaper(url: string): Promise<void>;
  /** Zmienia ustawienia i od razu pokazuje efekt; `save: false` = podgląd w trakcie ruchu suwaka. */
  edit(fn: (s: Settings) => void, save?: boolean): void;
  save(): void;
  toast(text: string, ms?: number): void;
  /** Otwiera kreator pierwszego uruchomienia. */
  wizard(): void;
}

type Tab = 'theme' | 'accent' | 'bg' | 'rooms' | 'dock';
const TABS: Tab[] = ['theme', 'accent', 'bg', 'rooms', 'dock'];
const WALLPAPER_MAX_SIDE = 2560;
const WALLPAPER_MAX_LEN = 900 * 1024;
const IMPORT_MAX_BYTES = 3 * 1024 * 1024;

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector<T>(sel)!;
const svg = (inner: string, cls = '') => `<svg viewBox="0 0 24 24"${cls ? ` class="${cls}"` : ''}>${inner}</svg>`;
const PENCIL = '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>';
const toHex = (c: { r: number; g: number; b: number }) => '#' + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('');

export class SettingsDrawer {
  private tab: Tab = 'theme';
  private accentRoom: string | null = null;
  private pointerInside = false;
  private animTimer = 0;

  constructor(private host: SettingsHost) {
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.isOpen && !document.querySelector('#app-modal.show, #prompt-modal.show, #icon-picker.show')) this.close(); });
    window.addEventListener('pointerup', () => { this.pointerInside = false; });
    window.addEventListener('pointercancel', () => { this.pointerInside = false; });
  }

  get isOpen(): boolean { return !!document.getElementById('settings')?.classList.contains('show'); }

  private el(): HTMLElement {
    const { el: pop, fresh } = overlay('settings', `
      <div class="popup-card">
        <div class="ch-drawer-head"><h3>${esc(t('set.title'))}</h3>
          <button type="button" class="ch-row-btn ch-drawer-close" data-drawer-close title="${esc(t('set.collapse'))}" aria-label="${esc(t('set.collapse'))}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg></button></div>
        <div class="settings-tabs ch-tabs4 ch-tabs5" role="tablist">
          <button type="button" data-tab="theme">${esc(t('set.tabTheme'))}</button>
          <button type="button" data-tab="accent">${esc(t('set.tabAccent'))}</button>
          <button type="button" data-tab="bg">${esc(t('set.tabWallpaper'))}</button>
          <button type="button" data-tab="rooms">${esc(t('set.tabRooms'))}</button>
          <button type="button" data-tab="dock">${esc(t('set.tabDock'))}</button>
        </div>
        <div class="drawer-body"><div class="mh-pane"></div></div>
      </div>`);
    if (fresh) {
      pop.addEventListener('click', e => { if (e.target === pop) this.close(); });
      $('[data-drawer-close]', pop).addEventListener('click', () => this.close());
      $('.popup-card', pop).addEventListener('pointerdown', () => { this.pointerInside = true; });
      $('.settings-tabs', pop).addEventListener('click', e => {
        const b = (e.target as Element).closest<HTMLElement>('[data-tab]');
        if (b && b.dataset.tab !== this.tab) this.switchTab(b.dataset.tab as Tab);
      });
    }
    return pop;
  }
  /** Tworzy pusty panel zawczasu — pierwsze otwarcie nie zacina. */
  prewarm(): void { this.el(); }

  open(tab: Tab = this.tab): void {
    const pop = this.el();
    this.tab = tab;
    this.setPill(false);
    this.render();
    $('.drawer-body', pop).scrollTop = 0;
    pop.classList.remove('opening');
    void pop.offsetWidth;
    pop.classList.add('opening', 'show');
    document.body.classList.add('settings-open');
    clearTimeout(this.animTimer);
    this.animTimer = window.setTimeout(() => pop.classList.remove('opening'), 800);
  }
  close(): void {
    document.getElementById('settings')?.classList.remove('show');
    document.body.classList.remove('settings-open');
  }
  toggle(): void { this.isOpen ? this.close() : this.open(); }

  /** Ustawienia zmieniły się poza panelem (inne urządzenie): odśwież, nie przerywając ruchu suwaka. */
  sync(): void {
    if (this.isOpen && !this.pointerInside && !(document.activeElement instanceof HTMLInputElement && document.activeElement.closest('#settings'))) this.render(true);
  }

  private setPill(animate: boolean): void {
    const bar = $('.settings-tabs', this.el());
    if (!animate) bar.classList.add('no-anim');
    bar.style.setProperty('--i', String(TABS.indexOf(this.tab)));
    bar.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === this.tab));
    if (!animate) requestAnimationFrame(() => bar.classList.remove('no-anim'));
  }
  private switchTab(tab: Tab): void {
    const dir = TABS.indexOf(tab) > TABS.indexOf(this.tab) ? 'right' : 'left';
    this.tab = tab;
    this.setPill(true);
    this.render();
    const pop = this.el(), pane = $('.mh-pane', pop);
    $('.drawer-body', pop).scrollTop = 0;
    pane.classList.remove('from-right', 'from-left');
    void pane.offsetWidth;
    pane.classList.add('from-' + dir);
    clearTimeout(this.animTimer);
    this.animTimer = window.setTimeout(() => pane.classList.remove('from-right', 'from-left'), 700);
  }
  private render(keepScroll = false): void {
    const pop = document.getElementById('settings');
    if (!pop) return;
    const body = $('.drawer-body', pop), top = body.scrollTop, pane = $('.mh-pane', pop);
    this.paneAbort?.abort();
    if (this.tab === 'theme') this.themePane(pane);
    else if (this.tab === 'accent') this.accentPane(pane);
    else if (this.tab === 'bg') this.wallpaperPane(pane);
    else if (this.tab === 'dock') this.dockPane(pane);
    else this.roomsPane(pane);
    if (keepScroll) body.scrollTop = top;
  }

  // ===== Motyw =====
  private setTheme(change: (th: ThemeTokens) => void, save = true): void {
    this.host.edit(s => {
      const th: ThemeTokens = { ...themeOf(s), aurora: [...themeOf(s).aurora] };
      change(th);
      const match = matchingTheme(th);
      if (match) th.base = match;
      s.theme = match === DEFAULT_THEME.base ? null : th;
    }, save);
  }

  private themePane(pane: HTMLElement): void {
    const colorRow = (token: 'accent' | 'surface' | 'text') => `
      <div class="ch-color-row" data-token="${token}"><label>${esc(t(`theme.${token}`))}</label>
        <input type="color" aria-label="${esc(t(`theme.${token}`))}">
        <div class="accent-hex-row"><input type="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="HEX"></div></div>`;
    const slider = (id: 'radius' | 'uiRadius' | 'hdrRadius' | 'textScale' | 'glow', step: number) => `
      <div class="bg-slider"><div class="bg-slider-head"><label for="th-${id}">${esc(t(`theme.${id}`))}</label><span id="th-${id}-v"></span></div>
        <input type="range" id="th-${id}" min="${LIMITS[id][0]}" max="${LIMITS[id][1]}" step="${step}"></div>`;
    pane.innerHTML = `
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('theme.ready'))}</div>
        <p class="mh-hint">${esc(t('theme.readyHint'))}</p>
        <div class="bg-presets ch-themes" id="th-ready">${THEMES.map(th => `
          <div class="bg-preset" data-theme="${th.base}">
            <div class="thumb" style="background:${auroraCss(th.aurora)};--a:${th.accent};--s:${th.surface};--r:${Math.round(th.radius / 3.5)}px"><i></i><i></i><i></i></div>
            <div class="name">${esc(t(`theme.${th.base}` as MsgKey))}</div>
          </div>`).join('')}</div>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('theme.colors'))}</div>
        ${colorRow('accent')}${colorRow('surface')}${colorRow('text')}
        <div class="ch-color-row" id="th-aurora"><label>${esc(t('theme.aurora'))}</label>
          ${[0, 1, 2, 3].map(i => `<input type="color" data-i="${i}" aria-label="${esc(t('theme.aurora'))} ${i + 1}">`).join('')}</div>
        <p class="mh-hint">${esc(t('theme.auroraHint'))}</p>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('theme.shape'))}</div>
        ${slider('radius', 1)}${slider('uiRadius', 1)}${slider('hdrRadius', 1)}${slider('textScale', 5)}
        <div class="ch-seg-title">${esc(t('theme.font'))}</div>
        <div class="ch-select" id="th-font">
          <button type="button" class="ch-select-btn" aria-haspopup="listbox" aria-expanded="false"><span></span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg></button>
          <div class="ch-select-list" role="listbox">${FONT_IDS.map(f => `<button type="button" role="option" data-font="${f}" style="font-family:${esc(FONTS[f])}">${esc(t(`theme.font.${f}`))}</button>`).join('')}</div>
        </div>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('theme.glowSec'))}</div>
        <label class="mh-ent ch-glow-toggle">
          <input type="checkbox" id="acc-glow">
          <span class="mh-switch"></span>
          <span class="mh-ent-name">${esc(t('acc.glowOn'))}</span>
        </label>
        ${slider('glow', 10)}
        <p class="mh-hint">${esc(t('acc.glowHint'))}</p>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('theme.mine'))} <span>${esc(t('theme.mineHelp'))}</span></div>
        <p class="mh-hint">${esc(t('theme.mineHint'))}</p>
        <div class="bg-presets ch-themes" id="th-mine"></div>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('theme.share'))}</div>
        <p class="mh-hint">${esc(t('theme.shareHint'))}</p>
        <div class="ch-look-actions">
          <div class="bg-file-row">
            <button class="modal-btn primary" data-act="export" type="button">${esc(t('theme.export'))}</button>
            <button class="modal-btn" data-act="import" type="button">${esc(t('theme.import'))}</button>
          </div>
          <label class="mh-ent"><input type="checkbox" id="th-with-wp"><span class="mh-switch"></span><span class="mh-ent-name">${esc(t('theme.withWallpaper'))}</span></label>
          <button class="modal-btn" data-act="reset" type="button">${esc(t('theme.reset'))}</button>
        </div>
        <input type="file" accept="application/json,.json" hidden>
      </section>`;

    const unit = { radius: ' px', uiRadius: ' px', hdrRadius: ' px', textScale: '%', glow: '%' };
    const sync = () => {
      const s = this.host.settings(), th = themeOf(s), match = matchingTheme(th);
      pane.querySelectorAll<HTMLElement>('#th-ready .bg-preset').forEach(p => p.classList.toggle('active', p.dataset.theme === match));
      for (const token of ['accent', 'surface', 'text'] as const) {
        const row = $(`[data-token="${token}"]`, pane), hex = $<HTMLInputElement>('input[type=text]', row);
        $<HTMLInputElement>('input[type=color]', row).value = th[token];
        if (document.activeElement !== hex) { hex.value = th[token]; hex.classList.remove('invalid'); }
      }
      pane.querySelectorAll<HTMLInputElement>('#th-aurora input').forEach(i => { i.value = th.aurora[+i.dataset.i!]; });
      // wyłączona poświata: suwak siły nie ma na co działać
      $<HTMLInputElement>('#acc-glow', pane).checked = s.glow;
      $<HTMLInputElement>('#th-glow', pane).disabled = !s.glow;
      $<HTMLInputElement>('#th-glow', pane).closest<HTMLElement>('.bg-slider')!.style.opacity = s.glow ? '' : '0.45';
      for (const id of ['radius', 'uiRadius', 'hdrRadius', 'textScale', 'glow'] as const) {
        $<HTMLInputElement>(`#th-${id}`, pane).value = String(th[id]);
        $(`#th-${id}-v`, pane).textContent = th[id] + unit[id];
      }
      pane.querySelectorAll<HTMLElement>('#th-font [data-font]').forEach(b => {
        b.classList.toggle('active', b.dataset.font === th.font);
        b.setAttribute('aria-selected', String(b.dataset.font === th.font));
      });
      const cur = $('#th-font .ch-select-btn span', pane);
      cur.textContent = t(`theme.font.${th.font}`);
      cur.style.fontFamily = FONTS[th.font];
      $<HTMLButtonElement>('[data-act="reset"]', pane).disabled = !s.theme;
      $('#th-mine', pane).innerHTML = s.looks.map(l => `
        <div class="bg-preset" data-id="${esc(l.id)}" title="${esc(l.name)}">
          <div class="thumb" style="background:${auroraCss(l.look.theme.aurora)};--a:${l.look.theme.accent};--s:${l.look.theme.surface};--r:${Math.round(l.look.theme.radius / 3.5)}px"><i></i><i></i><i></i></div>
          <div class="name">${esc(l.name)}</div>
          <button class="bg-preset-ren" type="button" aria-label="${esc(t('theme.rename'))}">${svg(PENCIL)}</button>
          <button class="bg-preset-del" type="button" aria-label="${esc(t('common.delete'))}">×</button>
        </div>`).join('') + `
        <div class="bg-preset-add" title="${esc(t('theme.saveTitle'))}"><div class="thumb">${svg('<path d="M12 5v14M5 12h14"/>')}</div><div class="name">${esc(t('theme.saveCurrent'))}</div></div>`;
    };

    $('#th-ready', pane).addEventListener('click', e => {
      const p = (e.target as Element).closest<HTMLElement>('[data-theme]');
      const th = p && THEMES.find(x => x.base === p.dataset.theme);
      if (!th) return;
      this.setTheme(cur => Object.assign(cur, th, { aurora: [...th.aurora] }));
      sync();
    });
    for (const token of ['accent', 'surface', 'text'] as const) {
      const row = $(`[data-token="${token}"]`, pane);
      const color = $<HTMLInputElement>('input[type=color]', row), hex = $<HTMLInputElement>('input[type=text]', row);
      color.addEventListener('input', () => { this.setTheme(th => { th[token] = color.value; }, false); sync(); });
      color.addEventListener('change', () => this.host.save());
      hex.addEventListener('input', () => {
        const c = normHex(hex.value);
        hex.classList.toggle('invalid', !c);
        if (c) { this.setTheme(th => { th[token] = c; }); sync(); }
      });
    }
    pane.querySelectorAll<HTMLInputElement>('#th-aurora input').forEach(i => {
      i.addEventListener('input', () => { this.setTheme(th => { th.aurora[+i.dataset.i!] = i.value; }, false); sync(); });
      i.addEventListener('change', () => this.host.save());
    });
    for (const id of ['radius', 'uiRadius', 'hdrRadius', 'textScale', 'glow'] as const) {
      const input = $<HTMLInputElement>(`#th-${id}`, pane);
      input.addEventListener('input', () => { this.setTheme(th => { th[id] = +input.value; }, false); sync(); });
      input.addEventListener('change', () => this.host.save());
    }
    $<HTMLInputElement>('#acc-glow', pane).addEventListener('change', e => {
      const on = (e.target as HTMLInputElement).checked;
      this.host.edit(s => { s.glow = on; });
      sync();
    });
    const fontBox = $('#th-font', pane);
    const openFonts = (on: boolean) => { fontBox.classList.toggle('open', on); $('.ch-select-btn', fontBox).setAttribute('aria-expanded', String(on)); };
    fontBox.addEventListener('click', e => {
      const b = (e.target as Element).closest<HTMLElement>('[data-font]');
      if (!b) { if ((e.target as Element).closest('.ch-select-btn')) openFonts(!fontBox.classList.contains('open')); return; }
      this.setTheme(th => { th.font = b.dataset.font as ThemeTokens['font']; });
      openFonts(false);
      sync();
    });
    pane.addEventListener('click', e => { if (!(e.target as Element).closest('#th-font')) openFonts(false); });
    $('#th-mine', pane).addEventListener('click', e => {
      const target = e.target as Element, item = target.closest<HTMLElement>('.bg-preset');
      const done = () => { if (pane.isConnected) sync(); };
      if (item && target.closest('.bg-preset-del')) void this.deleteLook(item.dataset.id!).then(done);
      else if (item && target.closest('.bg-preset-ren')) void this.renameLook(item.dataset.id!).then(done);
      else if (item) { this.useLook(item.dataset.id!); sync(); }
      else if (target.closest('.bg-preset-add')) void this.saveLook().then(done);
    });
    const file = $<HTMLInputElement>('input[type=file]', pane);
    $('[data-act="export"]', pane).addEventListener('click', () => this.exportLook($<HTMLInputElement>('#th-with-wp', pane).checked));
    $('[data-act="import"]', pane).addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      file.value = '';
      if (f) void this.importLook(f).then(() => { if (pane.isConnected) sync(); });
    });
    $('[data-act="reset"]', pane).addEventListener('click', () => {
      this.host.edit(s => { s.theme = null; });
      this.host.toast(t('theme.resetDone'));
      sync();
    });
    sync();
  }

  private rooms(): { id: string; accent: string }[] { return this.host.views().map(v => ({ id: v.id, accent: v.accent })); }
  private lookNameError(v: string, exceptId?: string): string | null {
    if (!v) return t('common.nameRequired');
    const low = v.toLocaleLowerCase();
    return this.host.settings().looks.some(l => l.id !== exceptId && l.name.toLocaleLowerCase() === low) ? t('theme.exists') : null;
  }
  private async saveLook(): Promise<void> {
    const name = await promptModal({ title: t('theme.saveTitle'), placeholder: t('theme.savePlaceholder'), confirm: t('common.save'), validate: v => this.lookNameError(v) });
    if (name == null) return;
    const look = captureLook(this.host.settings(), this.rooms(), name);
    this.host.edit(s => { s.looks = [...s.looks, { id: 'l' + Date.now().toString(36), name, look }]; });
    this.host.toast(t('theme.saved', { name }));
  }
  private useLook(id: string): void {
    const l = this.host.settings().looks.find(x => x.id === id);
    if (!l) return;
    const ids = this.rooms().map(r => r.id);
    this.host.edit(s => applyLook(s, l.look, ids));
    this.host.toast(t('theme.applied', { name: l.name }));
  }
  private async renameLook(id: string): Promise<void> {
    const l = this.host.settings().looks.find(x => x.id === id);
    if (!l) return;
    const name = await promptModal({ title: t('theme.rename'), value: l.name, confirm: t('common.save'), validate: v => this.lookNameError(v, id) });
    if (name != null) this.host.edit(s => { const x = s.looks.find(y => y.id === id); if (x) { x.name = name; x.look.name = name; } });
  }
  private async deleteLook(id: string): Promise<void> {
    const l = this.host.settings().looks.find(x => x.id === id);
    if (!l) return;
    const ok = await confirmModal({ title: t('theme.deleteTitle', { name: l.name }), message: t('theme.deleteMsg'), confirm: t('common.delete'), danger: true });
    if (ok) this.host.edit(s => { s.looks = s.looks.filter(x => x.id !== id); });
  }

  private exportLook(withWallpaper: boolean): void {
    const look: Look = captureLook(this.host.settings(), this.rooms());
    if (withWallpaper) look.wallpaper = this.host.wallpaper();
    const name = t('theme.file') + '.json';
    download(name, look);
    this.host.toast(t('theme.exported', { file: name }));
  }
  private async importLook(file: File): Promise<void> {
    const look = file.size <= IMPORT_MAX_BYTES ? parseLook(await file.text().catch(() => '')) : null;
    if (!look) { this.host.toast(t('theme.importBad'), 3000); return; }
    const withWp = look.wallpaper !== undefined;
    const ok = await confirmModal({
      title: look.name ? `${t('theme.importTitle')} — ${look.name}` : t('theme.importTitle'),
      message: t(withWp ? 'theme.importMsgWallpaper' : 'theme.importMsg'), confirm: t('theme.importConfirm'),
    });
    if (!ok) return;
    const ids = this.rooms().map(r => r.id);
    this.host.edit(s => applyLook(s, look, ids));
    if (withWp) await this.host.setWallpaper(look.wallpaper!).catch(() => this.host.toast(t('wp.saveFailed'), 3000));
    this.host.toast(t('theme.imported'));
  }

  // ===== Akcenty =====
  private accentPane(pane: HTMLElement): void {
    const views = () => this.host.views();
    if (!views().length) { pane.innerHTML = `<p class="mh-hint">${esc(t('acc.noRooms'))}</p>`; return; }
    if (!views().some(v => v.id === this.accentRoom)) this.accentRoom = views()[0].id;
    pane.innerHTML = `
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('acc.secColor'))} <span class="target" id="acc-target"></span></div>
        <div class="accent-rooms">${views().map(v => `
          <div class="accent-row" data-room="${esc(v.id)}">
            <div class="accent-swatch"></div><div class="accent-name">${esc(v.name)}</div><div class="accent-hex-mini"></div>
            <button class="accent-reset" title="${esc(t('acc.reset'))}" type="button">${svg(ICONS.reset)}</button>
          </div>`).join('')}</div>
        <div class="color-wheel-wrap"><div class="color-wheel" id="acc-wheel"><div class="marker"></div></div></div>
        <div class="accent-hex-row"><label>${esc(t('acc.hex'))}</label><input type="text" id="acc-hex" maxlength="7" spellcheck="false" autocomplete="off"></div>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('acc.secTransp'))}</div>
        <div class="tile-transp-sec">
          <div class="tts-volume-row"><label class="ico-label" for="tr-all" title="${esc(t('acc.allTitle'))}">${svg(ICONS.drop, 'lbl-ico')}<span>${esc(t('acc.all'))}</span></label>
            <input type="range" id="tr-all" min="0" max="80" step="5"><span class="tts-volume-value" id="tr-all-v"></span></div>
          <div class="tts-volume-row"><label class="ico-label" for="tr-room" title="${esc(t('acc.roomTitle'))}">${svg(ICONS.drop, 'lbl-ico')}<span id="tr-room-name"></span></label>
            <input type="range" id="tr-room" min="0" max="80" step="5"><span class="tts-volume-value" id="tr-room-v"></span></div>
        </div>
      </section>
      <section class="bg-sec cc-style-sec">
        <div class="bg-sec-title">${esc(t('acc.tiles'))}</div>
        <div class="cc-seg" role="radiogroup">
          <button type="button" data-style="classic">${esc(t('acc.classic'))}</button>
          <button type="button" data-style="card">${esc(t('acc.card'))}</button>
        </div>
        <p class="mh-hint">${esc(t('acc.tilesHint'))}</p>
      </section>`;
    const hex = $<HTMLInputElement>('#acc-hex', pane), all = $<HTMLInputElement>('#tr-all', pane), one = $<HTMLInputElement>('#tr-room', pane);
    const sync = () => {
      const list = views(), cur = list.find(v => v.id === this.accentRoom) ?? list[0];
      $('#acc-target', pane).textContent = cur.name;
      if (document.activeElement !== hex) { hex.value = cur.accent; hex.classList.remove('invalid'); }
      pane.querySelectorAll<HTMLElement>('.accent-row').forEach(row => {
        const v = list.find(x => x.id === row.dataset.room);
        if (!v) return;
        row.classList.toggle('selected', v.id === cur.id);
        $('.accent-swatch', row).style.background = v.accent;
        $('.accent-hex-mini', row).textContent = v.accent;
      });
      const vals = list.map(v => v.transparency), same = vals.every(x => x === vals[0]);
      all.value = String(same ? vals[0] : this.host.settings().transpAll || 0);
      $('#tr-all-v', pane).textContent = same ? vals[0] + '%' : t('acc.mixed');
      one.value = String(cur.transparency);
      $('#tr-room-v', pane).textContent = cur.transparency + '%';
      $('#tr-room-name', pane).textContent = cur.name;
      const s = this.host.settings();
      pane.querySelectorAll<HTMLElement>('[data-style]').forEach(b => {
        b.classList.toggle('active', b.dataset.style === s.tileStyle);
        b.setAttribute('aria-checked', String(b.dataset.style === s.tileStyle));
      });
    };
    const setAccent = (color: string, save: boolean) => {
      const id = this.accentRoom!;
      this.host.edit(s => { s.accents[id] = color; }, save);
      sync();
    };
    bindWheel($('#acc-wheel', pane), (c, final) => setAccent(toHex(c), final));
    hex.addEventListener('input', () => {
      const c = normHex(hex.value);
      hex.classList.toggle('invalid', !c);
      if (c) setAccent(c, true);
    });
    pane.querySelectorAll<HTMLElement>('.accent-row').forEach(row => row.addEventListener('click', e => {
      if ((e.target as Element).closest('.accent-reset')) this.host.edit(s => { delete s.accents[row.dataset.room!]; });
      else { this.accentRoom = row.dataset.room!; $('#acc-wheel .marker', pane).style.display = 'none'; }
      sync();
    }));
    all.addEventListener('input', () => {
      const v = +all.value, ids = views().map(x => x.id);
      this.host.edit(s => { s.transpAll = v; for (const id of ids) s.transp[id] = v; }, false);
      sync();
    });
    one.addEventListener('input', () => {
      const id = this.accentRoom!;
      this.host.edit(s => { s.transp[id] = +one.value; }, false);
      sync();
    });
    for (const input of [all, one]) input.addEventListener('change', () => this.host.save());
    pane.querySelectorAll<HTMLElement>('[data-style]').forEach(b => b.addEventListener('click', () => {
      const style = b.dataset.style as Settings['tileStyle'];
      if (this.host.settings().tileStyle === style) return;
      this.host.edit(s => { s.tileStyle = style; });
      sync();
    }));
    sync();
  }

  // ===== Dock (pasek pokoi na komputerze) =====
  private dockPane(pane: HTMLElement): void {
    const segHtml = (attr: string, items: [string, string][]) => `<div class="cc-seg" role="radiogroup">${items.map(([v, label]) => `<button type="button" data-${attr}="${v}">${esc(label)}</button>`).join('')}</div>`;
    const slider = (id: string, label: string, min: number, max: number, step: number, cls = '') => `<div class="tts-volume-row ${cls}"><label class="ico-label" for="${id}"><span>${esc(label)}</span></label>
      <input type="range" id="${id}" min="${min}" max="${max}" step="${step}"><span class="tts-volume-value" id="${id}-v"></span></div>`;
    pane.innerHTML = `
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('dock.where'))}</div>
        <div class="ch-dock-where" role="radiogroup">
          ${([['top', 'dock.inHeader'], ['side', 'dock.side'], ['right', 'dock.right'], ['above', 'dock.above'], ['below', 'dock.below']] as const).map(([v, k]) =>
            `<button type="button" data-dock="${v}"><i class="ch-dock-pic ${v}"><b></b></i><span>${esc(t(k))}</span></button>`).join('')}
        </div>
        <p class="mh-hint">${esc(t('dock.hint'))}</p>
      </section>
      <div class="ch-dock-opts">
        <section class="bg-sec">
          <div class="bg-sec-title">${esc(t('dock.pos'))}</div>
          ${segHtml('dpos', [['top', ''], ['mid', t('dock.posMid')], ['bottom', ''], ['fill', t('dock.posFill')]])}
        </section>
        <section class="bg-sec">
          <div class="bg-sec-title">${esc(t('dock.shape'))}</div>
          ${slider('dock-size', t('dock.size'), 36, 80, 2)}
          ${slider('dock-gap', t('dock.gap'), 0, 32, 2)}
          ${slider('dock-rad', t('dock.radius'), 0, 40, 1)}
        </section>
        <section class="bg-sec">
          <div class="bg-sec-title">${esc(t('dock.extra'))}</div>
          <div class="ch-opt-label">${esc(t('dock.labels'))}</div>
          ${segHtml('dlab', [['off', t('dock.labOff')], ['under', t('dock.labUnder')], ['side', t('dock.labSide')]])}
          <div class="ch-dock-align">
            <div class="ch-opt-label">${esc(t('dock.align'))}</div>
            ${segHtml('dal', [['left', t('dock.alLeft')], ['mid', t('dock.alMid')], ['right', t('dock.alRight')]])}
          </div>
          ${([['dcount', 'dock.count', 'dock.countHint']] as const).map(([a, k, h]) =>
            `<button type="button" class="ch-switch-row" data-sw="${a}" role="switch"><span><b>${esc(t(k))}</b><small>${esc(t(h))}</small></span><i class="cc-tgl"><i class="knob"></i></i></button>`).join('')}
        </section>
        <section class="bg-sec">
          <div class="bg-sec-title">${esc(t('dock.bg'))}</div>
          ${segHtml('dbare', [['0', t('dock.bgOn')], ['1', t('dock.bgOff')]])}
          ${slider('dock-tr', t('dock.transp'), 0, 100, 5, 'ch-dock-tr')}
        </section>
      </div>`;
    const sync = () => {
      const s = this.host.settings();
      const set = (id: string, v: number, unit: string) => { $<HTMLInputElement>('#' + id, pane).value = String(v); $(`#${id}-v`, pane).textContent = v + unit; };
      set('dock-tr', s.dockTransp, '%'); set('dock-size', s.dockSize, ' px'); set('dock-gap', s.dockGap, ' px'); set('dock-rad', s.dockRadius, ' px');
      $('.ch-dock-opts', pane).classList.toggle('off', s.navDock === 'top');
      $('.ch-dock-tr', pane).classList.toggle('off', s.dockBare);
      // dock pionowy: od góry / środek / od dołu; poziomy: z lewej / środek / z prawej
      const horiz = s.navDock === 'above' || s.navDock === 'below';
      pane.querySelector('[data-dpos="top"]')!.textContent = t(horiz ? 'dock.posLeft' : 'dock.posTop');
      pane.querySelector('[data-dpos="bottom"]')!.textContent = t(horiz ? 'dock.posRight' : 'dock.posBottom');
      const seg = (attr: string, val: string) => pane.querySelectorAll<HTMLElement>(`[data-${attr}]`).forEach(b => {
        b.classList.toggle('active', b.dataset[attr] === val);
        b.setAttribute('aria-checked', String(b.dataset[attr] === val));
      });
      // „Na szerokość” ma sens tylko dla docka poziomego
      $<HTMLElement>('[data-dpos="fill"]', pane).hidden = !horiz;
      seg('dock', s.navDock); seg('dpos', !horiz && s.dockPos === 'fill' ? 'top' : s.dockPos); seg('dbare', s.dockBare ? '1' : '0');
      seg('dlab', s.dockLabels); seg('dal', s.dockAlign);
      $('.ch-dock-align', pane).classList.toggle('off', s.dockLabels !== 'side');
      for (const [a, on] of [['dcount', s.dockCount]] as const) {
        const b = $(`[data-sw="${a}"]`, pane);
        b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
        $('.cc-tgl', b).classList.toggle('on', on);
      }
    };
    for (const [id, key] of [['#dock-tr', 'dockTransp'], ['#dock-size', 'dockSize'], ['#dock-gap', 'dockGap'], ['#dock-rad', 'dockRadius']] as const) {
      const inp = $<HTMLInputElement>(id, pane);
      inp.addEventListener('input', () => { this.host.edit(s => { s[key] = +inp.value; }, false); sync(); });
      inp.addEventListener('change', () => this.host.save());
    }
    const click = (attr: string, fn: (s: Settings, v: string) => void) => pane.querySelectorAll<HTMLElement>(`[data-${attr}]`).forEach(b => b.addEventListener('click', () => {
      this.host.edit(s => fn(s, b.dataset[attr]!));
      sync();
    }));
    click('dock', (s, v) => { s.navDock = v as Settings['navDock']; });
    click('dpos', (s, v) => { s.dockPos = v as Settings['dockPos']; });
    click('dbare', (s, v) => { s.dockBare = v === '1'; });
    click('sw', s => { s.dockCount = !s.dockCount; });
    click('dlab', (s, v) => { s.dockLabels = v as Settings['dockLabels']; });
    click('dal', (s, v) => { s.dockAlign = v as Settings['dockAlign']; });
    sync();
  }

  // ===== Tapeta =====
  private wallpaperPane(pane: HTMLElement): void {
    pane.innerHTML = `
      <section class="bg-sec">
        <div class="bg-preview"><div class="img"></div><div class="dim"></div><span class="empty">${esc(t('wp.empty'))}</span></div>
        <div class="bg-file-row">
          <button class="modal-btn primary" data-act="pick" type="button">${esc(t('wp.pick'))}</button>
          <button class="modal-btn" data-act="remove" type="button">${esc(t('wp.remove'))}</button>
        </div>
        <input type="file" accept="image/*" hidden>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('wp.effects'))}</div>
        <div class="bg-slider"><div class="bg-slider-head"><label for="bg-blur">${esc(t('wp.blur'))}</label><span id="bg-blur-v"></span></div>
          <input type="range" id="bg-blur" min="0" max="80" step="1"></div>
        <div class="bg-slider"><div class="bg-slider-head"><label for="bg-dim">${esc(t('wp.dim'))}</label><span id="bg-dim-v"></span></div>
          <input type="range" id="bg-dim" min="0" max="80" step="5"></div>
      </section>`;
    const blurIn = $<HTMLInputElement>('#bg-blur', pane), dimIn = $<HTMLInputElement>('#bg-dim', pane);
    const sync = () => {
      const bg = this.host.settings().bg, blur = Number(bg.blur) || 0, dim = Number(bg.dim) || 0, url = this.host.wallpaper();
      blurIn.value = String(blur); $('#bg-blur-v', pane).textContent = blur + ' px';
      dimIn.value = String(Math.round(dim * 100)); $('#bg-dim-v', pane).textContent = Math.round(dim * 100) + '%';
      const img = $('.bg-preview .img', pane);
      img.style.backgroundImage = url ? `url("${url}")` : '';
      img.style.filter = `blur(${blur / 5}px)`;
      $('.bg-preview .dim', pane).style.background = url ? `rgba(0,0,0,${dim})` : 'transparent';
      $('.bg-preview .empty', pane).style.display = url ? 'none' : '';
      $<HTMLButtonElement>('[data-act="remove"]', pane).disabled = !url;
    };
    const store = async (url: string): Promise<boolean> => {
      try { await this.host.setWallpaper(url); return true; }
      catch { this.host.toast(t('wp.saveFailed'), 3000); return false; }
      finally { if (pane.isConnected) sync(); }
    };
    const file = $<HTMLInputElement>('input[type=file]', pane);
    $('[data-act="pick"]', pane).addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      this.host.toast(t('wp.processing'));
      let url: string;
      try { url = await fileToDataUrl(f); } catch { this.host.toast(t('wp.loadFailed'), 3000); return; }
      if (await store(url)) this.host.toast(t('wp.saved', { kb: Math.round(url.length / 1024) }));
    });
    $('[data-act="remove"]', pane).addEventListener('click', async () => {
      const ok = await confirmModal({ title: t('wp.removeTitle'), message: t('wp.removeMsg'), confirm: t('wp.removeConfirm'), danger: true });
      if (ok) await store('');
    });
    blurIn.addEventListener('input', () => { this.host.edit(s => { s.bg.blur = +blurIn.value; }, false); sync(); });
    dimIn.addEventListener('input', () => { this.host.edit(s => { s.bg.dim = +dimIn.value / 100; }, false); sync(); });
    for (const input of [blurIn, dimIn]) input.addEventListener('change', () => this.host.save());
    sync();
  }

  // ===== Pokoje i konfiguracja =====
  private roomsPane(pane: HTMLElement): void {
    const rooms = this.host.rooms(), src = this.host.source();
    const ico = (name: string) => svg(mdiPath(name));
    const speakers = new Map(this.host.views().filter(v => v.speakers.length).map(v => [v.id, v.speakers] as const)), ttsOff = this.host.settings().ttsOff;
    const speak = { has: (id: string) => speakers.has(id) };
    const row = (r: RoomInfo) => {
      const off = !!ttsOff[r.id];
      const kind = r.custom ? t('rooms.custom') : r.haName ? t('rooms.areaRenamed', { name: r.haName }) : t('rooms.area');
      const sub = [kind, t('rooms.count', { n: r.count }), ...(r.hidden ? [t(!r.count && !r.custom ? 'rooms.hiddenEmpty' : 'rooms.hidden')] : [])].join(' · ');
      return `
        <div class="ch-room${r.hidden ? ' off' : ''}" data-room="${esc(r.id)}">
          <button class="ch-room-icon" type="button" data-act="icon" title="${esc(t('rooms.icon'))}" aria-label="${esc(t('rooms.icon'))}">${ico(r.icon || 'home-outline')}</button>
          <div class="ch-room-main"><div class="ch-room-name">${esc(r.name)}</div><div class="ch-room-sub">${esc(sub)}</div>
            ${speakers.has(r.id) ? `<div class="ch-room-sub ch-room-spk">${esc(t('rooms.speakers'))} ${speakers.get(r.id)!.map(e => `<code>${esc(e)}</code>`).join(', ')}</div>` : ''}</div>
          ${speak.has(r.id) ? `<button class="ch-room-btn${off ? '' : ' on'}" type="button" data-act="tts" title="${esc(t(off ? 'rooms.ttsOn' : 'rooms.ttsOff'))}" aria-label="${esc(t(off ? 'rooms.ttsOn' : 'rooms.ttsOff'))}" aria-pressed="${!off}">${ico(off ? 'volume-off' : 'volume-high')}</button>` : ''}
          <button class="ch-room-btn" type="button" data-act="rename" title="${esc(t('rooms.rename'))}" aria-label="${esc(t('rooms.rename'))}">${ico('pencil')}</button>
          <button class="ch-room-btn" type="button" data-act="hide" title="${esc(t(r.hidden ? 'rooms.show' : 'rooms.hide'))}" aria-label="${esc(t(r.hidden ? 'rooms.show' : 'rooms.hide'))}" aria-pressed="${r.hidden}">${ico(r.hidden ? 'eye-off-outline' : 'eye-outline')}</button>
          ${r.custom ? `<button class="ch-room-btn danger" type="button" data-act="delete" title="${esc(t('rooms.delete'))}" aria-label="${esc(t('rooms.delete'))}">${ico('trash-can-outline')}</button>` : ''}
        </div>`;
    };
    const status = src.readOnly ? 'cfg.readOnly' : src.hasOwn ? 'cfg.own' : src.hasV1 ? 'cfg.followsV1' : 'cfg.fresh';
    pane.innerHTML = `
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('rooms.title'))}</div>
        <p class="mh-hint">${esc(t('rooms.hint'))}</p>
        <div class="ch-rooms">${rooms.map(row).join('')}</div>
        <button class="modal-btn primary ch-room-add" type="button" data-act="add">${esc(t('rooms.add'))}</button>
        <label class="mh-ent ch-auto-rich"><input type="checkbox" id="rooms-auto"${this.host.settings().autoRich ? ' checked' : ''}><span class="mh-switch"></span><span class="mh-ent-name">${esc(t('rooms.autoRich'))}</span></label>
        <p class="mh-hint">${esc(t('rooms.autoRichHint'))}</p>
      </section>
      <section class="bg-sec">
        <div class="bg-sec-title">${esc(t('cfg.title'))}</div>
        <p class="mh-hint" id="cfg-status">${esc(t(status))}</p>
        <div class="ch-look-actions">
          <div class="bg-file-row">
            <button class="modal-btn primary" data-act="cfg-export" type="button">${esc(t('cfg.export'))}</button>
            <button class="modal-btn" data-act="cfg-import" type="button">${esc(t('cfg.import'))}</button>
          </div>
          ${src.hasOwn && src.hasV1 ? `<button class="modal-btn" data-act="cfg-v1" type="button">${esc(t('cfg.toV1'))}</button>` : ''}
          <button class="modal-btn" data-act="cfg-wizard" type="button">${esc(t('cfg.wizard'))}</button>
          <button class="modal-btn danger" data-act="cfg-reset" type="button">${esc(t('cfg.reset'))}</button>
        </div>
        <input type="file" accept="application/json,.json" hidden>
      </section>`;
    const redraw = () => { if (pane.isConnected && this.tab === 'rooms') this.render(true); };
    const file = $<HTMLInputElement>('input[type=file]', pane);
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      file.value = '';
      if (f) void this.importConfig(f).then(redraw);
    });
    $<HTMLInputElement>('#rooms-auto', pane).addEventListener('change', e => {
      const on = (e.target as HTMLInputElement).checked;
      this.host.edit(s => { s.autoRich = on; });
      redraw();
    });
    pane.addEventListener('click', e => {
      const btn = (e.target as Element).closest<HTMLElement>('[data-act]');
      if (!btn || btn.closest('.mh-pane') !== pane) return;
      const room = rooms.find(r => r.id === btn.closest<HTMLElement>('[data-room]')?.dataset.room);
      const act = btn.dataset.act;
      if (act === 'add') void this.addRoom().then(redraw);
      else if (act === 'cfg-export') this.exportConfig();
      else if (act === 'cfg-import') file.click();
      else if (act === 'cfg-v1') void this.backToV1().then(redraw);
      else if (act === 'cfg-wizard') this.host.wizard();
      else if (act === 'cfg-reset') void this.startFresh().then(redraw);
      else if (!room) return;
      else if (act === 'icon') void this.changeIcon(room).then(redraw);
      else if (act === 'rename') void this.renameRoom(room).then(redraw);
      else if (act === 'delete') void this.deleteRoom(room).then(redraw);
      else if (act === 'tts') {
        const off = !this.host.settings().ttsOff[room.id];
        this.host.edit(s => { if (off) s.ttsOff[room.id] = true; else delete s.ttsOff[room.id]; });
        this.host.toast(t(off ? 'rooms.ttsOffToast' : 'rooms.ttsOnToast', { name: room.name }));
        redraw();
      }
      else if (act === 'hide') {
        this.host.edit(s => setRoomHidden(s, room.id, !room.hidden, !room.custom && !room.count));
        if (!room.hidden) this.host.toast(t('rooms.hiddenToast', { name: room.name }));
        redraw();
      }
    }, { signal: this.paneListeners(pane) });
  }
  /** Słuchacze przypięte do samego pojemnika zakładki giną przy każdym jej przerysowaniu. */
  private paneAbort: AbortController | null = null;
  private paneListeners(_pane: HTMLElement): AbortSignal {
    this.paneAbort?.abort();
    this.paneAbort = new AbortController();
    return this.paneAbort.signal;
  }

  private roomNameError(v: string, exceptId?: string): string | null {
    if (!v) return t('common.nameRequired');
    const low = v.toLocaleLowerCase();
    return this.host.rooms().some(r => r.id !== exceptId && r.name.toLocaleLowerCase() === low) ? t('rooms.exists') : null;
  }
  private async addRoom(): Promise<void> {
    const name = await promptModal({
      title: t('rooms.newTitle'), message: t('rooms.newMsg'), placeholder: t('rooms.newPlaceholder'), confirm: t('rooms.newConfirm'),
      validate: v => this.roomNameError(v),
    });
    if (name == null) return;
    const icon = await iconPicker({ title: t('rooms.iconTitle', { name }) }) || 'mdi:home-outline';
    let id = '';
    this.host.edit(s => { id = addRoom(s, name, icon); });
    this.host.showView(id);
    this.host.toast(t('rooms.added', { name }));
  }
  private async changeIcon(r: RoomInfo): Promise<void> {
    const icon = await iconPicker({ title: t('rooms.iconTitle', { name: r.name }), current: r.icon, allowDefault: !r.custom });
    if (icon != null) this.host.edit(s => setRoomIcon(s, r.id, icon === 'default' ? null : icon));
  }
  private async renameRoom(r: RoomInfo): Promise<void> {
    const haName = r.haName ?? r.name;
    const name = await promptModal({
      title: t('rooms.renameTitle'), value: r.name, confirm: t('common.save'),
      ...(r.custom ? {} : { message: t('rooms.renameAreaMsg', { name: haName }) }),
      // obszar HA: puste pole = wróć do nazwy z HA
      validate: v => (!v && !r.custom ? null : this.roomNameError(v, r.id)),
    });
    if (name == null) return;
    this.host.edit(s => renameRoom(s, r.id, !r.custom && name === haName ? '' : name));
  }
  private async deleteRoom(r: RoomInfo): Promise<void> {
    const ok = await confirmModal({ title: t('rooms.deleteTitle', { name: r.name }), message: t('rooms.deleteMsg'), confirm: t('rooms.delete'), danger: true });
    if (ok) this.host.edit(s => deleteRoom(s, r.id));
  }

  private exportConfig(): void {
    const name = `${t('cfg.file')}-${new Date().toISOString().slice(0, 10)}.json`;
    download(name, exportConfig(this.host.settings()));
    this.host.toast(t('cfg.exported', { file: name }));
  }
  private async importConfig(file: File): Promise<void> {
    const text = file.size <= IMPORT_MAX_BYTES ? await file.text().catch(() => '') : '';
    const pads = parsePads(text);
    if (pads) {   // plik z samymi pilotami: dokładamy, reszta konfiguracji zostaje
      const ok = await confirmModal({ title: t('cfg.padsTitle', { n: pads.length }), message: t('cfg.padsMsg', { names: pads.map(p => p.name).join(', ') }), confirm: t('cfg.padsConfirm') });
      if (!ok) return;
      this.host.edit(s => { importPads(s, pads, this.host.rooms().filter(r => !r.hidden)); });
      this.host.toast(t('cfg.padsDone', { n: pads.length }));
      return;
    }
    const parsed = parseConfig(text);
    if (!parsed || parsed === 'newer') { this.host.toast(t(parsed ? 'cfg.importNewer' : 'cfg.importBad'), 3000); return; }
    const ok = await confirmModal({ title: t('cfg.importTitle'), message: t('cfg.importMsg'), confirm: t('cfg.importConfirm'), danger: true });
    if (!ok) return;
    this.host.replace(parsed);
    this.host.toast(t('cfg.imported'));
  }
  private async backToV1(): Promise<void> {
    const ok = await confirmModal({ title: t('cfg.toV1Title'), message: t('cfg.toV1Msg'), confirm: t('cfg.toV1Confirm'), danger: true });
    if (!ok) return;
    try { await this.host.resetToV1(); this.host.toast(t('cfg.toV1Done')); }
    catch { this.host.toast(t('cfg.failed'), 3000); }
  }
  private async startFresh(): Promise<void> {
    const ok = await confirmModal({ title: t('cfg.resetTitle'), message: t('cfg.resetMsg'), confirm: t('cfg.resetConfirm'), danger: true });
    if (!ok) return;
    this.host.replace(migrateSettings(null));
    this.host.toast(t('cfg.resetDone'));
  }
}

/** Pobranie pliku JSON przez przeglądarkę. */
function download(name: string, data: unknown): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Zdjęcie z dysku → JPEG nie większy niż 2560 px i ~900 KB (pamięć użytkownika HA nie lubi dużych wpisów). */
async function fileToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, WALLPAPER_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k);
    cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    let out = '';
    for (const q of [0.82, 0.7, 0.58]) { out = cv.toDataURL('image/jpeg', q); if (out.length < WALLPAPER_MAX_LEN) break; }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
