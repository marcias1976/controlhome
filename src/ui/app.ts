// <ch-app> — powłoka aplikacji: logowanie, nagłówek z paskiem pokoi, pokoje z widżetami, tło,
// tryb edycji układu. Rysuje w zwykłym DOM (bez shadow root), bo wygląd niesie arkusz
// przeniesiony z ControlHome 1.
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from 'lit/directives/style-map.js';
import Sortable from 'sortablejs';
import { forgetAuth, isMixedContent, isReachable, lastUrl, loginOAuth, loginToken, normUrl, resolveAuth, sessionDiag, usingHaSession } from '../ha/auth';
import { HaClient, type ConnectError } from '../ha/client';
import { ACTION_SVC, POWER_DOMAINS, domainOf, glowIntensity, isOn } from '../ha/entity';
import { Extras } from './extras';
import { Timers, roomKey } from './timers';
import { WeatherView } from './weather';
import { richWidget } from './widgets-rich';
import { locale, t, type MsgKey } from '../i18n';
import {
  addEntity, addSeparator, commitPositions, compactLayout, deleteSeparator, gridOf, hideEntity, removeFromRoom,
  deletePad, renameSeparator, resetLayout, setPlain, setPosition, setRoomOrder, setSize, toggleBadge,
} from '../model/edit';
import { NO_AREA, RICH_SIZE, buildDashboard } from '../model/generate';
import { LEGACY_DEFAULTS, type Settings } from '../model/legacy';
import { layoutWidgets } from '../model/layout';
import { SettingsStore, WallpaperStore } from '../model/store';
import { themeVars } from '../model/theme';
import { COLS, SLOT_OF, type Dashboard, type Screen, type View, type Widget } from '../model/types';
import { HALO_DEFS } from './card-icons';
import { haptic, tileRipple, updateTint } from './effects';
import { cellCount, startDrag, startResize } from './grid-edit';
import { ICONS, icon, mdiPath, mdiReady } from './icons';
import { anyPopupOpen, confirmModal, promptModal } from './modals';
import { editPanel, type PanelHost, type PanelState } from './edit-panel';
import { LightPopups } from './popups';
import { addScene, sceneClick, sceneMenu } from './scenes';
import { SettingsDrawer, type SettingsHost } from './settings';
import { Wizard } from './wizard';
import { mmss, cardRgb, cardWidget, sceneAddChip, sceneWidget, sensorWidget, separatorWidget, tileWidget, type WidgetCtx } from './widgets';

const LS_VIEW = 'ch2_view';
const LS_HDR = 'ch2_hdr_collapsed';
const ALL = 'all';
const WEATHER = 'weather';
const TRANSITION = 0.3;
// Stałe miejsca plam tła (procenty ekranu) — światło trzyma swoje miejsce.
const GLOW_ANCHORS = [[22, 28], [80, 45], [30, 72], [78, 88], [55, 12], [15, 95]];
const MQ_NARROW = matchMedia('(max-width: 780px)');
const MQ_DESKTOP = matchMedia('(min-width: 1100px)');
/** Telefon: pokoje w pasku na dole ekranu (pod kciukiem), nagłówek bez zwijania. */
const MQ_PHONE = matchMedia('(max-width: 780px)');

type Phase = 'boot' | 'login' | 'loading' | 'ready' | 'failed';
const CONNECT_MSG: Record<ConnectError, MsgKey> = {
  auth: 'login.errAuth', https: 'login.errHttps', unreachable: 'login.errUnreachable', unknown: 'login.errUnknown',
};

export class ChApp extends LitElement {
  private ha = new HaClient();
  private store = new SettingsStore(this.ha);
  private wallpaperStore = new WallpaperStore(this.ha);
  private get wallpaper(): string { return this.wallpaperStore.url; }
  private themeProps: string[] = [];
  /** Dock poziomy stoi dokładnie nad/pod treścią: jego lewa krawędź i szerokość idą za #rooms (także gdy otwiera się panel edycji). */
  private dockRO = new ResizeObserver(() => this.placeDock());
  private dockTarget: Element | null = null;
  private placeDock = (): void => {
    const rail = this.querySelector<HTMLElement>('.ch-dock-rail');
    const main = this.querySelector<HTMLElement>('.stage > :not(.ch-dock-rail)');
    if (!rail) return;
    const d = this.dockMode();
    if (!main || (d !== 'above' && d !== 'below')) { rail.style.left = rail.style.width = ''; return; }
    const r = main.getBoundingClientRect();
    rail.style.left = Math.round(r.left) + 'px';
    rail.style.width = Math.round(r.width) + 'px';
  };
  private dash: Dashboard | null = null;
  private phase: Phase = 'boot';
  private failure = '';
  private viewId = localStorage.getItem(LS_VIEW) || ALL;
  private collapsed = localStorage.getItem(LS_HDR) === '1';
  private editing = false;
  private panel: PanelState = { tab: 'add', room: '', q: '', filter: 'all', min: false };
  private loginError = '';
  private loginUrl = lastUrl();
  private toastText = '';
  private toastTimer = 0;
  private frame = 0;
  private sortable: Sortable | null = null;

