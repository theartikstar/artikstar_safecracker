/*
 * Session.js — ONE game session (one join code).
 *
 * Holds everything about the session: players, teams, the typing test,
 * the current round, and the live feed. server.js passes socket
 * messages in here; this file changes the state and then calls
 * this.broadcast() so every screen updates.
 *
 * PHASES (session.phase):
 *   'lobby'     setup: kids join, test, teams are arranged
 *   'test'      the placement typing test is running
 *   'playing'   a round is running (safes are being cracked)
 *   'roundOver' the round finished; showing winner + Most Improved
 */
const crypto = require('crypto');
const config = require('./config');
const scoring = require('./scoring');
const teamsLib = require('./teams');
const words = require('./wordLists');
const season = require('./season');
const { isMatch, correctPrefixLength, normalize } = require('../public/js/textMatch.js');

const newId = () => crypto.randomBytes(6).toString('hex');
const newToken = () => crypto.randomBytes(16).toString('hex');

class Session {
  constructor(code, io) {
    this.code = code;
    this.io = io;
    this.hostToken = newToken();
    this.phase = 'lobby';
    this.settings = { ...config.DEFAULT_SETTINGS };
    this.players = new Map(); // id -> player object (see addPlayer)
    this.teams = [];          // [{ id, name, color, order: [playerId,...] }]
    this.unassigned = [];     // player ids not on a team yet
    this.feed = [];           // live feed messages for the projector
    this.round = null;        // the current round (see startRound)
    this.roundNumber = 0;
    this.sessionWins = {};    // teamId -> wins this session
    this.test = null;         // the running typing test
    this.picker = new words.WordPicker();
    this.lastActivity = Date.now();
    this.setTeamCount(this.settings.teamCount);
  }

  // =========================================================
  //  ROOMS & BROADCASTING
  //  Everyone in the session is in socket room CODE.
  //  Host screens are also in room CODE:host (private info).
  // =========================================================
  get room() { return this.code; }
  get hostRoom() { return this.code + ':host'; }

  /** Send the latest state to every screen. Call after any change. */
  broadcast() {
    this.lastActivity = Date.now();
    this.io.to(this.room).emit('state', this.publicState());
    this.io.to(this.hostRoom).emit('hostState', this.hostState());
  }

  /** Something to animate / play a sound for (dial click, safe opening...). */
  fx(type, data = {}) {
    this.io.to(this.room).emit('fx', { type, ...data });
  }

  /** Send a message to one player's iPad(s). */
  toPlayer(playerId, event, data) {
    const p = this.players.get(playerId);
    if (p && p.socketId) this.io.to(p.socketId).emit(event, data);
  }

  addFeed(text) {
    this.feed.unshift({ text, t: Date.now() });
    this.feed = this.feed.slice(0, 12);
  }

  // =========================================================
  //  WHAT EACH SCREEN IS ALLOWED TO SEE
  // =========================================================

  /** Safe for the projector and every iPad: NO speeds, NO skill scores. */
  publicState() {
    const list = words.get(this.settings.listId);
    const member = (id) => {
      const p = this.players.get(id);
      return p ? { id: p.id, name: p.name, online: p.online } : null;
    };
    return {
      code: this.code,
      phase: this.phase,
      settings: {
        dials: this.settings.dials,
        teamCount: this.settings.teamCount,
        testSeconds: this.settings.testSeconds,
        testText: this.settings.testText,
        listName: list ? list.name : '',
        language: list ? list.language : 'english',
      },
      roundNumber: this.roundNumber,
      teams: this.teams.map((t) => {
        const r = this.round && this.round.teams[t.id];
        const turn = r && r.idx < r.turns.length ? r.turns[r.idx] : null;
        return {
          id: t.id,
          name: t.name,
          color: t.color,
          members: t.order.map(member).filter(Boolean),
          wins: this.sessionWins[t.id] || 0,
          // round info (null in the lobby)
          dialsOpen: r ? r.idx : 0,
          finished: r ? !!r.finishedAt : false,
          place: r ? r.place : null,
          turns: r ? r.turns.map((x) => x.playerId) : [],
          currentPlayerId: turn ? turn.playerId : null,
          currentWord: turn ? turn.word : null,
          nextPlayerId: r && r.idx + 1 < r.turns.length ? r.turns[r.idx + 1].playerId : null,
        };
      }),
      unassigned: this.unassigned.map(member).filter(Boolean),
      feed: this.feed,
      test: this.test ? { endsInMs: Math.max(0, this.test.endsAt - Date.now()), startsInMs: Math.max(0, this.test.startsAt - Date.now()) } : null,
      roundSummary: this.round && this.round.summary ? this.round.summary : null,
      firstWinnerId: this.round ? this.round.firstWinnerId : null,
    };
  }

