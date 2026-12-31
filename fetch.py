#!/usr/bin/env python3
"""Fetch events from many sources, normalise to UTC (+IST for display), write a static API folder (docs/).

Usage:
  python fetch.py                       # real run, writes docs/
  python fetch.py --dry-run             # fetch + report, write nothing
  python fetch.py --only f1             # one source id
  python fetch.py --config sample/sources.sample.yml --site /tmp/site
  python fetch.py --days 90
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import recurring_ical_events
import requests
import yaml
from icalendar import Calendar

IST = ZoneInfo("Asia/Kolkata")
UTC = timezone.utc
HEADERS = {"User-Agent": "event-notifier/1.0 (personal use)"}


class SkipSource(Exception):
    """Source intentionally skipped (e.g. missing API key). Previous data is kept."""


# ----------------------------------------------------------------- HTTP (patched in tests)
def http_bytes(url, params=None, headers=None):
    if url.startswith("file:"):
        return Path(url[5:]).read_bytes()
    r = requests.get(url, params=params, headers={**HEADERS, **(headers or {})}, timeout=30)
    r.raise_for_status()
    return r.content


def http_json(url, params=None, headers=None):
    return json.loads(http_bytes(url, params, headers))


def http_ndjson(url, params=None, headers=None):
    text = http_bytes(url, params, headers).decode("utf-8")
    return [json.loads(line) for line in text.splitlines() if line.strip()]


# ----------------------------------------------------------------- helpers
def iso_utc(dt):
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-") or "x"


def team_id(name):
    return slug(re.sub(r"\b(FC|AFC|CF|SC)\b", "", name))


def make_event(src, title, start, *, all_day=False, detail="", location="", url="", uid="",
               competition=None, home="", away="", importance=None):
    """importance: 3 = headline, 2 = normal, 1 = minor (the app can filter on it)."""
    if all_day:
        if isinstance(start, datetime):
            start = start.date()
        start = datetime(start.year, start.month, start.day, tzinfo=IST)
    elif start.tzinfo is None:
        start = start.replace(tzinfo=UTC)
    title = " ".join(str(title).split())
    ist = start.astimezone(IST)
    key = f"{src['id']}|{uid or title}|{iso_utc(start)}"
    comp = competition or src.get("competition") or src["id"]
    return {
        "id": hashlib.sha1(key.encode()).hexdigest()[:12],
        "title": title,
        "start": iso_utc(start),
        "start_ist": ist.strftime("%Y-%m-%d") if all_day else ist.strftime("%Y-%m-%d %H:%M"),
        "all_day": all_day,
        "category": src.get("category", "other"),
        "competition": comp,
        "competition_id": slug(comp),
        "home": home, "away": away,
        "teams": [team_id(t) for t in (home, away) if t],
        "importance": importance if importance is not None else src.get("importance", 2),
        "source": src["id"],
        "detail": str(detail or ""),
        "location": str(location or ""),
        "url": str(url or ""),
    }


def parse_dt(d, t=None):
    """'2027-03-14' + '15:00:00Z' -> aware datetime; no time -> (date, True)."""
    if not t:
        return date.fromisoformat(d), True
    dt = datetime.fromisoformat(f"{d}T{t.replace('Z', '+00:00')}")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC), False


EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]")


def clean_title(src, title):
    if src.get("strip_emoji"):
        title = EMOJI.sub("", title)
    if src.get("title_sub"):
        title = re.sub(src["title_sub"][0], src["title_sub"][1], title)
    return " ".join(title.split())


def passes_filters(src, title):
    inc, exc = src.get("include_regex"), src.get("exclude_regex")
    if inc and not re.search(inc, title, re.I):
        return False
    if exc and re.search(exc, title, re.I):
        return False
    return True


# ----------------------------------------------------------------- adapters
def fetch_ics(src, ws, we):
    cal = Calendar.from_ical(http_bytes(src["url"]))
    default_tz = ZoneInfo(src.get("assume_tz", "UTC"))
    out = []
    for ev in recurring_ical_events.of(cal).between(ws, we):
        dt = ev.get("DTSTART").dt
        title = str(ev.get("SUMMARY", "")).strip()
        if not title:
            continue
        common = dict(location=ev.get("LOCATION", ""), url=ev.get("URL", ""),
                      uid=str(ev.get("UID", "")), detail=str(ev.get("DESCRIPTION", ""))[:200])
        if isinstance(dt, datetime):
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=default_tz)
            out.append(make_event(src, title, dt, **common))
        else:
            out.append(make_event(src, title, dt, all_day=True, **common))
    return out


F1_SESSIONS = {
    "FirstPractice": "Practice 1", "SecondPractice": "Practice 2", "ThirdPractice": "Practice 3",
    "SprintQualifying": "Sprint Qualifying", "SprintShootout": "Sprint Qualifying",
    "Sprint": "Sprint", "Qualifying": "Qualifying", "Race": "Race",
}


def fetch_f1(src, ws, we):
    wanted = set(src.get("sessions", ["Qualifying", "Sprint", "Race"]))
    out = []
    for year in sorted({ws.year, we.year}):
        try:
            data = http_json(f"https://api.jolpi.ca/ergast/f1/{year}.json", {"limit": 100})
        except Exception as e:  # next year's calendar may not exist yet
            print(f"    f1 {year}: {e}")
            continue
        for race in data["MRData"]["RaceTable"]["Races"]:
            for key, label in F1_SESSIONS.items():
                if label not in wanted and key not in wanted:
                    continue
                block = race if key == "Race" else race.get(key)
                if not block or "date" not in block:
                    continue
                when, all_day = parse_dt(block["date"], block.get("time"))
                circuit = race.get("Circuit", {}).get("Location", {})
                imp = {"Race": 3, "Qualifying": 2, "Sprint": 2, "Sprint Qualifying": 2}.get(label, 1)
                out.append(make_event(
                    src, f"F1: {race['raceName']} - {label}", when, all_day=all_day,
                    competition="Formula 1", importance=imp,
                    detail=race["raceName"], location=f"{circuit.get('locality','')}, {circuit.get('country','')}".strip(", "),
                    url=race.get("url", ""), uid=f"f1-{year}-{race.get('round')}-{key}"))
    return out


def fetch_football(src, ws, we):
    key = os.environ.get("FOOTBALL_DATA_KEY")
    if not key:
        raise SkipSource("FOOTBALL_DATA_KEY not set (free key: football-data.org)")
    teams = [t.lower() for t in src.get("teams", [])]
    out = []
    for i, code in enumerate(src["competitions"]):
        if i and not os.environ.get("NO_SLEEP"):
            time.sleep(7)  # free tier: 10 requests/minute
        data = http_json(f"https://api.football-data.org/v4/competitions/{code}/matches",
                         headers={"X-Auth-Token": key})
        for m in data.get("matches", []):
            home = m["homeTeam"].get("shortName") or m["homeTeam"].get("name") or "TBD"
            away = m["awayTeam"].get("shortName") or m["awayTeam"].get("name") or "TBD"
            if teams and not any(t in f"{home} {away} {m['homeTeam'].get('name','')} {m['awayTeam'].get('name','')}".lower()
                                 for t in teams):
                continue
            when = datetime.fromisoformat(m["utcDate"].replace("Z", "+00:00"))
            comp = data.get("competition", {}).get("name", code)
            full_h, full_a = m["homeTeam"].get("name") or home, m["awayTeam"].get("name") or away
            out.append(make_event(src, f"{home} vs {away}", when, competition=comp,
                                  home=full_h, away=full_a,
                                  importance=src.get("importance_by_code", {"CL": 3}).get(code, 2),
                                  detail=f"matchday {m.get('matchday')}", uid=f"fd-{m['id']}"))
    return out


def _split_chess_tour(name):
    """Split 'Prague Festival 2027 | Masters' or 'FIDE Rapid & Blitz - Open' into (base, section)."""
    text = " ".join(str(name or "").split())
    if "|" in text:
        base, sec = text.split("|", 1)
        return base.strip(), sec.strip()
    m = re.match(
        r"^(.*?)\s*[-–—]\s*(Open|Women'?s?|Masters|Challengers|Futures|Section\s+[A-Z0-9]+|Group\s+[A-Z0-9]+)\s*$",
        text,
        re.I,
    )
    if m and m.group(1).strip():
        return m.group(1).strip(), m.group(2).strip()
    return text, ""


def _summarize_round_names(names):
    """Collapse ['Round 1', 'Round 2', ..., 'Round 9'] -> 'Rounds 1-9'; keep distinct labels compact."""
    unique = list(dict.fromkeys(" ".join(str(n or "").split()) for n in names if n))
    if not unique:
        return ""
    if len(unique) == 1:
        return unique[0]
    nums, others = [], []
    for n in unique:
        m = re.fullmatch(r"(?:Round|Rd\.?)\s*(\d+)", n, re.I)
        if m:
            nums.append(int(m.group(1)))
        else:
            others.append(n)
    parts = []
    if nums:
        nums = sorted(set(nums))
        ranges, start, prev = [], nums[0], nums[0]
        for x in nums[1:]:
            if x == prev + 1:
                prev = x
            else:
                ranges.append(f"{start}" if start == prev else f"{start}-{prev}")
                start = prev = x
        ranges.append(f"{start}" if start == prev else f"{start}-{prev}")
        label = "Round" if len(nums) == 1 else "Rounds"
        parts.append(f"{label} {', '.join(ranges)}")
    parts.extend(others[:3])
    if len(others) > 3:
        parts.append(f"+{len(others) - 3} more")
    return ", ".join(parts)


def _format_date_span(start_ist, end_ist):
    if start_ist.date() == end_ist.date():
        return start_ist.strftime("%d %b")
    if start_ist.month == end_ist.month and start_ist.year == end_ist.year:
        return f"{start_ist.day}-{end_ist.strftime('%d %b')}"
    return f"{start_ist.strftime('%d %b')} - {end_ist.strftime('%d %b')}"


def fetch_lichess(src, ws, we):
    """Keep a broadcast if tier >= min_tier, OR its name matches tour_regex,
    OR its featured players match player_regex. (Lichess tiers: 3 normal, 4 high, 5 best.)
    When group_rounds is true (default), collapses multi-section / multi-round broadcasts
    of the same tournament into a single clean event."""
    min_tier = src.get("min_tier", 5)
    name_re, player_re = src.get("tour_regex"), src.get("player_regex")
    group_rounds = src.get("group_rounds", True)
    raw = []
    for obj in http_ndjson("https://lichess.org/api/broadcast", {"nb": src.get("count", 60)},
                           {"Accept": "application/x-ndjson"}):
        tour = obj.get("tour", {})
        tour_name = tour.get("name", "Chess")
        players = str((tour.get("info") or {}).get("players", ""))
        top = tour.get("tier", 0) >= min_tier
        keep = (top
                or bool(name_re and re.search(name_re, tour_name, re.I))
                or bool(player_re and re.search(player_re, players, re.I)))
        if not keep:
            continue
        rounds = obj.get("rounds") or ([obj["round"]] if obj.get("round") else [])
        base_name, section = _split_chess_tour(tour_name)
        for rd in rounds:
            if not rd.get("startsAt"):
                continue
            when = datetime.fromtimestamp(rd["startsAt"] / 1000, tz=UTC)
            if not (ws <= when <= we):
                continue
            raw.append({
                "base": base_name,
                "section": section,
                "tour_name": tour_name,
                "round_name": rd.get("name", ""),
                "when": when,
                "top": top,
                "players": players,
                "url": rd.get("url") or tour.get("url", ""),
                "rd_id": rd.get("id"),
            })

    if not group_rounds:
        return [
            make_event(
                src,
                f"{r['tour_name']} - {r['round_name']}".strip(" -"),
                r["when"],
                competition=r["tour_name"],
                importance=3 if r["top"] else 2,
                detail=r["players"],
                url=r["url"],
                uid=f"li-{r['rd_id']}",
            )
            for r in raw
        ]

    groups = {}
    for r in raw:
        key = r["base"].lower()
        groups.setdefault(key, []).append(r)

    out = []
    for items in groups.values():
        items.sort(key=lambda r: r["when"])
        first, last = items[0], items[-1]
        base = first["base"]
        top = any(r["top"] for r in items)
        sections = list(dict.fromkeys(r["section"] for r in items if r["section"]))
        round_summary = _summarize_round_names([r["round_name"] for r in items])
        span = _format_date_span(first["when"].astimezone(IST), last["when"].astimezone(IST))
        players = next((r["players"] for r in items if r["players"]), "")

        if len(items) == 1 and not sections:
            title = f"{base} - {first['round_name']}".strip(" -")
            detail = players
            uid = f"li-{first['rd_id']}"
        else:
            title = base
            detail_parts = []
            if sections:
                detail_parts.append(f"Sections: {', '.join(sections)}")
            if round_summary:
                detail_parts.append(round_summary)
            detail_parts.append(span)
            if players:
                detail_parts.append(players)
            detail = " • ".join(detail_parts)
            uid = f"li-grp-{slug(base)}"

        out.append(make_event(
            src, title, first["when"],
            competition=base,
            importance=3 if top else 2,
            detail=detail,
            url=first["url"],
            uid=uid,
        ))
    return out


def _cf_division(name):
    if re.search(r"Div\.?\s*1\s*(\+|&|and)\s*Div\.?\s*2", name, re.I):
        return "Div. 1 + 2"
    m = re.search(r"Div\.?\s*(\d)", name, re.I)
    if m:
        return f"Div. {m.group(1)}"
    if re.search(r"\bGlobal\b", name, re.I):
        return "Global"
    if re.search(r"\bEducational\b", name, re.I):
        return "Educational"
    return ""


def _fmt_duration(seconds):
    if not seconds:
        return ""
    mins = int(seconds) // 60
    h, m = divmod(mins, 60)
    if h and m:
        return f"{h}h {m}m"
    if h:
        return f"{h}h"
    return f"{m}m"


def fetch_codeforces(src, ws, we):
    """Fetch upcoming Codeforces contests from the official API (no auth required)."""
    data = http_json("https://codeforces.com/api/contest.list", {"gym": "false"})
    if data.get("status") != "OK":
        raise RuntimeError(f"Codeforces API error: {data.get('comment', data.get('status'))}")
    out = []
    for c in data.get("result", []):
        if c.get("phase") not in ("BEFORE", "CODING"):
            continue
        start_ts = c.get("startTimeSeconds")
        if not start_ts:
            continue
        when = datetime.fromtimestamp(start_ts, tz=UTC)
        if not (ws <= when <= we):
            continue
        name = c.get("name", "Codeforces Contest")
        div = _cf_division(name)
        dur = _fmt_duration(c.get("durationSeconds"))
        ctype = c.get("type", "")
        detail_parts = [p for p in (div, dur, ctype) if p]
        imp = 3 if (re.search(r"Div\.?\s*1\b|Global Round", name, re.I)) else 2
        cid = c.get("id")
        out.append(make_event(
            src,
            name,
            when,
            competition="Codeforces",
            importance=imp,
            detail=" • ".join(detail_parts),
            url=f"https://codeforces.com/contest/{cid}" if cid else "https://codeforces.com/contests",
            uid=f"cf-{cid}",
        ))
    return out


# ---- astronomy computed locally (no website needed). Visibility is for YOUR location.
def fetch_astro(src, ws, we):
    import astronomy as A
    obs = A.Observer(src.get("lat", 28.61), src.get("lon", 77.21), src.get("height", 200))
    visible_only = src.get("visible_only", True)
    max_sep = src.get("conjunction_max_sep", 3.0)
    place = src.get("place", "India")
    t0 = A.Time.Make(ws.year, ws.month, ws.day, ws.hour, ws.minute, 0)
    utc = lambda t: t.Utc().replace(tzinfo=UTC)
    out = []

    def add(title, t, detail, uid, imp=2):
        when = utc(t) if hasattr(t, "Utc") else t
        if ws <= when <= we:
            out.append(make_event(src, title, when, detail=detail, uid=uid,
                                  competition="Sky events", importance=imp))

    # lunar eclipses (partial/total only; penumbral is not noticeable)
    e = A.SearchLunarEclipse(t0)
    while utc(e.peak) <= we:
        if e.kind in (A.EclipseKind.Partial, A.EclipseKind.Total):
            eq = A.Equator(A.Body.Moon, e.peak, obs, True, True)
            alt = A.Horizon(e.peak, obs, eq.ra, eq.dec, A.Refraction.Normal).altitude
            if alt > 0 or not visible_only:
                add(f"{e.kind.name} lunar eclipse", e.peak,
                    f"Moon {alt:.0f} deg above horizon at maximum from {place}" if alt > 0
                    else f"Not visible from {place}", f"lunar-{utc(e.peak):%Y%m%d}", 3)
        e = A.NextLunarEclipse(e.peak)

    # solar eclipses seen from the observer
    s = A.SearchLocalSolarEclipse(t0, obs)
    while utc(s.peak.time) <= we:
        if s.kind != A.EclipseKind.Penumbral and (s.peak.altitude > 0 or not visible_only):
            add(f"{s.kind.name} solar eclipse ({s.obscuration*100:.0f}% covered)", s.peak.time,
                f"Sun {s.peak.altitude:.0f} deg above horizon at maximum from {place}",
                f"solar-{utc(s.peak.time):%Y%m%d}", 3)
        s = A.NextLocalSolarEclipse(s.peak.time, obs)

    # planetary oppositions (best nights for Mars, Jupiter, Saturn)
    for body in (A.Body.Mars, A.Body.Jupiter, A.Body.Saturn):
        t = A.SearchRelativeLongitude(body, 0, t0)
        while utc(t) <= we:
            add(f"{body.name} at opposition", t, "Closest/brightest; visible all night", f"opp-{body.name}-{utc(t):%Y%m%d}")
            t = A.SearchRelativeLongitude(body, 0, t.AddDays(30))

    # Mercury / Venus greatest elongations
    for body in (A.Body.Mercury, A.Body.Venus):
        m = A.SearchMaxElongation(body, t0)
        while utc(m.time) <= we:
            add(f"{body.name} greatest elongation ({m.visibility.name.lower()} sky)", m.time,
                f"{m.elongation:.0f} deg from the Sun", f"elong-{body.name}-{utc(m.time):%Y%m%d}", 1)
            m = A.SearchMaxElongation(body, m.time.AddDays(5))

    # close planet-planet pairs (sampled every 3 h; both must be clear of the Sun's glare)
    bodies = [A.Body.Mercury, A.Body.Venus, A.Body.Mars, A.Body.Jupiter, A.Body.Saturn]
    steps = int((we - ws).total_seconds() // (3 * 3600)) + 1
    series = {}
    for i in range(steps):
        t = t0.AddDays(i / 8)
        vec = {b: A.GeoVector(b, t, True) for b in bodies + [A.Body.Sun]}
        series[i] = (t, vec)
    for a_i, b1 in enumerate(bodies):
        for b2 in bodies[a_i + 1:]:
            sep = [A.AngleBetween(series[i][1][b1], series[i][1][b2]) for i in range(steps)]
            for i in range(1, steps - 1):
                if sep[i] < sep[i - 1] and sep[i] <= sep[i + 1] and sep[i] < max_sep:
                    t, vec = series[i]
                    if min(A.AngleBetween(vec[b], vec[A.Body.Sun]) for b in (b1, b2)) < 15:
                        continue
                    add(f"{b1.name}-{b2.name} conjunction ({sep[i]:.1f} deg apart)", t,
                        "Close naked-eye planet pair", f"conj-{b1.name}-{b2.name}-{utc(t):%Y%m%d}")
    return out


ADAPTERS = {
    "ics": fetch_ics,
    "f1": fetch_f1,
    "football": fetch_football,
    "lichess": fetch_lichess,
    "codeforces": fetch_codeforces,
    "astro": fetch_astro,
}


# ----------------------------------------------------------------- orchestration
def run(config, days=60, only=None, now=None, previous=None):
    now = now or datetime.now(UTC)
    ws, we = now - timedelta(hours=3), now + timedelta(days=days)
    lo, hi = iso_utc(ws), iso_utc(we)
    sources = yaml.safe_load(Path(config).read_text(encoding="utf-8"))["sources"]
    prev_events = (previous or {}).get("events", [])
    events, report = [], {}
    for src in sources:
        sid = src["id"]
        if only and sid != only:
            continue
        if not src.get("enabled", True):
            report[sid] = {"status": "disabled", "count": 0}
            continue
        try:
            got = ADAPTERS[src["type"]](src, ws, we)
            for e in got:
                e["title"] = clean_title(src, e["title"])
            got = [e for e in got if passes_filters(src, e["title"]) and lo <= e["start"] <= hi]
            report[sid] = {"status": "ok", "count": len(got)}
        except Exception as e:  # keep last good data for this source
            got = [dict(p, stale=True) for p in prev_events if p["source"] == sid and lo <= p["start"] <= hi]
            status = "skipped" if isinstance(e, SkipSource) else "error"
            report[sid] = {"status": status, "count": len(got), "note": str(e)[:200]}
        events += got

    seen, final = set(), []
    for e in sorted(events, key=lambda e: (e["start"], e["title"])):
        if not (lo <= e["start"] <= hi):
            continue
        k = (re.sub(r"\W+", "", e["title"].lower()), e["start"])
        if k in seen:
            continue
        seen.add(k)
        final.append(e)
    return {"generated_at": iso_utc(now), "timezone_display": "Asia/Kolkata",
            "window_days": days, "sources": report, "events": final}


def build_site(result, outdir, upcoming_days=14):
    """Write a static, GitHub-Pages-friendly API. Shards contain only events (no timestamps),
    so a file changes (and gets committed) only when its own data changes."""
    out = Path(outdir)
    for sub in ("category", "competition", "team"):
        shutil.rmtree(out / sub, ignore_errors=True)

    def dump(rel, obj):
        p = out / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    events = result["events"]
    cats, comps, teams, names = {}, {}, {}, {}
    for e in events:
        cats.setdefault(e["category"], []).append(e)
        comps.setdefault(e["competition_id"], []).append(e)
        for side, tid in zip((e["home"], e["away"]), e["teams"]):
            names[tid] = side
            teams.setdefault(tid, []).append(e)

    horizon = iso_utc(datetime.fromisoformat(result["generated_at"].replace("Z", "+00:00"))
                      + timedelta(days=upcoming_days))
    dump("events.json", result)
    dump("upcoming.json", [e for e in events if e["start"] <= horizon])
    for k, v in cats.items():
        dump(f"category/{k}.json", v)
    for k, v in comps.items():
        dump(f"competition/{k}.json", v)
    for k, v in teams.items():
        dump(f"team/{k}.json", v)
    (out / ".nojekyll").write_text("", encoding="utf-8")

    index = {
        "generated_at": result["generated_at"], "window_days": result["window_days"],
        "timezone_display": "Asia/Kolkata",
        "files": {"all": "events.json", "upcoming": "upcoming.json"},
        "sources": result["sources"],
        "categories": [{"id": k, "count": len(v), "file": f"category/{k}.json"}
                       for k, v in sorted(cats.items())],
        "competitions": [{"id": k, "name": v[0]["competition"], "category": v[0]["category"],
                          "count": len(v), "max_importance": max(e["importance"] for e in v),
                          "file": f"competition/{k}.json"} for k, v in sorted(comps.items())],
        "teams": [{"id": k, "name": names[k], "count": len(v),
                   "competitions": sorted({e["competition"] for e in v}), "file": f"team/{k}.json"}
                  for k, v in sorted(teams.items())],
    }
    dump("index.json", index)
    return index


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="sources.yml")
    ap.add_argument("--site", default="docs", help="output folder (publish this with GitHub Pages)")
    ap.add_argument("--days", type=int, default=60)
    ap.add_argument("--only")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    prev = None
    prev_path = Path(a.site) / "events.json"
    if prev_path.exists():
        try:
            prev = json.loads(prev_path.read_text(encoding="utf-8"))
        except Exception:
            pass
    result = run(a.config, a.days, a.only, previous=prev)

    print(f"\n{'source':<22}{'status':<10}{'events':>6}  note")
    for sid, r in result["sources"].items():
        print(f"{sid:<22}{r['status']:<10}{r['count']:>6}  {r.get('note','')}")
    print(f"\n{len(result['events'])} events in next {a.days} days")
    for e in result["events"][:8]:
        print(f"  {e['start_ist']:<17} [{e['category']}] {e['title']}")

    if not a.dry_run:
        idx = build_site(result, a.site)
        print(f"\nwrote {a.site}/ : {len(idx['categories'])} categories, "
              f"{len(idx['competitions'])} competitions, {len(idx['teams'])} teams")
    attempted = [r for r in result["sources"].values() if r["status"] != "disabled"]
    if attempted and not any(r["status"] == "ok" for r in attempted):
        sys.exit(1)


if __name__ == "__main__":
    main()
