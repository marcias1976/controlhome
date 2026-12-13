// Połączenie z Home Assistantem: rejestry, stany na żywo, usługi, pamięć użytkownika.
// Jedyne miejsce, które zna protokół HA — reszta aplikacji dostaje gotowe dane.
// Połączenie można też podać z zewnątrz (attach) — np. `hass.connection`, gdy aplikacja
// działa jako panel wewnątrz HA.
import {
  ERR_CANNOT_CONNECT, ERR_INVALID_AUTH, ERR_INVALID_HTTPS_TO_HTTP,
  callService, createConnection, subscribeEntities,
  type Auth, type Connection, type HassEntities,
} from 'home-assistant-js-websocket';
import type { Area, HaSnapshot, RegEntry } from '../model/generate';

export type ConnectError = 'auth' | 'https' | 'unreachable' | 'unknown';

export class HaClient implements HaSnapshot {
  conn: Connection | null = null;
  url = '';
  version = '';
  connected = false;
  areas: Area[] = [];
  devArea: Record<string, string | null> = {};
  entReg: Record<string, RegEntry> = {};
  states: HassEntities = {};

  /** Wołane po każdej zmianie stanów albo stanu połączenia. */
  onChange: () => void = () => {};
  /** Sesja wygasła w trakcie pracy — trzeba zalogować się ponownie. */
  onAuthLost: () => void = () => {};
  /** Usługa HA zwróciła błąd. */
  onError: (message: string) => void = () => {};

  async connect(auth: Auth): Promise<ConnectError | null> {
    this.url = auth.data.hassUrl;
    try {
      this.attach(await createConnection({ auth }));
      return null;
    } catch (err) {
      return err === ERR_INVALID_AUTH ? 'auth' : err === ERR_INVALID_HTTPS_TO_HTTP ? 'https'
        : err === ERR_CANNOT_CONNECT ? 'unreachable' : 'unknown';
    }
  }

  attach(conn: Connection): void {
    this.conn = conn;
    this.version = conn.haVersion;
    this.connected = true;
    conn.addEventListener('disconnected', () => { this.connected = false; this.onChange(); });
    conn.addEventListener('ready', () => { this.connected = true; this.onChange(); });
    conn.addEventListener('reconnect-error', (_c, err) => { if (err === ERR_INVALID_AUTH) this.onAuthLost(); });
  }

  async loadRegistries(): Promise<void> {
    const c = this.conn!;
    const [ar, dev, ent] = await Promise.all([
      c.sendMessagePromise<Area[]>({ type: 'config/area_registry/list' }),
      c.sendMessagePromise<{ id: string; area_id: string | null }[]>({ type: 'config/device_registry/list' }),
      c.sendMessagePromise<RegEntry[]>({ type: 'config/entity_registry/list' }),
    ]);
    this.areas = ar.map(a => ({ area_id: a.area_id, name: a.name, icon: a.icon }));
    this.devArea = Object.fromEntries(dev.map(d => [d.id, d.area_id]));
    this.entReg = Object.fromEntries(ent.map(e => [e.entity_id, e]));
  }

  /** Stany na żywo; obietnica spełnia się po pierwszej paczce. */
  subscribeStates(): Promise<void> {
    return new Promise(resolve => {
      let first = true;
      subscribeEntities(this.conn!, st => {
        this.states = st;
        if (first) { first = false; resolve(); }
        this.onChange();
      });
    });
  }

  call(domain: string, service: string, data: object = {}, target?: { entity_id: string | string[] }): void {
    if (!this.conn) return;
    callService(this.conn, domain, service, data, target)
      .catch(err => this.onError(String(err?.message || err)));
  }

  /** Jak call(), ale z wynikiem — do sekwencji usług (np. głośność, potem mowa). Błąd leci wyjątkiem. */
  async callAsync(domain: string, service: string, data: object = {}, target?: { entity_id: string | string[] }): Promise<void> {
    await callService(this.conn!, domain, service, data, target);
  }
  /** Usługi HA: domena → nazwy usług. Błąd = pusto (funkcje zależne od usług po prostu się nie pokażą). */
  async services(): Promise<Record<string, Record<string, unknown>>> {
    try { return await this.conn!.sendMessagePromise({ type: 'get_services' }) || {}; } catch { return {}; }
  }
  fireEvent(event_type: string, event_data: object): void {
    this.conn?.sendMessagePromise({ type: 'fire_event', event_type, event_data }).catch(() => {});
  }
  /** Subskrypcja dowolnego strumienia HA (np. prognoza pogody); zwraca funkcję kończącą. */
  async subscribe<T>(message: { type: string } & Record<string, unknown>, cb: (event: T) => void): Promise<() => void> {
    if (!this.conn) return () => {};
    const off = await this.conn.subscribeMessage<T>(cb, message);
    return () => { void off().catch(() => {}); };
  }

  /**
   * Zapis w pamięci użytkownika HA. Wolno pisać WYŁĄCZNIE pod własnymi kluczami wersji 2 —
   * klucze ControlHome 1 (`controlhome*`) należą do starej aplikacji i aplikacji iOS.
   */
  async setUserData(key: string, value: unknown): Promise<void> {
    if (!key.startsWith('controlhome2')) throw new Error('Niedozwolony klucz zapisu: ' + key);
    await this.conn!.sendMessagePromise({ type: 'frontend/set_user_data', key, value });
  }

  /**
   * Pamięć użytkownika HA — odczyt z subskrypcją zmian (starsze HA: jednorazowy odczyt).
   * Wartość początkowa przychodzi przed spełnieniem obietnicy.
   */
  async watchUserData(key: string, cb: (value: unknown) => void): Promise<void> {
    const c = this.conn!;
    try {
      await new Promise<void>((resolve, reject) => {
        let first = true;
        c.subscribeMessage<{ value: unknown }>(msg => {
          cb(msg.value);
          if (first) { first = false; resolve(); }
        }, { type: 'frontend/subscribe_user_data', key }).catch(reject);
      });
    } catch {
      const r = await c.sendMessagePromise<{ value: unknown }>({ type: 'frontend/get_user_data', key });
      cb(r?.value);
    }
  }
}