  /** Only for host screens: skill scores, test results, flags, word lists. */
  hostState() {
    const players = {};
    for (const p of this.players.values()) {
      players[p.id] = {
        id: p.id,
        name: p.name,
        online: p.online,
        teamId: p.teamId,
        skill: p.skill,
        skillSource: p.skillSource,
        test: p.test,
        prevTest: p.prevTest,
        flag: p.flag,
        lastRoundAcc: p.lastRoundAcc,
      };
    }
    return {
      hostToken: this.hostToken,
      settings: this.settings,
      players,
      lists: words.catalog(),
      season: season.summary(),
      recycled: this.picker.recycled,
      testSubmitted: this.test ? Object.keys(this.test.submissions).length : null,
    };
  }

  // =========================================================
  //  PLAYERS JOINING / LEAVING
  // =========================================================

  /**
   * A kid joins with a name. If they send a token they already have
   * (because their iPad refreshed), they get their old spot back.
   */
  join({ name, token }, socketId) {
    // 1) Rejoin by token
    if (token) {
      for (const p of this.players.values()) {
        if (p.token === token) return this._reconnect(p, socketId);
      }
    }
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!name) return { error: 'Please type your name.' };

    // 2) Rejoin by name, if that kid is currently offline (e.g. cleared browser)
    for (const p of this.players.values()) {
      if (p.name.toLowerCase() === name.toLowerCase()) {
        if (!p.online) return this._reconnect(p, socketId);
        return { error: `Someone called "${p.name}" is already playing. Add your last initial, e.g. "${name} K".` };
      }
    }

    // 3) Brand new player
    const saved = season.lastTest(name);
    const p = {
      id: newId(),
      token: newToken(),
      name,
      online: true,
      socketId,
      teamId: null,
      skill: null,          // number used to balance teams
      skillSource: null,    // 'test' | 'manual' | 'saved'
      test: null,           // this session's test result {wpm, acc, skill}
      prevTest: saved,      // last saved test from season.json
      flag: null,           // warning text for the host
      lastRoundAcc: season.lastRoundAcc(name),
      roundStats: null,     // stats for the current round
    };
    this.players.set(p.id, p);

