// Udawany Home Assistant (WebSocket) do pracy nad aplikacją bez dotykania prawdziwego domu.
//   node mock/ha-mock.mjs [card|classic|empty]      → ws://127.0.0.1:8124/api/websocket
// W aplikacji: adres http://127.0.0.1:8124, „Mam token dostępu”, dowolny token.
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { AREAS, DEVICES, ENTITIES, SETTINGS, STATES } from './fixture.mjs';

const PORT = Number(process.env.PORT || 8124);
const settings = SETTINGS[process.argv[2] || 'card'] ?? null;
const states = structuredClone(STATES);
const clients = new Set();

const http = createServer((req, res) => {
  // aplikacja sprawdza dostępność adresu przez /manifest.json
  res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end('{}');
});
const wss = new WebSocketServer({ server: http, path: '/api/websocket' });

wss.on('connection', ws => {
  const send = o => ws.send(JSON.stringify(o));
  let entSub = null;
  send({ type: 'auth_required', ha_version: '2026.12.0' });
  ws.on('message', raw => {
    const m = JSON.parse(raw);
    const ok = (result = null) => send({ id: m.id, type: 'result', success: true, result });
    switch (m.type) {
      case 'auth': return send({ type: 'auth_ok', ha_version: '2026.12.0' });
      case 'supported_features': return ok();
      case 'config/area_registry/list': return ok(AREAS);
      case 'config/device_registry/list': return ok(DEVICES);
      case 'config/entity_registry/list': return ok(ENTITIES);
      case 'frontend/subscribe_user_data':
        ok();
        return send({ id: m.id, type: 'event', event: { value: m.key === 'controlhome' ? settings : null } });
      case 'frontend/get_user_data': return ok({ value: m.key === 'controlhome' ? settings : null });
      case 'subscribe_entities': {
        ok();
        entSub = m.id;
        clients.add({ send, id: () => entSub });
        const now = Date.now() / 1000, a = {};
        for (const [eid, st] of Object.entries(states)) a[eid] = { ...st, c: 'ctx', lc: now, lu: now };
        return send({ id: m.id, type: 'event', event: { a } });
      }
      case 'call_service': {
        ok({ context: { id: 'mock' } });
        const ids = [m.target?.entity_id ?? []].flat();
        const now = Date.now() / 1000, c = {};
        for (const eid of ids) {
          const st = states[eid];
          if (!st || st.s === 'unavailable') continue;
          const on = m.service === 'turn_on' || (m.service === 'toggle' && st.s !== 'on');
          if (!['turn_on', 'turn_off', 'toggle'].includes(m.service) || eid.startsWith('scene.')) continue;
          st.s = on ? 'on' : 'off';
          const plus = { s: st.s, lc: now, lu: now };
          if (on && typeof m.service_data?.brightness === 'number') { st.a.brightness = m.service_data.brightness; plus.a = { brightness: st.a.brightness }; }
          c[eid] = { '+': plus };
        }
        console.log(`call_service ${m.domain}.${m.service}`, ids.join(', '));
        if (Object.keys(c).length) for (const cl of clients) cl.send({ id: cl.id(), type: 'event', event: { c } });
        return;
      }
      default: return ok();
    }
  });
  ws.on('close', () => { for (const cl of clients) if (cl.send === send) clients.delete(cl); });
});

http.listen(PORT, () => console.log(`Udawany HA: http://127.0.0.1:${PORT}  (ustawienia: ${process.argv[2] || 'card'})`));
