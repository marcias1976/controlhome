// Etap 6 na JEDNORAZOWYM Home Assistancie z encjami demo (kontener testowy, nie dom użytkownika):
// prawdziwe usługi HA dla termostatu, rolety, odtwarzacza, kamery, pogody, mowy i timera.
//   HA_URL=http://127.0.0.1:8129 HA_USER=test HA_PASS=… HA_TOKEN=… node tests/e2e/ha-demo.mjs
import { chromium } from 'playwright';
const B = process.env.HA_URL, OUT = process.env.OUT_DIR || '.';
const api = async path => (await fetch(B + path, { headers: { Authorization: 'Bearer ' + process.env.HA_TOKEN } })).json();
const state = eid => api('/api/states/' + eid);
// Encje demo nie mają obszarów — przypisz je (rejestr encji HA), żeby powstały pokoje.
{
  const ws = new WebSocket(B.replace(/^http/, 'ws') + '/api/websocket');
  let id = 0; const wait = new Map();
  const send = msg => new Promise(res => { const n = ++id; wait.set(n, res); ws.send(JSON.stringify({ id: n, ...msg })); });
  await new Promise((res, rej) => {
    ws.onerror = rej;
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: process.env.HA_TOKEN }));
      else if (m.type === 'auth_ok') res();
      else if (m.type === 'result') { wait.get(m.id)?.(m); wait.delete(m.id); }
    };
  });
  const areas = (await send({ type: 'config/area_registry/list' })).result.map(a => a.area_id);
  // HA przypisuje obszar urządzeniu (encja bez własnej nazwy nie może mieć swojego)
  const want = ['light', 'switch', 'climate', 'cover'];
  const devs = [...new Set((await send({ type: 'config/entity_registry/list' })).result
    .filter(e => want.includes(e.entity_id.split('.')[0]) && e.device_id).map(e => e.device_id))];
  let n = 0;
  for (const d of devs) if ((await send({ type: 'config/device_registry/update', device_id: d, area_id: areas[n % areas.length] })).success) n++;
  // Odtwarzacze i kamery demo nie są w rejestrze encji (nie mogą mieć obszaru) — dodane „ręcznie” do pokoju,
  // tak jak zrobiłby to użytkownik przez „+ Dodaj”. To pamięć użytkownika TESTOWEGO HA.
  const states = await api('/api/states');
  const pick = (domain, k) => states.filter(x => x.entity_id.startsWith(domain + '.')).slice(0, k).map(x => x.entity_id);
  const extra = Object.fromEntries([...pick('media_player', 3), ...pick('camera', 1)].map(e => [e, areas[0]]));
  await send({ type: 'frontend/set_user_data', key: 'controlhome2', value: { schema: 3, extra } });
  console.log(`  przygotowanie: ${n} urządzeń demo w obszarach ${areas.join(', ')}; dodane ręcznie: ${Object.keys(extra).join(', ')}`);
  ws.close();
}
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'pl-PL', reducedMotion: 'reduce' });
const page = await ctx.newPage();
const problems = [], missing = [];
page.on('response', r => { if (r.status() >= 400) missing.push(r.status() + ' ' + r.url().replace(B, '').split('?')[0]); });
page.on('pageerror', e => problems.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 200)); });
let bad = 0;
const say = (name, pass, detail = '') => { console.log(`${pass ? '✓' : '✗'} ${name}${!pass && detail ? '  → ' + detail : ''}`); if (!pass) bad++; };
const until = async (fn, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t0 > ms) return v; await new Promise(r => setTimeout(r, 250)); } };

