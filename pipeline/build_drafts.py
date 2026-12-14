#!/usr/bin/env python3
"""Build derived/drafts.json from the official GRID LoL feeds (Sky's The Limit 2026 starter repo).

The data is licensed to registered hackathon participants only. This script reads it from a local
clone (STL_DATA_DIR, default ../stl-hackathon-2026-grid-starter) and writes the normalized drafts to
derived/ which is git-ignored. Never commit or host the output.

For each feed session it keeps the LAST envelope that carries a full series state (that state holds
every game's teams, players, champions and draftActions), then joins it with meta/games.csv
(validity, patch, game number, start time) and lol/series.csv (event name).

Usage: python3 pipeline/build_drafts.py [--limit N] [--workers N] [--out derived/drafts.json]
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

try:  # Python 3.14+
    from compression import zstd as _zstd  # type: ignore

    def open_zst(path):
        return _zstd.open(path, "rt", encoding="utf-8")
except ImportError:  # Python <= 3.13
    import zstandard

    def open_zst(path):
        return zstandard.open(path, "rt", encoding="utf-8")

ROOT = pathlib.Path(__file__).resolve().parent.parent
ROLES = ["top", "jungle", "mid", "bot", "support"]  # GRID lists LoL players in this order (verified by sanity check)
FULL_MARKER = '"includesFullState": true'
FULL_MARKER_COMPACT = '"includesFullState":true'


def data_dir() -> pathlib.Path:
    return pathlib.Path(os.environ.get("STL_DATA_DIR", ROOT.parent / "stl-hackathon-2026-grid-starter"))


def last_full_states(path) -> list[dict]:
    """Return the last full seriesState of each feed session in a file (usually one)."""
    states: list[dict] = []
    current_line = None
    with open_zst(path) as fh:
        for line in fh:
            if '"grid-started-feed"' in line and current_line is not None:
                states.append(current_line)  # a new session starts; keep the previous session's last full state
                current_line = None
            if FULL_MARKER in line or FULL_MARKER_COMPACT in line:
                current_line = line
    if current_line is not None:
        states.append(current_line)
    out = []
    for raw in states:
        env = json.loads(raw)
        full = [e for e in env["events"] if e.get("includesFullState") and e.get("seriesState")]
        if full:
            out.append(full[-1]["seriesState"])
    return out


def best_of(fmt: str | None) -> int | None:
    if not fmt:
        return None
    digits = "".join(ch for ch in str(fmt) if ch.isdigit())
    return int(digits) if digits else None


def normalize_series(state: dict, series_id: str, meta_games: dict, team_names: dict, event: str) -> list[dict]:
    """Turn one full series state into normalized game records (see web/core/tendencies.js)."""
    games_out = []
    bo = best_of(state.get("format"))
    for game in state.get("games") or []:
        meta = meta_games.get(game.get("id"))
        if not meta or meta["finished"] != "True" or meta["session_valid"] != "True":
            continue
        teams = game.get("teams") or []
        if len(teams) != 2:
            continue
        by_side = {t.get("side"): t for t in teams}
        if set(by_side) != {"blue", "red"}:
            continue
        side_of_team = {str(t["id"]): t["side"] for t in teams}
        rec = {
            "seriesId": series_id,
            "gameId": game["id"],
            "gameNumber": int(meta["game_number"]),
            "bestOf": bo,
            "date": meta["started_at"][:10],
            "patch": meta["patch"] or None,
            "tournament": event,
            "winner": None,
            "actions": [],
            "quality": [],
        }
        for side in ("blue", "red"):
            t = by_side[side]
            players = t.get("players") or []
            if len(players) != 5:
                rec["quality"].append(f"{side}: {len(players)} players")
            rec[side] = {
                "teamId": str(t["id"]),
                "team": team_names.get(str(t["id"]), t.get("name")),
                "players": [
                    {"name": (p.get("name") or "").strip(), "role": ROLES[i] if i < 5 and len(players) == 5 else None,
                     "champion": (p.get("character") or {}).get("name")}
                    for i, p in enumerate(players)
                ],
            }
            if t.get("won"):
                rec["winner"] = side
        actions = sorted(game.get("draftActions") or [], key=lambda a: a.get("sequenceNumber", 0))
        for a in actions:
            side = side_of_team.get(str((a.get("drafter") or {}).get("id")))
            name = (a.get("draftable") or {}).get("name")
            if side is None or a.get("type") not in ("ban", "pick"):
                rec["quality"].append("unmapped draft action")
                continue
            rec["actions"].append({"side": side, "type": a["type"], "champion": name, "order": int(a.get("sequenceNumber", 0)) - 1})
        if len(rec["actions"]) != 20:
            rec["quality"].append(f"{len(rec['actions'])} draft actions")
        # cross-check: the drafted picks must be exactly the champions the players played
        for side in ("blue", "red"):
            picked = sorted(a["champion"] for a in rec["actions"] if a["side"] == side and a["type"] == "pick")
            played = sorted(p["champion"] for p in rec[side]["players"] if p["champion"])
            if rec["actions"] and picked != played:
                rec["quality"].append(f"{side}: picks != played champions")
        if not rec["quality"]:
            del rec["quality"]
        games_out.append(rec)
    return games_out


def load_meta(ddir: pathlib.Path):
    meta_games = {}
    with open(ddir / "meta" / "games.csv", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row["title"] == "lol":
                meta_games[row["game_id"]] = row
    team_names = {}
    with open(ddir / "meta" / "teams.csv", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            if row["title"] == "lol":
                team_names[row["team_id"]] = row["name"]
    series = []
    with open(ddir / "lol" / "series.csv", newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            series.append(row)
    return meta_games, team_names, series


def _process(args):
    path, series_id, event, meta_games, team_names = args
    try:
        out = []
        for state in last_full_states(path):
            out.extend(normalize_series(state, series_id, meta_games, team_names, event))
        return series_id, out, None
    except Exception as exc:  # report and keep going; one bad file shouldn't sink the build
        return series_id, [], f"{type(exc).__name__}: {exc}"


def build(ddir: pathlib.Path, limit: int | None = None, workers: int = 4):
    meta_games, team_names, series = load_meta(ddir)
    if limit:
        series = series[:limit]
    jobs = [(ddir / s["file"], s["series_id"], s["event"], meta_games, team_names) for s in series]
    games, errors = [], []
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for sid, out, err in pool.map(_process, jobs, chunksize=4):
            if err:
                errors.append({"seriesId": sid, "error": err})
            games.extend(out)
    # de-duplicate games that appear in two sessions: keep the record with the most draft actions
    best = {}
    for g in games:
        k = g["gameId"]
        if k not in best or len(g["actions"]) > len(best[k]["actions"]):
            best[k] = g
    games = sorted(best.values(), key=lambda g: (g["date"], g["seriesId"], g["gameNumber"]))
    return games, errors


def infer_roles(games: list[dict]) -> dict:
    """GRID does not label LoL roles, and its player order is not always top-jungle-mid-bot-support.
    1) Learn how often each champion is played in each role from the player order (right in most games).
    2) Per game, assign the 5 roles to a team's 5 players by the permutation with the highest
       champion-role likelihood.
    3) Per player, take the majority role over all their games (pros rarely swap roles) and apply it
       when it is clear (>= 60% of their games), as long as the team still fields 5 distinct roles."""
    import itertools
    import math
    from collections import Counter, defaultdict

    champ_role = defaultdict(Counter)
    for g in games:
        for side in ("blue", "red"):
            ps = g[side]["players"]
            if len(ps) == 5:
                for i, p in enumerate(ps):
                    champ_role[p["champion"]][ROLES[i]] += 1

    def logp(champ, role):
        c = champ_role.get(champ)
        total = sum(c.values()) if c else 0
        return math.log(((c[role] if c else 0) + 0.5) / (total + 2.5))

    perms = list(itertools.permutations(ROLES))

    def best_perm(ps):
        return max(perms, key=lambda perm: sum(logp(p["champion"], r) for p, r in zip(ps, perm)))

    per_player = defaultdict(Counter)
    for g in games:
        for side in ("blue", "red"):
            ps = g[side]["players"]
            if len(ps) != 5:
                continue
            for p, r in zip(ps, best_perm(ps)):
                p["role"] = r
                per_player[p["name"]][r] += 1
    reassigned = 0
    for g in games:
        for side in ("blue", "red"):
            ps = g[side]["players"]
            if len(ps) != 5:
                continue
            proposal = []
            for p in ps:
                c = per_player[p["name"]]
                role, n = c.most_common(1)[0]
                proposal.append(role if n / sum(c.values()) >= 0.6 else p["role"])
            if len(set(proposal)) == 5:
                for p, r in zip(ps, proposal):
                    reassigned += p["role"] != r
                    p["role"] = r
            for p in ps:
                p["roleSource"] = "inferred"
    return {"players": len(per_player), "reassignedByPlayerMajority": reassigned}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--limit", type=int, default=None, help="only the first N series (for quick tests)")
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    ap.add_argument("--out", default=str(ROOT / "derived" / "drafts.json"))
    args = ap.parse_args(argv)
    ddir = data_dir()
    if not (ddir / "lol" / "series.csv").exists():
        sys.exit(f"GRID data not found at {ddir}. Clone it (see README) or set STL_DATA_DIR.")
    games, errors = build(ddir, args.limit, args.workers)
    role_stats = infer_roles(games)
    print('roles:', role_stats)
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    flagged = sum(1 for g in games if g.get("quality"))
    payload = {
        "source": "grid",
        "note": "Derived from GRID official esports data under the Sky's The Limit 2026 hackathon licence. Do not redistribute.",
        "games": games,
        "errors": errors,
    }
    out.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {out}: {len(games)} games, {flagged} with quality flags, {len(errors)} file errors")


if __name__ == "__main__":
    main()
