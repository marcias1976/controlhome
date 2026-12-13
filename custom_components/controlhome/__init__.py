"""Controlhome — panel do sterowania domem w pasku bocznym Home Assistanta.

Integracja nie tworzy encji. Robi trzy rzeczy:
  1. podaje pliki aplikacji (katalog ``frontend/``) pod adresem ``/controlhome_app``,
  2. dodaje w pasku bocznym pozycję „Controlhome”, która otwiera tę aplikację,
  3. daje usługi ``controlhome.off_timer`` i ``controlhome.cancel_off_timer`` — timer „wyłącz za”
     z aplikacji odlicza Home Assistant, więc działa także po zamknięciu przeglądarki.
     Odliczanie żyje w pamięci: restart Home Assistanta je kasuje.

Aplikacja łączy się z Home Assistantem tak jak jego własny interfejs (WebSocket API)
i korzysta z logowania użytkownika, który ją otworzył.
"""

from __future__ import annotations

import logging
from pathlib import Path

from datetime import datetime, timedelta

import voluptuous as vol

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import ATTR_ENTITY_ID
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_call_later
from homeassistant.loader import async_get_integration

from .const import DOMAIN, PANEL_ICON, PANEL_PATH, PANEL_TITLE, URL_BASE

_LOGGER = logging.getLogger(__name__)
FRONTEND_DIR = Path(__file__).parent / "frontend"

SERVICE_OFF_TIMER = "off_timer"
SERVICE_CANCEL_OFF_TIMER = "cancel_off_timer"
ATTR_KEY = "key"
ATTR_MINUTES = "minutes"
# hass.data[DATA_STATIC] — ścieżka statyczna już zarejestrowana; hass.data[DATA_TIMERS] — klucz → anulowanie
DATA_STATIC = f"{DOMAIN}_static"
DATA_TIMERS = f"{DOMAIN}_timers"

OFF_TIMER_SCHEMA = vol.Schema(
    {
        vol.Required(ATTR_KEY): cv.string,
        vol.Required(ATTR_ENTITY_ID): cv.entity_ids,
        vol.Required(ATTR_MINUTES): vol.All(vol.Coerce(float), vol.Range(min=0.01, max=1440)),
    }
)
CANCEL_SCHEMA = vol.Schema({vol.Required(ATTR_KEY): cv.string})


def _register_timer_services(hass: HomeAssistant) -> None:
    """Usługi timera „wyłącz za”: po czasie homeassistant.turn_off na podanych encjach."""
    timers: dict[str, CALLBACK_TYPE] = hass.data.setdefault(DATA_TIMERS, {})

    @callback
    def cancel(key: str) -> None:
        if (stop := timers.pop(key, None)) is not None:
            stop()

    async def handle_off_timer(call: ServiceCall) -> None:
        key: str = call.data[ATTR_KEY]
        entity_ids: list[str] = call.data[ATTR_ENTITY_ID]
        cancel(key)  # nowy czas zastępuje poprzedni

        async def fire(_now: datetime) -> None:
            timers.pop(key, None)
            await hass.services.async_call(
                "homeassistant", "turn_off", {ATTR_ENTITY_ID: entity_ids}, blocking=False
            )

        timers[key] = async_call_later(
            hass, timedelta(minutes=call.data[ATTR_MINUTES]), fire
        )

    async def handle_cancel(call: ServiceCall) -> None:
        cancel(call.data[ATTR_KEY])

    hass.services.async_register(DOMAIN, SERVICE_OFF_TIMER, handle_off_timer, schema=OFF_TIMER_SCHEMA)
    hass.services.async_register(DOMAIN, SERVICE_CANCEL_OFF_TIMER, handle_cancel, schema=CANCEL_SCHEMA)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Podaj pliki aplikacji i dodaj pozycję w pasku bocznym."""
    has_app = await hass.async_add_executor_job((FRONTEND_DIR / "index.html").is_file)
    if not has_app:
        raise ConfigEntryError(
            f"Brak plików aplikacji w {FRONTEND_DIR} — zainstaluj integrację ponownie"
        )

    # Ścieżki statycznej nie da się wyrejestrować, więc rejestrujemy ją raz na uruchomienie HA.
    if not hass.data.get(DATA_STATIC):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(URL_BASE, str(FRONTEND_DIR), cache_headers=False)]
        )
        hass.data[DATA_STATIC] = True

    _register_timer_services(hass)

    # Wersja w adresie: po aktualizacji przeglądarka nie pokaże starej strony z pamięci.
    integration = await async_get_integration(hass, DOMAIN)
    frontend.async_register_built_in_panel(
        hass,
        component_name="iframe",
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        frontend_url_path=PANEL_PATH,
        config={"url": f"{URL_BASE}/index.html?v={integration.version}"},
        require_admin=False,
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Usuń pozycję z paska bocznego i usługi; trwające odliczania są porzucane."""
    frontend.async_remove_panel(hass, PANEL_PATH)
    for stop in hass.data.pop(DATA_TIMERS, {}).values():
        stop()
    hass.services.async_remove(DOMAIN, SERVICE_OFF_TIMER)
    hass.services.async_remove(DOMAIN, SERVICE_CANCEL_OFF_TIMER)
    return True
