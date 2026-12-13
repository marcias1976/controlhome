// Pilot: zamiana przycisku na wywołanie usługi Home Assistanta. Czysta funkcja — bez DOM i bez sieci.
import type { HassEntities } from 'home-assistant-js-websocket';
import { ACTION_SVC, domainOf } from '../ha/entity';
import type { Pad, PadButton } from './legacy';

export interface PadCall { domain: string; service: string; data: Record<string, unknown>; entity?: string }
export type PadError = 'noEntity' | 'badCommand' | 'badService' | 'empty';

/** Komendy pilota dla odtwarzacza (media_player), który nie ma usługi send_command. */
const MEDIA_CMD: Record<string, string> = {
  play_pause: 'media_play_pause', play: 'media_play', pause: 'media_pause', stop: 'media_stop',
  next: 'media_next_track', previous: 'media_previous_track', volume_up: 'volume_up', volume_down: 'volume_down', power: 'toggle',
};

export function padCall(pad: Pick<Pad, 'entity'>, b: PadButton, states: HassEntities): PadCall | PadError {
  const a = b.a || '';
  if (!a) return 'empty';
  if (a.startsWith('cmd:')) {
    const cmd = a.slice(4), eid = pad.entity;
    if (!eid || !cmd) return 'noEntity';
    if (domainOf(eid) === 'remote') return { domain: 'remote', service: 'send_command', data: { command: cmd }, entity: eid };
    if (domainOf(eid) === 'media_player') {
      if (cmd === 'mute') return { domain: 'media_player', service: 'volume_mute', data: { is_volume_muted: !states[eid]?.attributes.is_volume_muted }, entity: eid };
      return MEDIA_CMD[cmd] ? { domain: 'media_player', service: MEDIA_CMD[cmd], data: {}, entity: eid } : 'badCommand';
    }
    return 'badCommand';
  }
  if (a.startsWith('ent:')) {
    const eid = a.slice(4), d = domainOf(eid);
    if (!eid.includes('.')) return 'noEntity';
    const [domain, service] = ACTION_SVC[d] || (d === 'automation' ? ['automation', 'trigger'] : ['homeassistant', 'toggle']);
    return { domain, service, data: {}, entity: eid };
  }
  if (a.startsWith('svc:')) {
    const cut = a.indexOf('|'), name = (cut < 0 ? a.slice(4) : a.slice(4, cut)).trim(), [domain, service] = name.split('.');
    if (!/^[a-z0-9_]+$/.test(domain || '') || !/^[a-z0-9_]+$/.test(service || '')) return 'badService';
    let data: unknown = {};
    if (cut >= 0 && a.slice(cut + 1).trim()) { try { data = JSON.parse(a.slice(cut + 1)); } catch { return 'badService'; } }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'badService';
    return { domain, service, data: data as Record<string, unknown> };
  }
  return 'empty';
}

/** Rodzaj akcji przycisku — do edytora. */
export const padKind = (a: string): 'cmd' | 'ent' | 'svc' | 'empty' =>
  (a.startsWith('cmd:') ? 'cmd' : a.startsWith('ent:') ? 'ent' : a.startsWith('svc:') ? 'svc' : 'empty');
