// Własne sceny pokoju: zapamiętany stan świateł i przełączników (stan, jasność, kolor).
// Klik = włącz scenę; ponowny klik = przywróć stan sprzed sceny; przytrzymanie = menu.
import type { HassEntities } from 'home-assistant-js-websocket';
import { lightCaps } from '../ha/entity';
import { locale, t } from '../i18n';
import type { Scene, Settings, Snapshot } from '../model/legacy';
import { choiceModal, confirmModal, promptModal } from './modals';

export interface SceneHost {
  states(): HassEntities;
  settings(): Settings;
  /** Przełączalne encje pokoju (światła, przełączniki, wentylatory, pomocnicy). */
  powerIds(roomId: string): string[];
  lightOn(eid: string, data: object): void;
  call(domain: string, service: string, data: object, target: { entity_id: string | string[] }): void;
  edit(fn: (s: Settings) => void): void;
  toast(text: string): void;
}

export function snapshotRoom(host: SceneHost, roomId: string): Snapshot {
  const snap: Snapshot = {}, states = host.states();
  for (const eid of host.powerIds(roomId)) {
    const st = states[eid];
    if (!st || st.state === 'unavailable') continue;
    const e: Snapshot[string] = { state: st.state === 'on' ? 'on' : 'off' };
    if (eid.startsWith('light.') && st.state === 'on') {
      if (typeof st.attributes.brightness === 'number') e.brightness = st.attributes.brightness;
      if (lightCaps(eid, st).color && Array.isArray(st.attributes.rgb_color)) e.rgb = st.attributes.rgb_color;
    }
    snap[eid] = e;
  }
  return snap;
}

export function applySnapshot(host: SceneHost, snap: Snapshot): void {
  const off: string[] = [], on: string[] = [], states = host.states();
  for (const [eid, c] of Object.entries(snap)) {
    if (!states[eid]) continue;
    if (c.state === 'off') off.push(eid);
    else if (eid.startsWith('light.') && (c.brightness || c.rgb)) {
      host.lightOn(eid, { ...(c.brightness ? { brightness: c.brightness } : {}), ...(c.rgb ? { rgb_color: c.rgb } : {}) });
    } else on.push(eid);
  }
  if (off.length) host.call('homeassistant', 'turn_off', {}, { entity_id: off });
  if (on.length) host.call('homeassistant', 'turn_on', {}, { entity_id: on });
}

const scenesOf = (s: Settings, roomId: string): Scene[] => s.scenes[roomId] || [];
const sceneId = (widgetId: string) => widgetId.replace(/^scene:/, '');

function nameError(host: SceneHost, roomId: string, v: string, exceptId?: string): string | null {
  if (!v) return t('common.nameRequired');
  const low = v.toLocaleLowerCase(locale);
  return scenesOf(host.settings(), roomId).some(s => s.id !== exceptId && s.name.toLocaleLowerCase(locale) === low) ? t('scene.exists') : null;
}

export function sceneClick(host: SceneHost, roomId: string, widgetId: string, chip?: HTMLElement): void {
  const id = sceneId(widgetId), s = host.settings();
  const sc = scenesOf(s, roomId).find(x => x.id === id);
  if (!sc) return;
  if (!sc.snap || !Object.keys(sc.snap).length) { host.toast(t('scene.empty')); return; }
  const cur = s.sceneState[roomId] || {};
  if (cur.active === id) {
    if (cur.backup) { applySnapshot(host, cur.backup); host.toast(t('scene.restored')); }
    host.edit(x => { x.sceneState[roomId] = {}; });
  } else {
    const backup = snapshotRoom(host, roomId);
    applySnapshot(host, sc.snap);
    host.edit(x => { x.sceneState[roomId] = { active: id, backup }; });
    chip?.classList.add('flash');
    setTimeout(() => chip?.classList.remove('flash'), 600);
  }
}

export async function addScene(host: SceneHost, roomId: string, roomName: string): Promise<void> {
  const name = await promptModal({
    title: t('scene.new'), message: t('scene.newMsg', { room: roomName }), placeholder: t('scene.placeholder'),
    confirm: t('common.save'), validate: v => nameError(host, roomId, v),
  });
  if (name == null) return;
  const snap = snapshotRoom(host, roomId);
  host.edit(s => { s.scenes[roomId] = [...scenesOf(s, roomId), { id: 's' + Date.now().toString(36), name, snap }]; });
  host.toast(t('scene.added', { name }));
}

export async function sceneMenu(host: SceneHost, roomId: string, widgetId: string): Promise<void> {
  const id = sceneId(widgetId);
  const list = scenesOf(host.settings(), roomId), i = list.findIndex(x => x.id === id);
  if (i < 0) return;
  const sc = list[i], n = Object.keys(sc.snap || {}).length;
  type Act = 'save' | 'rename' | 'left' | 'right' | 'delete';
  const buttons: { label: string; value: Act | null; cls?: string }[] = [
    { label: t('scene.saveState'), value: 'save', cls: 'primary' },
    { label: t('scene.rename'), value: 'rename' },
  ];
  if (i > 0) buttons.push({ label: t('scene.left'), value: 'left' });
  if (i < list.length - 1) buttons.push({ label: t('scene.right'), value: 'right' });
  buttons.push({ label: t('scene.delete'), value: 'delete', cls: 'danger' }, { label: t('common.cancel'), value: null });
  const act = await choiceModal<Act>({ title: sc.name, message: n ? t('scene.devices', { n }) : t('scene.emptyMsg'), buttons });
  if (!act) return;
  // Po oknie dialogowym szukamy sceny od nowa — w międzyczasie ustawienia mogły przyjść z innego urządzenia.
  const mutate = (fn: (l: Scene[], k: number, s: Settings) => void) => host.edit(s => {
    const l = scenesOf(s, roomId), k = l.findIndex(x => x.id === id);
    if (k < 0) return;
    fn(l, k, s);
    s.scenes[roomId] = l;
  });
  if (act === 'save') {
    const snap = snapshotRoom(host, roomId);
    mutate((l, k) => { l[k].snap = snap; });
    host.toast(t('scene.saved', { name: sc.name }));
  } else if (act === 'rename') {
    const name = await promptModal({ title: t('scene.rename'), value: sc.name, confirm: t('common.save'), validate: v => nameError(host, roomId, v, id) });
    if (name != null) mutate((l, k) => { l[k].name = name; });
  } else if (act === 'left' || act === 'right') {
    mutate((l, k) => { const j = k + (act === 'left' ? -1 : 1); if (l[j]) [l[k], l[j]] = [l[j], l[k]]; });
  } else if (act === 'delete') {
    const ok = await confirmModal({ title: t('scene.deleteTitle', { name: sc.name }), message: t('scene.deleteMsg'), confirm: t('common.delete'), danger: true });
    if (ok) mutate((l, k, s) => { l.splice(k, 1); if (s.sceneState[roomId]?.active === id) s.sceneState[roomId] = {}; });
  }
}
