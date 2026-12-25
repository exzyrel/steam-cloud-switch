<p align="center">
  <img src="assets/logo.png" alt="Steam Cloud Switch" width="96" />
</p>

<h1 align="center">Steam Cloud Switch</h1>

<p align="center">
  Manage Steam Cloud sync per game or in bulk right inside desktop Steam.<br/>
  Built for <strong><a href="https://github.com/SteamClientHomebrew/Millennium">Millennium</a></strong> v3.4+ (Starlight).
</p>

## Preview

<p align="center">
  <strong>1. Library Quick Button</strong><br/>
  <img src="assets/screenshots/library-button.png" alt="Library Quick Button" width="680" />
</p>

<p align="center">
  <strong>2. Bulk Cloud Manager</strong><br/>
  <img src="assets/screenshots/manager.png" alt="Steam Cloud Switch Manager Window" width="620" />
</p>

<p align="center">
  <strong>3. Native Steam Toast</strong><br/>
  <img src="assets/screenshots/toast.png" alt="Steam Cloud Switch Toast Notification" width="340" />
</p>

## Features

- **Bulk Cloud Manager Window** — View all installed Steam games that support Steam Cloud, complete with game artwork, live search (name or AppID), `All` / `On` / `Off` filters, alphabetical (`A–Z` / `Z–A`) & status sorting, individual toggle switches, and bulk **Enable Cloud** / **Disable Cloud** actions.
- **Library Quick Button *(optional)*** — Adds a Steam-styled Cloud / Cloud-Slash button next to the Settings gear on each installed cloud-supported game's Library page. Left-click toggles Cloud sync; right-click opens the manager window.
- **Steam Settings → Cloud Shortcut *(optional)*** — Adds a **Steam Cloud Switch** launch card directly inside Steam's official **Settings → Cloud** page.
- **Native Steam Toasts *(optional)*** — Lightweight, silent toast notifications with game artwork, a subtle colored left accent strip, and clear `Cloud Sync ON` / `Cloud Sync OFF` status.
- **Global Cloud Aware** — Automatically disables itself when **Enable Steam Cloud** is turned off globally in Steam settings.
- **Lightweight & Self-Contained** — No external servers, no scraping, zero runtime npm dependencies. Packaged as a single `.star` file (~57 KB).

## Requirements

- Windows Steam client
- **[Millennium](https://github.com/SteamClientHomebrew/Millennium)** `>= v3.4.0`

## Installation (Users)

1. Download **`com.sho.steamcloudswitch.star`** from the [Releases](../../releases/latest) page.
2. Place the `.star` file into your Millennium plugins folder:
   ```text
   C:\Program Files (x86)\Steam\millennium\plugins\
   ```
   *(If Steam is installed elsewhere, open `<your Steam folder>\millennium\plugins\`.)*
3. Restart Steam (or reload Millennium).
4. Open **Steam → Millennium → Plugins** and enable **Steam Cloud Switch**.

> **Note:** Steam Cloud Switch is compiled as a single `.star` package (Starlight format). There is no unpacked folder to edit, so Millennium's built-in **Browse local files** button won't open anything for it—use **Configure** in Millennium's Plugins list to open the manager and toggle optional features.

## Usage

- **Open the Manager**:
  - **Millennium → Plugins → Steam Cloud Switch → Configure → Open Window**
  - **Right-click** the Cloud icon on any game's Library page
  - **Steam → Settings → Cloud → Manage Installed Games**
- **Single Game Toggle**: Click the Cloud icon beside Settings on a game's Library page, or flip the switch on that game's row inside the manager window.
- **Bulk Toggle**: Select games (or click **Select All**) in the manager window, then click **Disable Cloud** or **Enable Cloud**.

> Games that are currently running cannot have their Cloud sync setting changed—close the game first.

## Building from Source

Requires **[Bun](https://bun.sh/)** `>= v1.0.0` and Millennium `>= v3.4.0`.

```bash
# Install dev dependencies
bun install

# Generate Starlight TypeScript/Lua types
bun run prepare

# Build & install directly into Millennium's plugins folder
bun run build

# Or output a distributable .star file to dist/
bun run build:dist
```

## License

[MIT](LICENSE)
