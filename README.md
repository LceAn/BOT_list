# BOT_list

> Self-hosted electronic components inventory and project BOM dashboard.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/LceAn/BOT_list/actions/workflows/ci.yml/badge.svg)](https://github.com/LceAn/BOT_list/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab.svg)

English · [简体中文](README.zh-CN.md)

BOT_list keeps an electronics workbench in order: a stock ledger, stock-in/stock-out history and project BOMs in one self-hosted web page. It is aimed at hardware hackers and small teams whose components live in drawers and spreadsheets, and who want to know what is already on hand before buying more. All data lives in a single `data.json` next to the code, so a git commit gives you full history and nothing is locked into a proprietary database.

## Searching large inventories

Combine a project name and a package such as `LED 0603`. Stock and BOM results have independent pages of 50 rows. Editing the query returns both lists to page one. Switching views cancels pending searches. Shopping selections follow the BOM row ID, so two parts with the same reference can be purchased independently.

## Screenshots

| Dashboard (dark) | Overview (dark) |
| --- | --- |
| ![Dashboard](docs/screenshots/01-dashboard-dark.png) | ![Overview](docs/screenshots/02-overview-dark.png) |
| **Inventory (dark)** | **Table view (light)** |
| ![Inventory](docs/screenshots/03-inventory-dark.png) | ![Table view](docs/screenshots/04-inventory-table-light.png) |

<p><img src="docs/screenshots/05-mobile-dark.png" width="280" alt="Mobile layout"></p>

The same data and controls adapt to phone, tablet and desktop.

## Features

- **Inventory ledger** — one entry per component specification, with storage location (rack / cabinet / drawer), category, status, package and unit price; card and table views, double-click inline editing, batch stocktaking across several specifications, and category/status/package/location filters.
- **Restock decisions** — every specification has its own reorder point and target stock (with per-category defaults); when stock crosses the line the app suggests how many to buy and can copy a restock list that includes storage locations.
- **Stock movements** — receiving and issuing are recorded as append-only history; undo adds a reversing entry instead of deleting records, and consumption can be attributed to a project.
- **Project BOMs** — reference designators grouped by category; issuing parts from stock links the batch to the BOM, and returning parts atomically restores both stock and BOM state.
- **Shopping list** — aggregates pending BOM lines across projects, checks current stock first (multi-batch allocation, package mismatch is never treated as a match) and lists only what is actually missing.
- **Overview and reports** — stock kinds, piece count, asset value, low-stock alerts, project progress and value by category on one page; CSV export of inventory and shopping lists with UTF-8 BOM for Excel.
- **Data safety** — saves are debounced by 0.4 s and written atomically (temp file, `rename`, `fsync`); every write first refreshes `data.json.bak`; rolling point-in-time backups (default 10, millisecond names) and daily snapshots (default 30) can be listed, downloaded and restored from the settings page.
- **Multi-device editing** — optimistic locking returns HTTP 409 with both versions when another device saved first, and the UI shows the differences so you choose; an optional access token (`--token`) protects data APIs on shared networks.
- **Usability** — `Ctrl+K` / `Cmd+K` command palette (views, projects, frequent actions and fuzzy component jump), `/` to focus search, dark/light themes, responsive layout and visible save/offline/conflict status.

## Quick Start

Requires Python 3 with Flask. `waitress` is installed automatically as an optional production server.

```bash
git clone https://github.com/LceAn/BOT_list.git
cd BOT_list

# Flask (+ waitress) only
pip3 install -r requirements.txt

# Start on http://127.0.0.1:8000
python3 app.py

# Listen on the LAN (phone on the same Wi-Fi)
python3 app.py --host 0.0.0.0
```

On Windows use `python` / `pip` instead of `python3` / `pip3`. When `waitress` is importable and `--dev` is not passed, the server runs on waitress with 8 threads; otherwise it falls back to the Flask development server. The repository's `data.json` is a real example project (a Dell server PSU power tap) that exercises every feature; reset it from the settings page or replace the file to start fresh.

## Configuration

### Command-line options

| Option | Default | Description |
| --- | --- | --- |
| `--host` | `127.0.0.1` | Listen address; `0.0.0.0` exposes the dashboard to the LAN |
| `--port` | `8000` | Listen port |
| `--data` | `./data.json` | Path to the data file |
| `--token` | empty | Optional access token; data APIs then require it (the browser asks once) |
| `--dev` | off | Force the Flask development server even when waitress is installed |

### Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `BOTLIST_DATA` | `./data.json` | Data file path (same as `--data`) |
| `BOTLIST_TOKEN` | empty | Access token (same as `--token`) |
| `BOTLIST_MAX_BACKUPS` | `10` | Number of rolling point-in-time backups |
| `BOTLIST_MAX_DAILY_BACKUPS` | `30` | Number of daily snapshots |
| `BOTLIST_BACKUP_MIN_SECS` | `60` | Minimum interval in seconds between point-in-time backups |
| `BOTLIST_MAX_ITEMS` | `50000` | Guard rail on inventory item count |

### Data storage

`data.json` holds `inventory`, `projects`, `movements`, `revision` and `schema_version`. The file field reference is in [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md). Backup files are written next to it: `data.json.bak`, `data-YYYYMMDD-HHMMSS-mmm.json` and `daily-YYYYMMDD.json` under `backups/`; `botlist.log` (rotating, 2 MB x 3) records server events. Runtime artifacts are git-ignored. To pin the exact dependency set that was verified, install `pip3 install -r requirements.lock`.

### Running as a service

`deploy/` contains templates for keeping the server running (auto-restart and start at login); follow the comments inside each file:

- macOS launchd: copy `deploy/com.botlist.server.plist` to `~/Library/LaunchAgents/` and load it with `launchctl`.
- Linux systemd (user unit): copy `deploy/botlist.service` to `~/.config/systemd/user/` and run `systemctl --user enable --now botlist`.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/` | Dashboard page |
| GET | `/api/data` | Read data, including data source and degraded-mode flags |
| POST | `/api/data` | Save data; `base_revision` is the optimistic lock, conflicts return 409 with the server copy |
| GET | `/api/health` | Health check: data source, schema version, consistency, backups, git availability |
| GET | `/api/export` | Download `data.json` |
| GET | `/api/backups` | List backups with timestamps |
| GET | `/api/backups/<name>` | Read one backup |
| POST | `/api/git/commit` | Commit `data.json` to the enclosing git repository (off-site copy) |

## Project Structure

```
BOT_list/
├── app.py              # Flask backend: page, REST API, optimistic lock, backups, token auth
├── index.html          # Page shell
├── static/
│   ├── app.js          # Frontend entry (loads last)
│   ├── js/01-12       # Modules loaded in numeric order: core, store, calc, shell, views, modals, palette
│   └── style.css       # Design tokens and themes
├── data.json           # Data file (git-tracked, so git is the history)
├── deploy/             # launchd / systemd service templates
├── docs/               # DATA_SCHEMA.md and screenshots
├── tests/              # Backend unittest suite + headless Chrome UI tests
└── CHANGELOG.md, ROADMAP.md, AUDIT.md, CONTRIBUTING.md
```

## Testing

```bash
# Backend: 38 tests (optimistic lock, backups, data fallback, token, capacity guard, fsync, ...)
python3 -m unittest discover -s tests -v

# Frontend: 67 assertions (regression + smoke) on Node >= 22
# Starts an isolated Flask server and headless Chrome; never touches your data.json
node tests/run_ui_tests.js
```

The UI runner locates a Python that can `import flask` and a Chrome binary automatically. Override with `BOTLIST_PYTHON`, `BOTLIST_CHROME` or `BOTLIST_CHROME_SANDBOX` (keeps the Chrome sandbox enabled), and limit the run to one suite with `SUITES=ui_regression.js`. CI (`.github/workflows/ci.yml`) runs the backend suite, `node --check` on every frontend and test file, and the headless UI suite on pushes and pull requests.

## Roadmap

- [x] `Ctrl+K` command palette
- [ ] Archive movements by month to bound file size
- [ ] Interface languages beyond Chinese
- [ ] SQLite storage backend if data grows significantly

See [ROADMAP.md](ROADMAP.md) and [CHANGELOG.md](CHANGELOG.md) for the full history.

## Contributing

Issues and pull requests are welcome. Fork the repository, branch from `main`, and follow [CONTRIBUTING.md](CONTRIBUTING.md):

1. Add `unittest` cases for backend changes and run `node tests/run_ui_tests.js` for UI changes.
2. Commit messages follow `feat:` / `fix:` / `docs:` / `chore:` / `test:` / `ci:` (in Chinese, matching existing `git log`).
3. When changing the data structure, bump `SCHEMA_VERSION`, add a branch to `_migrate()` and update [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md).

## Documentation

- [CHANGELOG.md](CHANGELOG.md) — release notes
- [ROADMAP.md](ROADMAP.md) — planned work
- [CONTRIBUTING.md](CONTRIBUTING.md) — development workflow and conventions
- [AUDIT.md](AUDIT.md) — engineering audit and follow-up items
- [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) — `data.json` field reference

## License

MIT — see [LICENSE](LICENSE).
