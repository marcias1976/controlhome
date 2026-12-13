// @ts-nocheck
// Grafiki kart świateł i przełączników — przeniesione 1:1 z ControlHome 1 (app.js).
// Czyste stałe SVG; jedyny stan to licznik unikalnych id masek.
const CARD_ACCENT = [247, 164, 64];      // poświata świateł bez koloru / gdy kolor nieznany
const CARD_BULB = `<svg class="cc-bulb" viewBox="0 0 100 140">
  <g class="halo" filter="url(#cc-halo)"><path d="M50 6C27 6 12 23 12 44c0 16 9 26 16 36 4 6 6 12 6 18h32c0-6 2-12 6-18 7-10 16-20 16-36C88 23 73 6 50 6z"/></g>
  <path class="glass" d="M50 6C27 6 12 23 12 44c0 16 9 26 16 36 4 6 6 12 6 18h32c0-6 2-12 6-18 7-10 16-20 16-36C88 23 73 6 50 6z"/>
  <polyline class="fil" points="40,98 40,70 50,82 60,70 60,98"/>
  <rect class="base" x="30" y="102" width="40" height="8" rx="4"/>
  <rect class="base" x="32" y="113" width="36" height="8" rx="4"/>
  <path class="base" d="M40 124h20l-4 8H44z"/>
</svg>`;
const CARD_SWITCH = `<svg class="cc-bulb cc-rocker" viewBox="0 0 100 140">
  <rect class="plate" x="10" y="8" width="80" height="124" rx="20"/>
  <circle class="led" cx="50" cy="22" r="3.5"/>
  <rect class="rock" x="27" y="34" width="46" height="84" rx="11"/>
  <rect class="shade" x="27" y="34" width="46" height="42" rx="11"/>
  <line class="mid" x1="31" y1="76" x2="69" y2="76"/>
  <line class="mark" x1="50" y1="46" x2="50" y2="60"/>
  <circle class="mark" cx="50" cy="97" r="6"/>
</svg>`;
// Taśma LED: ikona hue:gradient-lightstrip z hass-hue-icons (ta sama, której używają panele HA)
const CARD_STRIP = `<svg class="cc-bulb cc-hue" viewBox="2 2 20 20"><g class="halo" filter="url(#cc-halo-s)"><path d="M6.3,12.5c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C5.7,13,5.9,12.6,6.3,12.5 M10,11.7 c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C9.3,12.2,9.6,11.8,10,11.7 M13.7,10.9 c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C13,11.4,13.3,11,13.7,10.9 M17.3,10.1 c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C16.7,10.6,16.9,10.2,17.3,10.1 M18.8,19.5 c-0.4,0-0.8-0.3-0.8-0.8s0.3-0.8,0.8-0.8s0.8,0.3,0.8,0.8S19.2,19.5,18.8,19.5 M15,19.5c-0.4,0-0.8-0.3-0.8-0.8S14.6,18,15,18 s0.8,0.3,0.8,0.8S15.4,19.5,15,19.5 M11.2,19.5c-0.4,0-0.8-0.3-0.8-0.8s0.3-0.8,0.8-0.8s0.8,0.3,0.8,0.8S11.7,19.5,11.2,19.5 M7.5,19.5c-0.4,0-0.8-0.3-0.8-0.8S7.1,18,7.5,18s0.8,0.3,0.8,0.8S7.9,19.5,7.5,19.5 M20.2,16.5H6.8c-3,0-3.8-2.2-3.8-3v3.8 C3,19.3,4.7,21,6.8,21h13.5c0.4,0,0.8-0.3,0.8-0.8v-3C21,16.8,20.7,16.5,20.2,16.5 M16.5,6c-0.4,0-0.8-0.3-0.8-0.8s0.3-0.8,0.8-0.8 s0.8,0.3,0.8,0.8S16.9,6,16.5,6 M12.8,6C12.3,6,12,5.7,12,5.2s0.3-0.8,0.8-0.8s0.8,0.3,0.8,0.8S13.2,6,12.8,6 M9,6 C8.6,6,8.2,5.7,8.2,5.2S8.6,4.5,9,4.5s0.8,0.3,0.8,0.8S9.4,6,9,6 M5.2,6C4.8,6,4.5,5.7,4.5,5.2s0.3-0.8,0.8-0.8S6,4.8,6,5.2 S5.7,6,5.2,6 M17.2,3H3.8C3.3,3,3,3.3,3,3.8v3c0,0.4,0.3,0.8,0.8,0.8h13.5c3,0,3.8,2.2,3.8,3V6.8C21,4.7,19.3,3,17.2,3 M16.8,9.5c0.6,0,1.1,0.2,1.6,0.6c0.5,0.4,0.8,0.9,0.9,1.5c0,0.2,0,0.3-0.1,0.4c0,0.1-0.1,0.2-0.3,0.2L7.8,14.5 c-0.2,0-0.4,0.1-0.5,0.1c-1.2,0-2.3-0.9-2.5-2c0-0.2,0-0.3,0.1-0.4C4.9,12,5,12,5.1,11.9l11.1-2.4C16.4,9.5,16.6,9.5,16.8,9.5 M16.8,8.5c-0.3,0-0.5,0-0.8,0.1L4.9,10.9c-0.8,0.2-1.3,1-1.1,1.8c0.4,1.7,1.9,2.8,3.5,2.8c0.3,0,0.5,0,0.8-0.1l11.1-2.4 c0.8-0.2,1.3-1,1.1-1.8c-0.2-0.9-0.7-1.6-1.3-2.1C18.3,8.8,17.6,8.5,16.8,8.5L16.8,8.5z"/></g><path d="M6.3,12.5c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C5.7,13,5.9,12.6,6.3,12.5 M10,11.7 c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C9.3,12.2,9.6,11.8,10,11.7 M13.7,10.9 c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C13,11.4,13.3,11,13.7,10.9 M17.3,10.1 c0.4-0.1,0.8,0.2,0.9,0.6c0.1,0.4-0.2,0.8-0.6,0.9c-0.4,0.1-0.8-0.2-0.9-0.6C16.7,10.6,16.9,10.2,17.3,10.1 M18.8,19.5 c-0.4,0-0.8-0.3-0.8-0.8s0.3-0.8,0.8-0.8s0.8,0.3,0.8,0.8S19.2,19.5,18.8,19.5 M15,19.5c-0.4,0-0.8-0.3-0.8-0.8S14.6,18,15,18 s0.8,0.3,0.8,0.8S15.4,19.5,15,19.5 M11.2,19.5c-0.4,0-0.8-0.3-0.8-0.8s0.3-0.8,0.8-0.8s0.8,0.3,0.8,0.8S11.7,19.5,11.2,19.5 M7.5,19.5c-0.4,0-0.8-0.3-0.8-0.8S7.1,18,7.5,18s0.8,0.3,0.8,0.8S7.9,19.5,7.5,19.5 M20.2,16.5H6.8c-3,0-3.8-2.2-3.8-3v3.8 C3,19.3,4.7,21,6.8,21h13.5c0.4,0,0.8-0.3,0.8-0.8v-3C21,16.8,20.7,16.5,20.2,16.5 M16.5,6c-0.4,0-0.8-0.3-0.8-0.8s0.3-0.8,0.8-0.8 s0.8,0.3,0.8,0.8S16.9,6,16.5,6 M12.8,6C12.3,6,12,5.7,12,5.2s0.3-0.8,0.8-0.8s0.8,0.3,0.8,0.8S13.2,6,12.8,6 M9,6 C8.6,6,8.2,5.7,8.2,5.2S8.6,4.5,9,4.5s0.8,0.3,0.8,0.8S9.4,6,9,6 M5.2,6C4.8,6,4.5,5.7,4.5,5.2s0.3-0.8,0.8-0.8S6,4.8,6,5.2 S5.7,6,5.2,6 M17.2,3H3.8C3.3,3,3,3.3,3,3.8v3c0,0.4,0.3,0.8,0.8,0.8h13.5c3,0,3.8,2.2,3.8,3V6.8C21,4.7,19.3,3,17.2,3 M16.8,9.5c0.6,0,1.1,0.2,1.6,0.6c0.5,0.4,0.8,0.9,0.9,1.5c0,0.2,0,0.3-0.1,0.4c0,0.1-0.1,0.2-0.3,0.2L7.8,14.5 c-0.2,0-0.4,0.1-0.5,0.1c-1.2,0-2.3-0.9-2.5-2c0-0.2,0-0.3,0.1-0.4C4.9,12,5,12,5.1,11.9l11.1-2.4C16.4,9.5,16.6,9.5,16.8,9.5 M16.8,8.5c-0.3,0-0.5,0-0.8,0.1L4.9,10.9c-0.8,0.2-1.3,1-1.1,1.8c0.4,1.7,1.9,2.8,3.5,2.8c0.3,0,0.5,0,0.8-0.1l11.1-2.4 c0.8-0.2,1.3-1,1.1-1.8c-0.2-0.9-0.7-1.6-1.3-2.1C18.3,8.8,17.6,8.5,16.8,8.5L16.8,8.5z"/></svg>`;
// Lampka stołowa: klosz (świeci w kolorze światła), rozszerzana nóżka jak w grzybku i podstawa
const CARD_LAMP = `<svg class="cc-bulb cc-lamp" viewBox="0 0 100 140">
  <g class="halo" filter="url(#cc-halo)"><path d="M33 14H67Q71 14 72.5 18L85 62Q86.5 68 80 68H20Q13.5 68 15 62L27.5 18Q29 14 33 14Z"/></g>
  <path class="shade" d="M33 14H67Q71 14 72.5 18L85 62Q86.5 68 80 68H20Q13.5 68 15 62L27.5 18Q29 14 33 14Z"/>
  <path class="base" d="M46 70h8l4 48H42z"/>
  <rect class="base" x="24" y="118" width="52" height="10" rx="5"/>
</svg>`;
// Grupa świateł: główna żarówka z przodu, za nią z lewej i prawej mniejsze — same kontury, częściowo
// zasłonięte (maska z obrysu głównej żarówki). Maska z unikalnym id: ukryte pokoje mają display:none,
// a odwołanie do maski z ukrytego <svg> nie rysuje się w Chrome.
const MINI_BULB = `<path class="glass" d="M50 6C27 6 12 23 12 44c0 16 9 26 16 36 4 6 6 12 6 18h32c0-6 2-12 6-18 7-10 16-20 16-36C88 23 73 6 50 6z"/>
  <rect class="base" x="30" y="102" width="40" height="8" rx="4"/><rect class="base" x="32" y="113" width="36" height="8" rx="4"/>
  <path class="base" d="M40 124h20l-4 8H44z"/>`;
