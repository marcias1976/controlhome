// Zrzuty ekranu do README (udawany Home Assistant z mock/fixture.mjs):
//   NEW_URL=http://127.0.0.1:8092/ tests/e2e/run.sh readme-shots /tmp/shots
import { chromium, devices } from 'playwright';
import { SETTINGS } from '../../mock/fixture.mjs';
import { mockHA } from './mock-route.mjs';
const AUTH = JSON.stringify({ hassUrl: 'http://ha.test:8123', token: 'x' });
const OUT = process.env.OUT_DIR || '.';
const browser = await chromium.launch();
const open = async (opts, extra = {}, view = 'salon') => {
  const ctx = await browser.newContext({ ...opts, locale: 'en-US' });
  const page = await ctx.newPage();
  await mockHA(page, null, [], { controlhome2: { ...SETTINGS.card, schema: 3, ...extra } }, { services: { controlhome: { off_timer: {} } } });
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
