// ControlHome 2 — działanie na udawanym domu: przełączanie, pasek pokoi, zwijany nagłówek,
// logowanie, język angielski. Sprawdza też, że aplikacja niczego nie zapisuje w HA.
//   NEW_URL=http://127.0.0.1:4174/ node tests/e2e/interact.mjs
import { chromium, devices } from 'playwright';
import { SETTINGS } from '../../mock/fixture.mjs';
import { mockHA } from './mock-route.mjs';

const URL = process.env.NEW_URL || 'http://127.0.0.1:4174/';
const AUTH = JSON.stringify({ hassUrl: 'http://ha.test:8123', token: 'x' });
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAfbLI3wAAAABJRU5ErkJggg==', 'base64');
const checks = [];
const say = (name, pass, detail = '') => checks.push({ name, pass, detail });

// Panel edycji: wybór pokoju i zakładki; wiersz elementu na liście „W pokoju”.
const prow = id => `#edit-panel .ch-row[data-id="${id}"]`;
async function panelTab(page, room, tab) {
  await page.click(`#edit-panel .ch-panel-rooms [data-room="${room}"]`);
  await page.click(`#edit-panel [data-tab="${tab}"]`);
  await page.waitForTimeout(250);
}
async function open(browser, { settings = SETTINGS.card, locale = 'pl-PL', device, auth = true, userData = {}, services } = {}) {
  const ctx = await browser.newContext({ ...(device || { viewport: { width: 1280, height: 900 } }), locale });
  const page = await ctx.newPage();
  const problems = [], calls = [];
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await mockHA(page, settings, calls, userData, { services });
  // obrazy kamer i okładki „z HA” — jeden piksel, żeby test nie zależał od sieci
  await page.route('http://ha.test:8123/**', r => r.fulfill({ contentType: 'image/png', body: PIXEL }));
  if (auth) await page.addInitScript(a => localStorage.setItem('ch2_llt', a), AUTH);
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  return { ctx, page, problems, calls };
}

const browser = await chromium.launch();

