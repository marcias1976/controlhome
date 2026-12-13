# Controlhome

A dashboard for **Home Assistant** that builds itself from your areas: every area becomes a room, its lights,
switches, sensors, covers, thermostats, media players and cameras become tiles you can drag, resize and restyle.
Runs as a **Home Assistant integration** (an entry in the sidebar) or as a standalone **Docker container**.

[Polski opis → README.pl.md](README.pl.md)

![A room on desktop](docs/img/room.png)

| Side dock | Phone |
|---|---|
| ![Rooms in a side dock](docs/img/dock.png) | <img src="docs/img/phone.png" alt="Phone layout" width="300"> |

| Edit mode | Settings |
|---|---|
| ![Edit mode](docs/img/edit.png) | ![Settings drawer](docs/img/settings.png) |

## Features

- **Rooms from Home Assistant areas** – nothing to configure by hand; a first-run wizard lets you pick rooms and a look.
- **Light cards** with artwork, glow in the light's colour, colour wheel with presets, brightness / temperature sliders, effects.
- **Widgets**: thermostat, cover, media player, camera (snapshot + live stream), sensors, presence, HA scenes.
- **Room scenes** – save the current state of a room, toggle it, and get the previous state back.
- **Remotes** – build your own button pads (Apple TV / Android TV / player presets, or any service call).
- **Edit mode** – drag and resize tiles on a grid, add separators, hide entities, add any entity to any room.
- **Rooms bar anywhere** – in the header, or as a dock on the left, right, top or bottom (size, spacing, labels, counters).
- **Themes** – ready-made themes, your own colours, fonts, rounding, wallpaper with blur; export / import a look as a file.
- **Turn-off timers** for a light or a whole room, **voice messages** (TTS) to a room's speaker, **weather** from HA.
- **Phone layout** with a bottom tab bar and bottom sheets; installable as a PWA.
- English and Polish (follows the browser language).
- No cloud, no external requests: the app talks only to your Home Assistant. Fonts and icons are bundled.

Settings are stored in your Home Assistant user profile, so they follow you across devices.
Controlhome never changes anything in Home Assistant itself (areas, entities, names).

## Install

### Option 1 – Home Assistant integration (recommended)

The integration serves the app from Home Assistant and adds **Controlhome** to the sidebar.
You are logged in with your Home Assistant session – no extra login.

**From the Marketplace (Home Assistant 2026.11 and newer)**

1. *Settings → Marketplace → Add from link* and enter `https://github.com/marcias1976/controlhome`
   (Home Assistant may ask you to connect your GitHub account first).
2. Install **Controlhome**.
3. Restart Home Assistant.
4. *Settings → Devices & services → Add integration →* **Controlhome**.

**With HACS (Home Assistant older than 2026.11)**

1. HACS → ⋮ → *Custom repositories* → add `https://github.com/marcias1976/controlhome`, type *Integration*.
2. Download **Controlhome**, restart Home Assistant and add the integration as above.

**Manually**

1. Download `controlhome.zip` from the [latest release](https://github.com/marcias1976/controlhome/releases/latest).
2. Unpack it into `config/custom_components/controlhome/` (so that `manifest.json` is directly in that folder).
3. Restart Home Assistant, then add the **Controlhome** integration as above.

Requires Home Assistant 2024.7 or newer.

### Option 2 – Docker

The container only serves static files; your browser connects to Home Assistant directly.

```bash
docker run -d --name controlhome --restart unless-stopped -p 8092:80 ghcr.io/marcias1976/controlhome:latest
```

or with Compose:

```yaml
services:
  controlhome:
    image: ghcr.io/marcias1976/controlhome:latest
    container_name: controlhome
    restart: unless-stopped
    ports:
      - "8092:80"
```

Open `http://<docker-host>:8092`, enter your Home Assistant address and log in (Home Assistant login page,
or a long-lived access token). Images are published for `amd64` and `arm64`.

Things to know when running standalone:

- If you open Controlhome over **https**, Home Assistant must be reachable over https too (browsers block mixed content).
- **Turn-off timers** need the integration (it provides the `controlhome.off_timer` service). You can install the
  integration only for that and still use the Docker app.

### Option 3 – build from source

```bash
git clone https://github.com/marcias1976/controlhome && cd controlhome
npm ci
npm run build              # static site in dist/
docker compose up -d       # nginx serving ./dist on port 8092
# or: docker build -t controlhome . && docker run -d -p 8092:80 controlhome
```

## Updating

- **Marketplace / HACS**: update as usual, then restart Home Assistant.
- **Docker**: `docker pull ghcr.io/marcias1976/controlhome:latest` and recreate the container.

## Where your settings live

| Key in the HA user profile | Content |
|---|---|
| `controlhome2` | layout, rooms, colours, theme, scenes, remotes |
| `controlhome2_bg` | wallpaper |

*Settings ☰ → Rooms → Configuration* lets you download a backup file, restore it, or start from scratch.

## Development

```bash
npm ci
npm run mock       # fake Home Assistant on :8124 (address http://127.0.0.1:8124, any token)
npm run dev        # dev server with hot reload on :5174
npm test           # unit tests (vitest)
npm run package    # build + copy the app into custom_components/controlhome/frontend
tests/e2e/run.sh interact   # browser tests (Playwright in Docker, against the fake Home Assistant)
```

Stack: TypeScript, Vite, Lit, `home-assistant-js-websocket`. Code comments are mostly in Polish.

Releases: bump `version` in `package.json`, run `npm run package`, commit, then push a tag `vX.Y.Z` –
GitHub Actions publishes the Docker image and attaches `controlhome.zip` to the release.

## Credits and licence

[MIT](LICENSE). Bundled third-party assets keep their own licences:
[Material Design Icons](https://pictogrammers.com/library/mdi/) (Apache 2.0, see `public/mdi/LICENSE`),
fonts Inter, Fira Sans and Nunito (SIL Open Font License) via [Fontsource](https://fontsource.org).

Controlhome is an independent project, not affiliated with Home Assistant or the Open Home Foundation.
