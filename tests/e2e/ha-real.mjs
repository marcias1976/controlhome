// Integracja na JEDNORAZOWYM, pustym Home Assistancie (kontener testowy, nie dom użytkownika):
// logowanie do HA → pozycja Controlhome w pasku bocznym → aplikacja w ramce wchodzi sesją HA.
//   HA_URL=http://127.0.0.1:8129 HA_USER=test HA_PASS=… node tests/e2e/ha-real.mjs
import { chromium } from 'playwright';
const B = process.env.HA_URL, OUT = process.env.OUT_DIR || '.';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pl-PL' });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', e => problems.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 200)); });
let bad = 0;
const say = (name, pass, detail = '') => { console.log(`${pass ? '✓' : '✗'} ${name}${!pass && detail ? '  → ' + detail : ''}`); if (!pass) bad++; };

await page.goto(B + '/controlhome');
await page.locator('input[name="username"]').fill(process.env.HA_USER);
await page.locator('input[name="password"]').fill(process.env.HA_PASS);
await page.keyboard.press('Enter');
await page.waitForURL(/\/controlhome(\?|$)/, { timeout: 30000 });
const frameEl = page.locator('iframe').first();
await frameEl.waitFor({ state: 'attached', timeout: 30000 });
say('pozycja Controlhome otwiera ramkę z aplikacją', (await frameEl.getAttribute('src')).startsWith('/controlhome_app/index.html?v='), await frameEl.getAttribute('src'));
console.log('  sandbox ramki:', await frameEl.getAttribute('sandbox'));
say('pasek boczny HA ma pozycję Controlhome', await page.getByText('Controlhome', { exact: true }).count() > 0);
const app = page.frameLocator('iframe').first();
await app.locator('ch-app').waitFor({ timeout: 20000 });
await page.waitForTimeout(4000);
const state = await app.locator('body').evaluate(() => ({
  login: !!document.querySelector('#login'),
  connected: document.querySelector('#conn')?.classList.contains('connected') ?? false,
  wizard: document.getElementById('wizard')?.classList.contains('show') ?? false,
  wizardText: document.querySelector('#wizard .ch-wiz-note')?.textContent || '',
  logout: !!document.querySelector('.ch-logout'),
  conn: document.querySelector('#conn')?.title || '',
  text: document.body.innerText.slice(0, 200),
}));
say('aplikacja wchodzi sesją HA — bez własnego ekranu logowania', !state.login && state.connected, JSON.stringify(state));
say('pokazuje wersję i adres HA', /2026\.\d+/.test(state.conn), state.conn);
say('czysty HA bez obszarów: kreator z podpowiedzią, co zrobić', state.wizard && /obszar/i.test(state.wizardText), JSON.stringify(state));
say('bez „Wyloguj” w trybie HA', !state.logout);
await page.screenshot({ path: `${OUT}/ha-panel.png` });

// zapis konfiguracji w prawdziwej pamięci użytkownika HA
const wizardShown = () => app.locator('body').evaluate(() => document.getElementById('wizard')?.classList.contains('show') ?? false);
const reopen = async () => { await page.reload(); await app.locator('ch-app').waitFor({ timeout: 20000 }); await app.locator('#settings-btn').waitFor({ timeout: 20000 }); await page.waitForTimeout(2500); };
await app.locator('#wizard [data-act="back"]').click();          // Pomiń
await page.waitForTimeout(2000);
await reopen();
say('po „Pomiń” i odświeżeniu kreator nie wraca (HA przyjął zapis controlhome2)', !(await wizardShown()));
await app.locator('#settings-btn').click();
await app.locator('#settings [data-tab="rooms"]').click();
await app.locator('#settings [data-act="add"]').click();
await app.locator('#prompt-modal input').fill('Balkon');
await app.locator('#prompt-modal .confirm').click();
await app.locator('#icon-picker .icon-cell[data-name="balcony"]').click();
await page.waitForTimeout(2000);
await reopen();
say('własny pokój przetrwał odświeżenie', await app.locator('#mh-nav [title="Balkon"]').count() === 1);
await app.locator('#settings-btn').click();
await app.locator('#settings [data-tab="bg"]').click();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGP8z8DAwMDAxAADNGcAACNBAQ8Zt7hYAAAAAElFTkSuQmCC', 'base64');
await app.locator('#settings .mh-pane input[type=file]').setInputFiles({ name: 'tlo.png', mimeType: 'image/png', buffer: png });
await page.waitForTimeout(2500);
await reopen();
say('tapeta zapisana w HA i wczytana po odświeżeniu', await app.locator('#bg-photo.on').count() === 1);
// usunięcie własnego zapisu (wartość null) — tak działa „Wróć do Controlhome 1”
const cleared = await app.locator('body').evaluate(async () => {
  const data = JSON.parse(localStorage.getItem('hassTokens'));
  const ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/websocket');
  const send = o => ws.send(JSON.stringify(o));
  return await new Promise(res => {
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === 'auth_required') send({ type: 'auth', access_token: data.access_token });
      else if (m.type === 'auth_ok') send({ id: 1, type: 'frontend/set_user_data', key: 'controlhome2', value: null });
      else if (m.id === 1) send({ id: 2, type: 'frontend/get_user_data', key: 'controlhome2' });
      else if (m.id === 2) { ws.close(); res({ success: m.success, value: m.result?.value ?? null }); }
      else if (m.type === 'auth_invalid') res({ success: false, value: 'auth_invalid' });
    };
  });
});
say('HA przyjmuje wyczyszczenie klucza (null)', cleared.success && cleared.value === null, JSON.stringify(cleared));
const appProblems = problems.filter(p => !/favicon|manifest|Failed to load resource/.test(p));
say('bez błędów w konsoli', appProblems.length === 0, appProblems.join(' | '));
await browser.close();
console.log(bad ? `NIE PRZESZŁO: ${bad}` : 'WSZYSTKO PRZESZŁO');
process.exit(bad ? 1 : 0);