    // Late joiner: put them on the smallest team so they can play next round
    if (this.teams.some((t) => t.order.length) ) {
      const smallest = this.teams.slice().sort((a, b) => a.order.length - b.order.length)[0];
      this._assign(p.id, smallest.id);
    } else {
      this.unassigned.push(p.id);
    }
    this.addFeed(`👋 ${p.name} joined`);
    this.broadcast();
    return { ok: true, token: p.token, playerId: p.id };
  }

  _reconnect(p, socketId) {
    p.online = true;
    p.socketId = socketId;
    this.broadcast();
    // resend their own numbers
    this.sendMyStats(p.id);
    return { ok: true, token: p.token, playerId: p.id, rejoined: true };
  }

  disconnect(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.online = false;
    p.socketId = null;
    this.broadcast();
  }

  removePlayer(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    this._unassign(playerId);
    this.players.delete(playerId);
    this.toPlayer(playerId, 'kicked', {});
    this.broadcast();
  }

  // =========================================================
  //  TEAMS
  // =========================================================

  setTeamCount(n) {
    n = Math.max(2, Math.min(4, Number(n) || 2));
    this.settings.teamCount = n;
    while (this.teams.length < n) {
      const style = config.TEAM_STYLES[this.teams.length];
      this.teams.push({ id: 't' + this.teams.length, name: style.name, color: style.color, order: [] });
    }
    // Removing teams: their kids go back to "unassigned"
    while (this.teams.length > n) {
      const t = this.teams.pop();
      t.order.forEach((id) => {
        this.players.get(id).teamId = null;
        this.unassigned.push(id);
      });
    }
  }

  _unassign(playerId) {
    this.unassigned = this.unassigned.filter((id) => id !== playerId);
    this.teams.forEach((t) => (t.order = t.order.filter((id) => id !== playerId)));
    const p = this.players.get(playerId);
    if (p) p.teamId = null;
  }

  _assign(playerId, teamId, index) {
    this._unassign(playerId);
    const p = this.players.get(playerId);
    const team = this.teams.find((t) => t.id === teamId);
    if (!team) {
      this.unassigned.push(playerId);
      return;
    }
    if (typeof index === 'number' && index >= 0) team.order.splice(index, 0, playerId);
    else team.order.push(playerId);
    p.teamId = team.id;
  }

  /** Balance teams with a snake draft. jitter=true for "Shuffle teams". */
  makeTeams(jitter = false) {
    const all = [...this.players.values()];
    const groups = teamsLib.snakeDraft(all.map((p) => ({ id: p.id, skill: p.skill })), this.teams.length, jitter);
    this.unassigned = [];
    this.teams.forEach((t, i) => {
      const members = groups[i].map((id) => this.players.get(id));
      t.order = teamsLib.fairOrder(members.map((p) => ({ id: p.id, skill: p.skill })));
      t.order.forEach((id) => (this.players.get(id).teamId = t.id));
    });
  }

  /** Give everyone their last saved skill score (from season.json). */
  useSavedResults() {
    for (const p of this.players.values()) {
      const saved = season.lastTest(p.name);
      if (saved && p.skillSource !== 'manual') {
        p.skill = saved.skill;
        p.skillSource = 'saved';
      }
    }
  }

  // =========================================================
  //  PLACEMENT TYPING TEST
  // =========================================================

  startTest() {
    if (this.phase === 'playing') return;
    // Sentences in the same language as the chosen word list (or the list itself)
    let list = words.get(this.settings.listId);
    if (this.settings.testText === 'sentences') {
      const sentenceId = config.TEST_SENTENCE_LISTS[list.language];
      if (sentenceId && words.has(sentenceId)) list = words.get(sentenceId);
    }
    const now = Date.now();
    const duration = this.settings.testSeconds * 1000;
    this.phase = 'test';
    this.test = {
      startsAt: now + config.TEST_COUNTDOWN_MS,
      endsAt: now + config.TEST_COUNTDOWN_MS + duration,
      words: this.picker.pickTest(list.id),
      language: list.language,
      submissions: {},
    };
    this.io.to(this.room).emit('test:start', {
      words: this.test.words,
      language: list.language,
      startsInMs: config.TEST_COUNTDOWN_MS,
      durationMs: duration,
    });
    clearTimeout(this.testTimer);
    this.testTimer = setTimeout(() => this.finishTest(), config.TEST_COUNTDOWN_MS + duration + config.TEST_GRACE_MS);
    this.broadcast();
  }

  submitTest(playerId, rawStats) {
    if (!this.test || !this.players.has(playerId)) return;
    this.test.submissions[playerId] = scoring.cleanStats(rawStats);
    this.broadcast();
    // Everyone online has sent results? Finish early.
    const online = [...this.players.values()].filter((p) => p.online);
    if (online.every((p) => this.test.submissions[p.id])) {
      clearTimeout(this.testTimer);
      this.finishTest();
    }
  }

  cancelTest() {
    clearTimeout(this.testTimer);
    this.test = null;
    this.phase = 'lobby';
    this.io.to(this.room).emit('test:cancel');
    this.broadcast();
  }

  finishTest() {
    if (!this.test) return;
    const listId = this.settings.listId;
    for (const [playerId, stats] of Object.entries(this.test.submissions)) {
      const p = this.players.get(playerId);
      if (!p) continue;
      const result = scoring.summarize(stats);
      const prev = season.lastTest(p.name);
      p.prevTest = prev;
      p.test = result;
      p.skill = result.skill;
      p.skillSource = 'test';
      // Much lower than last time? Warn the host (maybe typing slowly on purpose).
      p.flag =
        prev && prev.skill > 0 && result.skill < prev.skill * config.LOW_SCORE_FLAG_RATIO
          ? `Much lower than last time (${prev.skill} → ${result.skill})`
          : null;
      season.addTest(p.name, { ...result, list: listId });
      this.toPlayer(p.id, 'test:result', result);
    }
    this.test = null;
    this.phase = 'lobby';
    this.io.to(this.room).emit('test:end');
    this.makeTeams(false); // automatically build balanced teams
    this.addFeed('⌨️ Typing test finished — teams are ready!');
    this.broadcast();
  }

  // =========================================================
  //  ROUNDS
  // =========================================================

  startRound() {
    const activeTeams = this.teams.filter((t) => t.order.length);
    if (activeTeams.length < 1) return { error: 'Put kids on teams first.' };
    this.roundNumber += 1;
    const dials = this.settings.dials;
    const picked = this.picker.pickRound(this.settings.listId, this.teams.length, dials);

    this.round = { uid: newId(), number: this.roundNumber, teams: {}, places: [], firstWinnerId: null, summary: null };
    this.teams.forEach((t, i) => {
      const order = teamsLib.buildTurns(t.order, dials, this.roundNumber);
      this.round.teams[t.id] = {
        turns: order.map((playerId, d) => ({ playerId, word: picked[i][d] })),
        idx: 0,              // = number of dials open
        finishedAt: null,
        place: null,
      };
      if (!order.length) this.round.teams[t.id].finishedAt = -1; // empty team sits out
    });
    for (const p of this.players.values()) p.roundStats = { chars: 0, keystrokes: 0, errors: 0, ms: 0 };
    this.phase = 'playing';
    this.feed = [];
    this.addFeed(`🏦 Round ${this.roundNumber} — crack those vaults!`);
    this.fx('roundStart');
    this.broadcast();
    return { ok: true };
  }

  /** Live typing progress (for the little progress bar on the projector). */
  progress(playerId, typed) {
    const info = this._currentTurnOf(playerId);
    if (!info) return;
    const word = info.turn.word;
    const correct = correctPrefixLength(typed, word);
    const hasError = normalize(typed).length > correct;
    this.io.to(this.room).emit('progress', { teamId: info.team.id, correct, total: normalize(word).length, hasError });
  }

  /** A kid finished their word. Check it, open a dial, move to the next kid. */
  wordDone(playerId, typed, rawStats) {
    const info = this._currentTurnOf(playerId);
    if (!info) return { error: 'Not your turn.' };
    const { team, r, turn } = info;
    if (!isMatch(typed, turn.word)) return { error: 'Not quite — check the word.' };

    const stats = scoring.cleanStats(rawStats);
    const p = this.players.get(playerId);
    scoring.addStats(p.roundStats, stats);

    r.idx += 1;
    this.addFeed(`🔓 ${p.name} cracked bolt ${r.idx}!`);
    this.fx('dial', { teamId: team.id, dial: r.idx });
    this.sendMyStats(playerId, scoring.summarize(stats));

    if (r.idx >= r.turns.length) this._teamFinished(team, r);
    else {
      const next = this.players.get(r.turns[r.idx].playerId);
      if (next) this.toPlayer(next.id, 'yourTurn', {});
    }
    this.broadcast();
    if (this._allFinished()) {
      // Wait a moment so everyone sees the last safe open, then show results.
      const uid = this.round.uid;
      setTimeout(() => { if (this.round && this.round.uid === uid) this.endRound(); }, 2500);
    }
    return { ok: true };
  }

  _teamFinished(team, r) {
    r.finishedAt = Date.now();
    this.round.places.push(team.id);
    r.place = this.round.places.length;
    if (r.place === 1) {
      this.round.firstWinnerId = team.id;
      this.sessionWins[team.id] = (this.sessionWins[team.id] || 0) + 1;
      this.addFeed(`🏆 ${team.name} cracked their vault FIRST!`);
      this.fx('win', { teamId: team.id });
    } else {
      this.addFeed(`🎉 ${team.name} opened their vault! (${ordinal(r.place)} place)`);
      this.fx('open', { teamId: team.id });
    }
  }

  _allFinished() {
    return this.round && Object.values(this.round.teams).every((r) => r.finishedAt);
  }

  _currentTurnOf(playerId) {
    if (this.phase !== 'playing' || !this.round) return null;
    for (const team of this.teams) {
      const r = this.round.teams[team.id];
      if (r && !r.finishedAt && r.turns[r.idx] && r.turns[r.idx].playerId === playerId) {
        return { team, r, turn: r.turns[r.idx] };
      }
    }
    return null;
  }

  /** Host: the kid whose turn it is isn't here — give the word to the next teammate who is online. */
  skipTurn(teamId) {
    if (!this.round) return;
    const team = this.teams.find((t) => t.id === teamId);
    const r = this.round.teams[teamId];
    if (!team || !r || r.finishedAt) return;
    const current = r.turns[r.idx].playerId;
    const start = team.order.indexOf(current);
    for (let k = 1; k <= team.order.length; k++) {
      const candidate = team.order[(start + k) % team.order.length];
      const cp = this.players.get(candidate);
      if (cp && cp.online && candidate !== current) {
        r.turns[r.idx].playerId = candidate;
        this.toPlayer(candidate, 'yourTurn', {});
        this.broadcast();
        return;
      }
    }
  }

  /** Round is over: work out Most Improved, save the season. */
  endRound() {
    if (this.phase !== 'playing' || !this.round) return;
    // Winner: first to finish; if the host ended early, the team with most dials
    let winnerId = this.round.firstWinnerId;
    if (!winnerId) {
      const best = this.teams
        .filter((t) => this.round.teams[t.id].turns.length)
        .sort((a, b) => this.round.teams[b.id].idx - this.round.teams[a.id].idx)[0];
      winnerId = best ? best.id : null;
      if (winnerId) this.sessionWins[winnerId] = (this.sessionWins[winnerId] || 0) + 1;
    }

    // MOST IMPROVED = biggest jump in ACCURACY compared to that kid's last round
    let most = null;
    for (const p of this.players.values()) {
      if (!p.roundStats || !p.roundStats.keystrokes) continue;
      const acc = scoring.accuracy(p.roundStats.keystrokes, p.roundStats.errors);
      if (typeof p.lastRoundAcc === 'number') {
        const gain = Math.round((acc - p.lastRoundAcc) * 10) / 10;
        if (gain > 0 && (!most || gain > most.gain)) most = { name: p.name, from: p.lastRoundAcc, to: acc, gain };
      }
      p.lastRoundAcc = acc;
      season.addRoundAcc(p.name, acc);
      this.sendMyStats(p.id, null, scoring.summarize(p.roundStats));
    }

    const winner = this.teams.find((t) => t.id === winnerId);
    if (winner) season.addTeamWin(winner.name, this.teams.filter((t) => t.order.length).map((t) => t.name));
    else season.save();

    this.round.summary = { winnerTeamId: winnerId, mostImproved: most, places: this.round.places };
    this.phase = 'roundOver';
    this.broadcast();
  }

  /** "Next round": same teams, new words. */
  nextRound() {
    if (this.phase === 'playing') this.endRound();
    return this.startRound();
  }

  /** "Reset round": throw away this round and start it again with new words. */
  resetRound() {
    if (this.round) this.roundNumber -= 1;
    this.round = null;
    return this.startRound();
  }

  /** "Back to setup": keep players and teams, go back to the lobby. */
  backToSetup() {
    clearTimeout(this.testTimer);
    this.test = null;
    this.round = null;
    this.phase = 'lobby';
    this.broadcast();
  }

  // =========================================================
  //  PLAYER'S OWN NUMBERS (only sent to that kid's iPad)
  // =========================================================
  sendMyStats(playerId, lastWord = null, round = null) {
    const p = this.players.get(playerId);
    if (!p) return;
    this.toPlayer(playerId, 'myStats', {
      test: p.test,
      lastWord,
      round: round || (p.roundStats && p.roundStats.keystrokes ? scoring.summarize(p.roundStats) : null),
    });
  }

  // =========================================================
  //  HOST BUTTONS — every host click arrives here
  // =========================================================
  hostAction(a) {
    switch (a.type) {
      case 'settings': {
        const s = a.settings || {};
        if (s.listId && words.get(s.listId)) this.settings.listId = s.listId;
        if (s.dials) this.settings.dials = clamp(s.dials, 3, 10);
        if (s.testSeconds) this.settings.testSeconds = clamp(s.testSeconds, 15, 300);
        if (s.testText === 'sentences' || s.testText === 'list') this.settings.testText = s.testText;
        if (s.teamCount && Number(s.teamCount) !== this.settings.teamCount) {
          this.setTeamCount(s.teamCount);
          if (this.players.size) this.makeTeams(false);
        }
        break;
      }
      case 'startTest': this.startTest(); return;
      case 'cancelTest': this.cancelTest(); return;
      case 'makeTeams': this.makeTeams(false); break;
      case 'shuffleTeams': this.makeTeams(true); break;
      case 'useSaved': this.useSavedResults(); this.makeTeams(false); break;
      case 'movePlayer': this._assign(a.playerId, a.teamId, a.index); break;
      case 'setSkill': {
        const p = this.players.get(a.playerId);
        if (p) {
          p.skill = Math.max(0, Number(a.skill) || 0);
          p.skillSource = 'manual';
          p.flag = null;
        }
        break;
      }
      case 'renameTeam': {
        const t = this.teams.find((x) => x.id === a.teamId);
        if (t) t.name = String(a.name || '').trim().slice(0, 24) || t.name;
        break;
      }
      case 'moveInOrder': {
        const t = this.teams.find((x) => x.id === a.teamId);
        if (t) {
          const i = t.order.indexOf(a.playerId);
          const j = i + (a.dir < 0 ? -1 : 1);
          if (i >= 0 && j >= 0 && j < t.order.length) [t.order[i], t.order[j]] = [t.order[j], t.order[i]];
        }
        break;
      }
      case 'kick': this.removePlayer(a.playerId); return;
      case 'startRound': return this.startRound();
      case 'nextRound': return this.nextRound();
      case 'resetRound': return this.resetRound();
      case 'endRound': this.endRound(); return;
      case 'backToSetup': this.backToSetup(); return;
      case 'skipTurn': this.skipTurn(a.teamId); return;
      case 'reloadLists': words.loadAll(); break;
      default: return { error: 'Unknown action ' + a.type };
    }
    this.broadcast();
    return { ok: true };
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.round(Number(v) || lo)));
}
function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10] || 'th');
}

module.exports = Session;
