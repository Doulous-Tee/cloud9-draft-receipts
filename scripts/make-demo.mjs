// Generates a SYNTHETIC demo dataset (fictional teams and players) so the app can be
// tried without the licensed GRID data. Deterministic: same seed, same output.
// Usage: node scripts/make-demo.mjs > web/demo/drafts.json
import { DRAFT_ORDER } from "../web/core/draft.js";

const SEED = 9;
let s = SEED;
function rand() { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }
function weighted(items) {
  const total = items.reduce((t, [, w]) => t + w, 0);
  let r = rand() * total;
  for (const [x, w] of items) { if ((r -= w) <= 0) return x; }
  return items[items.length - 1][0];
}

const POOL = {
  top: ["Aatrox", "Ambessa", "Gnar", "K'Sante", "Jax", "Rumble", "Renekton", "Sion", "Gragas", "Camille", "Ornn", "Jayce", "Fiora", "Irelia", "Kennen", "Malphite", "Mordekaiser", "Riven", "Shen", "Yorick"],
  jungle: ["Vi", "Xin Zhao", "Sejuani", "Wukong", "Maokai", "Lee Sin", "Nidalee", "Skarner", "Pantheon", "Viego", "Poppy", "Trundle", "Elise", "Graves", "Ivern", "Jarvan IV", "Kindred", "Nocturne", "Rek'Sai", "Zac"],
  mid: ["Azir", "Orianna", "Taliyah", "Sylas", "Ahri", "Yone", "Corki", "Aurora", "Hwei", "Viktor", "Syndra", "Ryze", "Akali", "Galio", "LeBlanc", "Lissandra", "Tristana", "Twisted Fate", "Vex", "Zoe"],
  bot: ["Kai'Sa", "Varus", "Ezreal", "Xayah", "Jhin", "Ashe", "Kalista", "Zeri", "Corki", "Caitlyn", "Sivir", "Smolder", "Aphelios", "Draven", "Jinx", "Lucian", "Miss Fortune", "Nilah", "Senna", "Samira"],
  support: ["Rell", "Nautilus", "Rakan", "Alistar", "Braum", "Leona", "Renata Glasc", "Poppy", "Neeko", "Lulu", "Bard", "Thresh", "Blitzcrank", "Janna", "Karma", "Milio", "Pyke", "Seraphine", "Taric", "Yuumi"],
};
const ROLES = ["top", "jungle", "mid", "bot", "support"];

// Fictional teams. Each player has a comfort pool with weights (tendencies baked in for the demo).
function team(name, handles, comfort) {
  return { name, players: ROLES.map((role, i) => ({ name: handles[i], role, comfort: comfort[i] })) };
}
const TEAMS = [
  team("Skyline Seven", ["Ridge", "Talon", "Lumen", "Arrow", "Haven"], [
    [["K'Sante", 6], ["Gnar", 4], ["Rumble", 2]],
    [["Xin Zhao", 5], ["Vi", 4], ["Skarner", 2]],
    [["Taliyah", 7], ["Azir", 5], ["Sylas", 2]],
    [["Kai'Sa", 6], ["Varus", 4], ["Xayah", 2]],
    [["Rell", 6], ["Rakan", 4], ["Nautilus", 2]],
  ]),
  team("Harbor Wolves", ["Crag", "Moss", "Vesper", "Quill", "Anchor"], [
    [["Aatrox", 5], ["Renekton", 4], ["Jax", 3]],
    [["Sejuani", 6], ["Maokai", 4], ["Wukong", 2]],
    [["Orianna", 6], ["Ahri", 4], ["Hwei", 2]],
    [["Ezreal", 5], ["Jhin", 4], ["Ashe", 3]],
    [["Alistar", 5], ["Braum", 4], ["Leona", 3]],
  ]),
  team("Northwind", ["Bolt", "Fern", "Echo", "Glint", "Pillar"], [
    [["Jayce", 5], ["Camille", 4], ["Gragas", 3]],
    [["Lee Sin", 6], ["Nidalee", 4], ["Viego", 2]],
    [["Yone", 5], ["Corki", 4], ["Aurora", 3]],
    [["Zeri", 5], ["Kalista", 4], ["Caitlyn", 3]],
    [["Renata Glasc", 5], ["Neeko", 4], ["Thresh", 3]],
  ]),
  team("Ember Circuit", ["Forge", "Wisp", "Cinder", "Spark", "Shield"], [
    [["Ornn", 5], ["Sion", 4], ["Ambessa", 3]],
    [["Pantheon", 5], ["Trundle", 4], ["Poppy", 3]],
    [["Viktor", 5], ["Syndra", 4], ["Ryze", 3]],
    [["Smolder", 5], ["Sivir", 4], ["Varus", 3]],
    [["Lulu", 5], ["Bard", 4], ["Braum", 3]],
  ]),
];

