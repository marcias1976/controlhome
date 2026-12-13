// Zrzuty ekranu do README (udawany Home Assistant z mock/fixture.mjs):
//   NEW_URL=http://127.0.0.1:8092/ tests/e2e/run.sh readme-shots /tmp/shots
import { chromium, devices } from 'playwright';
import { AREAS, ENTITIES, SETTINGS, STATES } from '../../mock/fixture.mjs';
// Dane testowe są po polsku; do zrzutów w README tłumaczymy nazwy (identyfikatory zostają).
const EN = [['Lampki nocne', 'Bedside lamps'], ['Taśma LED', 'LED strip'], ['Pilot TV', 'TV remote'], ['Wiadomości', 'News'], ['Wilgotność', 'Humidity'],
  ['Temperatura', 'Temperature'], ['Sypialnia', 'Bedroom'], ['Telewizor', 'TV'], ['Termostat', 'Thermostat'], ['Gniazdka', 'Sockets'], ['Gniazdko', 'Socket'],
  ['Kuchnia', 'Kitchen'], ['Wieczór', 'Evening'], ['Czajnik', 'Kettle'], ['Dzwonek', 'Doorbell'], ['Lampka', 'Lamp'], ['Roleta', 'Blind'], ['Kamera', 'Camera'],
  ['Salon', 'Living room'], ['Ogród', 'Garden'], ['Sufit', 'Ceiling'], ['Słońce', 'Sun'], ['Blat', 'Countertop'], ['Okap', 'Hood'], ['Ruch', 'Motion'], ['Film', 'Movie'], ['Moc', 'Power'], ['Dom', 'Home'], ['TVP', 'Channel 1']];
const word = s => EN.reduce((t, [pl, en]) => t.split(pl).join(en), s);
const tr = o => { for (const k of Object.keys(o)) { if (typeof o[k] === 'string') { if (!/^[a-z_]+\.[a-z0-9_]+$/.test(o[k])) o[k] = word(o[k]); } else if (o[k] && typeof o[k] === 'object') tr(o[k]); } return o; };
tr(AREAS); tr(ENTITIES); tr(STATES);
const CARD = tr(JSON.parse(JSON.stringify(SETTINGS.card)));
// równy rząd pod separatorem: gniazdko, termostat i telewizor na tej samej wysokości
Object.assign(CARD.layoutCard.salon.q8, { 'climate.salon': [3, 8], 'media_player.salon_tv': [5, 8] });
import { mockHA } from './mock-route.mjs';
const AUTH = JSON.stringify({ hassUrl: 'http://ha.test:8123', token: 'x' });
const OUT = process.env.OUT_DIR || '.';
const browser = await chromium.launch();
const open = async (opts, extra = {}, view = 'salon') => {
  const ctx = await browser.newContext({ ...opts, locale: 'en-US' });
  const page = await ctx.newPage();
  await mockHA(page, null, [], { controlhome2: { ...CARD, schema: 3, ...extra } }, { services: { controlhome: { off_timer: {} } } });
  await page.addInitScript(([a, v]) => { localStorage.setItem('ch2_llt', a); localStorage.setItem('ch2_view', v); }, [AUTH, view]);
  await page.goto(process.env.NEW_URL);
  await page.waitForSelector('#rooms .tile'); await page.waitForTimeout(1800);
  return page;
};
const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
let p = await open(desk);
await p.screenshot({ path: `${OUT}/room.png` });
await p.click('#settings-btn'); await p.waitForTimeout(1200);
await p.screenshot({ path: `${OUT}/settings.png` });
await p.context().close();
p = await open(desk, { navDock: 'side', dockLabels: 'side', dockCount: true, dockPos: 'mid' });
await p.screenshot({ path: `${OUT}/dock.png` });
await p.click('#edit-btn'); await p.waitForTimeout(1200);
await p.screenshot({ path: `${OUT}/edit.png` });
await p.context().close();
p = await open(devices['iPhone 13']);
await p.screenshot({ path: `${OUT}/phone.png` });
await p.context().close();
await browser.close();
console.log('gotowe');
