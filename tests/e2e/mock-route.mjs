// Udawany Home Assistant dla testów w przeglądarce: cały WebSocket przechwycony przez
// page.routeWebSocket, więc test NIGDY nie dotyka prawdziwego HA ani nie steruje domem.
import { AREAS, DEVICES, ENTITIES, STATES } from '../../mock/fixture.mjs';

const HOUR = 3600_000;
/** Prognoza jak z HA: 30 godzin i 7 dni od teraz. */
export function forecast(kind, now = Date.now()) {
  const conds = ['partlycloudy', 'cloudy', 'rainy', 'sunny', 'snowy', 'fog', 'clear-night'];
  return kind === 'hourly'
    ? Array.from({ length: 30 }, (_, i) => ({ datetime: new Date(now + i * HOUR).toISOString(), condition: conds[i % 7], temperature: 4 - i * 0.2, precipitation: i % 5 === 2 ? 0.6 : 0, wind_speed: 12 }))
    : Array.from({ length: 7 }, (_, i) => ({ datetime: new Date(now + i * 24 * HOUR).toISOString(), condition: conds[i], temperature: 5 + i, templow: -2 + i, precipitation: i === 2 ? 3.4 : 0, wind_speed: 10 + i }));
}

/** opts.services — odpowiedź get_services (jakie usługi ma ten „HA”). */
export function mockHA(page, settings, calls = [], extraUserData = {}, opts = {}) {
  // Pamięć użytkownika żyje dłużej niż jedno połączenie — przeładowanie strony widzi zapis.
  const userData = { controlhome: settings, ...extraUserData };
  return page.routeWebSocket(/api\/websocket/, ws => {
    const send = o => ws.send(JSON.stringify(o));
    const subs = [];      // [{ id, key }] — subskrypcje pamięci użytkownika na tym połączeniu
    send({ type: 'auth_required', ha_version: '2026.12.0' });
    ws.onMessage(raw => {
      const m = JSON.parse(raw);
      const ok = (result = null) => send({ id: m.id, type: 'result', success: true, result });
      switch (m.type) {
        case 'auth': return send({ type: 'auth_ok', ha_version: '2026.12.0' });
        case 'config/area_registry/list': return ok(AREAS);
        case 'config/device_registry/list': return ok(DEVICES);
        case 'config/entity_registry/list': return ok(ENTITIES);
        case 'get_config': return ok({ latitude: 52.2, longitude: 21.0, location_name: 'Dom' });
        case 'get_services': return ok(opts.services || {});
        case 'weather/subscribe_forecast':
          ok();
          return send({ id: m.id, type: 'event', event: { type: m.forecast_type, forecast: forecast(m.forecast_type) } });
        case 'fire_event':
          calls.push({ type: 'fire_event', event: m.event_type, data: m.event_data });
          return ok();
        case 'frontend/get_user_data': return ok({ value: userData[m.key] ?? null });
        case 'frontend/set_user_data':
          calls.push({ type: 'set_user_data', key: m.key, value: m.value });
          userData[m.key] = m.value;
          ok();
          // HA odsyła zapis wszystkim subskrybentom klucza — także nadawcy
          for (const s of subs) if (s.key === m.key) send({ id: s.id, type: 'event', event: { value: m.value } });
          return;
        case 'frontend/subscribe_user_data':
          ok();
          subs.push({ id: m.id, key: m.key });
          return send({ id: m.id, type: 'event', event: { value: userData[m.key] ?? null } });
        case 'subscribe_entities': {
          ok();
          const now = Date.now() / 1000, a = {};
          for (const [eid, st] of Object.entries(STATES)) a[eid] = { ...st, c: 'ctx', lc: now - 3600, lu: now - 3600 };
          return send({ id: m.id, type: 'event', event: { a } });
        }
        case 'call_service':
          calls.push({ type: 'call_service', domain: m.domain, service: m.service, data: m.service_data, target: m.target });
          return ok({ context: { id: 'x' } });
        default: return ok();
      }
    });
  });
}
