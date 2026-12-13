// Udawany dom do testów i podglądu — NIE jest to prawdziwy Home Assistant.
// Wspólny dla serwera `ha-mock.mjs` i testów w przeglądarce.

export const AREAS = [
  { area_id: 'salon', name: 'Salon', icon: 'mdi:sofa' },
  { area_id: 'kuchnia', name: 'Kuchnia', icon: 'mdi:countertop' },
  { area_id: 'sypialnia', name: 'Sypialnia', icon: 'mdi:bed' },
];
export const DEVICES = [{ id: 'dev_czajnik', area_id: 'kuchnia' }];
export const ENTITIES = [
  { entity_id: 'light.salon_sufit', area_id: 'salon' },
  { entity_id: 'light.salon_tasma_led', area_id: 'salon' },
  { entity_id: 'light.salon_lampka', area_id: 'salon' },
  { entity_id: 'switch.salon_gniazdko', area_id: 'salon' },
  { entity_id: 'sensor.salon_temperatura', area_id: 'salon' },
  { entity_id: 'sensor.salon_wilgotnosc', area_id: 'salon' },
  { entity_id: 'binary_sensor.salon_ruch', area_id: 'salon' },
  { entity_id: 'scene.salon_film', area_id: 'salon' },
  { entity_id: 'light.kuchnia_blat', area_id: 'kuchnia' },
  { entity_id: 'switch.kuchnia_czajnik', device_id: 'dev_czajnik' },          // obszar z urządzenia
  { entity_id: 'sensor.kuchnia_czajnik_moc', device_id: 'dev_czajnik' },
  { entity_id: 'sensor.kuchnia_czajnik_rssi', device_id: 'dev_czajnik', entity_category: 'diagnostic' },
  { entity_id: 'fan.kuchnia_okap', area_id: 'kuchnia' },
  { entity_id: 'light.sypialnia_lampki', area_id: 'sypialnia' },
  { entity_id: 'light.sypialnia_sufit', area_id: 'sypialnia' },
  { entity_id: 'binary_sensor.dzwonek' },                                    // bez obszaru
  { entity_id: 'light.bez_obszaru' },
  { entity_id: 'climate.salon', area_id: 'salon' },
  // etap 6: bogate widżety, pogoda, mowa, pilot
  { entity_id: 'cover.salon_roleta', area_id: 'salon' },
  { entity_id: 'media_player.salon_tv', area_id: 'salon' },
  { entity_id: 'remote.salon_tv', area_id: 'salon' },
  { entity_id: 'camera.sypialnia_kamera', area_id: 'sypialnia' },
  { entity_id: 'weather.dom' },
  { entity_id: 'tts.piper' },
];
export const STATES = {
  'light.salon_sufit': { s: 'on', a: { friendly_name: 'Salon Sufit', brightness: 128, supported_color_modes: ['color_temp', 'hs'], rgb_color: [255, 180, 90] } },
  'light.salon_tasma_led': { s: 'on', a: { friendly_name: 'Salon Taśma LED', brightness: 255, supported_color_modes: ['hs'], rgb_color: [236, 72, 153] } },
  'light.salon_lampka': { s: 'off', a: { friendly_name: 'Salon Lampka', supported_color_modes: ['brightness'] } },
  'switch.salon_gniazdko': { s: 'on', a: { friendly_name: 'Salon Gniazdko' } },
  'sensor.salon_temperatura': { s: '21.4', a: { friendly_name: 'Salon Temperatura', device_class: 'temperature', unit_of_measurement: '°C' } },
  'sensor.salon_wilgotnosc': { s: '47', a: { friendly_name: 'Salon Wilgotność', device_class: 'humidity', unit_of_measurement: '%' } },
  'binary_sensor.salon_ruch': { s: 'on', a: { friendly_name: 'Salon Ruch', device_class: 'motion' } },
  'scene.salon_film': { s: '2026-10-01T18:00:00+00:00', a: { friendly_name: 'Salon Film' } },
  'light.kuchnia_blat': { s: 'off', a: { friendly_name: 'Kuchnia Blat', supported_color_modes: ['brightness'] } },
  'switch.kuchnia_czajnik': { s: 'off', a: { friendly_name: 'Kuchnia Czajnik' } },
  'sensor.kuchnia_czajnik_moc': { s: '1840', a: { friendly_name: 'Kuchnia Czajnik Moc', device_class: 'power', unit_of_measurement: 'W' } },
  'sensor.kuchnia_czajnik_rssi': { s: '-61', a: { friendly_name: 'Czajnik RSSI', device_class: 'signal_strength' } },
  'fan.kuchnia_okap': { s: 'off', a: { friendly_name: 'Kuchnia Okap' } },
  'light.sypialnia_lampki': { s: 'on', a: { friendly_name: 'Sypialnia Lampki nocne', brightness: 60, supported_color_modes: ['hs'], rgb_color: [120, 140, 255], entity_id: ['light.lampka_l', 'light.lampka_p'] } },
  'light.sypialnia_sufit': { s: 'unavailable', a: { friendly_name: 'Sypialnia Sufit', supported_color_modes: ['onoff'] } },
  'binary_sensor.dzwonek': { s: 'off', a: { friendly_name: 'Dzwonek' } },
  'light.bez_obszaru': { s: 'off', a: { friendly_name: 'Lampa bez obszaru', supported_color_modes: ['onoff'] } },
  'climate.salon': { s: 'heat', a: { friendly_name: 'Salon Termostat', current_temperature: 21.5, temperature: 22, target_temp_step: 0.5, min_temp: 7, max_temp: 30,
    hvac_modes: ['off', 'heat', 'auto'], hvac_action: 'heating', preset_modes: ['eco', 'comfort'], preset_mode: 'comfort', supported_features: 17 } },
  'cover.salon_roleta': { s: 'open', a: { friendly_name: 'Salon Roleta', current_position: 60, supported_features: 15, device_class: 'shutter' } },
  'media_player.salon_tv': { s: 'playing', a: { friendly_name: 'Salon Telewizor', media_title: 'Wiadomości', media_artist: 'TVP', volume_level: 0.3, is_volume_muted: false,
    source: 'HDMI 1', source_list: ['HDMI 1', 'HDMI 2', 'Netflix'], supported_features: 23997 } },
  'remote.salon_tv': { s: 'on', a: { friendly_name: 'Salon Pilot TV' } },
  'camera.sypialnia_kamera': { s: 'idle', a: { friendly_name: 'Sypialnia Kamera', entity_picture: '/api/camera_proxy/camera.sypialnia_kamera?token=abc', access_token: 'abc' } },
  'weather.dom': { s: 'partlycloudy', a: { friendly_name: 'Dom', temperature: 4.3, apparent_temperature: 1.2, humidity: 81, wind_speed: 14, wind_bearing: 270, pressure: 1012,
    temperature_unit: '°C', wind_speed_unit: 'km/h', pressure_unit: 'hPa', attribution: 'Met.no', supported_features: 3 } },
  'sun.sun': { s: 'below_horizon', a: { friendly_name: 'Słońce', next_rising: '2026-12-13T06:38:00+00:00', next_setting: '2026-12-13T14:23:00+00:00' } },
  'tts.piper': { s: 'unknown', a: { friendly_name: 'Piper' } },
};

