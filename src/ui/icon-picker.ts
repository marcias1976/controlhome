// Wybór ikony pokoju z biblioteki Material Design Icons: propozycje + wyszukiwarka,
// która rozumie też polskie słowa („kuchnia”, „lazienka”).
import { locale, t } from '../i18n';
import { mdiList } from './icons';
import { esc, overlay } from './modals';

const LIMIT = 300;
const SUGGESTED = ('home-outline sofa sofa-outline bed bed-king bunk-bed teddy-bear baby-carriage stove fridge ' +
  'silverware-fork-knife coffee-maker bathtub shower toilet door coat-rack hanger wardrobe desk desk-lamp laptop monitor ' +
  'television gamepad-variant bookshelf garage car washing-machine tumble-dryer stairs balcony fireplace flower sprout ' +
  'tree greenhouse pool grill dumbbell music dog cat server floor-plan home-floor-1 home-floor-2 home-floor-b ' +
  'lightbulb ceiling-light lamp outdoor-lamp gate fence shed tools').split(' ');
/** Propozycje dla przycisków pilota: zasilanie, głośność, strzałki, OK/wstecz, odtwarzanie, źródła, cyfry, obraz, dom. */
export const PAD_SUGGESTED = ('power power-standby power-on power-off volume-plus volume-minus volume-high volume-medium volume-low volume-mute volume-off ' +
  'chevron-up chevron-down chevron-left chevron-right arrow-up-bold arrow-down-bold arrow-left-bold arrow-right-bold menu-up menu-down menu-left menu-right ' +
  'checkbox-blank-circle circle-outline record-circle-outline check check-bold keyboard-return arrow-left arrow-u-left-top undo-variant backspace-outline close exit-to-app ' +
  'home home-outline menu dots-horizontal dots-vertical cog information-outline format-list-bulleted apps view-grid television-guide ' +
  'play pause play-pause stop skip-next skip-previous fast-forward rewind record step-forward step-backward shuffle repeat eject ' +
  'television television-classic television-box set-top-box satellite-uplink projector speaker soundbar audio-video amplifier radio disc-player gamepad-variant ' +
  'hdmi-port video-input-hdmi video-input-component video-input-antenna import usb bluetooth wifi cast ' +
  'plus minus plus-thick minus-thick numeric-0 numeric-1 numeric-2 numeric-3 numeric-4 numeric-5 numeric-6 numeric-7 numeric-8 numeric-9 ' +
  'subtitles subtitles-outline closed-caption surround-sound aspect-ratio fullscreen picture-in-picture-bottom-right microphone magnify star heart ' +
  'brightness-5 brightness-6 brightness-7 white-balance-sunny weather-night lightbulb lightbulb-outline movie movie-open music filmstrip image ' +
  'fan snowflake fire thermometer air-conditioner timer-outline sleep clock-outline lock lock-open blinds blinds-open garage robot-vacuum ' +
  'alpha-a-box alpha-b-box alpha-c-box alpha-d-box square circle triangle rhombus').split(' ');
// Nazwy ikon są po angielsku — polskie słowo podpowiada angielskie odpowiedniki.
const PL: Record<string, string> = {
  salon: 'sofa television', pokoj: 'bed sofa home', kanapa: 'sofa', sypialnia: 'bed', lozko: 'bed', dziecko: 'baby teddy',
  kuchnia: 'stove fridge silverware', jadalnia: 'silverware table', lazienka: 'bathtub shower', toaleta: 'toilet', wc: 'toilet',
  przedpokoj: 'door coat-rack', korytarz: 'door stairs', szafa: 'wardrobe', biuro: 'desk laptop briefcase', gabinet: 'desk',
  garaz: 'garage car', pralnia: 'washing-machine', schody: 'stairs', piwnica: 'home-floor-b', strych: 'home-roof',
  balkon: 'balcony', taras: 'balcony grill', ogrod: 'flower tree sprout', basen: 'pool', silownia: 'dumbbell',
  glosnosc: 'volume', glosniej: 'volume-plus', ciszej: 'volume-minus', wycisz: 'volume-mute volume-off', dzwiek: 'volume speaker', glosnik: 'speaker',
  zasilanie: 'power', wlacz: 'power', wylacz: 'power', strzalka: 'arrow chevron', gora: 'up', dol: 'down', lewo: 'left', prawo: 'right',
  wstecz: 'arrow-left undo keyboard-return', cofnij: 'undo arrow-left rewind', dom: 'home', ustawienia: 'cog', kanal: 'television numeric',
  odtwarzaj: 'play', graj: 'play', pauza: 'pause', nastepny: 'skip-next', poprzedni: 'skip-previous', przewin: 'fast-forward rewind',
  telewizor: 'television', tv: 'television', zrodlo: 'hdmi video-input import', wejscie: 'hdmi video-input import', napisy: 'subtitles closed-caption',
  cyfra: 'numeric', numer: 'numeric', liczba: 'numeric', film: 'movie filmstrip', muzyka: 'music', jasnosc: 'brightness', obraz: 'image aspect-ratio',
  szukaj: 'magnify', mikrofon: 'microphone', wentylator: 'fan', klimatyzacja: 'air-conditioner snowflake', roleta: 'blinds', zamek: 'lock',
  gwiazdka: 'star', serce: 'heart', kolko: 'circle', kwadrat: 'square', trojkat: 'triangle', plus: 'plus', minus: 'minus', zamknij: 'close', wyjscie: 'exit',
  kominek: 'fireplace', lampa: 'lamp', swiatlo: 'lightbulb', brama: 'gate', plot: 'fence', szopa: 'shed', warsztat: 'tools',
};
const fold = (s: string) => s.toLocaleLowerCase(locale).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode) => root.querySelector<T>(sel)!;