await page.goto(B + '/controlhome');
await page.locator('input[name="username"]').fill(process.env.HA_USER);
await page.locator('input[name="password"]').fill(process.env.HA_PASS);
await page.keyboard.press('Enter');
await page.waitForURL(/\/controlhome(\?|$)/, { timeout: 30000 });
const app = page.frameLocator('iframe').first();
await app.locator('ch-app').waitFor({ timeout: 30000 });
await app.locator('#rooms .tile').first().waitFor({ timeout: 20000 }).catch(async () => {
  console.log('  ! brak kafelków. Ekran:', (await app.locator('body').innerText()).slice(0, 400).replace(/\s+/g, ' '), '| problemy:', problems.join(' | '));
  await page.screenshot({ path: `${OUT}/ha-demo-fail.png` });
  process.exit(2);
});
await page.waitForTimeout(2500);
say('aplikacja w ramce HA wchodzi sesją HA, bez własnego logowania', await app.locator('#login').count() === 0 && await app.locator('#conn.connected').count() === 1);
const counts = await app.locator('body').evaluate(() => Object.fromEntries(['climate', 'cover', 'media', 'camera'].map(k => [k, document.querySelectorAll('#rooms .ch-' + k).length])));
console.log('  widżety z encji demo:', JSON.stringify(counts), '| pokoje:', await app.locator('#rooms .group').count());
say('encje demo z obszarów dostały bogate widżety', counts.climate > 0 && counts.cover > 0 && counts.media > 0, JSON.stringify(counts));

// termostat: + zmienia temperaturę zadaną w HA
const clim = app.locator('#rooms .ch-climate:has(.ch-r-btn:not([disabled]))').first();
if (await clim.count()) {
  const eid = await clim.getAttribute('data-id'), before = (await state(eid)).attributes.temperature;
  await clim.locator('.ch-r-btn').nth(1).click();
  const after = await until(async () => { const t = (await state(eid)).attributes.temperature; return t !== before ? t : null; });
  say(`termostat ${eid}: „+” podnosi cel w HA`, after > before, `${before} → ${after}`);
  say('…i widżet pokazuje nową wartość z HA', await until(async () => (await clim.locator('.ch-r-val').textContent()).replace(',', '.').startsWith(String(after))), await clim.locator('.ch-r-val').textContent());
} else say('termostat z regulacją w demo', false, 'brak');

// roleta: zamknij → HA zamyka
const cov = app.locator('#rooms .ch-cover:not(.unavailable)').filter({ has: app.locator('.ch-r-btn:not([disabled])') });
let covDone = false;
for (let i = 0; i < await cov.count() && !covDone; i++) {
  const el = cov.nth(i), eid = await el.getAttribute('data-id'), st = await state(eid);
  if (st.state !== 'open') continue;
  await el.locator('.ch-r-btn[title="Zamknij"]').click();
  const now = await until(async () => { const s = (await state(eid)).state; return s !== 'open' ? s : null; });
  say(`roleta ${eid}: „Zamknij” działa w HA`, now === 'closing' || now === 'closed', String(now));
  covDone = true;
}
if (!covDone) say('otwarta roleta w demo', false, 'brak');

// odtwarzacz: play/pauza
const med = app.locator('#rooms .ch-media:has(.ch-r-btn.main)').first();
if (await med.count()) {
  const eid = await med.getAttribute('data-id'), before = (await state(eid)).state;
  await med.locator('.ch-r-btn.main').click();
  const after = await until(async () => { const s = (await state(eid)).state; return s !== before ? s : null; });
  say(`odtwarzacz ${eid}: pauza / odtwarzanie działa w HA`, !!after, `${before} → ${after}`);
} else say('grający odtwarzacz w demo', false, 'brak');

// kamera: obraz z HA naprawdę się ładuje
if (counts.camera) {
  const img = app.locator('#rooms .ch-camera img').first();
  const ok = await until(() => img.evaluate(i => i.complete && i.naturalWidth > 0).catch(() => false));
  say('kamera: podgląd z HA się ładuje', !!ok, await img.getAttribute('src').catch(() => 'brak img'));
  await app.locator('#rooms .ch-camera').first().click();
  await page.waitForTimeout(2500);
  const live = app.locator('#camera-popup img');
  say('kamera: obraz na żywo (strumień z HA)', await live.evaluate(i => i.naturalWidth > 0).catch(() => false), await live.getAttribute('src'));
  await app.locator('#camera-popup [data-close]').click();
  await page.waitForTimeout(400);
}
await page.screenshot({ path: `${OUT}/ha-demo-rooms.png` });