/** Ustawienia ControlHome 1 (klucz `controlhome`), z których wersja 2 importuje układ. */
export const SETTINGS = {
  // tryb kart — z niego pochodzi „dzisiejszy wygląd”
  card: {
    tileStyle: 'card',
    accents: { kuchnia: '#6EC2B6' },
    transp: { salon: 30 },
    roomOrder: ['salon', 'sypialnia', 'kuchnia'],
    extra: { 'binary_sensor.dzwonek': 'salon', 'climate.salon': 'salon' },
    badges: { 'binary_sensor.dzwonek': true },
    cardIcon: { 'light.salon_tasma_led': 'strip', 'light.salon_lampka': 'lamp' },
    scenes: { salon: [{ id: 's1', name: 'Wieczór', snap: { 'light.salon_sufit': { state: 'on' } } }] },
    sceneState: { salon: { active: 's1' } },
    customRooms: [{ id: 'c1', name: 'Ogród', icon: 'mdi:flower' }],
    layoutCard: {
      salon: {
        size: { 'light.salon_sufit': [2, 3], 'switch.salon_gniazdko': [2, 2] },
        q8: { 'light.salon_sufit': [1, 1], 'light.salon_tasma_led': [3, 1], 'light.salon_lampka': [5, 1], 'sep:a1': [1, 7], 'switch.salon_gniazdko': [1, 8] },
        seps: [{ id: 'a1', label: 'Gniazdka' }],
      },
    },
  },
  // kafelki poziome
  classic: {
    tileStyle: 'classic',
    layout: { salon: { size: { 'light.salon_sufit': [4, 2] } } },
  },
};
