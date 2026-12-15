"""Offline tests: no network. Run: python test_offline.py"""
import os
from datetime import datetime, timedelta, timezone
import fetch

os.environ["FOOTBALL_DATA_KEY"] = "dummy"
os.environ["NO_SLEEP"] = "1"
UTC = timezone.utc
ws, we = datetime(2027, 1, 1, tzinfo=UTC), datetime(2027, 4, 1, tzinfo=UTC)

F1 = {"MRData": {"RaceTable": {"Races": [{
    "round": "1", "raceName": "Bahrain Grand Prix", "date": "2027-03-14", "time": "15:00:00Z",
    "Circuit": {"Location": {"locality": "Sakhir", "country": "Bahrain"}},
    "Qualifying": {"date": "2027-03-13", "time": "16:00:00Z"},
    "FirstPractice": {"date": "2027-03-12", "time": "11:30:00Z"}}]}}}
FD = {"competition": {"name": "Premier League"}, "matches": [
    {"id": 1, "utcDate": "2027-01-02T15:00:00Z", "matchday": 20,
     "homeTeam": {"name": "Arsenal FC", "shortName": "Arsenal"}, "awayTeam": {"name": "Chelsea FC", "shortName": "Chelsea"}},
    {"id": 2, "utcDate": "2027-01-03T15:00:00Z", "matchday": 20,
     "homeTeam": {"name": "Fulham FC", "shortName": "Fulham"}, "awayTeam": {"name": "Brentford FC", "shortName": "Brentford"}}]}
LI = [{"tour": {"name": "Candidates 2027", "tier": 5}, "round": {"id": "r1", "name": "Round 1", "startsAt": 1800000000000, "url": "https://lichess.org/x"}},
      {"tour": {"name": "Minor Open", "tier": 3}, "round": {"id": "r2", "name": "Round 1", "startsAt": 1800000000000}}]

fetch.http_json = lambda url, params=None, headers=None: F1 if "jolpi" in url else FD
fetch.http_ndjson = lambda *a, **k: LI

def src(**kw):
    return {"id": "t", "category": "c", **kw}

f1 = fetch.fetch_f1(src(type="f1"), ws, we)
assert [e["title"] for e in f1] == ["F1: Bahrain Grand Prix - Qualifying", "F1: Bahrain Grand Prix - Race"], f1
assert f1[0]["start_ist"] == "2027-03-13 21:30", f1[0]       # 16:00Z -> 21:30 IST

fb = fetch.fetch_football(src(competitions=["PL"], teams=["arsenal"]), ws, we)
assert len(fb) == 1 and fb[0]["title"] == "Arsenal vs Chelsea" and fb[0]["start_ist"] == "2027-01-02 20:30", fb
assert len(fetch.fetch_football(src(competitions=["PL"]), ws, we)) == 2
assert fb[0]["home"] == "Arsenal FC" and fb[0]["teams"] == ["arsenal", "chelsea"], fb[0]
assert fb[0]["competition"] == "Premier League" and fb[0]["competition_id"] == "premier-league", fb[0]

li = fetch.fetch_lichess(src(min_tier=4), ws, we)
assert len(li) == 1 and "Candidates" in li[0]["title"], li
li2 = fetch.fetch_lichess(src(min_tier=5, tour_regex="Minor"), ws, we)      # tier 5 OR name match
assert len(li2) == 2, li2
assert len(fetch.fetch_lichess(src(min_tier=5), ws, we)) == 1               # default: best tier only
LI[1]["tour"]["info"] = {"players": "Magnus Carlsen, Hikaru Nakamura"}
assert len(fetch.fetch_lichess(src(min_tier=5, player_regex="Carlsen"), ws, we)) == 2

ics = fetch.fetch_ics(src(url="file:sample/sample.ics"), ws, we)
assert len(ics) == 5 and any(e["all_day"] for e in ics), ics

ast = fetch.fetch_astro(src(type="astro"), datetime(2027, 1, 1, tzinfo=UTC), datetime(2027, 12, 31, tzinfo=UTC))
titles = " | ".join(e["title"] for e in ast)
assert "Mars at opposition" in titles and "Venus-Mars conjunction" in titles and "Partial solar eclipse" in titles, titles

# title cleanup (Criccal style)
c = {"strip_emoji": True, "title_sub": [r"(ODI|T20I|Test) \d+$", r"\1"]}
assert fetch.clean_title(c, "\U0001F3CF India vs Sri Lanka, ODI 5092") == "India vs Sri Lanka, ODI"

# static site: shards by category / competition / team
import tempfile, json, pathlib
site = pathlib.Path(tempfile.mkdtemp())
res = {"generated_at": "2027-01-01T00:00:00Z", "window_days": 60, "sources": {}, "events": f1 + fb + li}
idx = fetch.build_site(res, site)
assert (site / "team/arsenal.json").exists() and (site / "competition/premier-league.json").exists()
assert (site / "category/c.json").exists() and (site / "upcoming.json").exists()
assert any(x["id"] == "arsenal" and x["name"] == "Arsenal FC" for x in idx["teams"]), idx["teams"]
assert json.loads((site / "team/arsenal.json").read_text())[0]["title"] == "Arsenal vs Chelsea"
fetch.build_site(res, site)                                   # rebuild: stale shards removed
res["events"] = f1
fetch.build_site(res, site)
assert not (site / "team/arsenal.json").exists()

# failure keeps previous data + skip handling
os.environ.pop("FOOTBALL_DATA_KEY")
prev = {"events": [{"source": "football", "title": "Old", "start": "2027-01-05T00:00:00Z", "category": "football"}]}
import tempfile, pathlib
cfg = pathlib.Path(tempfile.mkdtemp()) / "s.yml"
cfg.write_text("sources:\n - {id: football, type: football, category: football, competitions: [PL]}\n")
out = fetch.run(cfg, days=60, now=datetime(2027, 1, 1, tzinfo=UTC), previous=prev)
assert out["sources"]["football"]["status"] == "skipped" and out["events"][0]["stale"], out
print("all offline tests passed")