// --- komputer, tryb kart
{
  const { ctx, page, problems, calls } = await open(browser);
  await page.waitForSelector('#rooms .tile');
  await page.click('.tile[data-id="light.salon_lampka"] .cc-bulb');
  await page.waitForTimeout(100);
  const c = calls.find(x => x.type === 'call_service');
  say('stuknięcie w grafikę karty przełącza światło', c?.domain === 'light' && c.service === 'toggle' && c.target?.entity_id === 'light.salon_lampka', JSON.stringify(c));
  say('fala po stuknięciu', await page.locator('.tile[data-id="light.salon_lampka"] .tile-ripple').count() === 1);

  calls.length = 0;
  await page.click('.tile[data-id="light.salon_lampka"] .cc-name');
  say('nazwa karty nie przełącza światła', calls.length === 0, JSON.stringify(calls));
  await page.click('#light-details [data-close]');
  await page.waitForTimeout(300);

  await page.click('.group[data-room="salon"] .room-power');
  await page.waitForTimeout(100);
  const rp = calls.at(-1);
  say('⏻ pokoju gasi wszystko, gdy coś świeci', rp?.domain === 'homeassistant' && rp.service === 'turn_off' && rp.target.entity_id.length === 4, JSON.stringify(rp));

  calls.length = 0;
  await page.click('.scene-chip.mh-ha-scene');
  await page.waitForTimeout(100);
  say('chip sceny HA uruchamia scenę', calls[0]?.domain === 'scene' && calls[0].service === 'turn_on' && calls[0].target.entity_id === 'scene.salon_film', JSON.stringify(calls[0]));

  await page.click('#mh-nav [data-view="kuchnia"]');
  await page.waitForTimeout(200);
  const vis = await page.evaluate(() => [...document.querySelectorAll('#rooms .group')].filter(g => !g.hidden).map(g => g.dataset.room));
  say('pasek pokoi pokazuje jeden pokój', vis.join() === 'kuchnia', vis.join());
  say('widok jednego pokoju ma klasę single', await page.evaluate(() => document.querySelector('#rooms').classList.contains('single')));
  await page.reload();
  await page.waitForSelector('#rooms .group:not([hidden]) .tile');
  say('ostatni widok wraca po odświeżeniu', await page.evaluate(() => document.querySelector('#mh-nav .active')?.dataset.view) === 'kuchnia');

  await page.click('#mh-nav [data-view="salon"]');
  await page.waitForTimeout(200);
  say('separator widać w widoku pokoju', await page.locator('.mh-sep[data-id="sep:a1"]').isVisible());
  say('samo oglądanie i sterowanie niczego nie zapisuje w HA', !calls.some(x => x.type === 'set_user_data'));
  say('bez błędów w konsoli (komputer)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- okna światła (komputer, karty)
{
  const { ctx, page, problems, calls } = await open(browser);
  await page.waitForSelector('#rooms .tile');
  const svc = () => calls.filter(x => x.type === 'call_service');
  const writes = () => calls.filter(x => x.type === 'set_user_data');
  const shown = id => page.evaluate(i => document.getElementById(i)?.classList.contains('show') ?? false, id);
  const tile = id => `.tile[data-id="${id}"]`;

  // kolor
  await page.click(`${tile('light.salon_tasma_led')} .cc-color`);
  await page.waitForTimeout(200);
  say('KOLOR otwiera okno koloru', await shown('color-popup'));
  say('okno koloru pokazuje nazwę lampy', (await page.textContent('#color-popup .target')) === 'Taśma LED');
  calls.length = 0;
  await page.click('#color-popup .popup-color[data-i="2"]');
  await page.waitForTimeout(100);
  say('preset ustawia kolor lampy', JSON.stringify(svc()[0]?.data?.rgb_color) === '[30,110,255]' && svc()[0].target.entity_id === 'light.salon_tasma_led', JSON.stringify(svc()[0]));
  calls.length = 0;
  const wheel = await page.locator('#color-popup .color-wheel').boundingBox();
  await page.mouse.click(wheel.x + wheel.width / 2, wheel.y + 6);          // góra koła = czerwień
  await page.waitForTimeout(100);
  const rgb = svc().at(-1)?.data?.rgb_color;
  say('koło kolorów wysyła kolor z klikniętego miejsca', !!rgb && rgb[0] > 240 && rgb[1] < 60 && rgb[2] < 60, JSON.stringify(rgb));
  // przytrzymanie pola zapisuje kolor wybrany przed chwilą na kole
  const sw = await page.locator('#color-popup .popup-color[data-i="5"]').boundingBox();
  await page.mouse.move(sw.x + sw.width / 2, sw.y + sw.height / 2);
  await page.mouse.down(); await page.waitForTimeout(750); await page.mouse.up();
  await page.waitForTimeout(600);
  const kept = writes().at(-1)?.value?.colorPresets?.[5];
  say('przytrzymanie pola zapisuje kolor wybrany w oknie (czerwień z koła)', !!kept && kept.r > 240 && kept.g < 60 && kept.b < 60, JSON.stringify(kept));
  say('potwierdzenie zapisu widać w oknie koloru', (await page.textContent('#color-popup .popup-hint')) === 'Zapisano kolor w tym polu');
  say('pierwszy zapis kopiuje ustawienia v1 (układ zostaje)', writes().at(-1)?.value?.layoutCard?.salon?.q8?.['light.salon_tasma_led']?.join() === '3,1');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  say('Esc zamyka okno koloru', !(await shown('color-popup')));

  // jasność: stuknięcie 100% ↔ 25%, przytrzymanie = suwaki
  calls.length = 0;
  await page.click(`${tile('light.salon_sufit')} .cc-bri`);
  say('stuknięcie jasności: 50% → 100%', svc()[0]?.data?.brightness === 255, JSON.stringify(svc()[0]));
  say('plakietka „100%” na grafice', (await page.textContent(`${tile('light.salon_sufit')} .cc-badge`)).trim() === '100%');
  await page.click(`${tile('light.salon_sufit')} .cc-bri`);
  say('drugie stuknięcie: 25%', svc()[1]?.data?.brightness === 64, JSON.stringify(svc()[1]));
  calls.length = 0;
  const bri = await page.locator(`${tile('light.salon_sufit')} .cc-bri`).boundingBox();
  await page.mouse.move(bri.x + bri.width / 2, bri.y + bri.height / 2);
  await page.mouse.down(); await page.waitForTimeout(450); await page.mouse.up();
  await page.waitForTimeout(200);
  say('przytrzymanie jasności otwiera suwaki i nic nie przełącza', (await shown('bri-popup')) && svc().length === 0, JSON.stringify(svc()));
  say('suwak pokazuje jasność z HA (128 → 50%)', (await page.inputValue('#bri-popup .cc-slider[data-id="brightness"] input')) === '50');
  await page.locator('#bri-popup .cc-slider[data-id="brightness"] input').fill('80');
  await page.locator('#bri-popup .cc-slider[data-id="brightness"] input').dispatchEvent('change');
  say('suwak wysyła jasność w procentach', svc().at(-1)?.data?.brightness_pct === 80, JSON.stringify(svc().at(-1)));
  await page.click('#bri-popup [data-close]');

  // szczegóły
  await page.click(`${tile('light.salon_sufit')} .cc-name`);
  await page.waitForTimeout(200);
  say('nazwa karty otwiera szczegóły', (await shown('light-details')) && (await page.textContent('#light-details h3')) === 'Sufit');
  say('szczegóły pokazują stan', (await page.textContent('#light-details .cc-st')) === 'Włączone');
  calls.length = 0;
  await page.click('#light-details .cc-tgl');
  say('przełącznik w szczegółach steruje światłem', svc()[0]?.service === 'toggle' && svc()[0].target.entity_id === 'light.salon_sufit');
  await page.click('#light-details [data-icon="orb"]');
  await page.waitForTimeout(600);
  say('wybór grafiki zmienia kartę', await page.locator(`${tile('light.salon_sufit')} .cc-bulb.cc-orb`).count() === 1);
  say('grafika zapisana w ustawieniach', writes().at(-1)?.value?.cardIcon?.['light.salon_sufit'] === 'orb');
  await page.click('#light-details [data-close]');

  // własne sceny
  calls.length = 0;
  await page.click('.group[data-room="kuchnia"] .scene-chip.add');
  await page.fill('#prompt-modal input', 'Gotowanie');
  await page.click('#prompt-modal .confirm');
  await page.waitForTimeout(600);
  say('nowa scena pojawia się w pokoju', (await page.locator('.group[data-room="kuchnia"] .scene-chip[data-scene]').allTextContents()).join() === 'Gotowanie');
  const snap = writes().at(-1)?.value?.scenes?.kuchnia?.[0]?.snap;
  say('scena zapamiętuje stan urządzeń pokoju', snap && Object.keys(snap).sort().join() === 'fan.kuchnia_okap,light.kuchnia_blat,switch.kuchnia_czajnik' && snap['light.kuchnia_blat'].state === 'off', JSON.stringify(snap));
  calls.length = 0;
  await page.click('.group[data-room="salon"] .scene-chip[data-scene="scene:s1"]');     // „Wieczór” jest aktywna → przywróć
  await page.waitForTimeout(600);
  say('klik w aktywną scenę ją wyłącza', await page.locator('.group[data-room="salon"] .scene-chip.active').count() === 0);
  await page.click('.group[data-room="salon"] .scene-chip[data-scene="scene:s1"]');
  await page.waitForTimeout(600);
  say('klik w scenę włącza ją i wysyła zapisany stan', await page.locator('.group[data-room="salon"] .scene-chip.active').count() === 1 && svc().some(c => c.service === 'turn_on'), JSON.stringify(svc()));
  say('scena pamięta stan sprzed włączenia', !!writes().at(-1)?.value?.sceneState?.salon?.backup?.['light.salon_sufit']);

  // Wszystko OFF
  calls.length = 0;
  // na komputerze nie ma pływającego przycisku — cały dom gasi ikona zasilania w nagłówku Dashboardu
  say('komputer: pływający wyłącznik jest schowany', await page.evaluate(() => getComputedStyle(document.getElementById('fab-off')).display) === 'none');
  await page.click('#mh-nav .mh-nav-dash');
  await page.click('header .hdr-room .room-power');
  await page.click('#app-modal .confirm');
  await page.waitForTimeout(100);
  say('„Wszystko OFF” gasi świecące po potwierdzeniu', svc()[0]?.service === 'turn_off' && svc()[0].target.entity_id.length === 4, JSON.stringify(svc()[0]));

  say('zapisy tylko pod własnym kluczem controlhome2', calls.concat(writes()).filter(x => x.type === 'set_user_data').every(x => x.key === 'controlhome2'));
  say('bez błędów w konsoli (okna)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- tryb edycji (komputer, karty, widok Salonu)
{
  const { ctx, page, problems, calls } = await open(browser);
  await page.addInitScript(() => localStorage.setItem('ch2_view', 'salon'));
  await page.emulateMedia({ reducedMotion: 'reduce' });     // kołyszące się kafelki nie dają się pewnie kliknąć
  await page.reload();
  await page.waitForSelector('#rooms .group:not([hidden]) .tile');
  const writes = () => calls.filter(x => x.type === 'set_user_data');
  const q8 = () => writes().at(-1)?.value?.layoutCard?.salon?.q8 || {};
  const tile = id => `.tile[data-id="${id}"]`;
  const box = async sel => { const b = await page.locator(sel).boundingBox(); return b && { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const dragBy = async (sel, dx, dy) => {
    const b = await page.locator(sel).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx / 2, b.y + b.height / 2 + dy / 2, { steps: 4 });
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(650);
  };

  await page.click('#edit-btn');
  await page.waitForTimeout(200);
  say('✎ włącza tryb edycji', await page.evaluate(() => document.body.classList.contains('mh-editing')));
  say('pod kafelkami widać siatkę komórek', await page.locator('.group[data-room="salon"] .mh-cells i').count() >= 8 * 12);
  calls.length = 0;
  await page.click(`${tile('light.salon_lampka')} .cc-bulb`, { force: true });
  say('w edycji kafelek nie steruje światłem', calls.length === 0, JSON.stringify(calls));

  // przeciągnięcie: lampka (kolumna 5) o dwie kolumny w prawo → kolumna 7
  const before = await box(tile('light.salon_lampka'));
  await dragBy(`${tile('light.salon_lampka')} .mh-drag`, 200, 0);
  const after = await box(tile('light.salon_lampka'));
  // szerokość kolumny siatki zależy od miejsca obok panelu edycji — mierzymy ją zamiast zakładać 100 px
  const pitch = await page.evaluate(() => { const c = document.querySelectorAll('.group[data-room="salon"] .mh-cells i'); return c[1].getBoundingClientRect().left - c[0].getBoundingClientRect().left; });
  say('przeciągnięty kafelek ląduje w nowej kolumnie', Math.abs(after.x - before.x - 2 * pitch) <= 1 && after.y === before.y, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  say('nowa pozycja zapisana', q8()['light.salon_lampka']?.join() === '7,1', JSON.stringify(q8()));

  // upuszczenie na inny kafelek: taśma (kol. 3) na sufit (kol. 1) → sufit ustępuje
  await dragBy(`${tile('light.salon_tasma_led')} .mh-drag`, -200, 0);
  say('upuszczony na zajęte miejsce zostaje, tamten ustępuje', q8()['light.salon_tasma_led']?.join() === '1,1' && q8()['light.salon_sufit']?.join() !== '1,1', JSON.stringify(q8()));
  const overlap = await page.evaluate(() => {
    const r = [...document.querySelectorAll('.group[data-room="salon"] .grid > .tile')].map(e => e.getBoundingClientRect());
    return r.some((a, i) => r.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
  });
  say('po przesunięciu kafelki na siebie nie nachodzą', !overlap);

  // zmiana rozmiaru: gniazdko 2×2 → 4×2
  const g0 = await box(tile('switch.salon_gniazdko'));
  await dragBy(`${tile('switch.salon_gniazdko')} .mh-resize`, 200, 0);
  const g1 = await box(tile('switch.salon_gniazdko'));
  // w edycji kafelki są lekko pomniejszone, więc porównujemy proporcję: 2 kolumny (188 px) → 4 kolumny (388 px)
  say('rozciągnięcie rogu poszerza kafelek o dwie kolumny', Math.abs(g1.w / g0.w - 388 / 188) < 0.02, `${g0.w} → ${g1.w}`);
  say('rozmiar zapisany i pokazany na plakietce', writes().at(-1)?.value?.layoutCard?.salon?.size?.['switch.salon_gniazdko']?.join() === '4,2'
    && (await panelTab(page, 'salon', 'room'), (await page.textContent(`${prow('switch.salon_gniazdko')} .ch-row-sub`)).includes('4×2')));

  // separator: dodaj, podpisz, usuń
  await panelTab(page, 'salon', 'add');
  await page.click('#edit-panel [data-act="sep"]');
  await page.waitForTimeout(650);
  say('„+ Separator” dodaje linię', await page.locator('.group[data-room="salon"] .mh-sep').count() === 2);
  const newSep = await page.evaluate(() => [...document.querySelectorAll('.group[data-room="salon"] .mh-sep')].map(e => e.dataset.id).find(id => id !== 'sep:a1'));
  await panelTab(page, 'salon', 'room');
  await page.click(`${prow(newSep)} [data-act="sep-name"]`);
  await page.fill('#prompt-modal input', 'Reszta');
  await page.click('#prompt-modal .confirm');
  await page.waitForTimeout(650);
  say('podpis separatora', (await page.textContent(`.mh-sep[data-id="${newSep}"] .mh-sep-label`)) === 'Reszta');
  await page.click(`${prow(newSep)} [data-act="hide"]`);
  await page.waitForTimeout(650);
  say('× usuwa separator', await page.locator('.group[data-room="salon"] .mh-sep').count() === 1);

  // ukrycie i przywrócenie przez „+ Dodaj”
  await page.click(`${prow('light.salon_lampka')} [data-act="hide"]`);
  await page.waitForTimeout(650);
  say('× ukrywa kafelek', await page.locator(tile('light.salon_lampka')).count() === 0 && writes().at(-1)?.value?.vis?.['light.salon_lampka'] === false);
  await panelTab(page, 'salon', 'add');
  await page.fill('#edit-panel .ch-panel-search', 'salon lampka');
  await page.waitForTimeout(300);
  say('wyszukiwarka encji zawęża listę', (await page.locator('#edit-panel [data-pick]').count()) === 1);
  await page.click('#edit-panel [data-pick] .ch-row-btn.add');
  await page.waitForTimeout(650);
  say('„+ Dodaj” przywraca ukrytą encję', await page.locator(tile('light.salon_lampka')).count() === 1);
  await page.fill('#edit-panel .ch-panel-search', 'bez obszaru');
  await page.waitForTimeout(300);
  await page.click('#edit-panel [data-pick] .ch-row-btn.add');
  await page.waitForTimeout(650);
  say('„+ Dodaj” dodaje encję spoza pokoju', await page.locator(`.group[data-room="salon"] ${tile('light.bez_obszaru')}`).count() === 1);
  await panelTab(page, 'salon', 'room');

  // czujniki: plakietka czasowa i usunięcie
  await page.click(`${prow('sensor.salon_wilgotnosc')} [data-act="badge"]`);
  await page.waitForTimeout(650);
  say('🔔 przestawia czujnik na godzinę ostatniego zdarzenia', /^\d\d:\d\d$/.test(await page.textContent('.group[data-room="salon"] .sensor-pill[title="Salon Wilgotność"] .v')));
  await page.click(`${prow('sensor.salon_wilgotnosc')} [data-act="remove"]`);
  await page.waitForTimeout(650);
  say('× usuwa czujnik z nagłówka', await page.locator('.group[data-room="salon"] .sensor-pill[title="Salon Wilgotność"]').count() === 0);

  // dociśnięcie
  await dragBy(`${tile('switch.salon_gniazdko')} .mh-drag`, 0, 220);
  const yLow = (await box(tile('switch.salon_gniazdko'))).y;
  await page.click('#edit-panel [data-act="compact"]');
  await page.waitForTimeout(650);
  say('„Dociśnij” podciąga kafelki do góry', (await box(tile('switch.salon_gniazdko'))).y < yLow);

  // kolejność pokoi: przeciągnij Kuchnię przed Salon
  const from = await page.locator('#mh-nav [data-view="kuchnia"]').boundingBox();
  const to = await page.locator('#mh-nav [data-view="salon"]').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x - 20, from.y + from.height / 2, { steps: 5 });
  await page.mouse.move(to.x + 4, to.y + to.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(800);
  const order = await page.evaluate(() => [...document.querySelectorAll('#mh-nav .mh-nav-scroll [data-view]')].map(b => b.dataset.view).join());
  say('przeciąganie w pasku zmienia kolejność pokoi', order.startsWith('kuchnia,salon'), order);
  say('kolejność pokoi zapisana', writes().at(-1)?.value?.roomOrder?.slice(0, 2).join() === 'kuchnia,salon', JSON.stringify(writes().at(-1)?.value?.roomOrder));

  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  say('Esc kończy edycję', await page.evaluate(() => !document.body.classList.contains('mh-editing')));

  // trwałość: po przeładowaniu układ wraca z własnego klucza
  const saved = await box(tile('light.salon_tasma_led'));
  await page.reload();
  await page.waitForSelector('#rooms .group:not([hidden]) .tile');
  await page.waitForTimeout(500);
  const again = await box(tile('light.salon_tasma_led'));
  say('po odświeżeniu układ zostaje', again.x === saved.x && again.y === saved.y && await page.locator(tile('light.bez_obszaru')).count() === 1, `${JSON.stringify(saved)} → ${JSON.stringify(again)}`);
  say('zapisy tylko pod własnym kluczem controlhome2', writes().length > 0 && writes().every(x => x.key === 'controlhome2'), [...new Set(writes().map(x => x.key))].join());
  say('bez błędów w konsoli (edycja)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- panel ☰: edytor wyglądu (komputer, karty)
{
  const { ctx, page, problems, calls } = await open(browser);
  await page.addInitScript(() => localStorage.setItem('ch2_view', 'salon'));
  await page.reload();
  await page.waitForSelector('#rooms .group:not([hidden]) .tile');
  const writes = key => calls.filter(x => x.type === 'set_user_data' && (!key || x.key === key));
  const last = () => writes('controlhome2').at(-1)?.value;
  const rootVar = name => page.evaluate(n => document.documentElement.style.getPropertyValue(n), name);
  const css = (sel, prop) => page.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [sel, prop]);
  const tab = async name => { await page.click(`#settings [data-tab="${name}"]`); await page.waitForTimeout(350); };
  // Czeka na zapis w HA po akcji (bez karty graficznej przerysowanie ekranu po zmianie motywu trwa),
  // potem aż zapisy ucichną — jedna akcja może zapisać i ustawienia, i tapetę.
  const mark = {};
  const written = async (key = 'controlhome2') => {
    for (let i = 0; i < 100 && writes(key).length <= (mark[key] || 0); i++) await page.waitForTimeout(100);
    for (let n = -1; n !== writes().length;) { n = writes().length; await page.waitForTimeout(400); }
    for (const k of ['controlhome2', 'controlhome2_bg']) mark[k] = writes(k).length;
  };
  const setRange = (sel, v) => page.evaluate(([s, val]) => {
    const i = document.querySelector(s); i.value = val;
    i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }));
  }, [sel, String(v)]);

  say('bez własnego motywu aplikacja nie ustawia zmiennych CSS', await page.evaluate(() => document.documentElement.style.length === 0));
  const radius0 = await css('.tile[data-id="light.salon_sufit"]', 'borderRadius');
  await page.click('#settings-btn');
  await page.waitForTimeout(500);
  say('☰ otwiera panel z zakładką Motyw', await page.evaluate(() => document.getElementById('settings').classList.contains('show') && document.querySelector('#settings [data-tab="theme"]').classList.contains('active')));
  say('lista ma 6 gotowych motywów, zaznaczony ControlHome', await page.locator('#th-ready .bg-preset').count() === 6
    && await page.locator('#th-ready .bg-preset.active').getAttribute('data-theme') === 'controlhome');

  // gotowy motyw
  await page.click('#th-ready [data-theme="ocean"]');
  await written();
  say('motyw „Ocean” zmienia akcent aplikacji', (await rootVar('--accent')) === '#38bdf8' && (await css('#edit-btn', 'color')) !== '');
  say('motyw zmienia tło i kolor okien', (await rootVar('--ch-aurora-1')) === '#0e7490' && (await css('#settings .popup-card', 'backgroundColor')) !== '' && (await rootVar('--card')) === '#111a22');
  say('motyw zapisany w ustawieniach', last()?.theme?.base === 'ocean' && last()?.theme?.accent === '#38bdf8', JSON.stringify(last()?.theme));
  say('motyw nie rusza kolorów pokoi ani układu', last()?.accents?.salon === SETTINGS.card.accents?.salon && JSON.stringify(last()?.layoutCard) === JSON.stringify(SETTINGS.card.layoutCard));

  // własne kolory i kształt
  await page.fill('#settings [data-token="accent"] input[type=text]', '#ff8800');
  await written();
  say('HEX ustawia własny akcent; motyw przestaje być „gotowy”', (await rootVar('--accent')) === '#ff8800' && await page.locator('#th-ready .bg-preset.active').count() === 0);
  await page.fill('#settings [data-token="accent"] input[type=text]', 'zzz');
  say('błędny HEX jest oznaczony i niczego nie zmienia', await page.locator('#settings [data-token="accent"] input.invalid').count() === 1 && (await rootVar('--accent')) === '#ff8800');
  await setRange('#th-radius', 10);
  await written();
  const radius1 = await css('.tile[data-id="light.salon_sufit"]', 'borderRadius');
  say('suwak zaokrąglenia zmienia kafelki', radius0 === '22px' && radius1 === '10px' && last()?.theme?.radius === 10, `${radius0} → ${radius1} ${JSON.stringify(last()?.theme)}`);
  await setRange('#th-textScale', 110);
  await written();
  say('suwak rozmiaru tekstu skaluje interfejs', (await css('html', 'fontSize')) === '17.6px', await css('html', 'fontSize'));
  await page.click('#th-font .ch-select-btn'); await page.click('#th-font [data-font="rounded"]');
  await written();
  say('czcionka „Okrągła” ładuje Nunito z paczki', (await css('body', 'fontFamily')).includes('Nunito') && await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('500 16px Nunito'))));

  // zapisane wyglądy
  await page.click('#th-mine .bg-preset-add');
  await page.fill('#prompt-modal input', 'Pomarańcz');
  await page.click('#prompt-modal .confirm');
  await written();
  say('„Zapisz obecny” dodaje wygląd do listy', (await page.locator('#th-mine .bg-preset .name').allTextContents()).join() === 'Pomarańcz' && last()?.looks?.[0]?.look?.theme?.accent === '#ff8800');
  await page.click('#settings [data-act="reset"]');
  await written();
  say('„Przywróć domyślny” zdejmuje wszystkie zmienne motywu', await page.evaluate(() => document.documentElement.style.length === 0) && last()?.theme === null
    && (await css('.tile[data-id="light.salon_sufit"]', 'borderRadius')) === '22px', await page.evaluate(() => document.documentElement.style.cssText) + ' ' + JSON.stringify(last()?.theme));
  await page.click('#th-mine .bg-preset[title="Pomarańcz"] .thumb');
  await written();
  say('klik w zapisany wygląd go przywraca', (await rootVar('--accent')) === '#ff8800' && (await rootVar('--radius')) === '10px');

  // eksport → import
  await page.click('#settings .mh-ent:has(#th-with-wp)');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#settings [data-act="export"]')]);
  const file = await download.path();
  const exported = JSON.parse((await import('node:fs')).readFileSync(file, 'utf8'));
  say('eksport daje plik wyglądu z motywem, paletą i tapetą', download.suggestedFilename() === 'controlhome-wyglad.json' && exported.format === 'controlhome-look'
    && exported.theme.accent === '#ff8800' && exported.palette.length === 4 && typeof exported.wallpaper === 'string', JSON.stringify(Object.keys(exported)));
  await page.click('#settings [data-act="reset"]');
  await written();
  await page.setInputFiles('#settings .mh-pane input[type=file]', { name: 'zly.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"inny"}') });
  await page.waitForTimeout(300);
  say('zły plik jest odrzucany z komunikatem', (await page.textContent('#toast')).includes('nie jest plik') && (await rootVar('--accent')) === '');
  exported.theme.accent = '#00ccaa'; exported.accents = {}; exported.palette = ['#112233', '#445566'];
  exported.accents = { inny_dom: '#ffffff' }; exported.transp = { inny_dom: 20 };
  await page.setInputFiles('#settings .mh-pane input[type=file]', { name: 'wyglad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
  await page.click('#app-modal .confirm');
  await written();
  say('import wczytuje motyw z pliku', (await rootVar('--accent')) === '#00ccaa' && last()?.theme?.accent === '#00ccaa', `${await rootVar('--accent')} | ${JSON.stringify(last()?.theme)} | toast: ${await page.textContent('#toast')} | modal: ${await page.evaluate(() => document.getElementById('app-modal')?.className)}`);
  say('import z innego domu rozdaje pokojom kolory z palety', last()?.accents?.salon === '#112233' && last()?.accents?.sypialnia === '#445566', JSON.stringify(last()?.accents));
  say('import z tapetą zapisuje ją pod własnym kluczem', writes('controlhome2_bg').length === 1);

  // Akcenty
  await tab('accent');
  say('zakładka Akcenty pokazuje pokoje', await page.locator('#settings .accent-row').count() === 4);
  await page.click('#settings .accent-row[data-room="kuchnia"]');
  await page.fill('#acc-hex', '#ABCDEF');
  await written();
  say('HEX zmienia kolor wybranego pokoju na ekranie i w zapisie', last()?.accents?.kuchnia === '#abcdef'
    && await page.evaluate(() => document.querySelector('.group[data-room="kuchnia"]').style.getPropertyValue('--accent')) === '#abcdef');
  await page.locator('#acc-wheel').scrollIntoViewIfNeeded();
  const wheel = await page.locator('#acc-wheel').boundingBox();
  await page.mouse.click(wheel.x + wheel.width / 2, wheel.y + 5);
  await written();
  say('koło kolorów ustawia akcent pokoju', /^#f[0-9a-f]0[0-9a-f]0[0-9a-f]$|^#f[0-9a-f][0-3][0-9a-f][0-3][0-9a-f]$/.test(last()?.accents?.kuchnia || ''), last()?.accents?.kuchnia);
  await page.click('#settings .accent-row[data-room="kuchnia"] .accent-reset');
  await written();
  say('↺ przywraca domyślny kolor pokoju', !('kuchnia' in (last()?.accents || {})));
  await setRange('#tr-all', 40);
  await written();
  say('przezroczystość „Wszystkie” trafia do każdego pokoju', ['salon', 'kuchnia', 'sypialnia'].every(id => last()?.transp?.[id] === 40)
    && await page.evaluate(() => document.querySelector('.group[data-room="salon"]').style.getPropertyValue('--tile-a')) === '60%');
  await page.click('#settings [data-style="classic"]');
  await written();
  say('przełącznik rodzaju kafelków przebudowuje pokoje', await page.locator('#rooms .card-tile').count() === 0 && last()?.tileStyle === 'classic');
  await page.click('#settings [data-style="card"]');
  await written();
  say('wyłącznik poświaty nie jest już w zakładce kolorów pokoi', await page.locator('#settings .mh-pane:not([hidden]) #acc-glow').count() === 0);
  await tab('theme');
  await page.locator('#settings .ch-glow-toggle').scrollIntoViewIfNeeded();
  say('wyłącznik poświaty stoi tuż nad suwakiem jej siły', await page.evaluate(() => {
    const tg = document.querySelector('#settings .ch-glow-toggle').getBoundingClientRect(), sl = document.querySelector('#th-glow').getBoundingClientRect();
    return sl.top > tg.bottom && sl.top - tg.bottom < 110;
  }));
  await page.click('#settings .ch-glow-toggle');
  await written();
  say('wyłącznik poświaty', last()?.glow === false && await page.evaluate(() => !document.body.classList.contains('ch-glow')) && await page.evaluate(() => document.querySelector('#th-glow').disabled), String(last()?.glow));
  await tab('accent');

  // Tapeta
  await tab('bg');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGP8z8DAwMDAxAADNGcAACNBAQ8Zt7hYAAAAAElFTkSuQmCC', 'base64');
  const before = writes('controlhome2_bg').length;
  await page.setInputFiles('#settings .mh-pane input[type=file]', { name: 'tlo.png', mimeType: 'image/png', buffer: png });
  await written('controlhome2_bg');
  const wp = writes('controlhome2_bg').at(-1)?.value;
  say('wybrane zdjęcie staje się tapetą (JPEG pod własnym kluczem)', writes('controlhome2_bg').length === before + 1 && String(wp).startsWith('data:image/jpeg;base64,')
    && await page.evaluate(() => document.getElementById('bg-photo').classList.contains('on')));
  await setRange('#bg-blur', 40);
  await setRange('#bg-dim', 60);
  await written();
  say('suwaki rozmycia i przyciemnienia', last()?.bg?.blur === 40 && last()?.bg?.dim === 0.6
    && await page.evaluate(() => document.getElementById('bg-photo').style.getPropertyValue('--bg-blur')) === '40px', JSON.stringify(last()?.bg));
  await page.click('#settings [data-act="remove"]');
  await page.click('#app-modal .confirm');
  await written('controlhome2_bg');
  say('usunięcie tapety zapisuje pustą własną (nie wraca tapeta v1)', writes('controlhome2_bg').at(-1)?.value === ''
    && await page.evaluate(() => !document.getElementById('bg-photo').classList.contains('on')));

  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  say('Esc zamyka panel', await page.evaluate(() => !document.getElementById('settings').classList.contains('show')));

  await page.reload();
  await page.waitForSelector('#rooms .group:not([hidden]) .tile');
  await page.waitForTimeout(400);
  say('po odświeżeniu motyw zostaje', (await rootVar('--accent')) === '#00ccaa' && (await css('.tile[data-id="light.salon_sufit"]', 'borderRadius')) === '10px');
  say('zapisy tylko pod kluczami controlhome2*', writes().length > 0 && writes().every(x => x.key === 'controlhome2' || x.key === 'controlhome2_bg'), [...new Set(writes().map(x => x.key))].join());
  say('bez błędów w konsoli (wygląd)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- panel ☰: pokoje i konfiguracja (komputer, karty)
{
  const { ctx, page, problems, calls } = await open(browser);
  await page.waitForSelector('#rooms .tile');
  const writes = key => calls.filter(x => x.type === 'set_user_data' && (!key || x.key === key));
  const last = () => writes('controlhome2').at(-1)?.value;
  const mark = {};
  const written = async (key = 'controlhome2') => {
    for (let i = 0; i < 100 && writes(key).length <= (mark[key] || 0); i++) await page.waitForTimeout(100);
    for (let n = -1; n !== writes().length;) { n = writes().length; await page.waitForTimeout(400); }
    for (const k of ['controlhome2', 'controlhome2_bg']) mark[k] = writes(k).length;
  };
  const navIds = () => page.evaluate(() => [...document.querySelectorAll('#mh-nav .mh-nav-scroll [data-view]')].map(b => b.dataset.view).join());
  const rowIds = () => page.evaluate(() => [...document.querySelectorAll('#settings .ch-room')].map(r => r.dataset.room).join());
  const row = id => `#settings .ch-room[data-room="${id}"]`;

  await page.click('#settings-btn');
  await page.waitForTimeout(500);
  await page.click('#settings [data-tab="rooms"]');
  await page.waitForTimeout(400);
  say('zakładka Pokoje: obszary HA i pokój własny', (await rowIds()) === 'salon,sypialnia,kuchnia,c1', await rowIds());
  say('stan: aplikacja pokazuje ustawienia ControlHome 1', (await page.textContent('#cfg-status')).includes('poprzedniej wersji') && await page.locator('#settings [data-act="cfg-v1"]').count() === 0);

  // nowy pokój
  await page.click('#settings [data-act="add"]');
  await page.fill('#prompt-modal input', 'Salon');
  await page.click('#prompt-modal .confirm');
  await page.waitForTimeout(200);
  say('nazwa istniejącego pokoju jest odrzucana', await page.evaluate(() => document.getElementById('prompt-modal').classList.contains('show')));
  await page.fill('#prompt-modal input', 'Balkon');
  await page.click('#prompt-modal .confirm');
  await page.waitForTimeout(400);
  say('po nazwie otwiera się wybór ikony z propozycjami', await page.evaluate(() => document.getElementById('icon-picker').classList.contains('show')) && await page.locator('#icon-picker .icon-cell').count() > 30);
  await page.fill('#icon-picker input', 'balkon');
  await page.waitForTimeout(400);
  say('wyszukiwarka ikon rozumie polskie słowa', await page.locator('#icon-picker .icon-cell[data-name="balcony"]').count() === 1);
  await page.click('#icon-picker .icon-cell[data-name="balcony"]');
  await written();
  const added = last()?.customRooms?.find(r => r.name === 'Balkon');
  say('nowy pokój zapisany z ikoną i od razu otwarty', added?.icon === 'mdi:balcony' && (await navIds()).split(',').includes(added.id)
    && await page.evaluate(id => document.querySelector(`#mh-nav [data-view="${id}"]`).classList.contains('active'), added.id), JSON.stringify(added));
  say('zapis ma bieżący schemat i nie niesie pól v1', last()?.schema === 3 && !('preset' in last()) && !Object.values(last().layoutCard).some(l => 'pos8' in l));
  say('pusty pokój pokazuje zachętę do dodania encji', await page.locator(`.group[data-room="${added.id}"] .mh-empty`).count() === 1);

  // nazwa i ikona obszaru HA
  await page.click(`${row('salon')} [data-act="rename"]`);
  await page.fill('#prompt-modal input', 'Pokój dzienny');
  await page.click('#prompt-modal .confirm');
  await written();
  say('zmiana nazwy obszaru działa w aplikacji (pasek, nagłówek, lista)', last()?.roomNames?.salon === 'Pokój dzienny'
    && (await page.textContent('.group[data-room="salon"] h2')) === 'Pokój dzienny' && (await page.textContent(`${row('salon')} .ch-room-sub`)).includes('„Salon”'));
  say('kafelki w przemianowanym pokoju zachowują krótkie nazwy', (await page.textContent('.tile[data-id="light.salon_sufit"] .cc-name')).trim() === 'Sufit');
  await page.click(`${row('salon')} [data-act="rename"]`);
  await page.fill('#prompt-modal input', '');
  await page.click('#prompt-modal .confirm');
  await written();
  say('pusta nazwa przywraca nazwę z HA', !('salon' in (last()?.roomNames || {})) && (await page.textContent('.group[data-room="salon"] h2')) === 'Salon');
  await page.click(`${row('kuchnia')} [data-act="icon"]`);
  await page.fill('#icon-picker input', 'stove');
  await page.waitForTimeout(400);
  await page.click('#icon-picker .icon-cell[data-name="stove"]');
  await written();
  say('zmiana ikony pokoju', last()?.roomIcons?.kuchnia === 'mdi:stove');
  await page.click(`${row('kuchnia')} [data-act="icon"]`);
  await page.click('#icon-picker [data-act="default"]');
  await written();
  say('„Domyślna” przywraca ikonę z HA', !('kuchnia' in (last()?.roomIcons || {})));

  // ukrywanie
  await page.click(`${row('sypialnia')} [data-act="hide"]`);
  await written();
  say('ukryty pokój znika z paska i ekranu, zostaje na liście', !(await navIds()).includes('sypialnia') && await page.locator('.group[data-room="sypialnia"]').count() === 0
    && await page.locator(`${row('sypialnia')}.off`).count() === 1 && last()?.roomHidden?.sypialnia === true);
  await page.click(`${row('sypialnia')} [data-act="hide"]`);
  await written();
  say('pokój wraca po ponownym kliknięciu', (await navIds()).includes('sypialnia') && !last()?.roomHidden?.sypialnia);

  // usuwanie
  say('obszaru HA nie można usunąć, własny pokój tak', await page.locator(`${row('salon')} [data-act="delete"]`).count() === 0 && await page.locator(`${row(added.id)} [data-act="delete"]`).count() === 1);
  await page.click(`${row(added.id)} [data-act="delete"]`);
  await page.click('#app-modal .confirm');
  await written();
  say('usunięcie własnego pokoju', !(await rowIds()).includes(added.id) && !last()?.customRooms?.some(r => r.id === added.id));

  // kopia konfiguracji
  say('stan: własny zapis; pojawia się powrót do ControlHome 1', (await page.textContent('#cfg-status')).includes('własnego zapisu') && await page.locator('#settings [data-act="cfg-v1"]').count() === 1);
  await page.click(`${row('salon')} [data-act="rename"]`);
  await page.fill('#prompt-modal input', 'Duży pokój');
  await page.click('#prompt-modal .confirm');
  await written();
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#settings [data-act="cfg-export"]')]);
  const backup = (await import('node:fs')).readFileSync(await download.path(), 'utf8');
  const parsed = JSON.parse(backup);
  say('kopia konfiguracji: plik z datą, formatem i schematem', /^controlhome-konfiguracja-\d{4}-\d\d-\d\d\.json$/.test(download.suggestedFilename())
    && parsed.format === 'controlhome-config' && parsed.schema === 3 && parsed.settings.roomNames.salon === 'Duży pokój', download.suggestedFilename());

  await page.click('#settings [data-act="cfg-reset"]');
  await page.click('#app-modal .confirm');
  await written();
  say('„Zacznij od zera”: zostają same obszary HA w domyślnym układzie', (await rowIds()) === 'kuchnia,salon,sypialnia' && JSON.stringify(last()?.layoutCard) === '{}'
    && last()?.tileStyle === 'classic' && await page.locator('#rooms .card-tile').count() === 0, await rowIds());

  await page.setInputFiles('#settings .mh-pane input[type=file]', { name: 'zla.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"controlhome-look","version":1}') });
  await page.waitForTimeout(300);
  say('obcy plik nie jest kopią konfiguracji', (await page.textContent('#toast')).includes('nie jest kopia'));
  await page.setInputFiles('#settings .mh-pane input[type=file]', { name: 'nowa.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'controlhome-config', settings: { schema: 99 } })) });
  await page.waitForTimeout(300);
  say('kopia z nowszej wersji jest odrzucana', (await page.textContent('#toast')).includes('nowszej wersji'));
  await page.setInputFiles('#settings .mh-pane input[type=file]', { name: 'kopia.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await page.click('#app-modal .confirm');
  await written();
  say('wczytanie kopii przywraca pokoje, nazwy i układ', (await rowIds()) === 'salon,sypialnia,kuchnia,c1' && (await page.textContent('.group[data-room="salon"] h2')) === 'Duży pokój'
    && JSON.stringify(last()?.layoutCard?.salon?.q8) === JSON.stringify(SETTINGS.card.layoutCard.salon.q8) && await page.locator('#rooms .card-tile').count() > 0, await rowIds());

  // powrót do ustawień v1
  await page.click('#settings [data-act="cfg-v1"]');
  await page.click('#app-modal .confirm');
  for (let i = 0; i < 50 && writes('controlhome2').at(-1)?.value !== null; i++) await page.waitForTimeout(100);
  await page.waitForTimeout(600);
  say('„Wróć do ControlHome 1” usuwa własny zapis i tapetę v2', writes('controlhome2').at(-1)?.value === null && writes('controlhome2_bg').at(-1)?.value === null);
  say('ekran znów pokazuje ustawienia v1', (await page.textContent('.group[data-room="salon"] h2')) === 'Salon' && (await page.textContent('#cfg-status')).includes('poprzedniej wersji')
    && await page.locator('#settings [data-act="cfg-v1"]').count() === 0);
  await page.reload();
  await page.waitForSelector('#rooms .tile');
  say('po odświeżeniu dalej ustawienia v1', (await page.textContent('.group[data-room="salon"] h2')) === 'Salon' && await page.locator('#rooms .card-tile').count() > 0);
  say('klucz ControlHome 1 nigdy nie jest zapisywany', writes().every(x => x.key === 'controlhome2' || x.key === 'controlhome2_bg'), [...new Set(writes().map(x => x.key))].join());
  say('bez błędów w konsoli (pokoje)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- zapis z nowszej wersji aplikacji: tylko do odczytu
{
  const newer = { ...SETTINGS.card, schema: 99, przyszlePole: { a: 1 } };
  const { ctx, page, problems, calls } = await open(browser, { userData: { controlhome2: newer } });
  await page.addInitScript(() => localStorage.setItem('ch2_view', 'salon'));
  await page.reload();
  await page.waitForSelector('#rooms .group:not([hidden]) .tile');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#edit-btn');
  await page.waitForTimeout(300);
  await panelTab(page, 'salon', 'room');
  await page.click(`${prow('light.salon_lampka')} [data-act="hide"]`);
  await page.waitForTimeout(1500);
  say('zapis z nowszej wersji: aplikacja działa, ale niczego nie nadpisuje', calls.filter(x => x.type === 'set_user_data').length === 0);
  say('…i mówi dlaczego', (await page.textContent('#toast')).includes('nowszej wersji'), await page.textContent('#toast'));
  say('bez błędów w konsoli (nowszy zapis)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- telefon: pasek pokoi na dole ekranu
{
  const { ctx, page, problems } = await open(browser, { device: devices['iPhone 13'], settings: SETTINGS.classic });
  await page.waitForSelector('#rooms .tile');
  const bar = await page.evaluate(() => { const n = document.getElementById('mh-nav'), r = n.getBoundingClientRect(); return { inHeader: !!n.closest('header'), bottom: Math.round(innerHeight - r.bottom), fixed: getComputedStyle(n).position, grab: getComputedStyle(document.getElementById('hdr-grab')).display }; });
  say('telefon: pokoje są w pasku przyklejonym do dołu ekranu, poza nagłówkiem', !bar.inHeader && bar.bottom === 0 && bar.fixed === 'fixed', JSON.stringify(bar));
  say('telefon: nagłówek nie ma już uchwytu zwijania', bar.grab === 'none');
  await page.click('#mh-nav [data-view="salon"]');
  await page.waitForTimeout(500);
  say('telefon: stuknięcie pokoju w pasku przełącza widok i pokazuje jego nazwę', await page.locator('#rooms.single').count() === 1 && await page.locator('#mh-nav .mh-nav-btn.active span').isVisible() && (await page.textContent('#mh-nav .mh-nav-btn.active span')) === 'Salon');
  const clear = await page.evaluate(() => { const n = document.getElementById('mh-nav').getBoundingClientRect(), f = document.getElementById('fab-off').getBoundingClientRect(); return f.bottom <= n.top; });
  say('telefon: pływający wyłącznik stoi nad paskiem', clear);
  await page.click('#mh-nav .mh-nav-dash');
  await page.waitForTimeout(500);
  await page.click('.tile[data-id="switch.kuchnia_czajnik"]');
  say('kafelek poziomy reaguje na stuknięcie', await page.locator('.tile[data-id="switch.kuchnia_czajnik"] .tile-ripple').count() === 1);
  say('bez błędów w konsoli (telefon)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- nowy użytkownik bez ustawień, po angielsku
{
  const { ctx, page, problems } = await open(browser, { settings: null, locale: 'en-US' });
  await page.waitForSelector('#rooms .tile');
  await page.waitForTimeout(600);
  say('kreator po angielsku', (await page.textContent('#wiz-title')) === 'Welcome to Controlhome');
  await page.click('#wizard [data-act="back"]');       // Skip
  await page.waitForTimeout(400);
  const text = await page.evaluate(() => document.querySelector('ch-app').innerText);
  say('interfejs po angielsku', /3 of 4/.test(text) && /Motion/.test(text) && /Off/.test(text) && !/Wyłączone|Ruch/.test(text), text.slice(0, 160).replace(/\s+/g, ' '));
  say('brak „undefined” i surowych kluczy w tekście', !/undefined|\b(app|room|tile|state|pill)\.[a-z]/i.test(text));
  say('nowy użytkownik dostaje pokoje z obszarów', await page.locator('#rooms .group').count() === 3);
  say('bez błędów w konsoli (EN)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- kreator pierwszego uruchomienia (nowy użytkownik, po polsku)
{
  const { ctx, page, problems, calls } = await open(browser, { settings: null });
  await page.waitForSelector('#rooms .tile');
  await page.waitForTimeout(600);
  const writes = () => calls.filter(x => x.type === 'set_user_data');
  const shown = () => page.evaluate(() => document.getElementById('wizard')?.classList.contains('show') ?? false);
  const title = () => page.textContent('#wiz-title');
  const next = async () => { await page.click('#wizard [data-act="next"]'); await page.waitForTimeout(250); };
  say('nowy użytkownik widzi kreator', await shown() && (await title()) === 'Witaj w Controlhome');
  say('kreator mówi, co znalazł w HA', /pokoje — 3/.test(await page.textContent('#wizard .ch-wiz-note')), await page.textContent('#wizard .ch-wiz-note'));
  await page.keyboard.press('Escape');
  say('Esc nie zamyka kreatora przez przypadek', await shown());
  await next();
  say('krok 2: lista pokoi z HA, wszystkie włączone', (await title()) === 'Które pokoje pokazać?' && await page.locator('#wizard input[data-room]:checked').count() === 3);
  await page.click('#wizard .mh-ent:has(input[data-room="sypialnia"])');
  await page.waitForTimeout(300);
  say('wyłączony pokój od razu znika z ekranu w tle', await page.locator('.group[data-room="sypialnia"]').count() === 0);
  await next();
  await page.click('#wizard [data-style="card"]');
  await page.click('#wizard [data-theme="forest"]');
  await page.waitForTimeout(400);
  say('krok 3: rodzaj kafelków i motyw z podglądem na żywo', await page.locator('#rooms .card-tile').count() > 0
    && await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent')) === '#4ade80');
  say('kreator niczego nie zapisuje przed końcem', writes().length === 0);
  await page.click('#wizard [data-act="back"]');
  await page.waitForTimeout(250);
  say('„Wstecz” pamięta wybory', await page.locator('#wizard input[data-room]:checked').count() === 2);
  await next(); await next();
  say('krok 4: wskazówki', (await title()) === 'Gotowe' && await page.locator('#wizard .ch-wiz-tips li').count() === 4);
  await next();
  for (let i = 0; i < 50 && !writes().length; i++) await page.waitForTimeout(100);
  const saved = writes().at(-1);
  say('„Zaczynamy” zapisuje wybory pod własnym kluczem', saved?.key === 'controlhome2' && saved.value.schema === 3 && saved.value.roomHidden.sypialnia === true
    && saved.value.tileStyle === 'card' && saved.value.theme.base === 'forest', JSON.stringify(saved?.value?.roomHidden));
  say('kreator się zamyka', !(await shown()));
  await page.reload();
  await page.waitForSelector('#rooms .tile');
  await page.waitForTimeout(600);
  say('po odświeżeniu kreator już się nie pojawia, wybory zostają', !(await shown()) && await page.locator('.group[data-room="sypialnia"]').count() === 0 && await page.locator('#rooms .card-tile').count() > 0);
  await page.click('#settings-btn');
  await page.waitForTimeout(400);
  await page.click('#settings [data-tab="rooms"]');
  await page.waitForTimeout(300);
  await page.click('#settings [data-act="cfg-wizard"]');
  await page.waitForTimeout(400);
  say('kreator można uruchomić ponownie z ☰ → Pokoje', await shown() && !(await page.evaluate(() => document.getElementById('settings').classList.contains('show'))));
  say('bez błędów w konsoli (kreator)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- kreator: „Pomiń” oraz użytkownik z ustawieniami v1
{
  const { ctx, page, calls } = await open(browser, { settings: null });
  await page.waitForSelector('#rooms .tile');
  await page.waitForTimeout(600);
  await page.click('#wizard [data-act="back"]');
  for (let i = 0; i < 50 && !calls.some(x => x.type === 'set_user_data'); i++) await page.waitForTimeout(100);
  say('„Pomiń” zamyka kreator i zapamiętuje, że już był', calls.some(x => x.type === 'set_user_data' && x.key === 'controlhome2')
    && await page.evaluate(() => !document.getElementById('wizard').classList.contains('show')));
  await ctx.close();
  const b = await open(browser);
  await b.page.waitForSelector('#rooms .tile');
  await b.page.waitForTimeout(600);
  say('użytkownik z ustawieniami ControlHome 1 nie widzi kreatora', await b.page.evaluate(() => !document.getElementById('wizard')?.classList.contains('show')));
  await b.ctx.close();
}

// --- aplikacja podana przez Home Assistanta: logowanie sesją HA
{
  const { ctx, page, problems } = await open(browser, { auth: false });
  await page.addInitScript(() => localStorage.setItem('hassTokens', JSON.stringify({
    access_token: 'ha-frontend-token', refresh_token: 'r', token_type: 'Bearer', expires_in: 1800, expires: Date.now() + 1800_000,
    hassUrl: location.origin, clientId: location.origin + '/',
  })));
  await page.reload();
  await page.waitForSelector('#rooms .tile');
  say('ten sam adres co HA: aplikacja wchodzi sesją HA, bez ekranu logowania', await page.locator('#login').count() === 0);
  say('…i nie pokazuje „Wyloguj” (wylogowanie robi się w HA)', await page.locator('.ch-logout').count() === 0);
  say('sesja HA nie jest przez aplikację zmieniana', await page.evaluate(() => JSON.parse(localStorage.getItem('hassTokens')).access_token) === 'ha-frontend-token');
  say('bez błędów w konsoli (sesja HA)', problems.length === 0, problems.join(' | '));
  await ctx.close();
  // panel w ramce HA bez „Nie wylogowuj mnie”: tokenów nie ma w localStorage, są tylko w oknie nadrzędnym
  {
    const f = await open(browser, { settings: SETTINGS.classic, auth: false });
    await f.page.route('**/ramka-ha.html', r => r.fulfill({ contentType: 'text/html', body: `<!doctype html><home-assistant></home-assistant>
      <script>document.querySelector('home-assistant').hass = { auth: { data: { access_token: 'z-ramki', refresh_token: 'r', expires: Date.now() + 1e6, hassUrl: 'http://homeassistant.local:8123', clientId: location.origin + '/' } } };</script>
      <iframe id="app" src="./" style="width:1280px;height:800px;border:0"></iframe>` }));
    await f.page.goto(URL + 'ramka-ha.html');
    const app = f.page.frameLocator('#app');
    await app.locator('#rooms .tile').first().waitFor({ timeout: 15000 }).catch(() => {});
    say('w ramce HA aplikacja bierze logowanie z okna HA (bez tokenów w localStorage)', await app.locator('#rooms .tile').count() > 0 && await app.locator('#login').count() === 0);
    await f.ctx.close();
  }
  // sesja HA z innego adresu nie jest używana
  const o = await open(browser, { auth: false });
  await o.page.addInitScript(() => localStorage.setItem('hassTokens', JSON.stringify({ access_token: 'x', refresh_token: 'r', expires: Date.now() + 1e6, hassUrl: 'http://inny-dom.example:8123', clientId: 'c' })));
  await o.page.reload();
  await o.page.waitForSelector('#login');
  say('zapis logowania HA z innego adresu jest ignorowany', await o.page.locator('#rooms .tile').count() === 0);
  await o.ctx.close();
}

// ===================== ETAP 6 =====================
const FRESH = { controlhome2: { schema: 3 } };          // własny zapis v2: bez kreatora, nowe typy pokazują się same
const svcCalls = calls => calls.filter(x => x.type === 'call_service');
const lastSaved = calls => calls.filter(x => x.type === 'set_user_data' && x.key === 'controlhome2').at(-1)?.value;
const waitSave = async (page, calls, n) => { for (let i = 0; i < 60 && calls.filter(x => x.type === 'set_user_data').length <= n; i++) await page.waitForTimeout(50); };
const shown = (page, id) => page.evaluate(i => document.getElementById(i)?.classList.contains('show') ?? false, id);
const closePop = async (page, id) => { await page.click(`#${id} [data-close]`); await page.waitForTimeout(300); };

// --- użytkownik ControlHome 1: ekran bez zmian
{
  const { ctx, page, calls } = await open(browser, { services: { tts: { speak: {} }, controlhome: { off_timer: {} } } });
  await page.waitForSelector('#rooms .tile');
  await page.waitForTimeout(500);
  say('ustawienia v1: żaden nowy widżet nie pojawia się sam', await page.locator('#rooms .ch-rich').count() === 0);
  say('ustawienia v1: termostat dodany ręcznie zostaje kapsułką', await page.locator('.group[data-room="salon"] .group-sensors .sensor-pill[title="Salon Termostat"]').count() === 1);
  say('samo otwarcie niczego nie zapisuje (także sprzątanie timerów)', calls.filter(x => x.type === 'set_user_data').length === 0);
  await ctx.close();
}

// --- nowe widżety: termostat, roleta, odtwarzacz, kamera
{
  const { ctx, page, problems, calls } = await open(browser, { settings: null, userData: FRESH });
  const hosts = new Set();
  page.on('request', r => hosts.add(new globalThis.URL(r.url()).host));
  await page.waitForSelector('#rooms .ch-rich');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const W = id => `.tile[data-id="${id}"]`;
  say('salon ma termostat, roletę i odtwarzacz; sypialnia kamerę', await page.locator(`${W('climate.salon')}.ch-climate`).count() === 1 && await page.locator(`${W('cover.salon_roleta')}.ch-cover`).count() === 1
    && await page.locator(`${W('media_player.salon_tv')}.ch-media`).count() === 1 && await page.locator(`.group[data-room="sypialnia"] ${W('camera.sypialnia_kamera')}.ch-camera`).count() === 1);

  // termostat
  const clim = page.locator(W('climate.salon'));
  say('termostat: temperatura, cel i stan', (await clim.locator('.ch-r-big').textContent()) === '21,5°' && (await clim.locator('.ch-r-val').textContent()) === '22°' && /Grzanie/.test(await clim.locator('.cc-room').textContent())
    && await clim.evaluate(e => e.classList.contains('tone-heat')), await clim.innerText());
  // dwa stuknięcia tuż po sobie (klik Playwrighta czeka na ustabilizowanie ekranu — za wolno na test zbierania)
  await clim.locator('.ch-r-btn').nth(1).evaluate(b => { b.click(); b.click(); });
  await page.waitForTimeout(50);
  say('termostat: cel zmienia się od razu pod palcem', (await clim.locator('.ch-r-val').textContent()) === '23°');
  say('…a do HA nic jeszcze nie poszło', svcCalls(calls).length === 0);
  await page.waitForTimeout(1000);
  const ct = svcCalls(calls);
  say('dwa stuknięcia = jedno polecenie z końcową temperaturą', ct.length === 1 && ct[0].domain === 'climate' && ct[0].service === 'set_temperature' && ct[0].data.temperature === 23 && ct[0].target.entity_id === 'climate.salon', JSON.stringify(ct));
  calls.length = 0;
  await clim.locator('.ch-r-head').click();
  await page.waitForTimeout(400);
  say('okno termostatu: tryby i programy z HA, bieżące zaznaczone', await shown(page, 'climate-popup') && await page.locator('#climate-popup [data-mode]').count() === 3
    && (await page.locator('#climate-popup [data-mode].sel').textContent()) === 'Grzanie' && (await page.locator('#climate-popup [data-preset].sel').textContent()) === 'Komfort');
  await page.click('#climate-popup [data-mode="auto"]');
  await page.click('#climate-popup [data-preset="eco"]');
  await page.waitForTimeout(100);
  say('okno termostatu: zmiana trybu i programu', svcCalls(calls).map(c => c.service + ':' + JSON.stringify(c.data)).join() === 'set_hvac_mode:{"hvac_mode":"auto"},set_preset_mode:{"preset_mode":"eco"}', JSON.stringify(svcCalls(calls)));
  await closePop(page, 'climate-popup');

  // roleta
  calls.length = 0;
  const cov = page.locator(W('cover.salon_roleta'));
  say('roleta: pozycja w podpisie i na suwaku', /Otwarte 60%/.test(await cov.locator('.cc-room').textContent()) && await cov.locator('.ch-range').inputValue() === '60');
  await cov.locator('.ch-r-btn').nth(2).click();
  await cov.locator('.ch-r-btn').nth(1).click();
  await cov.locator('.ch-r-btn').nth(0).click();
  await cov.locator('.ch-range').evaluate(r => { r.value = '25'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(100);
  say('roleta: zamknij, stop, otwórz, pozycja', svcCalls(calls).map(c => c.service).join() === 'close_cover,stop_cover,open_cover,set_cover_position' && svcCalls(calls)[3].data.position === 25
    && svcCalls(calls).every(c => c.domain === 'cover' && c.target.entity_id === 'cover.salon_roleta'), JSON.stringify(svcCalls(calls)));

  // odtwarzacz
  calls.length = 0;
  const med = page.locator(W('media_player.salon_tv'));
  say('odtwarzacz: tytuł, wykonawca i stan', (await med.locator('.ch-media-title').textContent()) === 'Wiadomości' && /TVP · Odtwarza/.test(await med.locator('.cc-room').textContent()), await med.innerText());
  await med.locator('.ch-r-btn.main').click();
  await med.locator('.ch-r-btn[title="Głośniej"]').click();
  await med.locator('.ch-r-btn[title="Następny"]').click();
  await page.waitForTimeout(100);
  say('odtwarzacz: pauza, głośniej, następny', svcCalls(calls).map(c => c.service).join() === 'media_play_pause,volume_up,media_next_track', JSON.stringify(svcCalls(calls)));
  say('przyciski widżetu nie otwierają okna', !(await shown(page, 'media-popup')));
  calls.length = 0;
  await med.locator('.ch-r-head').click();
  await page.waitForTimeout(400);
  say('okno odtwarzacza: głośność i źródła', await shown(page, 'media-popup') && await page.locator('#media-popup input[type=range]').inputValue() === '30' && (await page.locator('#media-popup [data-source].sel').textContent()) === 'HDMI 1');
  await page.click('#media-popup [data-source="Netflix"]');
  await page.click('#media-popup [data-mute]');
  await page.locator('#media-popup input[type=range]').evaluate(r => { r.value = '45'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.click('#media-popup .cc-tgl');
  await page.waitForTimeout(100);
  const mc = svcCalls(calls);
  say('okno odtwarzacza: źródło, wyciszenie, głośność, wyłączenie', mc.map(c => c.service).join() === 'select_source,volume_mute,volume_set,turn_off' && mc[0].data.source === 'Netflix' && mc[1].data.is_volume_muted === true && mc[2].data.volume_level === 0.45, JSON.stringify(mc));
  await closePop(page, 'media-popup');

  // kamera
  const cam = page.locator(W('camera.sypialnia_kamera'));
  const still = await cam.locator('img').getAttribute('src');
  say('kamera: podgląd z HA, odświeżany', /^http:\/\/ha\.test:8123\/api\/camera_proxy\/camera\.sypialnia_kamera\?token=abc&t=\d+$/.test(still), still);
  await cam.click();
  await page.waitForTimeout(400);
  const live = await page.locator('#camera-popup img').getAttribute('src');
  say('kamera: stuknięcie otwiera obraz na żywo', await shown(page, 'camera-popup') && live === 'http://ha.test:8123/api/camera_proxy_stream/camera.sypialnia_kamera?token=abc', live);
  await closePop(page, 'camera-popup');
  say('zamknięcie okna kończy strumień', (await page.locator('#camera-popup img').getAttribute('src')) === null);

  // zwykły kafelek ↔ widżet, wyłącznik „pokazuj same”
  await page.click('#edit-btn');
  await page.waitForTimeout(300);
  say('termostat nie ma przełącznika postaci, roleta ma', (await panelTab(page, 'salon', 'room'), await page.locator(`${prow('climate.salon')} [data-act="kind"]`).count() === 0 && await page.locator(`${prow('cover.salon_roleta')} [data-act="kind"]`).count() === 1));
  let n = calls.filter(x => x.type === 'set_user_data').length;
  await page.click(`${prow('cover.salon_roleta')} [data-act="kind"]`);
  await waitSave(page, calls, n);
  say('roleta z obszaru przełączona na „po staremu” znika z siatki i jest to zapisane', await page.locator(W('cover.salon_roleta')).count() === 0 && lastSaved(calls)?.plain['cover.salon_roleta'] === true);
  await page.click('#edit-btn');
  await page.click('#settings-btn');
  await page.waitForTimeout(400);
  await page.click('#settings [data-tab="rooms"]');
  await page.waitForTimeout(300);
  n = calls.filter(x => x.type === 'set_user_data').length;
  await page.locator('#settings .ch-auto-rich').scrollIntoViewIfNeeded();
  await page.click('#settings .ch-auto-rich');
  await waitSave(page, calls, n);
  say('wyłącznik „nowe typy pokazuj same” chowa widżety', await page.locator('#rooms .ch-rich').count() === 0 && lastSaved(calls)?.autoRich === false);
  say('aplikacja rozmawia tylko z własnym serwerem i z HA', [...hosts].every(h => h === new globalThis.URL(URL).host || h === 'ha.test:8123'), [...hosts].join());
  say('bez błędów w konsoli (nowe widżety)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- pogoda z encji HA
{
  const { ctx, page, problems } = await open(browser, { settings: null, userData: FRESH });
  const hosts = new Set();
  page.on('request', r => hosts.add(new globalThis.URL(r.url()).host));
  await page.waitForSelector('#rooms .tile');
  say('przycisk pogody jest czynny, gdy HA ma encję pogody', await page.locator('#view-toggle:not([disabled])').count() === 1);
  await page.click('#view-toggle');
  await page.waitForSelector('#weather .wx-day');
  const txt = await page.locator('#weather').innerText();
  say('pogoda: bieżące warunki z encji', /4°/.test(txt) && /Częściowe zachmurzenie · odczuwalna 1°/.test(txt) && /81%/.test(txt) && /14 km\/h Zach/.test(txt) && /1012 hPa/.test(txt), txt.slice(0, 200).replace(/\s+/g, ' '));
  say('pogoda: 24 godziny i 7 dni z prognozy HA', await page.locator('#weather .wx-hour').count() === 24 && await page.locator('#weather .wx-day').count() === 7
    && (await page.locator('#weather .wx-hour .h').first().textContent()) === 'Teraz' && (await page.locator('#weather .wx-day .d').first().textContent()) === 'Dziś');
  say('pogoda: wschód i zachód słońca', /Wschód/.test(txt) && /Zachód/.test(txt));
  say('widok pogody: bez pokoi i bez przycisku „wyłącz wszystko” na wierzchu', await page.locator('#rooms').count() === 0 && await page.evaluate(() => document.body.dataset.view) === 'weather'
    && await page.evaluate(() => getComputedStyle(document.getElementById('fab-off')).display) === 'none');
  await page.reload();
  await page.waitForSelector('#weather .wx-day');
  say('pogoda zostaje po odświeżeniu', true);
  await page.click('#view-toggle');
  await page.waitForSelector('#rooms .tile');
  say('drugi klik wraca do pokoi', await page.evaluate(() => document.body.dataset.view) === 'home');
  say('pogoda nie pyta żadnego serwisu poza HA', [...hosts].every(h => h === new globalThis.URL(URL).host || h === 'ha.test:8123'), [...hosts].join());
  say('bez błędów w konsoli (pogoda)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- timery „wyłącz za” (zaplecze: integracja ControlHome)
{
  const { ctx, page, problems, calls } = await open(browser, { settings: { ...SETTINGS.card }, services: { controlhome: { off_timer: {}, cancel_off_timer: {} } } });
  await page.waitForSelector('#rooms .tile');
  await page.waitForSelector('.group[data-room="salon"] .room-timer');
  await page.click('.tile[data-id="light.salon_sufit"] .cc-name');
  await page.waitForTimeout(400);
  say('szczegóły światła mają sekcję „Wyłącz za”', await page.locator('#light-details .cc-timer [data-min]').count() === 4);
  await page.click('#light-details .cc-timer [data-min="15"]');
  await page.waitForTimeout(300);
  const st = svcCalls(calls).at(-1);
  say('15 min → usługa integracji z kluczem i encją', st?.domain === 'controlhome' && st.service === 'off_timer' && st.data.key === 'light.salon_sufit' && st.data.minutes === 15 && st.data.entity_id.join() === 'light.salon_sufit', JSON.stringify(st));
  say('okno pokazuje odliczanie i „Anuluj”', /Wyłączy się za 1[45]:\d\d/.test(await page.locator('#light-details .cc-timer-left').textContent()) && await page.locator('#light-details [data-cancel]').isVisible());
  await waitSave(page, calls, 0);
  const end = lastSaved(calls)?.offTimers['light.salon_sufit'];
  say('koniec odliczania zapisany w konfiguracji (widać go na innych urządzeniach)', Math.abs(end - Date.now() - 15 * 60000) < 5000, String(end));
  await closePop(page, 'light-details');
  const t1 = await page.locator('.tile[data-id="light.salon_sufit"] .cc-tmr b').textContent();
  await page.waitForTimeout(1300);
  const t2 = await page.locator('.tile[data-id="light.salon_sufit"] .cc-tmr b').textContent();
  say('licznik na karcie tyka', /^1[45]:\d\d$/.test(t1) && t1 !== t2, `${t1} → ${t2}`);
  await page.click('.group[data-room="salon"] .room-timer');
  await page.waitForTimeout(400);
  await page.fill('#room-timer .cc-tin', '45');
  await page.click('#room-timer [data-go]');
  await page.waitForTimeout(300);
  const rt = svcCalls(calls).at(-1);
  say('timer pokoju: własny czas, wszystkie światła i przełączniki pokoju', rt?.service === 'off_timer' && rt.data.key === 'room:salon' && rt.data.minutes === 45 && rt.data.entity_id.length === 4, JSON.stringify(rt));
  await closePop(page, 'room-timer');
  say('ikona timera pokoju pokazuje czas', /^4[45]:\d\d$/.test(await page.locator('.group[data-room="salon"] .room-timer b').textContent()));
  await page.click('.group[data-room="salon"] .room-timer');
  await page.waitForTimeout(400);
  await page.click('#room-timer [data-cancel]');
  await page.waitForTimeout(300);
  const cc = svcCalls(calls).at(-1);
  say('„Anuluj” zatrzymuje odliczanie w HA', cc?.service === 'cancel_off_timer' && cc.data.key === 'room:salon' && (await page.locator('.group[data-room="salon"] .room-timer b').textContent()) === '', JSON.stringify(cc));
  await closePop(page, 'room-timer');
  say('bez błędów w konsoli (timery)', problems.length === 0, problems.join(' | '));
  await ctx.close();
  // HA bez integracji i bez skryptu: timerów nie ma, okno mówi dlaczego
  const b = await open(browser);
  await b.page.waitForSelector('#rooms .tile');
  await b.page.waitForTimeout(500);
  await b.page.click('.tile[data-id="light.salon_sufit"] .cc-name');
  await b.page.waitForTimeout(400);
  say('bez zaplecza w HA: brak ikony timera, a okno mówi, czego brakuje', await b.page.locator('.room-timer').count() === 0 && await b.page.locator('#light-details [data-min]').count() === 0
    && /integracj/.test(await b.page.locator('#light-details .cc-body').innerText()));
  await b.ctx.close();
}

// --- wiadomość głosowa
{
  const { ctx, page, problems, calls } = await open(browser, { settings: null, userData: FRESH, services: { tts: { speak: {}, clear_cache: {} } } });
  await page.waitForSelector('.group[data-room="salon"] .tts-btn');
  say('głośnik w nagłówku tylko w pokoju z odtwarzaczem', await page.locator('.tts-btn').count() === 1);
  await page.click('.group[data-room="salon"] .tts-btn');
  await page.waitForTimeout(300);
  await page.click('#tts-send');
  say('pusta wiadomość nie jest wysyłana', svcCalls(calls).length === 0 && await shown(page, 'tts-popup'));
  await page.fill('#tts-text', 'Obiad gotowy');
  await page.locator('#tts-volume').evaluate(r => { r.value = '35'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('#tts-send');
  await page.waitForTimeout(400);
  const tc = svcCalls(calls);
  say('najpierw głośność, potem mowa na wybrany głośnik', tc.length === 2 && tc[0].service === 'volume_set' && tc[0].data.volume_level === 0.35 && tc[0].target.entity_id === 'media_player.salon_tv'
    && tc[1].domain === 'tts' && tc[1].service === 'speak' && tc[1].data.message === 'Obiad gotowy' && tc[1].data.media_player_entity_id === 'media_player.salon_tv' && tc[1].target.entity_id === 'tts.piper', JSON.stringify(tc));
  say('wybór głośnika i głośności zapamiętany', lastSaved(calls)?.tts.target.salon === 'media_player.salon_tv' && lastSaved(calls)?.tts.volume.salon === 35);
  say('bez błędów w konsoli (mowa)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- pilot
{
  const { ctx, page, problems, calls } = await open(browser, { settings: null, userData: FRESH });
  await page.waitForSelector('#rooms .tile');
  await page.emulateMedia({ reducedMotion: 'reduce' });     // kołyszące się kafelki nie dają się pewnie kliknąć
  await page.click('#edit-btn');
  await page.waitForTimeout(300);
  await panelTab(page, 'salon', 'add');
  await page.click('#edit-panel [data-act="pad"]');
  await page.waitForTimeout(400);
  await page.fill('#pad-new [data-f="name"]', 'Telewizor');
  await page.click('#pad-new [data-tpl="androidtv"]');
  await page.fill('#pad-new [data-f="entity"]', 'remote.salon_tv');
  await page.click('#pad-new [data-ok]');
  await page.waitForSelector('.group[data-room="salon"] .ch-pad');
  const pad = page.locator('.group[data-room="salon"] .ch-pad');
  say('nowy pilot z gotowym układem: 12 przycisków i „+” w edycji', await pad.locator('.rmx[data-i]').count() === 12 && await pad.locator('.rm-add').count() === 1 && (await pad.locator('.cc-name').textContent()) === 'Telewizor');
  await waitSave(page, calls, 0);
  say('pilot zapisany w konfiguracji', lastSaved(calls)?.pads.length === 1 && lastSaved(calls).pads[0].entity === 'remote.salon_tv' && lastSaved(calls).pads[0].room === 'salon');
  // edycja przycisku: zamiana na skrypt
  await pad.locator('.rmx[data-i="0"]').click();
  await page.waitForTimeout(400);
  say('w edycji stuknięcie otwiera edytor przycisku, nic nie wysyła', await shown(page, 'pad-button') && svcCalls(calls).length === 0
    && await page.locator('#pad-button [data-f="cmd"]').inputValue() === 'HOME');
  await page.click('#pad-button [data-kind="ent"]');
  await page.fill('#pad-button [data-f="ent"]', 'script.film');
  await page.fill('#pad-button [data-f="label"]', 'Film');
  await page.click('#pad-button [data-style="power"]');
  await page.click('#pad-button [data-ok]');
  await page.waitForTimeout(400);
  say('przycisk zmieniony i zapisany', (await pad.locator('.rmx[data-i="0"]').getAttribute('aria-label')) === 'Film' && await pad.locator('.rmx[data-i="0"].power').count() === 1
    && JSON.stringify(lastSaved(calls)?.pads[0].items[0]) === JSON.stringify({ a: 'ent:script.film', l: 'Film', i: 'home', s: 'power' }), JSON.stringify(lastSaved(calls)?.pads[0].items[0]));
  // nowy przycisk: usługa z JSON-em; błędny JSON nie przechodzi
  await pad.locator('.rm-add').click();
  await page.waitForTimeout(400);
  await page.click('#pad-button [data-kind="svc"]');
  await page.fill('#pad-button [data-f="svc"]', 'mqtt.publish');
  await page.fill('#pad-button [data-f="data"]', '{"topic": "ir/set", ');
  await page.click('#pad-button [data-ok]');
  await page.waitForTimeout(200);
  say('błędny JSON: okno zostaje, nic nie jest zapisane', await shown(page, 'pad-button') && lastSaved(calls)?.pads[0].items.length === 12);
  await page.fill('#pad-button [data-f="data"]', '{"topic": "ir/set", "payload": "POWER"}');
  await page.click('#pad-button [data-ok]');
  await page.waitForTimeout(400);
  say('nowy przycisk dopisany na końcu', await pad.locator('.rmx[data-i]').count() === 13);
  await page.click('#edit-btn');
  await page.waitForTimeout(300);
  calls.length = 0;
  await pad.locator('.rmx[data-i="1"]').click();
  await pad.locator('.rmx[data-i="0"]').click();
  await pad.locator('.rmx[data-i="12"]').click();
  await page.waitForTimeout(200);
  const pc = svcCalls(calls);
  say('pilot: komenda → remote.send_command, skrypt → script.turn_on, usługa → mqtt.publish', pc.length === 3
    && pc[0].domain === 'remote' && pc[0].service === 'send_command' && pc[0].data.command === 'DPAD_UP' && pc[0].target.entity_id === 'remote.salon_tv'
    && pc[1].domain === 'script' && pc[1].service === 'turn_on' && pc[1].target.entity_id === 'script.film'
    && pc[2].domain === 'mqtt' && pc[2].service === 'publish' && pc[2].data.payload === 'POWER' && !pc[2].target, JSON.stringify(pc));
  say('poza edycją nie ma „+”', await pad.locator('.rm-add').count() === 0);
  await page.reload();
  await page.waitForSelector('.group[data-room="salon"] .ch-pad');
  say('pilot zostaje po odświeżeniu', await page.locator('.ch-pad .rmx[data-i]').count() === 13);
  // ustawienia i usunięcie
  await page.click('#edit-btn');
  await page.waitForTimeout(300);
  await panelTab(page, 'salon', 'room');
  await page.click('#edit-panel [data-act="pad-set"]');
  await page.waitForTimeout(400);
  await page.click('#pad-settings [data-cols="4"]');
  await page.click('#pad-settings [data-ok]');
  await page.waitForTimeout(400);
  say('ustawienia pilota: liczba kolumn', await page.locator('.ch-pad').evaluate(e => e.style.getPropertyValue('--cols')) === '4');
  await page.click('#edit-panel .ch-row:has([data-act="pad-set"]) [data-act="hide"]');
  await page.waitForTimeout(300);
  await page.click('#app-modal .confirm');
  await page.waitForTimeout(500);
  say('× usuwa pilota po potwierdzeniu', await page.locator('.ch-pad').count() === 0 && lastSaved(calls)?.pads.length === 0);
  say('bez błędów w konsoli (pilot)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- telefon: nowe widżety mieszczą się w 4 kolumnach
{
  const { ctx, page, problems } = await open(browser, { settings: null, userData: FRESH, device: devices['iPhone 13'] });
  await page.waitForSelector('#rooms .ch-rich');
  await page.waitForTimeout(400);
  const fit = await page.evaluate(() => {
    const bad = [...document.querySelectorAll('#rooms .ch-rich')].filter(el => {
      const r = el.getBoundingClientRect();
      return r.left < 0 || r.right > innerWidth + 1 || [...el.querySelectorAll('.ch-r-row, .ch-r-head')].some(c => c.getBoundingClientRect().bottom > r.bottom + 1);
    }).map(el => el.dataset.id);
    return { bad, scroll: document.scrollingElement.scrollWidth - innerWidth };
  });
  say('telefon: widżety nie wystają poza ekran ani poza swój kafelek', fit.bad.length === 0 && fit.scroll <= 0, JSON.stringify(fit));
  say('bez błędów w konsoli (telefon, nowe widżety)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

// --- ekran logowania
{
  const { ctx, page, problems } = await open(browser, { auth: false });
  await page.waitForSelector('#login');
  say('bez sesji widać ekran logowania', await page.locator('#login-oauth').isVisible());
  await page.click('#login-oauth');
  say('pusty adres daje komunikat', (await page.textContent('#login-error')).includes('Podaj adres'));
  await page.fill('#ha-url', 'ha.test:8123');
  await page.click('.login-token summary');
  await page.fill('#ha-token', 'x');
  await page.route('http://ha.test:8123/manifest.json', r => r.fulfill({ status: 200, body: '{}' }));
  await page.click('#login-token');
  await page.waitForSelector('#rooms .tile', { timeout: 10000 });
  say('logowanie tokenem prowadzi do dashboardu', true);
  say('bez błędów w konsoli (logowanie)', problems.length === 0, problems.join(' | '));
  await ctx.close();
}

await browser.close();
for (const c of checks) console.log(`${c.pass ? '✓' : '✗'} ${c.name}${c.pass || !c.detail ? '' : '  → ' + c.detail}`);
const failed = checks.filter(c => !c.pass).length;
console.log(failed ? `\nNIE PRZESZŁO: ${failed} z ${checks.length}` : `\nWSZYSTKO PRZESZŁO (${checks.length})`);
process.exit(failed ? 1 : 0);
