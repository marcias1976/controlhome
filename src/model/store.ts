// Ustawienia użytkownika: skąd się biorą i dokąd się zapisują.
//  • `controlhome`  — ustawienia ControlHome 1. Tylko odczyt: stara aplikacja i iOS dalej z nich żyją.
//  • `controlhome2` — własny zapis wersji 2 (ten sam kształt). Powstaje przy pierwszej zmianie
//    jako kopia ustawień v1 z naniesioną zmianą; od tej chwili wersje żyją osobno.
// Oba klucze leżą w pamięci użytkownika HA, więc synchronizują się między urządzeniami.
import type { HaClient } from '../ha/client';
import { CONFIG_SCHEMA, migrateSettings, schemaOf, type Settings } from './legacy';

export const UD_V1 = 'controlhome';
export const UD_OWN = 'controlhome2';
const SAVE_DELAY = 400;
const ECHO_MS = 1500;

export class SettingsStore {
  data: Settings = migrateSettings(null);
  /** Czy istnieje własny zapis wersji 2 (false = pokazujemy ustawienia v1 na żywo). */
  hasOwn = false;
  onChange: () => void = () => {};
  onSaveError: () => void = () => {};
  /** Pierwszy zapis — moment, w którym wersja 2 odłącza się od ustawień v1. */
  onFirstSave: () => void = () => {};
  /**
   * Zapis w HA pochodzi z nowszej wersji aplikacji (np. ta karta to stara kopia z pamięci przeglądarki).
   * Pokazujemy go najlepiej, jak umiemy, ale niczego nie zapisujemy — żeby nie uciąć nieznanych pól.
   */
  readOnly = false;
  onReadOnly: () => void = () => {};
  /** Czy w HA są ustawienia ControlHome 1, do których można wrócić. */
  get hasV1(): boolean { return this.v1 != null && typeof this.v1 === 'object'; }

  private v1: unknown = null;
  private own: unknown = null;
  private timer = 0;
  private pending = false;
  private lastSent = '';
  private sentAt = 0;

  constructor(private ha: HaClient) {}

  async load(): Promise<void> {
    await Promise.all([
      this.ha.watchUserData(UD_OWN, v => {
        // HA odsyła każdy zapis także nadawcy — własne echo i wszystko w trakcie zapisu pomijamy,
        // inaczej świeża zmiana cofałaby się do stanu sprzed chwili.
        const json = JSON.stringify(v ?? null);
        if (json === this.lastSent || this.pending || Date.now() - this.sentAt < ECHO_MS) return;
        this.own = v;
        this.apply();
      }),
      this.ha.watchUserData(UD_V1, v => { this.v1 = v; if (!this.hasOwn) this.apply(); }),
    ]);
  }

  private apply(): void {
    this.hasOwn = this.own != null && typeof this.own === 'object';
    this.readOnly = this.hasOwn && schemaOf(this.own) > CONFIG_SCHEMA;
    this.data = migrateSettings(this.hasOwn ? this.own : this.v1);
    this.onChange();
  }

  /** Zapis z opóźnieniem — seria zmian (przeciąganie, suwak) to jedna wiadomość do HA. */
  save(): void {
    if (this.readOnly) { this.onReadOnly(); return; }
    clearTimeout(this.timer);
    this.pending = true;
    this.timer = window.setTimeout(() => {
      this.pending = false;
      this.lastSent = JSON.stringify(this.data);
      this.sentAt = Date.now();
      const first = !this.hasOwn;
      this.hasOwn = true;
      this.own = JSON.parse(this.lastSent);
      this.ha.setUserData(UD_OWN, this.data).then(() => { if (first) this.onFirstSave(); }, () => this.onSaveError());
    }, SAVE_DELAY);
  }

  /** Podmienia całą konfigurację (import kopii, start od zera) i zapisuje. */
  replace(data: Settings): void {
    this.data = migrateSettings(data);
    this.save();
    this.onChange();
  }

  /** Usuwa własny zapis wersji 2 — aplikacja znów pokazuje ustawienia ControlHome 1 i podąża za nimi. */
  async resetToV1(): Promise<void> {
    clearTimeout(this.timer);
    this.pending = false;
    this.lastSent = 'null';
    this.sentAt = Date.now();
    await this.ha.setUserData(UD_OWN, null);
    this.own = null;
    this.apply();
  }
}

export const UD_WALLPAPER_V1 = 'controlhome_bg';
export const UD_WALLPAPER_OWN = 'controlhome2_bg';

/**
 * Tapeta (zdjęcie jako data-URL) — osobny klucz, bo jest duża. Ta sama zasada co przy ustawieniach:
 * dopóki wersja 2 nie zapisze własnej, pokazuje tapetę ControlHome 1. Własna pusta ('') = bez tapety.
 */
export class WallpaperStore {
  url = '';
  onChange: () => void = () => {};
  private v1 = '';
  private own: string | null = null;

  constructor(private ha: HaClient) {}

  async load(): Promise<void> {
    const image = (v: unknown) => (typeof v === 'string' && v.startsWith('data:image/') ? v : '');
    await Promise.all([
      this.ha.watchUserData(UD_WALLPAPER_OWN, v => { this.own = typeof v === 'string' ? image(v) : null; this.apply(); }),
      this.ha.watchUserData(UD_WALLPAPER_V1, v => { this.v1 = image(v); this.apply(); }),
    ]);
  }
  private apply(): void {
    const url = this.own ?? this.v1;
    if (url === this.url) return;
    this.url = url;
    this.onChange();
  }
  async set(url: string): Promise<void> {
    this.own = url;
    this.apply();
    await this.ha.setUserData(UD_WALLPAPER_OWN, url);
  }
  /** Usuwa własną tapetę wersji 2 — wraca tapeta ControlHome 1. */
  async clear(): Promise<void> {
    this.own = null;
    this.apply();
    await this.ha.setUserData(UD_WALLPAPER_OWN, null);
  }
}
