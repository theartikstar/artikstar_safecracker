/*
 * season.js — the season scoreboard, saved in data/season.json.
 *
 * Shape of the file:
 * {
 *   "teamWins": { "Red Rockets": 3, "Blue Lightning": 2 },
 *   "players": {
 *     "ani": {                      <- name in lowercase = the key
 *       "name": "Ani",
 *       "tests":  [ { "date": "...", "wpm": 18.2, "acc": 96.5, "skill": 16.3, "list": "home-row" } ],
 *       "rounds": [ { "date": "...", "acc": 94.0 } ]
 *     }
 *   },
 *   "rounds": [ { "date": "...", "winner": "Red Rockets", "teams": ["Red Rockets", "Blue Lightning"] } ]
 * }
 * You can open this file in VS Code to read it, or delete it to start a new season.
 */
const fs = require('fs');
const path = require('path');

const FILE = process.env.SEASON_FILE || path.join(__dirname, '..', 'data', 'season.json');
const MAX_HISTORY = 50; // keep the last 50 tests / rounds per kid

let data = load();

function load() {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return { teamWins: d.teamWins || {}, players: d.players || {}, rounds: d.rounds || [] };
  } catch (e) {
    return { teamWins: {}, players: {}, rounds: [] };
  }
}

function save() {
  // Write to a temp file then rename, so a crash can't leave half a file.
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE);
}

const keyOf = (name) => String(name).trim().toLowerCase();

function playerRecord(name) {
  const k = keyOf(name);
  if (!data.players[k]) data.players[k] = { name, tests: [], rounds: [] };
  return data.players[k];
}

/** The most recent saved test for a kid, or null. */
function lastTest(name) {
  const p = data.players[keyOf(name)];
  return p && p.tests.length ? p.tests[p.tests.length - 1] : null;
}

/** The most recent saved round accuracy for a kid, or null. */
function lastRoundAcc(name) {
  const p = data.players[keyOf(name)];
  return p && p.rounds.length ? p.rounds[p.rounds.length - 1].acc : null;
}

function addTest(name, result) {
  const p = playerRecord(name);
  p.tests.push({ date: new Date().toISOString(), ...result });
  p.tests = p.tests.slice(-MAX_HISTORY);
  save();
}

function addRoundAcc(name, acc) {
  const p = playerRecord(name);
  p.rounds.push({ date: new Date().toISOString(), acc });
  p.rounds = p.rounds.slice(-MAX_HISTORY);
}

function addTeamWin(winnerName, teamNames) {
  data.teamWins[winnerName] = (data.teamWins[winnerName] || 0) + 1;
  data.rounds.push({ date: new Date().toISOString(), winner: winnerName, teams: teamNames });
  data.rounds = data.rounds.slice(-500);
  save();
}

/** Small summary for the host screen. */
function summary() {
  const players = Object.values(data.players).map((p) => {
    const t = p.tests[p.tests.length - 1];
    return { name: p.name, tests: p.tests.length, last: t || null, rounds: p.rounds.length };
  });
  players.sort((a, b) => a.name.localeCompare(b.name));
  return { teamWins: data.teamWins, roundsPlayed: data.rounds.length, players };
}

module.exports = { lastTest, lastRoundAcc, addTest, addRoundAcc, addTeamWin, summary, save };