// timer pokoju: usługa integracji wykryta, start i anulowanie bez błędu
const tmr = app.locator('#rooms .room-timer').first();
say('integracja wykryta: ikona timera w nagłówku pokoju', await tmr.count() === 1);
if (await tmr.count()) {
  await tmr.click();
  await page.waitForTimeout(500);
  const chip = app.locator('#room-timer [data-min="5"]');
  if (await chip.evaluate(c => c.classList.contains('dis'))) console.log('  (w pierwszym pokoju nic nie świeci — pomijam start timera)');
  else {
    await chip.click();
    await page.waitForTimeout(800);
    say('timer pokoju: odliczanie ruszyło', /4:\d\d|5:00/.test(await app.locator('#room-timer .cc-timer-left').textContent()), await app.locator('#room-timer .cc-timer-left').textContent());
    await app.locator('#room-timer [data-cancel]').click();
    await page.waitForTimeout(500);
    say('timer pokoju: anulowany', (await app.locator('#room-timer .cc-timer-left').textContent()) === '');
  }
  await app.locator('#room-timer [data-close]').click();
  await page.waitForTimeout(400);
}

// wiadomość głosowa: prawdziwe tts.speak na odtwarzacz demo
const tts = app.locator('#rooms .tts-btn').first();
say('HA ma silnik mowy i głośnik w pokoju: przycisk wiadomości', await tts.count() === 1);
if (await tts.count()) {
  await tts.click();
  await page.waitForTimeout(400);
  await app.locator('#tts-text').fill('Test Controlhome');
  await app.locator('#tts-send').click();
  const toast = await until(async () => { const tx = await app.locator('#toast.show').textContent().catch(() => ''); return /Wysłano|Nie udało/.test(tx) ? tx : null; }, 15000);
  say('wiadomość głosowa przyjęta przez HA', /Wysłano/.test(toast || ''), String(toast));
}

// pogoda z encji HA + prognoza z subskrypcji
await app.locator('#view-toggle').click();
const days = await until(async () => await app.locator('#weather .wx-day').count(), 10000);
const wtxt = await app.locator('#weather').innerText();
say('pogoda: warunki i prognoza dzienna z prawdziwego HA', days > 0 && /\d+°/.test(wtxt), `dni: ${days}; ${wtxt.slice(0, 120).replace(/\s+/g, ' ')}`);
console.log('  godzin w prognozie:', await app.locator('#weather .wx-hour').count());
await page.screenshot({ path: `${OUT}/ha-demo-weather.png` });
await app.locator('#view-toggle').click();

// zapis schematu 3 w HA i powrót po odświeżeniu
await page.reload();
await app.locator('#rooms .tile').first().waitFor({ timeout: 30000 });
await page.waitForTimeout(2500);
say('po odświeżeniu widżety wracają', await app.locator('#rooms .ch-rich').count() > 0);
const appProblems = problems.filter(p => !/favicon|manifest|Failed to load resource/.test(p));
say('bez błędów w konsoli', appProblems.length === 0, appProblems.join(' | '));
if (missing.length) console.log('  odpowiedzi HA z błędem:', [...new Set(missing)].join(' | '));
say('aplikacja nie prosi o nic, czego HA nie ma (poza okładkami demo)', missing.every(m => /media_player_proxy|\/api\/tts_proxy|\.mp3|\.jpg|\.png/.test(m)), missing.join(' | '));
await browser.close();
console.log(bad ? `NIE PRZESZŁO: ${bad}` : 'WSZYSTKO PRZESZŁO');
process.exit(bad ? 1 : 0);
