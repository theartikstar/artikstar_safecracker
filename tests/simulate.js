/*
 * tests/simulate.js — a pretend class! Runs the whole game with fake
 * players so you can check nothing is broken after editing the code.
 *
 *   npm test
 *
 * It starts the server on port 3999 (with a throw-away season file),
 * joins 7 fake kids, runs a short typing test, plays two rounds and
 * checks the results. It prints ✅ or ❌ for each check.
 */
const path = require('path');
const os = require('os');
process.env.PORT = 3999;
process.env.SEASON_FILE = path.join(os.tmpdir(), 'safecracker-test-season-' + Date.now() + '.json');

require('../server.js');
const { io } = require('socket.io-client');
const URL = 'http://localhost:3999';

let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  ✅ ' : '  ❌ ') + msg); if (!ok) failures++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));

async function main() {
  // ---------- host ----------
  const host = io(URL);
  let state = null, priv = null;
  host.on('state', (s) => (state = s));
  host.on('hostState', (p) => (priv = p));
  const created = await emit(host, 'host:create', {});
  check(/^\d{4}$/.test(created.code), 'host created session ' + created.code);
  const act = (type, data = {}) => emit(host, 'host:action', { type, ...data });
  await act('settings', { settings: { testSeconds: 15, teamCount: 2, dials: 5, listId: 'home-row' } });

  // ---------- players ----------
  const names = ['Ani', 'Narek', 'Mane', 'Davit', 'Lilit', 'Aram', 'Sona'];
  const kids = [];
  for (const name of names) {
    const s = io(URL);
    const kid = { name, s, state: null, results: null };
    s.on('state', (st) => { kid.state = st; maybeType(kid); });
    s.on('test:result', (r) => (kid.results = r));
    const res = await emit(s, 'player:join', { code: created.code, name });
    kid.id = res.playerId; kid.token = res.token;
    kids.push(kid);
  }
  await wait(200);
  check(state.unassigned.length === 7, '7 kids joined');

  const dup = await emit(io(URL), 'player:join', { code: created.code, name: 'ani' });
  check(!!dup.error, 'duplicate name rejected');

  // ---------- typing test ----------
  // Skill goes from strong to weak: Ani fastest ... Sona slowest
  kids.forEach((k, i) => k.s.on('test:start', () => {
    setTimeout(() => k.s.emit('player:testDone', { chars: 75 - i * 8, keystrokes: 80 - i * 8, errors: 1 + i * 2, ms: 15000 }), 500);
  }));
  await act('startTest');
  await wait(1500);
  check(state.phase === 'lobby', 'test finished early once everyone submitted');
  check(state.teams.every((t) => t.members.length >= 3), 'balanced teams built: ' + state.teams.map((t) => t.members.map((m) => m.name).join(',')).join(' | '));
  check(kids[0].results && kids[0].results.wpm > 0, 'kid got own result: ' + JSON.stringify(kids[0].results));
  check(state.teams.every((t) => !('skill' in t.members[0])), 'public state has no skill scores');
  check(Object.values(priv.players).every((p) => typeof p.skill === 'number'), 'host sees skill scores');

  // ---------- round 1 ----------
  sloppy = true;
  await act('startRound');
  await waitFor(() => state.phase === 'roundOver', 15000);
  check(state.phase === 'roundOver', 'round 1 finished');
  check(state.teams.every((t) => t.dialsOpen === 5), 'every team opened 5 dials');
  check(!!state.roundSummary.winnerTeamId, 'winner: ' + state.teams.find((t) => t.id === state.roundSummary.winnerTeamId).name);
  const words1 = new Set(usedWords);

  // ---------- round 2 (more accurate → Most Improved) ----------
  sloppy = false;
  usedWords.length = 0;
  await act('nextRound');
  await waitFor(() => state.phase === 'roundOver', 15000);
  check(state.roundSummary.mostImproved != null, 'most improved: ' + JSON.stringify(state.roundSummary.mostImproved));
  check(usedWords.every((w) => !words1.has(w)), 'round 2 words did not repeat round 1 words');

  // ---------- rejoin after refresh ----------
  const ani = kids[0];
  const teamBefore = state.teams.find((t) => t.members.some((m) => m.id === ani.id)).id;
  ani.s.disconnect();
  await wait(300);
  const s2 = io(URL);
  const re = await emit(s2, 'player:join', { code: created.code, token: ani.token });
  await wait(200);
  const teamAfter = state.teams.find((t) => t.members.some((m) => m.id === re.playerId));
  check(re.playerId === ani.id && teamAfter && teamAfter.id === teamBefore, 'kid rejoined same team after refresh');

  console.log(failures ? `\n❌ ${failures} check(s) failed` : '\n✅ All checks passed');
  process.exit(failures ? 1 : 0);

  async function waitFor(fn, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end && !fn()) await wait(100);
  }
}

// Fake typing: when it's my turn, "type" the word after a short delay
let sloppy = true;
const usedWords = [];
const typing = new Set();
function maybeType(kid) {
  const st = kid.state;
  if (!st || st.phase !== 'playing') return;
  const team = st.teams.find((t) => t.currentPlayerId === kid.id);
  if (!team) return;
  const key = st.roundNumber + ':' + team.id + ':' + team.dialsOpen;
  if (typing.has(key)) return;
  typing.add(key);
  usedWords.push(team.currentWord);
  setTimeout(() => {
    const len = team.currentWord.length;
    const errors = sloppy ? 2 : 0;
    kid.s.emit('player:wordDone', { typed: team.currentWord, stats: { chars: len, keystrokes: len + errors * 2, errors, ms: 1500 } }, (res) => {
      if (!res || !res.ok) console.log('   wordDone error', res);
    });
  }, 30 + Math.random() * 80);
}

main().catch((e) => { console.error(e); process.exit(1); });