  /** Wspólne zaplecze okien, scen i wyboru encji. */
  private host = {
    states: () => this.ha.states,
    entReg: () => this.ha.entReg,
    settings: () => this.store.data,
    name: (eid: string): string => this.ha.states[eid]?.attributes.friendly_name || eid,
    context: (eid: string) => {
      const v = this.views.find(x => x.widgets.some(w => w.id === eid));
      return { room: v?.name || '', accent: v?.accent || '#888', label: v?.widgets.find(w => w.id === eid)?.label || this.host.name(eid) };
    },
    powerIds: (roomId: string) => this.powerIds(this.views.find(v => v.id === roomId)),
    toggle: (eid: string) => { haptic(10); this.ha.call(domainOf(eid), 'toggle', {}, { entity_id: eid }); },
    lightOn: (eid: string, data: object) => this.ha.call('light', 'turn_on', { transition: TRANSITION, ...data }, { entity_id: eid }),
    call: (domain: string, service: string, data: object, target?: { entity_id: string | string[] }) => this.ha.call(domain, service, data, target),
    callAsync: (domain: string, service: string, data: object, target?: { entity_id: string | string[] }) => this.ha.callAsync(domain, service, data, target),
    fireEvent: (type: string, data: object) => this.ha.fireEvent(type, data),
    subscribe: <T>(message: { type: string } & Record<string, unknown>, cb: (event: T) => void) => this.ha.subscribe(message, cb),
    hassUrl: () => this.ha.url,
    views: () => this.views,
    redraw: () => this.requestUpdate(),
    timers: null as unknown as Timers,
    edit: (fn: (s: Settings) => void) => this.edit(fn),
    toast: (text: string, ms?: number) => this.toast(text, ms),
    areaName: (eid: string) => {
      const r = this.ha.entReg[eid];
      const id = r?.area_id || (r?.device_id && this.ha.devArea[r.device_id]);
      return this.ha.areas.find(a => a.area_id === id)?.name || '';
    },
    inRoom: (eid: string, roomId: string) => !!this.views.find(v => v.id === roomId)?.widgets.some(w => w.id === eid),
    add: (eid: string, roomId: string) => {
      this.edit(s => addEntity(s, eid, roomId));
      this.toast(t('pick.added', { name: this.host.name(eid) }));
    },
  };
  private timers = (this.host.timers = new Timers(this.host));
  private popups = new LightPopups(this.host);
  private extras = new Extras(this.host, this.timers);
  private weather = new WeatherView(this.host);
  private drawerHost: SettingsHost = {
    settings: () => this.store.data,
    views: () => this.views,
    rooms: () => this.dash?.rooms || [],
    source: () => ({ hasOwn: this.store.hasOwn, hasV1: this.store.hasV1, readOnly: this.store.readOnly }),
    replace: s => this.store.replace(s),
    resetToV1: async () => { await this.store.resetToV1(); await this.wallpaperStore.clear().catch(() => {}); },
    showView: id => this.setView(id),
    wallpaper: () => this.wallpaper,
    setWallpaper: url => this.wallpaperStore.set(url),
    edit: (fn, save = true) => this.edit(fn, { save }),
    save: () => this.store.save(),
    toast: (text, ms) => this.toast(text, ms),
    wizard: () => { this.drawer.close(); this.wizard.open(); },
  };
  private drawer = new SettingsDrawer(this.drawerHost);
  private wizard = new Wizard(this.drawerHost);

  protected createRenderRoot() { return this; }

