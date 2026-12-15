# event-notifier (data pipeline + static API)

`python fetch.py` collects events from the feeds in `sources.yml` and writes a small static API into `docs/`.
GitHub Pages serves that folder, so the app downloads only what the user selected.

## Endpoints (after enabling Pages)
Base: `https://<user>.github.io/<repo>/`

| File | What |
|---|---|
| `index.json` | Start here: generated_at, source status, and the lists of categories, competitions and teams with counts + file paths |
| `upcoming.json` | Next 14 days, everything (home-screen / widget fallback) |
| `category/<id>.json` | e.g. `cricket`, `football`, `chess`, `astronomy` |
| `competition/<id>.json` | e.g. `premier-league`, `formula-1`, `ipl` |
| `team/<id>.json` | e.g. `arsenal`, `barcelona` |
| `events.json` | Everything (largest; avoid on mobile data) |

Each event: id, title, start (UTC), start_ist, all_day, category, competition(_id), home, away, teams[], importance (3 headline / 2 normal / 1 minor), detail, location, url.
App flow: read index.json once -> user picks teams/competitions/categories -> app downloads just those files, merges, de-duplicates by `id`, filters by importance, sorts by `start`.

## Test locally (before pushing)
    pip install -r requirements.txt
    python test_offline.py                                    # no network
    python fetch.py --dry-run                                 # fetch + status table, writes nothing
    python fetch.py                                           # writes docs/
    FOOTBALL_DATA_KEY=xxxx python fetch.py --only football --dry-run   (PowerShell: $env:FOOTBALL_DATA_KEY="xxxx")
Quick look at the API locally: `python -m http.server 8000 --directory docs` then open http://localhost:8000/index.json

## Deploy
1. Push to a public GitHub repo (delete any old root `events.json`).
2. Settings > Secrets and variables > Actions > New secret: FOOTBALL_DATA_KEY.
3. Settings > Pages > Source: "Deploy from a branch", branch main, folder /docs.
4. Actions tab > fetch-events > Run workflow once. Cron is 06:00 IST daily.