const BULB_SIL = `<path d="M50 6C27 6 12 23 12 44c0 16 9 26 16 36 4 6 6 12 6 18h32c0-6 2-12 6-18 7-10 16-20 16-36C88 23 73 6 50 6z"/>
  <rect x="30" y="98" width="40" height="36" rx="4"/>`;
// Kula stojąca: szklana kula (świeci) na krótkiej nóżce z podstawą, odblask w lewym górnym rogu
const CARD_ORB = `<svg class="cc-bulb cc-orb" viewBox="0 0 100 140">
  <g class="halo" filter="url(#cc-halo)"><circle cx="50" cy="58" r="46"/></g>
  <path class="base" d="M40 102h20l5 16H35z"/>
  <rect class="base" x="20" y="118" width="60" height="10" rx="5"/>
  <circle class="glass" cx="50" cy="58" r="46"/>
  <path class="hl" d="M23 50A28 28 0 0 1 43 29"/>
</svg>`;
// Lampka grzybek: klosz-kopuła (świeci) na smukłej, lekko rozszerzanej nóżce, okrągła podstawa
const MUSH_D = 'M50 12C74 12 90 30 90 60Q90 66 84 66H16Q10 66 10 60C10 30 26 12 50 12Z';
const CARD_MUSH = `<svg class="cc-bulb cc-lamp" viewBox="0 0 100 140">
  <g class="halo" filter="url(#cc-halo)"><path d="${MUSH_D}"/></g>
  <path class="base" d="M46 68h8l4 50H42z"/>
  <rect class="base" x="24" y="118" width="52" height="10" rx="5"/>
  <path class="shade" d="${MUSH_D}"/>
</svg>`;
const SHADE_D = 'M33 14H67Q71 14 72.5 18L85 62Q86.5 68 80 68H20Q13.5 68 15 62L27.5 18Q29 14 33 14Z';
const MINI_LAMP = `<path class="glass" d="${SHADE_D}"/>
  <path class="base" d="M46 70h8l4 48H42z"/><rect class="base" x="24" y="118" width="52" height="10" rx="5"/>`;
