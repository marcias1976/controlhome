// Zrzuty panelu ☰ do obejrzenia (nie test): OUT_DIR/panel-*.png
import { chromium, devices } from 'playwright';
import { SETTINGS } from '../../mock/fixture.mjs';
import { mockHA } from './mock-route.mjs';
const AUTH = JSON.stringify({ hassUrl: 'http://ha.test:8123', token: 'x' });
const OUT = process.env.OUT_DIR || '.';
const browser = await chromium.launch();
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['phone', devices['iPhone 13']]]) {
  const ctx = await browser.newContext({ ...opts, locale: 'pl-PL' });
  const page = await ctx.newPage();
  await mockHA(page, SETTINGS.card, []);
  await page.addInitScript(a => { localStorage.setItem('ch2_llt', a); localStorage.setItem('ch2_view', 'salon'); }, AUTH);
  await page.goto(process.env.NEW_URL); await page.waitForSelector('#rooms .group:not([hidden]) .tile'); await page.waitForTimeout(1500);
  await page.click('#settings-btn'); await page.waitForTimeout(1200);
  for (const tab of ['theme', 'accent', 'bg', 'rooms']) {
    await page.click(`#settings [data-tab="${tab}"]`); await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/panel-${name}-${tab}.png` });
  }
  await page.click('#settings .ch-room[data-room="kuchnia"] [data-act="hide"]'); await page.waitForTimeout(900);
  await page.click('#settings .ch-room[data-room="salon"] [data-act="icon"]'); await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/panel-${name}-icon-picker.png` });
  await ctx.close();
}
await browser.close();