function pickFor(player, used) {
  const comfort = player.comfort.filter(([c]) => !used.has(c));
  const others = POOL[player.role].filter((c) => !used.has(c) && !comfort.some(([x]) => x === c)).map((c) => [c, 0.15]);
  const fallback = others.length || comfort.length ? [] : Object.values(POOL).flat().filter((c) => !used.has(c)).map((c) => [c, 1]);
  return weighted([...comfort, ...others, ...fallback]);
}

function banFor(opponent, used, banBias) {
  const biased = banBias.filter(([c]) => !used.has(c));
  const comfort = opponent.players.flatMap((p) => p.comfort.slice(0, 2)).filter(([c]) => !used.has(c)).map(([c, w]) => [c, w / 3]);
  const anyLeft = Object.values(POOL).flat().filter((c) => !used.has(c)).map((c) => [c, 0.1]);
  return weighted([...biased, ...comfort, ...anyLeft]);
}

// Each team has a "known" ban habit. Harbor Wolves' Azir ban is real; the "always" claim is the myth.
const BAN_BIAS = {
  "Skyline Seven": [["Orianna", 6], ["Sejuani", 4]],
  "Harbor Wolves": [["Azir", 3], ["Taliyah", 3], ["Kalista", 2]],
  Northwind: [["Rell", 4], ["Corki", 3]],
  "Ember Circuit": [["Yone", 4], ["Ezreal", 3]],
};

const games = [];
let seriesId = 900100;
let day = new Date(Date.UTC(2026, 5, 1));
for (let round = 0; round < 4; round++) {
  for (let i = 0; i < TEAMS.length; i++) {
    for (let j = i + 1; j < TEAMS.length; j++) {
      seriesId += 1;
      day = new Date(day.getTime() + 2 * 86400000);
      const bestOf = round % 2 === 0 ? 3 : 5;
      const need = Math.ceil(bestOf / 2);
      const wins = { [TEAMS[i].name]: 0, [TEAMS[j].name]: 0 };
      const locked = new Set();
      let blue = rand() < 0.5 ? TEAMS[i] : TEAMS[j];
      for (let g = 1; wins[TEAMS[i].name] < need && wins[TEAMS[j].name] < need; g++) {
        const red = blue === TEAMS[i] ? TEAMS[j] : TEAMS[i];
        const used = new Set(locked);
        const actions = [];
        const players = { blue: [], red: [] };
        const sideTeam = { blue, red };
        const remainingRoles = { blue: [...ROLES], red: [...ROLES] };
        for (const s0 of DRAFT_ORDER) {
          const step = { ...s0, side: s0.drafter === "first" ? "blue" : "red" }; // demo: blue drafts first (2025 rule)
          const me = sideTeam[step.side];
          const opp = sideTeam[step.side === "blue" ? "red" : "blue"];
          let champion;
          if (step.type === "ban") {
            champion = banFor(opp, used, BAN_BIAS[me.name]);
          } else {
            const role = remainingRoles[step.side].splice(Math.floor(rand() * remainingRoles[step.side].length), 1)[0];
            const player = me.players.find((p) => p.role === role);
            champion = pickFor(player, used);
            players[step.side].push({ name: player.name, role, champion });
          }
          used.add(champion);
          actions.push({ side: step.side, type: step.type, champion, order: step.index });
        }
        for (const a of actions) if (a.type === "pick") locked.add(a.champion);
        const winner = rand() < 0.5 ? "blue" : "red";
        wins[sideTeam[winner].name] += 1;
        const byRole = (ps) => ROLES.map((r) => ps.find((p) => p.role === r));
        games.push({
          seriesId: String(seriesId), gameNumber: g, bestOf,
          date: day.toISOString().slice(0, 10), tournament: "Demo League (synthetic)",
          blue: { team: blue.name, players: byRole(players.blue) },
          red: { team: red.name, players: byRole(players.red) },
          actions, winner,
        });
        blue = sideTeam[winner === "blue" ? "red" : "blue"]; // loser picks side; assume they take blue
      }
    }
  }
}
process.stdout.write(JSON.stringify({ source: "synthetic-demo", note: "Fictional teams and players generated by scripts/make-demo.mjs. Not real match data.", games }, null, 1) + "\n");
