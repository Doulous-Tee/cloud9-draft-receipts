"""Tests for pipeline/build_drafts.py using a tiny SYNTHETIC GRID-shaped feed (no licensed data)."""
import csv
import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "pipeline"))
import build_drafts as bd  # noqa: E402

ROLES_CHAMPS = {
    "T1": ["A1", "A2", "A3", "A4", "A5"],
    "T2": ["B1", "B2", "B3", "B4", "B5"],
}
ORDER = [("f", "ban")] + [("s", "ban"), ("f", "ban")] * 2 + [("s", "ban")] + [("f", "pick"), ("s", "pick"), ("s", "pick"), ("f", "pick"), ("f", "pick"), ("s", "pick")] + \
    [("s", "ban"), ("f", "ban"), ("s", "ban"), ("f", "ban")] + [("s", "pick"), ("f", "pick"), ("f", "pick"), ("s", "pick")]


def game_state(game_id, blue, first, winner):
    teams = []
    for tid in ("T1", "T2"):
        teams.append({
            "id": tid, "name": tid + " name", "side": "blue" if tid == blue else "red", "won": tid == winner,
            "players": [{"name": tid + "p" + str(i), "character": {"name": c}} for i, c in enumerate(ROLES_CHAMPS[tid])],
        })
    second = "T2" if first == "T1" else "T1"
    picks = {first: iter(ROLES_CHAMPS[first]), second: iter(ROLES_CHAMPS[second])}
    actions = []
    for n, (who, typ) in enumerate(ORDER, start=1):
        tid = first if who == "f" else second
        name = next(picks[tid]) if typ == "pick" else "Ban" + str(n)
        actions.append({"sequenceNumber": n, "type": typ, "drafter": {"id": tid, "type": "team"}, "draftable": {"name": name}})
    return {"id": game_id, "teams": teams, "draftActions": actions}


class PipelineTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = pathlib.Path(self.tmp.name)
        (d / "meta").mkdir()
        (d / "lol").mkdir()
        state = {"format": "best-of-3", "games": [game_state("g1", "T1", "T1", "T1"), game_state("g2", "T2", "T1", "T2"), game_state("g3", "T1", "T1", None)]}
        env_partial = {"id": "e1", "events": [{"type": "team-banned-character", "includesFullState": False}]}
        env_full = {"id": "e2", "events": [{"type": "series-ended-game", "includesFullState": True, "seriesState": state}]}
        import zstandard
        raw = (json.dumps({"events": [{"type": "grid-started-feed"}]}) + "\n" + json.dumps(env_partial) + "\n" + json.dumps(env_full) + "\n").encode()
        (d / "lol" / "events_1_grid.jsonl.zst").write_bytes(zstandard.ZstdCompressor().compress(raw))
        with open(d / "lol" / "series.csv", "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["series_id", "event", "stage", "scheduled_start", "teams", "file"])
            w.writerow(["1", "Test League", "Groups", "2026-01-01T00:00:00Z", "T1 vs T2", "lol/events_1_grid.jsonl.zst"])
        with open(d / "meta" / "games.csv", "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["title", "series_id", "game_id", "game_number", "patch", "started_at", "finished", "session_valid"])
            w.writerow(["lol", "1", "g1", "1", "26.1", "2026-01-01T01:00:00Z", "True", "True"])
            w.writerow(["lol", "1", "g2", "2", "26.1", "2026-01-01T02:00:00Z", "True", "True"])
            w.writerow(["lol", "1", "g3", "3", "26.1", "2026-01-01T03:00:00Z", "True", "False"])  # invalid session
        with open(d / "meta" / "teams.csv", "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["title", "team_id", "name"])
            w.writerow(["lol", "T1", "Team One"])
            w.writerow(["lol", "T2", "Team Two"])
        self.dir = d

    def tearDown(self):
        self.tmp.cleanup()

    def test_build_normalizes_games(self):
        games, errors = bd.build(self.dir, workers=1)
        self.assertEqual(errors, [])
        self.assertEqual([g["gameNumber"] for g in games], [1, 2])  # invalid game 3 dropped
        g1, g2 = games
        self.assertEqual(g1["blue"]["team"], "Team One")  # canonical name from meta/teams.csv
        self.assertEqual(g1["bestOf"], 3)
        self.assertEqual(g1["winner"], "blue")
        self.assertEqual(g1["blue"]["players"][1]["role"], "jungle")
        self.assertEqual(len(g1["actions"]), 20)
        self.assertNotIn("quality", g1)
        # game 2: Team One is RED but drafts first (2026 First Selection)
        self.assertEqual(g2["red"]["team"], "Team One")
        first_pick = min((a for a in g2["actions"] if a["type"] == "pick"), key=lambda a: a["order"])
        self.assertEqual(first_pick["side"], "red")
        self.assertEqual(g2["winner"], "blue")

    def test_quality_flags(self):
        st = game_state("g1", "T1", "T1", "T1")
        st["draftActions"] = st["draftActions"][:18]
        meta = {"g1": {"finished": "True", "session_valid": "True", "game_number": "1", "started_at": "2026-01-01", "patch": ""}}
        (rec,) = bd.normalize_series({"format": "best-of-1", "games": [st]}, "1", meta, {}, "E")
        self.assertIn("18 draft actions", rec["quality"])
        self.assertTrue(any("picks != played" in q for q in rec["quality"]))

    def test_infer_roles_fixes_nonstandard_player_order(self):
        def team(names, champs):
            return {"team": "X", "players": [{"name": n, "champion": c, "role": None} for n, c in zip(names, champs)]}
        std_names = ["t", "j", "m", "b", "s"]
        champs = ["TopC", "JgC", "MidC", "BotC", "SupC"]
        games = [{"blue": team(std_names, champs), "red": team([n + "2" for n in std_names], champs)} for _ in range(6)]
        # one team listed in a scrambled order (as GRID sometimes does)
        order = [3, 0, 4, 1, 2]
        games.append({"blue": team([std_names[i] for i in order], [champs[i] for i in order]), "red": team(std_names, champs)})
        bd.infer_roles(games)
        roles = {p["name"]: p["role"] for p in games[-1]["blue"]["players"]}
        self.assertEqual(roles, {"t": "top", "j": "jungle", "m": "mid", "b": "bot", "s": "support"})

    def test_best_of(self):
        self.assertEqual(bd.best_of("best-of-5"), 5)
        self.assertIsNone(bd.best_of(None))


if __name__ == "__main__":
    unittest.main()