const LAMP_SIL = `<path d="${SHADE_D}"/><path d="M46 70h8l4 48H42z"/><rect x="24" y="118" width="52" height="10" rx="5"/>`;
// Grupa = główna grafika z przodu + dwie mniejsze (kontury, maska z obrysu głównej) po bokach z tyłu
let _grpId = 0;
const groupIcon = (front, mini, sil, haloMini, cls, x0 = -22, w = 144) => () => {
  const id = 'ccg' + (++_grpId);
  return `<svg class="cc-bulb cc-group ${cls}" viewBox="${x0} 0 ${w} 140">
  <defs><mask id="${id}" maskUnits="userSpaceOnUse" x="${x0}" y="0" width="${w}" height="140">
    <rect x="${x0}" y="0" width="${w}" height="140" fill="#fff"/>
    <g fill="#000" stroke="#000" stroke-width="12" stroke-linejoin="round">${sil}</g></mask></defs>
  <g class="halo halo-back" filter="url(#cc-halo)">
    <g transform="translate(-23 10) scale(0.68)">${haloMini}</g><g transform="translate(59 10) scale(0.68)">${haloMini}</g>
  </g>
  <g class="back" mask="url(#${id})">
    <g transform="translate(-23 10) scale(0.68)">${mini}</g>
    <g transform="translate(59 10) scale(0.68)">${mini}</g>
  </g>
  ${front.replace(/^<svg[^>]*>/, '').replace('</svg>', '')}
</svg>`;
};
const cardGroup = groupIcon(CARD_BULB, MINI_BULB, BULB_SIL, '<path d="M50 6C27 6 12 23 12 44c0 16 9 26 16 36 4 6 6 12 6 18h32c0-6 2-12 6-18 7-10 16-20 16-36C88 23 73 6 50 6z"/>', '');
const cardLampGroup = groupIcon(CARD_LAMP, MINI_LAMP, LAMP_SIL, `<path d="${SHADE_D}"/>`, 'cc-lamp');
// Grupa taśm: ikona hue:gradient-lightstrip (20×20) przeniesiona w układ 100×140 grafik
const STRIP_D = CARD_STRIP.match(/<path d="([^"]+)"/)[1];
const STRIP_AT = c => `<g transform="translate(50 70) scale(5.6) translate(-12 -12)"><path class="${c}" d="${STRIP_D}"/></g>`;
const cardStripGroup = groupIcon(
  `<svg><g class="halo" filter="url(#cc-halo)">${STRIP_AT('sp')}</g>${STRIP_AT('sp-f')}</svg>`,
  STRIP_AT('sp-b'), `<g stroke-width="2.1">${STRIP_AT('')}</g>`, STRIP_AT('sp'), 'cc-stripg', -28, 156);
export const CARD_ICONS = { bulb: CARD_BULB, switch: CARD_SWITCH, strip: CARD_STRIP, lamp: CARD_LAMP, group: cardGroup, lampgroup: cardLampGroup, stripgroup: cardStripGroup, orb: CARD_ORB, mushroom: CARD_MUSH };
export { CARD_ACCENT };
/** Filtry poświaty, do których odwołują się grafiki (raz na dokument). */
export const HALO_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <filter id="cc-halo" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="6" result="a"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="18" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="a"/></feMerge></filter>
  <filter id="cc-halo-s" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="0.85" result="a"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="2.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="a"/></feMerge></filter>
</defs></svg>`;
