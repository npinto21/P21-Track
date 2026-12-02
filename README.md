<div align="center">

# p21 Track

**Give your TomTom GPS watch a second life.**
Sync, store and analyse your runs and rides, after the end of TomTom Sports.

[![License: MIT](https://img.shields.io/badge/license-MIT-ff5a36.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-22%2B-2f6bff.svg)
![Docker / Podman](https://img.shields.io/badge/docker%20%7C%20podman-ready-0fa596.svg)
![Read only](https://img.shields.io/badge/watch-read%20only-14161b.svg)

**Website:** [track.pinto21.online](https://track.pinto21.online)

English · [Português (Portugal)](README.pt-PT.md)

![p21 Track dashboard](docs/screenshots/dashboard.png)

</div>

---

## Contents

- [About](#about)
- [Features](#features)
- [Screenshots](#screenshots)
- [Supported watches and browsers](#supported-watches-and-browsers)
- [Quick start](#quick-start)
- [Installation](#installation)
  - [Option A: Docker](#option-a-docker)
  - [Option B: Podman](#option-b-podman)
  - [Option C: Node.js, no container](#option-c-nodejs-no-container)
  - [Option D: Single file, no server](#option-d-single-file-no-server)
- [First sync](#first-sync)
- [Configuration](#configuration)
- [Maps](#maps)
- [Running on another machine (HTTPS)](#running-on-another-machine-https)
- [Updating and backups](#updating-and-backups)
- [How it works](#how-it-works)
- [API](#api)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Security and privacy](#security-and-privacy)
- [Credits](#credits)
- [License](#license)

## About

TomTom stopped making sports watches and shut down its sports app and website. Many Runner and Multi-Sport watches still work perfectly, but there is no longer an official way to get activities off them.

**p21 Track** fills that gap. It talks to the watch over USB directly from the browser, copies your activities, and keeps them in a small self-hosted web app with a dashboard, maps and charts, inspired by the old TomTom MySports website.

It is **read only by design**: p21 Track never deletes, changes or formats anything on the watch. Commands that could do so are blocked in the code before they reach the device.

## Features

**Sync**
- USB sync straight from Chrome or Edge (WebHID). No drivers, no desktop app.
- Copies full activities (`.ttbin`: GPS route, heart rate, laps, calories) and the history summaries kept on the watch.
- Never deletes activities from the watch, unlike the original TomTom software.
- Each watch is identified by its USB serial number. Running the sync again only copies what is new.

**Analysis**
- Dashboard by year and sport: total distance, time, activities, calories, distance per year or month.
- Personal records per sport: longest distance, longest time, best average pace or speed.
- Activities list with filters by sport and year.
- Activity page:
  - map with start and finish markers and a **route replay**;
  - **combined heart rate and pace (or speed) chart**, with toggles. Hovering the chart shows the matching point on the map;
  - splits per km (per 5 km when cycling) and laps;
  - time in heart rate zones (Sprint, Speed, Endure, Fat burn, Easy);
  - GPX export and download of the original `.ttbin` file.

**Platform**
- English and European Portuguese.
- Several watches on the same server, each with its own profile.
- One SQLite file for all data. No external dependencies: Node 22 and its built-in `node:sqlite`.
- Runs with Docker, Podman, plain Node.js, or as a single HTML file with no server.
- Optional site-wide password.
- Maps from OpenStreetMap with no API key, or any tile provider you configure.

## Screenshots

| Activities | Activity detail |
| --- | --- |
| ![Activities list](docs/screenshots/activities.png) | ![Activity with map and chart](docs/screenshots/activity.png) |

*Screenshots use the built-in example data. In the app, the map shows real streets.*

## Supported watches and browsers

| Watch | USB product ID | Status |
| --- | --- | --- |
| TomTom Runner, Multi-Sport, Runner Cardio, Multi-Sport Cardio | `0x7474` | Tested |
| TomTom Spark, Runner 2, Runner 3, Adventurer | `0x7475` / `0x7477` | Same protocol, not tested yet |

To check your model on macOS: `system_profiler SPUSBHostDataType | grep -A 10 -i tomtom`. On Linux: `lsusb | grep 1390`.

| Browser | Sync | View |
| --- | --- | --- |
| Google Chrome, Microsoft Edge (desktop) | Yes | Yes |
| Firefox, Safari | No (no WebHID) | Yes |
| Mobile browsers | No | Yes |

## Quick start

```bash
git clone https://github.com/npinto21/P21-Track.git p21-track
cd p21-track
docker compose up -d --build
```

Open **http://localhost:8080** in Chrome or Edge, plug in the watch and click **Sync watch**.

## Installation

### Requirements

- One of: Docker with Docker Compose, Podman 4+, or Node.js 22.13+.
- Google Chrome or Microsoft Edge on the computer where the watch is plugged in.
- The watch's USB cradle or cable.

### Option A: Docker

1. **Get the code.**
   ```bash
   git clone https://github.com/npinto21/P21-Track.git p21-track
   cd p21-track
   ```
2. **(Optional) Create the configuration file.** Only needed for a password or a different map provider.
   ```bash
   cp .env.example .env
   ```
3. **Build and start.**
   ```bash
   docker compose up -d --build
   ```
4. **Open** http://localhost:8080 in Chrome or Edge.

Data is saved in `./data/p21-track.db`. Logs: `docker compose logs -f`.

### Option B: Podman

The image runs as the unprivileged `node` user (uid 1000). With rootless Podman, add `:U` to the volume so the container can write to the data folder, and `:Z` on systems with SELinux (Fedora, RHEL). On macOS, start the Podman VM first with `podman machine start`.

**With `podman run`:**

1. Get the code (step 1 above) and, optionally, create `.env`.
2. Build the image.
   ```bash
   podman build -t p21-track .
   ```
3. Start the container.
   ```bash
   mkdir -p data
   podman run -d --name p21-track \
     -p 8080:8080 \
     -v "$(pwd)/data:/data:Z,U" \
     --env-file .env \
     --restart unless-stopped \
     p21-track
   ```
   Without a `.env` file, remove the `--env-file .env` line.
4. Open http://localhost:8080.

Useful commands:

```bash
podman logs -f p21-track        # logs
podman restart p21-track        # restart
podman rm -f p21-track          # remove the container (data stays in ./data)
```

**With `podman compose`** (Podman 4.7+ or `podman-compose`): in `docker-compose.yml`, change the volume line to `- ./data:/data:Z,U`, then run `podman compose up -d --build`. Docker does not accept the `U` option, so keep the original line (`./data:/data`) if you use Docker.

**Start on boot with systemd (Linux, Quadlet).** After building the image, create `~/.config/containers/systemd/p21-track.container`:

```ini
[Unit]
Description=p21 Track

[Container]
Image=localhost/p21-track:latest
ContainerName=p21-track
PublishPort=8080:8080
Volume=%h/p21-track/data:/data:Z,U
EnvironmentFile=%h/p21-track/.env

[Service]
Restart=always

[Install]
WantedBy=default.target
```

Change `%h/p21-track` to the folder where you cloned the project, then:

```bash
systemctl --user daemon-reload
systemctl --user start p21-track
loginctl enable-linger "$USER"   # keep running after logout
```

### Option C: Node.js, no container

```bash
node --version    # must be 22.13 or newer
npm start         # http://localhost:8080
```

No `npm install` is needed. Configuration uses the same environment variables, for example `APP_PASSWORD=secret npm start`. Data goes to `./data`.

### Option D: Single file, no server

Open `public/index.html` directly in Chrome or Edge. Everything works, but data stays in that browser only (IndexedDB) and is not shared with other devices. This mode is useful for a quick try.

## First sync

1. **Plug in the watch** with its USB cradle. Close any old TomTom software (MySports Connect / TomTom Sports Connect) so it does not hold the device.
2. **Click Sync watch.** Chrome shows a device picker: choose **TomTom GPS Watch** and click **Connect**.
3. **Identify the watch (first time only).** p21 Track asks for the serial number, which keys the watch's profile. Click **Read serial number (USB)** and choose the watch again in the picker. If that does not work, type the serial number shown in your system's USB report.
4. **Wait for the copy.** The panel shows each step and the progress. History summaries take seconds; each full activity takes a few seconds per 100 KB.
5. **Done.** The panel confirms how many activities were saved and that nothing was deleted from the watch.

Then set your **maximum heart rate** in **Settings**, so the heart rate zones are calculated correctly (190 bpm is used by default).

> **Why do old activities show "Summary only"?** The original TomTom app deleted full activities from the watch after syncing. Only the history summaries (date, time, distance, calories) are left. New activities recorded from now on are copied in full.

## Configuration

All settings are environment variables. With Docker or Podman, put them in a `.env` file next to `docker-compose.yml`:

```bash
cp .env.example .env
```

| Variable | Default | Description |
| --- | --- | --- |
| `APP_PASSWORD` | *(empty)* | Protects the whole site with a password (HTTP Basic, any username). |
| `MAP_TILE_URL` | OpenStreetMap | Map tile URL template. `{z}` `{x}` `{y}` are the tile coordinates and `{key}` is replaced by `MAP_API_KEY`. |
| `MAP_TILE_URL_DARK` | *(empty)* | Tile URL for dark mode. Without it, the light map is dimmed with a filter. |
| `MAP_API_KEY` | *(empty)* | Map provider API key, if it needs one. It stays on the server and is never sent to the browser. |
| `MAP_ATTRIBUTION` | `© OpenStreetMap contributors` | Credit line shown on the map. Most providers require it. |
| `MAP_MAX_ZOOM` | `19` | Maximum map zoom. |
| `PORT` | `8080` | HTTP port inside the container. |
| `DATA_DIR` | `/data` | Folder for the SQLite database. |

`.env` is in `.gitignore` and `.dockerignore`, so it never goes to GitHub or into the image. No setting is stored in the database.

After changing `.env`, restart: `docker compose up -d` or `podman compose up -d` (with `podman run`, remove and recreate the container).

## Maps

**No configuration is needed.** By default, p21 Track uses the standard OpenStreetMap tiles, without an API key. They are fine for personal use under the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

To use another provider, set the variables in `.env`.

**MapTiler** (free key at maptiler.com):

```env
MAP_TILE_URL=https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key={key}
MAP_TILE_URL_DARK=https://api.maptiler.com/maps/streets-v2-dark/256/{z}/{x}/{y}.png?key={key}
MAP_API_KEY=your-maptiler-key
MAP_ATTRIBUTION=© MapTiler © OpenStreetMap contributors
```

**Stadia Maps** (key at stadiamaps.com):

```env
MAP_TILE_URL=https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png?api_key={key}
MAP_TILE_URL_DARK=https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}.png?api_key={key}
MAP_API_KEY=your-stadia-key
MAP_ATTRIBUTION=© Stadia Maps © OpenMapTiles © OpenStreetMap contributors
```

**The key stays on the server.** When `MAP_TILE_URL` contains `{key}`, the browser asks p21 Track for `/api/tiles/...` and the server fetches the tile from the provider, adds the key and keeps a small cache in memory. The key never appears in the page, in `/api/config` or in the browser's network requests.

Anyone who can open the site can still use the proxy, and so spend your key's quota. If the server is reachable from outside your home network, set `APP_PASSWORD`. Setting a usage limit in the provider's dashboard is also a good idea.

URLs without `{key}`, such as the default OpenStreetMap one, are loaded by the browser directly.

To check the settings in use, open http://localhost:8080/api/config.

## Running on another machine (HTTPS)

Browsers only allow USB access on **`https://`** pages or on **`localhost`**. On your own computer, `http://localhost:8080` works as is.

If p21 Track runs on another machine (a home server or a NAS), choose one of these:

- **Reverse proxy with HTTPS** (Caddy, Traefik, nginx with a certificate). Example `Caddyfile`:
  ```
  track.example.com {
      reverse_proxy localhost:8080
  }
  ```
- **SSH tunnel**, which makes the server appear as `localhost`:
  ```bash
  ssh -L 8080:localhost:8080 user@your-server
  ```
  Then open http://localhost:8080 on your computer.

The watch is always plugged into the computer running the browser, not into the server.

## Updating and backups

**Update:**

```bash
git pull
docker compose up -d --build      # or: podman compose up -d --build
```

Data in `./data` is kept between updates.

**Backup:** copy `data/p21-track.db`. For a consistent copy while the app is running:

```bash
sqlite3 data/p21-track.db ".backup data/p21-track-backup.db"
```

**Restore:** stop the container, replace `data/p21-track.db` and start it again.

## How it works

```
 Watch ──USB──▶ Browser (Chrome / Edge)          Server (Docker / Podman / Node)
                ├─ core.js   WebHID protocol,    ├─ server.js   HTTP + JSON API
                │            .ttbin parsing      └─ SQLite      data/p21-track.db
                ├─ store.js  server API or IndexedDB
                └─ app.js    dashboard, maps, charts
```

- **The browser does the USB work.** `public/core.js` implements the watch protocol over WebHID: list files, open for reading, read in 50-byte blocks, close. It then decodes `.ttbin` activity files and history files.
- **Read only by design.** `core.js` has an allowlist of read commands. Write (`0x02`, `0x04`), delete (`0x03`), format (`0x0e`) and reset (`0x10`, `0x1d`) are rejected before anything is sent.
- **The serial number keys each profile.** WebHID does not expose it, so it is read once through WebUSB (or typed in) and remembered after that.
- **The server stores, the browser displays.** Decoded activities and the original `.ttbin` are sent to the server and saved in SQLite. Existing activities are never overwritten.

| Path | Purpose |
| --- | --- |
| `server.js` | HTTP server, JSON API, SQLite schema, static files |
| `public/core.js` | USB protocol (read only), `.ttbin` and history parsers, GPX export |
| `public/store.js` | Storage: server API (`ServerStore`) or browser IndexedDB (`LocalStore`) |
| `public/app.js` | Interface: dashboard, activities, activity page, settings, credits |
| `public/i18n.js` | English and Portuguese texts |
| `public/styles.css` | Styles |

## API

All endpoints return JSON. When `APP_PASSWORD` is set, they require HTTP Basic authentication.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | App name, version and storage |
| `GET` | `/api/config` | Map settings (without the API key) |
| `GET` | `/api/tiles/:style/:z/:x/:y` | Map tile through the server, only when `MAP_TILE_URL` uses `{key}` (`style` is `light` or `dark`) |
| `GET` | `/api/profiles` | Watches, with activity counts |
| `PUT` | `/api/profiles/:serial` | Create or update a watch profile (`name`, `maxHr`, …) |
| `GET` | `/api/profiles/:serial/activities` | Activity list, without track data |
| `POST` | `/api/profiles/:serial/activities` | Add activities (`{ "activities": [...] }`). Existing ids are ignored |
| `GET` | `/api/activities/:id` | Full activity: GPS points, heart rate, laps |
| `GET` | `/api/activities/:id/ttbin` | Original `.ttbin` file |

## Troubleshooting

| Problem | What to do |
| --- | --- |
| **Sync watch** is disabled or says the browser is not supported | Use Chrome or Edge on a computer. Open the site as `http://localhost:8080` or over `https://`. |
| The watch does not appear in Chrome's picker | Re-seat the watch in the cradle and try another USB port. Close MySports Connect / TomTom Sports Connect if it is running. |
| "The watch did not respond" | Unplug the watch, plug it back in and sync again. |
| Linux: the watch is listed but cannot be opened | Give your user access to the device with a udev rule, for example `/etc/udev/rules.d/99-tomtom.rules` containing `SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1390", MODE="0660", TAG+="uaccess"`. Then run `sudo udevadm control --reload` and reconnect the watch. |
| "Read serial number" does not work | Type the serial number instead. macOS: `system_profiler SPUSBHostDataType`. Linux: `lsusb -v -d 1390:`. |
| The map shows only the route, without streets | The tiles cannot load. Check your internet connection and `/api/config`. If you set a provider, check the key and its domain restrictions. |
| Podman: `permission denied` on `/data` | Add `:U` (and `:Z` with SELinux) to the volume, as in [Option B](#option-b-podman). |
| Old activities show "Summary only" | Expected. See [First sync](#first-sync). |

## Contributing

Contributions are welcome, especially reports from owners of **Spark, Runner 2/3 and Adventurer** watches.

1. Open an issue describing the bug or idea. For watch problems, include the model, the USB product ID and the firmware version (shown in **Settings**).
2. Fork the repository and create a branch: `git checkout -b my-change`. Then turn on the safety hook with `git config core.hooksPath .githooks`. It blocks commits with databases, `.ttbin`/`.gpx` files, `.env`, keys or secret-looking values. `.gitignore` already leaves these out.
3. Keep the project dependency-free: no build step, no npm packages.
4. Keep the watch **read only**. Pull requests that send write, delete or format commands will not be accepted.
5. Check the JavaScript (`node --check server.js public/*.js`) and test in Chrome.
6. Open a pull request explaining what changed and why.

## Security and privacy

- Your data stays on your server (or in your browser, in single-file mode). Nothing is sent to third parties apart from map tile requests.
- Heart rate and location are personal data. If the server is reachable from outside your home network, set `APP_PASSWORD` and use HTTPS.
- Profiles are a convenience, not access control. Anyone who can open the site can see every watch on it.
- To report a security issue, open a private security advisory on GitHub instead of a public issue.

## Credits

- [**ttwatch**](https://github.com/ryanbinns/ttwatch) by Ryan Binns (MIT). The USB protocol and the `.ttbin` format follow this project's work.
- [**Leaflet**](https://leafletjs.com) (BSD-2-Clause) for maps.
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, or the provider set in `MAP_ATTRIBUTION`.
- [**Barlow**](https://fonts.google.com/specimen/Barlow) typeface by Jeremy Tribby (SIL Open Font License).

### AI assistance

p21 Track was developed with the assistance of [Claude Code](https://claude.com/claude-code), Anthropic's AI coding tool. The author directed the work, reviewed and tested the code, and is responsible for the result.

**Disclaimer:** parts of the code and documentation were generated with AI and may contain mistakes. The software is provided as is, without warranty (see [License](#license)). Anthropic is not affiliated with this project and does not endorse or support it.

## License

[MIT](LICENSE) © 2026 pinto21.

**Disclaimer:** TomTom is a trademark of TomTom N.V. p21 Track is an independent project and is not affiliated with, endorsed or supported by TomTom. It is provided as is, without warranty.