/** Zwraca 'mdi:nazwa', 'default' (przywróć domyślną; tylko gdy allowDefault) albo null (anulowano). */
export function iconPicker(o: { title: string; current?: string; allowDefault?: boolean; suggest?: string[] }): Promise<string | null> {
  return new Promise(resolve => {
    const { el: pop } = overlay('icon-picker', `
      <div class="popup-card">
        <div class="popup-header"><h3></h3></div>
        <input class="modal-input" type="search" placeholder="${esc(t('icons.search'))}" spellcheck="false" autocomplete="off">
        <div class="icon-picker-info"></div>
        <div class="icon-picker-grid"></div>
        <div class="modal-actions"><button class="modal-btn" data-act="default" type="button">${esc(t('icons.default'))}</button><button class="modal-btn" data-act="skip" type="button">${esc(t('common.cancel'))}</button></div>
      </div>`);
    $('h3', pop).textContent = o.title;
    const input = $<HTMLInputElement>('input', pop), grid = $('.icon-picker-grid', pop), info = $('.icon-picker-info', pop);
    $('[data-act="default"]', pop).hidden = !o.allowDefault;
    input.value = '';
    const cur = (o.current || '').replace(/^mdi:/, '');
    const render = () => {
      const q = fold(input.value.trim());
      let list: typeof mdiList;
      if (!q) {
        list = (o.suggest ?? SUGGESTED).map(n => mdiList.find(x => x[0] === n)).filter((x): x is typeof mdiList[number] => !!x);
        info.textContent = t('icons.suggested', { n: mdiList.length });
      } else {
        const alts = q.split(/\s+/).map(tok => [tok, ...Object.entries(PL).filter(([pl]) => pl.startsWith(tok)).flatMap(([, en]) => en.split(' '))]);
        const all = mdiList.filter(ic => alts.every(a => a.some(x => (ic[0] + ' ' + (ic[2] || '')).includes(x))));
        info.textContent = !all.length ? t('icons.none') : all.length > LIMIT ? t('icons.first', { limit: LIMIT, n: all.length }) : t('icons.found', { n: all.length });
        list = all.slice(0, LIMIT);
      }
      grid.innerHTML = list.map(([n, p]) => `<button class="icon-cell${n === cur ? ' current' : ''}" type="button" title="${n}" data-name="${n}"><svg viewBox="0 0 24 24"><path d="${p}"/></svg></button>`).join('');
    };
    let timer = 0;
    input.oninput = () => { clearTimeout(timer); timer = window.setTimeout(render, 150); };
    const done = (v: string | null) => { pop.classList.remove('show'); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); done(null); } };
    grid.onclick = e => { const c = (e.target as Element).closest<HTMLElement>('[data-name]'); if (c) done('mdi:' + c.dataset.name); };
    $('[data-act="default"]', pop).onclick = () => done('default');
    $('[data-act="skip"]', pop).onclick = () => done(null);
    pop.onclick = e => { if (e.target === pop) done(null); };
    document.addEventListener('keydown', onKey, true);
    render();
    requestAnimationFrame(() => pop.classList.add('show'));
    if (!matchMedia('(hover: none)').matches) input.focus();
  });
}