  connectedCallback(): void {
    super.connectedCallback();
    document.body.insertAdjacentHTML('beforeend', HALO_DEFS);
    MQ_NARROW.addEventListener('change', () => this.requestUpdate());
    MQ_DESKTOP.addEventListener('change', () => this.requestUpdate());
    MQ_PHONE.addEventListener('change', () => this.requestUpdate());
    setInterval(() => this.requestUpdate(), 10_000);     // zegar i wygasanie czerwonych plakietek
    setInterval(() => {                                   // odliczanie timerów „wyłącz za”
      if (this.phase !== 'ready' || !this.timers.anyActive()) return;
      this.requestUpdate(); this.popups.sync(); this.extras.sync();
    }, 1000);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.editing && !anyPopupOpen()) this.setEditing(false); });
    this.ha.onChange = () => this.refresh();
    this.ha.onError = msg => this.toast(t('ha.error', { error: msg }), 3000);
    this.ha.onAuthLost = () => { forgetAuth(); this.showLogin(t('login.expired')); };
    // Zmiana konfiguracji (inne urządzenie, import, powrót do v1) — model od razu, żeby panel ☰ rysował aktualne pokoje
    this.store.onChange = () => {
      if (this.phase === 'ready') { this.build(); this.popups.sync(); }
      this.requestUpdate();
      this.drawer.sync();
    };
    this.wallpaperStore.onChange = () => { this.requestUpdate(); this.drawer.sync(); };
    this.store.onSaveError = () => this.toast(t('app.saveFailed'), 3000);
    this.store.onFirstSave = () => this.toast(t('app.forked'), 4000);
    // po bieżącej akcji — jej własny komunikat („Ukryto…”) nie może przykryć ostrzeżenia
    this.store.onReadOnly = () => setTimeout(() => this.toast(t('cfg.readOnly'), 5000));
    void this.start();
  }

  // ===== start i logowanie =====
  private async start(): Promise<void> {
    let auth;
    try { auth = await resolveAuth(); } catch { forgetAuth(); this.showLogin(t('login.failed')); return; }
    if (!auth) { this.showLogin(); return; }
    this.phase = 'loading';
    this.requestUpdate();
    const err = await this.ha.connect(auth);
    if (err) {
      if (err === 'auth') forgetAuth();
      this.showLogin(t(CONNECT_MSG[err], { url: this.ha.url }));
      return;
    }
    try {
      await Promise.all([this.ha.loadRegistries(), this.store.load(), mdiReady]);
      void this.wallpaperStore.load().catch(() => {});
      await this.ha.subscribeStates();
    } catch (e) {
      this.phase = 'failed';
      this.failure = t('app.loadFailed', { error: String((e as Error)?.message || e) });
      this.requestUpdate();
      return;
    }
    this.phase = 'ready';
    this.build();
    this.requestUpdate();
    // Co potrafi ten HA: mowa (TTS) i odliczanie timerów — przyciski pojawią się, gdy przyjdzie odpowiedź
    void this.ha.services().then(svc => { this.timers.detect(svc); this.extras.detect(svc); this.requestUpdate(); });
    // Nikt jeszcze niczego nie ustawiał (ani w v1, ani w v2) → kreator pierwszego uruchomienia
    if (!this.store.hasOwn && !this.store.hasV1 && !this.store.readOnly) this.wizard.open();
    // okna i panel powstają w tle, po jednym na wolną chwilę — bez jednego długiego przestoju
    const idle = window.requestIdleCallback || setTimeout;
    idle(() => { this.popups.prewarm(); idle(() => this.drawer.prewarm()); });
  }

  private showLogin(error = ''): void {
    this.phase = 'login';
    this.loginError = error;
    this.requestUpdate();
  }

  private async submitLogin(mode: 'oauth' | 'token'): Promise<void> {
    const url = normUrl(this.loginUrl);
    const token = (this.querySelector<HTMLTextAreaElement>('#ha-token')?.value || '').trim();
    const fail = (msg: string) => { this.loginError = msg; this.requestUpdate(); };
    if (!url) return fail(t('login.needUrl'));
    if (mode === 'token' && !token) return fail(t('login.needBoth'));
    if (isMixedContent(url)) return;
    fail(t('login.checking'));
    if (!await isReachable(url)) return fail(t('login.unreachable', { url }) + urlHint(url));
    if (mode === 'oauth') { await loginOAuth(url); return; }     // przekierowanie na stronę HA
    loginToken(url, token);
    fail(t('login.connecting'));
    await this.start();
  }

  private async logout(): Promise<void> {
    // przycisk stoi w nagłówku obok nazwy — pytanie chroni przed wylogowaniem przez przypadek
    if (!await confirmModal({ title: t('app.logoutTitle'), message: t('app.logoutMsg'), confirm: t('app.logout') })) return;
    forgetAuth();
    location.reload();
  }

  // ===== dane → model =====
  private build(): void {
    this.dash = buildDashboard(this.ha, this.store.data, locale, t('room.noArea'));
  }

  /** Zbiera zmiany z jednej klatki (stany z HA, ustawienia z innego urządzenia): model i ekran raz. */
  private refresh(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.phase === 'ready') {
        this.build(); this.popups.sync(); this.extras.sync();
        // sprzątanie timerów zapisuje konfigurację, więc tylko gdy wersja 2 ma już własny zapis
        if (this.store.hasOwn && !this.store.readOnly) this.timers.prune();
      }
      this.requestUpdate();
    });
  }

  /**
   * Zmiana ustawień przez użytkownika: od razu przebudowuje model i ekran, potem zapisuje.
   * `commit` utrwala wyliczone pozycje widoku (po upuszczeniu / rozciągnięciu kafelka `fixed`).
   */
  private edit(fn: (s: Settings) => void, o: { commit?: { view: string; fixed?: string }; save?: boolean } = {}): void {
    fn(this.store.data);
    this.build();
    if (o.commit) {
      const v = this.views.find(x => x.id === o.commit!.view);
      if (v) { commitPositions(this.store.data, v, this.screen, o.commit.fixed, this.sepsHidden); this.build(); }
    }
    if (o.save !== false) this.store.save();
    this.popups.sync();
    this.extras.sync();
    this.requestUpdate();
  }

  private get screen(): Screen { return MQ_NARROW.matches ? 'narrow' : 'wide'; }
  private get views(): View[] { return this.dash?.views || []; }
  /** Separatory widać w widoku jednego pokoju na szerokim ekranie (w edycji — także na Dashboardzie). */
  private get sepsHidden(): boolean { return this.screen === 'narrow' || (!this.editing && this.viewId === ALL); }

  private setView(id: string): void {
    this.viewId = id;
    try { localStorage.setItem(LS_VIEW, id); } catch { /* tryb prywatny */ }
    window.scrollTo({ top: 0 });
    this.requestUpdate();
    void this.updateComplete.then(() => {
      const main = this.querySelector<HTMLElement>('#rooms');
      if (!main) return;
      main.classList.remove('view-anim'); void main.offsetWidth; main.classList.add('view-anim');
      this.querySelector('.mh-nav-scroll .active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    });
  }

  private homeView = ALL;
  private toggleWeather(): void {
    if (this.viewId === WEATHER) { this.setView(this.homeView); return; }
    this.homeView = this.viewId;
    if (this.editing) this.setEditing(false);
    this.setView(WEATHER);
  }

  private setCollapsed(on: boolean): void {
    this.collapsed = on;
    try { on ? localStorage.setItem(LS_HDR, '1') : localStorage.removeItem(LS_HDR); } catch { /* tryb prywatny */ }
    this.requestUpdate();
  }

  private toast(text: string, ms = 2200): void {
    this.toastText = text;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toastText = ''; this.requestUpdate(); }, ms);
    this.requestUpdate();
  }

  // ===== akcje =====
  private powerIds(v?: View): string[] {
    return (v?.widgets || []).filter(w => SLOT_OF[w.type] === 'grid' && w.entity && POWER_DOMAINS.includes(domainOf(w.entity))).map(w => w.entity!);
  }
  private roomPower(v: View): void {
    const ids = this.powerIds(v);
    if (!ids.length) return;
    const anyOn = ids.some(e => isOn(this.ha.states[e]));
    haptic(10);
    this.ha.call('homeassistant', anyOn ? 'turn_off' : 'turn_on', {}, { entity_id: ids });
  }
  private async allOff(): Promise<void> {
    const ok = await confirmModal({ title: t('app.allOffTitle'), message: t('app.allOffMsg'), confirm: t('app.allOffConfirm'), danger: true });
    if (!ok) return;
    const on = this.views.flatMap(v => this.powerIds(v)).filter(e => isOn(this.ha.states[e]));
    if (on.length) this.ha.call('homeassistant', 'turn_off', {}, { entity_id: on });
  }

  private ctxFor(v: View): WidgetCtx {
    const cols = COLS[this.screen];
    return {
      states: this.ha.states, view: v, cols, editing: this.editing,
      toggle: (eid, el, ev) => { tileRipple(el, ev); this.host.toggle(eid); },
      lightOn: this.host.lightOn,
      runScene: (eid, el) => {
        const [d, s] = ACTION_SVC[domainOf(eid)] || ['homeassistant', 'turn_on'];
        this.ha.call(d, s, {}, { entity_id: eid });
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 600);
      },
      openColor: eid => this.popups.openColor(eid),
      openBrightness: eid => this.popups.openBrightness(eid),
      openDetails: eid => this.popups.openDetails(eid),
      hasPower: eid => this.popups.powerList(eid).length > 0,
      sceneClick: (w, el) => sceneClick(this.host, v.id, w.id, el),
      sceneMenu: w => void sceneMenu(this.host, v.id, w.id),
      sceneAdd: () => void addScene(this.host, v.id, v.name),
      toast: text => this.toast(text),
      hide: w => {
        if (w.type === 'separator') { this.edit(s => deleteSeparator(s, v, w.id)); return; }
        if (w.type === 'remote') {
          void confirmModal({ title: t('pad.deleteTitle'), message: t('pad.deleteMsg', { name: w.label || t('pad.name') }), confirm: t('pad.delete'), danger: true })
            .then(ok => { if (ok) this.edit(s => deletePad(s, w.id)); });
          return;
        }
        this.edit(s => hideEntity(s, w.entity!));
        this.toast(t('edit.hidden', { name: w.label || w.id }), 2600);
      },
      startDrag: (e, w) => {
        const p = layoutWidgets(gridOf(v), this.screen, { hideSeparators: this.sepsHidden }).get(w.id);
        startDrag(e, w, cols, p ? [p.x, p.y] : [1, 1], pos =>
          this.edit(s => setPosition(s, v.id, this.screen, w.id, pos), { commit: { view: v.id, fixed: w.id } }));
      },
      startResize: (e, w) => startResize(e, w, cols, RICH_SIZE[w.type]?.min || (w.type === 'light-card' ? [2, 2] : [1, 1]),
        (nw, nh) => this.edit(s => setSize(s, v.id, w.id, nw, nh), { commit: { view: v.id, fixed: w.id }, save: false }),
        () => this.store.save(), RICH_SIZE[w.type] ? 8 : 3),
      renameSeparator: async w => {
        const label = await promptModal({ title: t('edit.sepLabel'), message: t('edit.sepLabelMsg'), value: w.label || '', confirm: t('common.save'), validate: () => null });
        if (label != null) this.edit(s => renameSeparator(s, v.id, w.id, label));
      },
      removePill: w => {
        this.edit(s => removeFromRoom(s, w.entity!));
        this.toast(t('edit.removed', { name: w.label || w.id }), 2600);
      },
      toggleBadge: w => this.edit(s => toggleBadge(s, w.entity!)),
      hassUrl: this.ha.url,
      call: (domain, service, data, eid) => { haptic(8); this.ha.call(domain, service, data, { entity_id: eid }); },
      openRich: w => this.extras.openFor(w),
      padPress: (w, i, el) => this.extras.padPress(w, i, el),
      padEdit: (w, i) => this.extras.editPad(w, i, v.accent),
      togglePlain: w => this.edit(s => setPlain(s, w.entity!, w.type !== 'tile' && w.type !== 'light-card')),
      timerLeft: key => this.timers.left(key),
      redraw: () => this.requestUpdate(),
    };
  }

  // ===== tryb edycji =====
  private setEditing(on: boolean, room?: string): void {
    this.editing = on;
    if (on) {
      const target = room || (this.views.some(v => v.id === this.viewId) ? this.viewId : this.panel.room);
      this.panel = { ...this.panel, room: this.views.some(v => v.id === target) ? target : this.views[0]?.id || '', q: '', min: false };
    }
    this.highlight(null);
    this.requestUpdate();
  }
  /** Podświetla na ekranie element wskazany w panelu edycji. */
  /** Tryb edycji: kliknięcie elementu na ekranie pokazuje go w panelu („W pokoju”). */
  private pickOnStage(e: Event): void {
    if (!this.editing) return;
    const target = e.target as Element;
    if (target.closest('.mh-drag, .mh-resize, .rmx, .rm-add, .scene-chip, button')) return;
    const el = target.closest<HTMLElement>('[data-id]'), room = target.closest<HTMLElement>('.group')?.dataset.room;
    if (!room) return;
    this.panel = { ...this.panel, room, ...(el ? { tab: 'room' as const, sel: el.dataset.id, min: false } : {}) };
    this.requestUpdate();
    if (el) void this.updateComplete.then(() => this.querySelector('#edit-panel .ch-row.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
  private highlight(id: string | null): void {
    this.querySelectorAll('.ch-hl').forEach(el => el.classList.remove('ch-hl'));
    if (id) this.querySelector(`#rooms .group[data-room="${CSS.escape(this.panel.room)}"] [data-id="${CSS.escape(id)}"]`)?.classList.add('ch-hl');
  }
  private panelHost(): PanelHost {
    const ctx = (v: View) => this.ctxFor(v);
    return {
      state: this.panel, views: this.views, states: this.ha.states,
      set: patch => {
        this.panel = { ...this.panel, ...patch, ...(patch.room || patch.tab ? { sel: undefined } : {}) };
        // wybór pokoju w panelu pokazuje ten pokój, gdy na ekranie jest inny pojedynczy
        if (patch.room && this.viewId !== ALL && this.viewId !== patch.room) this.setView(patch.room);
        else if (patch.room) this.querySelector(`#rooms .group[data-room="${CSS.escape(patch.room)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        this.requestUpdate();
      },
      areaName: this.host.areaName, add: this.host.add,
      addSeparator: v => this.addSep(v), addPad: v => this.extras.addPad(v), addScene: v => void addScene(this.host, v.id, v.name),
      canScene: v => this.powerIds(v).length > 0,
      compact: v => this.compact(v), reset: v => void this.reset(v), done: () => this.setEditing(false),
      hide: (v, w) => ctx(v).hide(w), removePill: (v, w) => ctx(v).removePill(w), toggleBadge: (v, w) => ctx(v).toggleBadge(w),
      togglePlain: (v, w) => ctx(v).togglePlain(w), padSettings: (v, w) => ctx(v).padEdit(w, -2), sceneMenu: (v, w) => ctx(v).sceneMenu(w),
      renameSeparator: (v, w) => void ctx(v).renameSeparator(w),
      details: w => { if (w.entity) this.popups.openDetails(w.entity); },
      highlight: id => this.highlight(id),
    };
  }
  /** Kolejność pokoi: przeciąganie przycisków w pasku nagłówka (tylko w trybie edycji). */
  private syncSortable(): void {
    const list = this.querySelector<HTMLElement>('#mh-nav .mh-nav-scroll');
    if (!this.editing || !list) { this.sortable?.destroy(); this.sortable = null; return; }
    if (this.sortable?.el === list) return;
    this.sortable?.destroy();
    let anchor: Node | null = null;
    this.sortable = Sortable.create(list, {
      draggable: '.mh-nav-btn[data-view]', animation: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      ghostClass: 'sortable-ghost', direction: this.vertDock() ? 'vertical' : 'horizontal',
      // własne przeciąganie zamiast natywnego HTML5 — tak samo na myszy i na dotyku; 5 px luzu, żeby klik został klikiem
      forceFallback: true, fallbackTolerance: 5,
      onStart: ev => { anchor = ev.item.nextSibling; },
      onEnd: ev => {
        const ids = [...list.querySelectorAll<HTMLElement>('.mh-nav-btn[data-view]')].map(b => b.dataset.view!).filter(id => id !== NO_AREA);
        list.insertBefore(ev.item, anchor);      // DOM wraca na miejsce — kolejność nada szablon
        this.edit(s => setRoomOrder(s, ids));
      },
    });
  }
  private addSep(v: View): void {
    this.edit(s => { addSeparator(s, v, this.screen); });
    this.toast(t('edit.sepAdded'), 3000);
  }
  private compact(v: View): void {
    let done = false;
    this.edit(s => { done = compactLayout(s, v, this.screen, this.sepsHidden); });
    this.toast(done ? t('edit.compacted') : t('edit.nothingToCompact'));
  }
  private async reset(v: View): Promise<void> {
    const ok = await confirmModal({
      title: t('edit.resetAsk', { room: v.name }), confirm: t('edit.resetConfirm'),
      message: t(this.screen === 'narrow' ? 'edit.resetMsgNarrow' : 'edit.resetMsgWide'),
    });
    if (ok) this.edit(s => resetLayout(s, v.id, this.screen), { commit: { view: v.id } });
  }

  // ===== rysowanie =====
  protected updated(): void {
    const ready = this.phase === 'ready';
    const desktop = MQ_DESKTOP.matches;
    const b = document.body;
    // Klasy na <body>, po których arkusz ControlHome 1 dobiera układ nagłówka i treści
    b.classList.toggle('rm-one', desktop);
    b.classList.toggle('rm-compact', !desktop);
    b.dataset.mode = 'light';
    const wx = ready && this.viewId === WEATHER;
    b.dataset.view = wx ? 'weather' : 'home';
    this.weather.watch(wx ? this.weather.pick(this.store.data.weather) : '');
    b.classList.toggle('hdr-collapsed', ready && !desktop && !MQ_PHONE.matches && this.collapsed);
    b.classList.toggle('ch-tabbar', ready && MQ_PHONE.matches);
    const dock = ready ? this.dockMode() : 'top';
    b.classList.toggle('ch-sidedock', dock === 'side' || dock === 'right');
    b.classList.toggle('ch-hdock', dock === 'above' || dock === 'below');
    b.classList.toggle('ch-dock-any', dock !== 'top');
    b.classList.toggle('ch-dock-above', dock === 'above');
    b.classList.toggle('ch-dock-below', dock === 'below');
    const target = dock === 'above' || dock === 'below' ? this.querySelector('.stage') : null;
    if (target !== this.dockTarget) { this.dockRO.disconnect(); if (target) this.dockRO.observe(target); this.dockTarget = target; }
    this.placeDock();
    if (target) requestAnimationFrame(this.placeDock);
    b.classList.toggle('ch-dock-labels', dock !== 'top' && this.store.data.dockLabels === 'under');
    b.classList.toggle('ch-dock-lside', dock !== 'top' && this.store.data.dockLabels === 'side');
    // tylko przy zmianie: każde ustawienie zmiennej na <body> każe przeglądarce narysować całą stronę od nowa
    const setVar = (p: string, v: string) => { if (b.style.getPropertyValue(p) !== v) b.style.setProperty(p, v); };
    setVar('--dock-op', (100 - this.store.data.dockTransp) + '%');
    setVar('--dock-btn', this.store.data.dockSize + 'px');
    setVar('--dock-igap', this.store.data.dockGap + 'px');
    setVar('--dock-r', this.store.data.dockRadius + 'px');
    b.classList.toggle('ch-glow', !!this.dash?.theme.glow);
    // Suwak siły poświaty działa też na karty (krawędź, poświata wokół, światło w środku), nie tylko na tło.
    const glowK = (this.dash?.theme.tokens.glow ?? 100) / 100;
    if (glowK === 1) b.style.removeProperty('--glow-k'); else b.style.setProperty('--glow-k', String(glowK));
    b.classList.toggle('mh-editing', ready && this.editing);
    b.classList.toggle('ch-panel-open', ready && this.editing);
    b.classList.toggle('ch-panel-min', ready && this.editing && this.panel.min);
    updateTint(this.wallpaper, this.dash?.theme.wallpaper.dim ?? 0);
    // Motyw: zmienne CSS na <html>; domyślny nie ustawia żadnej
    const vars = ready && this.dash ? themeVars(this.dash.theme.tokens) : {};
    const root = document.documentElement.style;
    for (const p of this.themeProps) if (!(p in vars)) root.removeProperty(p);
    for (const [p, v] of Object.entries(vars)) if (root.getPropertyValue(p) !== v) root.setProperty(p, v);
    this.themeProps = Object.keys(vars);
    b.classList.toggle('ch-ui-r', '--ui-r' in vars);
    b.classList.toggle('ch-hdr-r', '--hdr-r' in vars);
    b.classList.toggle('ch-tile-r', '--tile-in-r' in vars);
    // wysokość nagłówka — boczne panele zaczynają się tuż pod nim
    const hdr = Math.round(this.querySelector('header')?.getBoundingClientRect().height || 0) + 'px';
    if (hdr !== '0px' && b.style.getPropertyValue('--hdr-h') !== hdr) b.style.setProperty('--hdr-h', hdr);
    this.syncSortable();
  }

  protected render(): TemplateResult {
    const ready = this.phase === 'ready' && !!this.dash;
    const hasWx = ready && this.weather.entities().length > 0;
    if (ready && this.viewId !== ALL && !(this.viewId === WEATHER && hasWx) && !this.views.some(v => v.id === this.viewId)) this.viewId = ALL;
    const wx = ready && this.viewId === WEATHER;
    const wp = this.dash?.theme.wallpaper ?? LEGACY_DEFAULTS.bg;
    return html`
      <div id="bg-photo" class=${classMap({ on: !!this.wallpaper })} aria-hidden="true"
        style=${styleMap({ '--bg-blur': wp.blur + 'px', '--bg-dim': String(wp.dim), backgroundImage: this.wallpaper ? `url("${this.wallpaper}")` : '' })}></div>
      <div id="room-glow" aria-hidden="true">${this.renderGlow()}</div>
      ${this.renderHeader(ready)}
      <div class="stage">
        ${ready && this.dockMode() !== 'top' ? html`<div class=${classMap({ 'ch-dock-rail': true, ['dock-' + this.dockMode()]: true, ['al-' + this.store.data.dockAlign]: true, ['pos-' + (this.store.data.dockPos === 'fill' && this.vertDock() ? 'top' : this.store.data.dockPos)]: true, bare: this.store.data.dockBare })}>${this.renderNav()}</div>` : nothing}
        ${wx ? this.weather.render(e => this.edit(s => { s.weather = e; })) : this.phase === 'login' ? nothing : html`<main id="rooms" @click=${(e: Event) => this.pickOnStage(e)} class=${classMap({ single: this.viewId !== ALL, 'seps-off': this.sepsHidden })}>
          ${ready ? this.renderRooms()
            : html`<div class="mh-loading">${this.phase === 'failed' ? this.failure : t('app.loading')}</div>`}
        </main>`}
      </div>
      ${this.phase === 'login' ? this.renderLogin() : nothing}
${nothing}
      ${ready ? html`<button class="fab-off" id="fab-off" title=${t('app.allOff')} aria-label=${t('app.allOff')}
        @click=${() => this.allOff()}>${icon(ICONS.power)}</button>` : nothing}
      ${ready && MQ_PHONE.matches ? this.renderNav() : nothing}
      ${ready ? editPanel(this.panelHost(), this.editing) : nothing}
      <div class=${classMap({ toast: true, show: !!this.toastText })} id="toast">${this.toastText}</div>`;
  }

  private renderHeader(ready: boolean): TemplateResult {
    const now = new Date();
    const date = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
    const current = this.viewId === WEATHER ? t('app.weather') : this.viewId === ALL ? t('app.dashboard') : this.views.find(v => v.id === this.viewId)?.name || 'ControlHome';
    // Pogoda: na komputerze po prawej, przed datą i godziną; na telefonie przy logo (zegar jest tam schowany).
    const desktop = MQ_DESKTOP.matches;
    const hdrRoom = ready ? this.roomInHeader() : undefined;
    // To samo pole jest zajęte także w Dashboardzie (sterowanie całym domem) — ikony pokoi nie zmieniają miejsca.
    const houseSlot = ready && desktop && !hdrRoom && this.viewId === ALL;
    const wxBtn = ready && this.weather.entities().length ? html`<button class=${classMap({ 'theme-toggle': true, active: this.viewId === WEATHER })} id="view-toggle" type="button"
                title=${this.viewId === WEATHER ? t('app.weatherBack') : t('app.weather')} @click=${() => this.toggleWeather()}>
                <span class="vt-weather">${icon(ICONS.weather)}</span><span class="vt-home">${icon('<path d="M12 3 3 11h2.4v9H10v-5.4h4V20h4.6v-9H21L12 3z"/>')}</span><span class="vt-label">${this.viewId === WEATHER ? 'Home' : t('app.weatherShort')}</span></button>` : nothing;
    return html`<header class=${classMap({ 'has-room': !!hdrRoom || houseSlot })}>
      <div class="hdr-body"><div class="hdr-clip">
        <div class="hdr-inner">
          ${ready ? html`<button class="theme-toggle" id="settings-btn" type="button" title=${t('app.settings')}
            @click=${() => this.drawer.toggle()}>${icon(ICONS.menu)}</button>` : nothing}
          <div class="hdr-left">
            <img src="logo.svg" alt="" class="app-logo" width="36" height="36">
            <h1>Controlhome</h1>
            <span class=${classMap({ 'status-dot': true, connected: this.ha.connected })} id="conn"
              title=${this.ha.connected ? t('conn.on', { version: this.ha.version, url: this.ha.url }) : t('conn.off')}><span class="dot"></span></span>
            ${ready && !usingHaSession ? html`<button class="ch-logout" type="button" title=${t('app.logout')} aria-label=${t('app.logout')}
              @click=${() => void this.logout()}>${icon(mdiPath('logout'))}</button>` : nothing}
            ${desktop ? nothing : wxBtn}
          </div>
          ${hdrRoom ? html`<div class="group-header hdr-room" data-room=${hdrRoom.id} style="--accent:${hdrRoom.accent}">${this.roomControls(hdrRoom)}</div>`
            : houseSlot ? html`<div class="group-header hdr-room hdr-house">${this.houseControls()}</div>` : nothing}
          <div id="clock">
            ${desktop && wxBtn !== nothing ? html`${wxBtn}<i class="hdr-sep"></i>` : nothing}
            <span id="clock-date">${date.charAt(0).toUpperCase() + date.slice(1)}</span>
            <span id="clock-time">${now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          ${ready ? html`<button class=${classMap({ 'theme-toggle': true, active: this.editing })} id="edit-btn" type="button"
            title=${this.editing ? t('app.editDone') : t('app.edit')} aria-expanded=${String(this.editing)} @click=${() => this.setEditing(!this.editing)}>
            ${icon(ICONS.edit, 'ico-edit')}${icon(ICONS.check, 'ico-done')}</button>` : nothing}
        </div>
        ${ready && !MQ_PHONE.matches && this.dockMode() === 'top' ? this.renderNav() : nothing}
        <button class="hdr-grab" id="hdr-grab" type="button" title=${t('app.collapse')} aria-label=${t('app.collapse')}
          @click=${() => this.setCollapsed(true)}><span></span></button>
      </div></div>
      <button class="hdr-mini" id="hdr-mini" type="button" title=${t('app.expand')} aria-label=${t('app.expand')}
        aria-expanded=${String(!this.collapsed)} @click=${() => this.setCollapsed(false)}>
        <span class="hdr-mini-in">
          <img src="logo.svg" alt="" width="20" height="20">
          <span id="hdr-mini-name">${current}</span>
          ${icon(ICONS.chevron, 'hdr-mini-chev')}
        </span>
      </button>
    </header>`;
  }

  /** Gdzie stoi pasek pokoi na komputerze: 'top' = w nagłówku; dock pływający z boku, nad kafelkami albo na dole ekranu. */
  private dockMode(): Settings['navDock'] {
    return MQ_DESKTOP.matches ? this.store.data.navDock : 'top';
  }
  private vertDock(): boolean { const d = this.dockMode(); return d === 'side' || d === 'right'; }
  private renderNav(): TemplateResult {
    // licznik włączonych na ikonie pokoju — tylko w docku i tylko gdy włączony w ustawieniach
    const badge = this.dockMode() !== 'top' && this.store.data.dockCount;
    return html`<nav class="mh-nav" id="mh-nav" aria-label=${t('app.rooms')}>
      <button class=${classMap({ 'mh-nav-btn': true, 'mh-nav-dash': true, active: this.viewId === ALL })} type="button"
        data-view=${ALL} title=${t('app.allRooms')} @click=${() => this.setView(ALL)}>${icon(ICONS.dashboard)}<span>${t('app.dashboard')}</span></button>
      <div class="mh-nav-scroll">
        ${repeat(this.views, v => v.id, v => {
          const lit = this.powerIds(v).filter(e => isOn(this.ha.states[e])).length;
          return html`
          <button class=${classMap({ 'mh-nav-btn': true, active: this.viewId === v.id, 'has-on': lit > 0 })}
            type="button" data-view=${v.id} style="--accent:${v.accent}" title=${v.name} aria-label=${v.name}
            @click=${() => this.setView(v.id)}>${icon(mdiPath(v.icon))}<span>${v.name}</span>${badge && lit ? html`<i class="nav-n">${lit}</i>` : nothing}</button>`;
        })}
      </div>
    </nav>`;
  }

  private renderRooms(): TemplateResult {
    if (!this.views.length) return html`<div class="mh-loading">${t('app.empty')}</div>`;
    return html`${repeat(this.views, v => v.id, v => this.renderRoom(v))}`;
  }

  /** Pokój, którego sterowanie stoi w górnym nagłówku (komputer + widok jednego pokoju). */
  private roomInHeader(): View | undefined {
    return MQ_DESKTOP.matches ? this.views.find(v => v.id === this.viewId) : undefined;
  }
  /** Dashboard: wyłącznik całego domu, nazwa widoku i licznik świateł — w tym samym układzie co pokój. */
  private houseControls(): TemplateResult {
    const power = this.views.flatMap(v => this.powerIds(v));
    const lit = power.filter(e => isOn(this.ha.states[e])).length;
    return html`
        <div class=${classMap({ icon: true, 'room-power': true, 'has-on': lit > 0 })} title=${t('app.allOff')}
          @click=${() => void this.allOff()}>${icon(ICONS.power)}</div>
        <div class="room-icon mh-static">${icon(ICONS.dashboard)}</div>
        <h2>${t('app.dashboard')}</h2>
        <span class=${classMap({ 'group-count': true, 'has-on': lit > 0 })}>${power.length ? t('room.count', { lit, all: power.length }) : nothing}</span>`;
  }
  /** Wyłącznik pokoju, timer, ikona, głośnik, nazwa i licznik świateł. */
  private roomControls(v: View): TemplateResult {
    const power = this.powerIds(v);
    const lit = power.filter(e => isOn(this.ha.states[e])).length;
    const tiles = v.widgets.filter(w => SLOT_OF[w.type] === 'grid' && w.type !== 'separator').length;
    return html`
        <div class=${classMap({ icon: true, 'room-power': true, 'has-on': lit > 0 })} title=${t('room.power')}
          @click=${() => this.roomPower(v)}>${icon(ICONS.power)}</div>
        ${power.length && this.timers.available() ? html`<div class=${classMap({ icon: true, 'room-timer': true, active: this.timers.left(roomKey(v.id)) > 0 })}
          title=${t('tmr.room')} @click=${() => this.extras.openRoomTimer(v)}>${icon(ICONS.timer)}<b>${this.timers.left(roomKey(v.id)) > 0 ? mmss(this.timers.left(roomKey(v.id))) : ''}</b></div>` : nothing}
        <div class="room-icon">${icon(mdiPath(v.icon))}</div>
        ${v.speakers.length && this.extras.canSpeak() && !this.store.data.ttsOff[v.id] ? html`<div class="icon tts-btn" title=${t('tts.button')}
          @click=${() => this.extras.openTts(v)}>${icon(ICONS.speaker)}</div>` : nothing}
        <h2>${v.name}</h2>
        <span class=${classMap({ 'group-count': true, 'has-on': lit > 0 })}>${power.length ? t('room.count', { lit, all: power.length }) : tiles}</span>`;
  }

  private renderRoom(v: View): TemplateResult {
    const ctx = this.ctxFor(v);
    const slot = (s: string) => v.widgets.filter(w => SLOT_OF[w.type] === s);
    const grid = slot('grid'), sensors = slot('header'), scenes = slot('scenes');
    const place = layoutWidgets(grid, this.screen, { hideSeparators: this.sepsHidden });
    const power = this.powerIds(v);
    const tr = v.transparency;
    const style = { '--accent': v.accent, '--tile-a': (100 - tr) + '%', '--tile-a-on': (100 - tr / 2) + '%' };
    const widget = (w: Widget) => (w.type === 'separator' ? separatorWidget(w, place.get(w.id), ctx)
      : w.type === 'light-card' ? cardWidget(w, place.get(w.id), ctx)
      : w.type === 'tile' ? tileWidget(w, place.get(w.id), ctx) : richWidget(w, place.get(w.id), ctx));
    const maxRow = Math.max(0, ...[...place.values()].map(p => p.y + p.rows - 1));
    // Komputer, widok jednego pokoju: wyłącznik, timer i nazwa pokoju są w górnym nagłówku — tu zostają same pigułki.
    const inHeader = this.roomInHeader()?.id === v.id;
    return html`<section class=${classMap({ group: true, 'tiles-glass': tr > 0, 'ch-target': this.editing && this.panel.room === v.id })} data-room=${v.id} style=${styleMap(style)}
      ?hidden=${this.viewId !== ALL && this.viewId !== v.id}>
      <div class=${classMap({ 'group-header': true, 'ch-moved': inHeader })}>
        ${inHeader ? nothing : this.roomControls(v)}
        ${sensors.length ? html`<div class="group-sensors">${repeat(sensors, w => w.id, w => sensorWidget(w, ctx))}</div>` : nothing}
      </div>
      <div class="scene-row" data-room=${v.id} ?hidden=${!scenes.length && !power.length}>
        ${repeat(scenes, w => w.id, w => sceneWidget(w, ctx))}${power.length ? sceneAddChip(ctx) : nothing}
      </div>
      ${grid.length || sensors.length || scenes.length ? nothing : html`<div class="mh-empty"><p>${t('room.empty')}</p>
        <button class="modal-btn primary" type="button" @click=${() => this.setEditing(true, v.id)}>${t('edit.add')}</button></div>`}
      <div class="mh-grid-wrap">
        <div class="mh-cells" aria-hidden="true">${this.editing ? Array.from({ length: cellCount(maxRow, ctx.cols) }, () => html`<i></i>`) : nothing}</div>
        <div class="grid">${repeat(grid, w => w.id + w.type, widget)}</div>
      </div>
    </section>`;
  }

  /** Każde świecące światło to plama w swoim kolorze; Dashboard bierze światła z całego domu. */
  private renderGlow(): TemplateResult[] {
    const on = this.phase === 'ready' && this.dash?.theme.glow;
    const spots = new Map<number, string>();
    const strength = (this.dash?.theme.tokens.glow ?? 100) / 100;
    if (on) {
      this.views.filter(v => this.viewId === ALL || v.id === this.viewId)
        .flatMap(v => v.widgets.filter(w => SLOT_OF[w.type] === 'grid' && w.entity).map(w => w.entity!))
        .forEach((eid, i) => {
          const slot = i % GLOW_ANCHORS.length;
          if (isOn(this.ha.states[eid]) && !spots.has(slot)) spots.set(slot, eid);   // pierwsze świecące zajmuje miejsce
        });
    }
    return GLOW_ANCHORS.map(([x, y], i) => {
      const eid = spots.get(i), st = eid ? this.ha.states[eid] : undefined;
      // Ujemne opóźnienie przesuwa fazę animacji — każda plama dryfuje w swoim rytmie.
      const style: Record<string, string> = { '--x': String(x), '--y': String(y), '--d1': (-7 * i) + 's', '--d2': (-5 * i) + 's',
        opacity: eid ? Math.min(1, 0.5 * strength * glowIntensity(eid, st)).toFixed(3) : '0' };
      if (eid) style['--c'] = cardRgb(eid, st).join(',');
      return html`<div class="rg-blob" style=${styleMap(style)}></div>`;
    });
  }

  private renderLogin(): TemplateResult {
    const mixed = isMixedContent(this.loginUrl);
    return html`<main id="login">
      <div class="login-card">
        <img src="logo.svg" alt="" width="64" height="64">
        <h2>${t('login.title')}</h2>
        <p class="login-sub">${t('login.sub')}</p>
        <label class="login-label" for="ha-url">${t('login.url')}</label>
        <input class="modal-input" id="ha-url" type="url" placeholder="http://homeassistant.local:8123" spellcheck="false" autocomplete="url"
          .value=${this.loginUrl} @input=${(e: Event) => { this.loginUrl = (e.target as HTMLInputElement).value; this.requestUpdate(); }}>
        <div class="login-warn" id="login-warn">${mixed ? t('login.mixed') : ''}</div>
        <button class="modal-btn primary login-main" id="login-oauth" type="button" @click=${() => this.submitLogin('oauth')}>${t('login.oauth')}</button>
        <details class="login-token">
          <summary>${t('login.haveToken')}</summary>
          <p class="login-hint">${t('login.tokenHint')}</p>
          <textarea class="modal-input" id="ha-token" rows="3" placeholder="eyJ0eXAiOi…" spellcheck="false"></textarea>
          <button class="modal-btn login-main" id="login-token" type="button" @click=${() => this.submitLogin('token')}>${t('login.token')}</button>
        </details>
        <div class="login-error" id="login-error">${this.loginError}</div>
        <div class="login-diag" id="login-diag">${sessionDiag()}</div>
      </div>
    </main>`;
  }
}

/** Najczęstszy błąd adresu: port dopisany do domeny, przy której działa reverse proxy. */
function urlHint(u: string): string {
  try {
    const p = new URL(u);
    if (p.port) return t('login.hintPort', { port: p.port, alt: `${p.protocol}//${p.hostname}` });
    if (p.protocol === 'http:') return t('login.hintHttps');
  } catch { /* zły adres — bez podpowiedzi */ }
  return '';
}

customElements.define('ch-app', ChApp);
