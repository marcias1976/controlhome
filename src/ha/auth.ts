// Logowanie do Home Assistanta: OAuth2 (zalecane) albo token o długim czasie życia.
import { Auth, createLongLivedTokenAuth, getAuth, type AuthData } from 'home-assistant-js-websocket';

const LS_TOKENS = 'ch2_tokens';
const LS_LLT = 'ch2_llt';
const LS_LAST_URL = 'ch2_last_url';

const read = <T>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const saveTokens = (data: AuthData | null) => {
  try { data ? localStorage.setItem(LS_TOKENS, JSON.stringify(data)) : localStorage.removeItem(LS_TOKENS); } catch { /* tryb prywatny */ }
};

/**
 * Sesja samego Home Assistanta. Gdy aplikację podaje HA (integracja z Marketplace → pozycja w pasku
 * bocznym, albo pliki w /config/www), strona ma ten sam adres co HA i widzi jego zapisane logowanie
 * — osobne logowanie jest zbędne. Klucza HA tylko czytamy: odświeżony token żyje w pamięci karty.
 */
const LS_HA_FRONTEND = 'hassTokens';
/**
 * Logowanie z okna Home Assistanta, w którego ramce (panel w pasku bocznym) działa aplikacja. HA trzyma tokeny w
 * localStorage tylko przy zaznaczonym „Nie wylogowuj mnie” — bez tego ma je wyłącznie w pamięci, więc bierzemy je
 * wprost z elementu <home-assistant> strony nadrzędnej (ten sam adres, więc przeglądarka na to pozwala).
 */
function parentSession(): AuthData | null {
  try {
    if (window.parent === window) return null;
    const root = window.parent.document.querySelector('home-assistant') as (Element & { hass?: { auth?: { data?: AuthData } } }) | null;
    return root?.hass?.auth?.data ?? null;
  } catch { return null; }      // ramka z innego adresu — brak dostępu
}
function haSession(): Auth | null {
  const data = parentSession() ?? read<AuthData>(LS_HA_FRONTEND);
  if (!data?.access_token || !data.refresh_token) return null;
  // w ramce HA adresem jest zawsze adres tej strony (HA potrafi mieć w danych inny, np. wewnętrzny)
  try { if (data.hassUrl && new URL(data.hassUrl).origin !== location.origin && window.parent === window) return null; } catch { return null; }
  return new Auth({ ...data, hassUrl: location.origin });
}
/** Krótki opis, dlaczego nie ma sesji HA — pokazywany na ekranie logowania, żeby dało się ustalić przyczynę bez konsoli. */
export function sessionDiag(): string {
  const out: string[] = [location.origin + location.pathname];
  const framed = window.parent !== window;
  out.push(framed ? 'w ramce' : 'bez ramki');
  if (framed) {
    try {
      const doc = window.parent.document;
      out.push('rodzic: ' + window.parent.location.origin);
      const root = doc.querySelector('home-assistant') as (Element & { hass?: { auth?: { data?: AuthData } } }) | null;
      out.push(!root ? 'brak <home-assistant>' : !root.hass ? 'brak hass' : !root.hass.auth ? 'brak auth' : !root.hass.auth.data ? 'brak danych auth'
        : `auth: ${root.hass.auth.data.access_token ? 'token' : 'bez tokenu'}/${root.hass.auth.data.refresh_token ? 'odśw.' : 'bez odśw.'}`);
    } catch { out.push('rodzic niedostępny (inny adres)'); }
  }
  const ls = read<AuthData>(LS_HA_FRONTEND);
  out.push('hassTokens: ' + (ls ? (ls.hassUrl || 'bez adresu') : 'brak'));
  out.push('własne: ' + [read(LS_LLT) ? 'token' : '', read(LS_TOKENS) ? 'oauth' : ''].filter(Boolean).join('+') || 'własne: brak');
  return out.join(' · ');
}
/** Czy bieżące połączenie korzysta z sesji HA (wtedy „Wyloguj” nie ma sensu — robi się to w HA). */
export let usingHaSession = false;
/** Aplikacja podana przez integrację: adres HA jest znany z góry. */
export const servedByHa = () => location.pathname.startsWith('/controlhome_app/');

export const lastUrl = () => localStorage.getItem(LS_LAST_URL) || (servedByHa() ? location.origin : '');

export function normUrl(u: string): string {
  u = (u || '').trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = 'http://' + u;
  return u;
}

/** Strona po HTTPS nie połączy się z HA po HTTP — przeglądarka to blokuje. */
export const isMixedContent = (u: string) => location.protocol === 'https:' && normUrl(u).startsWith('http:');

/**
 * Czy pod adresem coś odpowiada. `no-cors` nie pozwala odczytać statusu, ale odrzucone
 * połączenie kończy się wyjątkiem — wystarczy, żeby złapać zły adres PRZED przekierowaniem.
 */
export async function isReachable(u: string): Promise<boolean> {
  try { await fetch(u + '/manifest.json', { mode: 'no-cors', cache: 'no-store' }); return true; } catch { return false; }
}

/** Zapisana sesja (albo powrót z logowania HA); null = trzeba pokazać ekran logowania. */
export async function resolveAuth(): Promise<Auth | null> {
  // W ramce Home Assistanta zawsze najpierw jego własne logowanie — przed czymkolwiek zapisanym wcześniej w aplikacji.
  if (window.parent !== window) {
    const framed = haSession();
    if (framed) { usingHaSession = true; return framed; }
  }
  const llt = read<{ hassUrl: string; token: string }>(LS_LLT);
  if (llt?.hassUrl && llt.token) return createLongLivedTokenAuth(llt.hassUrl, llt.token);
  const params = new URLSearchParams(location.search);
  if (params.has('auth_callback') || read(LS_TOKENS)) {
    const auth = await getAuth({ saveTokens, loadTokens: async () => read<AuthData>(LS_TOKENS) });
    if (params.has('auth_callback')) history.replaceState(null, '', location.pathname);   // sprzątnij ?code=…
    return auth;
  }
  const ha = haSession();
  usingHaSession = !!ha;
  return ha;
}

/** Przekierowuje na stronę logowania HA; po powrocie resolveAuth wymieni kod na token. */
export async function loginOAuth(url: string): Promise<void> {
  const u = normUrl(url);
  localStorage.setItem(LS_LAST_URL, u);
  localStorage.removeItem(LS_LLT);
  saveTokens(null);
  await getAuth({ hassUrl: u, saveTokens, loadTokens: async () => null });
}

export function loginToken(url: string, token: string): void {
  const u = normUrl(url);
  localStorage.setItem(LS_LAST_URL, u);
  saveTokens(null);
  localStorage.setItem(LS_LLT, JSON.stringify({ hassUrl: u, token: token.trim() }));
}

export function forgetAuth(): void {
  saveTokens(null);
  localStorage.removeItem(LS_LLT);
}
