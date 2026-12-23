/*
 * player.js — the kid's iPad page ( / ).
 *
 * Flow:  join → lobby → (typing test) → rounds: "YOUR TURN!" or waiting → round over
 * The server sends 'state' whenever anything changes; render() decides
 * which screen to show.
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const socket = io();
  const STORE = 'safecracker:player';

  let me = JSON.parse(localStorage.getItem(STORE) || 'null'); // { code, token, name, playerId }
  let state = null;        // latest public state from the server
  let context = 'none';    // what the typing box is for: 'none' | 'test' | 'turn'
  let turnKey = null;      // identifies the current turn so we don't reset the word on every update
  let submitting = false;
  let myTeamSafe = null;   // SafeView for the waiting screen
  let lastProgressSent = 0;

  // ---------- The typing box ----------
  const input = $('typeInput');
  const osk = new OnscreenKeyboard($('oskBox'));
  const box = new TypingBox(input, { onChange: onTyped });
  box.setEnabled(false);

  // =========================================================
  //  JOINING
  // =========================================================
  const params = new URLSearchParams(location.search);
  if (params.get('code')) $('codeInput').value = params.get('code');
  if (me) { $('nameInput').value = me.name || ''; $('codeInput').value = $('codeInput').value || me.code || ''; }

  $('joinBtn').onclick = () => {
    Sounds.unlock();
    box.focus(); // focusing during a tap lets the keyboard work later
    join($('nameInput').value, $('codeInput').value, null);
  };
  // A decorative vault door on the join screen
  const joinDoor = new SafeView({ id: 'join', color: '#facc15' }, 6, { mini: true, decor: true });
  $('joinDoor').appendChild(joinDoor.el);

  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });

  function join(name, code, token) {
    $('joinError').textContent = '';
    socket.emit('player:join', { name, code, token }, (res) => {
      if (!res || res.error) {
        $('joinError').textContent = res ? res.error : 'Could not join.';
        if (token) { // our saved spot is gone (e.g. server restarted): join again by hand
          localStorage.removeItem(STORE);
          showJoin();
        }
        return;
      }
      me = { code: String(code).trim(), token: res.token, name: name || (me && me.name), playerId: res.playerId };
      localStorage.setItem(STORE, JSON.stringify(me));
      $('myName').textContent = me.name;
      $('joinView').classList.add('hidden');
      $('gameView').classList.remove('hidden');
    });
  }

  function showJoin() {
    $('gameView').classList.add('hidden');
    $('joinView').classList.remove('hidden');
  }

  // Rejoin automatically after a refresh or a Wi-Fi blip
  socket.on('connect', () => {
    if (me && me.token) join(me.name, me.code, me.token);
  });

  socket.on('kicked', () => {
    localStorage.removeItem(STORE);
    me = null;
    showJoin();
  });

  // =========================================================
  //  RENDERING THE STATE
  // =========================================================
  socket.on('state', (s) => {
    state = s;
    render();
  });

  function myTeam() {
    if (!state || !me) return null;
    return state.teams.find((t) => t.members.some((m) => m.id === me.playerId)) || null;
  }
  function names() {
    const n = {};
    state.teams.forEach((t) => t.members.forEach((m) => (n[m.id] = m.name)));
    state.unassigned.forEach((m) => (n[m.id] = m.name));
    return n;
  }

  function show(id) {
    ['lobbyScreen', 'testScreen', 'turnScreen', 'waitScreen', 'overScreen'].forEach((s) =>
      $(s).classList.toggle('hidden', s !== id));
  }

  function render() {
    if (!state || !me) return;
    const team = myTeam();
    const badge = $('teamBadge');
    if (team) {
      badge.textContent = team.name;
      badge.style.background = team.color;
      badge.classList.remove('hidden');
    } else badge.classList.add('hidden');

    // The test runs on its own clock. (Safety: give up on it if the server moved on long ago.)
    if (testUi.active && state.phase !== 'test' && Date.now() > testUi.endAt + 8000) testUi.active = false;
    if (context === 'test' || testUi.active) { show('testScreen'); return; }

    if (state.phase === 'lobby') {
      show('lobbyScreen');
      $('lobbyTeam').innerHTML = team ? `Your crew: <span style="color:${team.color}">${esc(team.name)}</span>` : 'Waiting for crews…';
      setContext('none');
    } else if (state.phase === 'test') {
      show('lobbyScreen');
      $('lobbyTeam').textContent = 'A typing test is running — you can join the next one!';
      setContext('none');
    } else if (state.phase === 'playing') {
      renderRound(team);
    } else if (state.phase === 'roundOver') {
      renderRoundOver(team);
    }
  }

  // ---------- During a round ----------
  function renderRound(team) {
    if (!team) {
      show('waitScreen');
      $('waitLine').textContent = 'You are not on a team this round. Watch the big screen!';
      $('mySafe').innerHTML = '';
      myTeamSafe = null;
      setContext('none');
      return;
    }

    // MY TURN?
    if (team.currentPlayerId === me.playerId && !team.finished) {
      const key = state.roundNumber + ':' + team.dialsOpen;
      show('turnScreen');
      renderLeds(team);
      if (key !== turnKey) { // a NEW turn: load the word
        turnKey = key;
        submitting = false;
        setContext('turn', team.currentWord);
        Sounds.tick();
      }
      return;
    }

    // WAITING
    turnKey = null;
    setContext('none');
    show('waitScreen');
    if (!myTeamSafe || myTeamSafe.teamId !== team.id || myTeamSafe.dials !== state.settings.dials) {
      myTeamSafe = new SafeView(team, state.settings.dials, { mini: true });
      $('mySafe').innerHTML = '';
      $('mySafe').appendChild(myTeamSafe.el);
    }
    myTeamSafe.update(team, names());

    let line;
    if (team.finished) line = team.place === 1 ? '🏆 Your crew cracked the vault FIRST!' : '🎉 Your vault is open! Great job!';
    else {
      const later = team.turns.slice(team.dialsOpen); // turns still to come (index 0 = now)
      const pos = later.indexOf(me.playerId);
      if (pos === 1) line = '⏳ Get ready — you are NEXT!';
      else if (pos > 1) line = `⏳ You're up in ${pos} turns`;
      else line = '📣 You’re done this round — cheer for your team!';
    }
    $('waitLine').textContent = line;
  }

  function renderRoundOver(team) {
    show('overScreen');
    setContext('none');
    turnKey = null;
    const sum = state.roundSummary;
    const winner = sum && state.teams.find((t) => t.id === sum.winnerTeamId);
    $('overWinner').innerHTML = winner
      ? `🏆 <span style="color:${winner.color}">${esc(winner.name)}</span><br>cracked the vault!`
      : 'Round over!';
    $('overImproved').textContent = sum && sum.mostImproved ? `⭐ Most Improved: ${sum.mostImproved.name}` : '';
  }

  // =========================================================
  //  TYPING
  // =========================================================

  /** Switch what the typing box is used for. */
  function setContext(ctx, word, lang) {
    const language = lang || (state ? state.settings.language : 'english');
    if (ctx === 'none') {
      if (context !== 'none') {
        box.setTarget(null);
        box.setEnabled(false);
      }
      context = 'none';
      $('dock').classList.add('parked');
      $('oskBox').classList.add('hidden');
      $('tapHint').classList.add('hidden');
      return;
    }
    context = ctx;
    if (box.mode !== language) box.setMode(language);
    box.setEnabled(true);
    box.setTarget(word);
    osk.setMode(language);
    $('oskBox').classList.toggle('hidden', language !== 'armenian');
    // In the test the text itself is the display (like Monkeytype), so the box stays hidden.
    $('dock').classList.toggle('parked', ctx === 'test');
    box.focus();
    renderTyping();
    checkFocus();
  }

  /** Called on every key that changes the text. */
  function onTyped() {
    if (context === 'test') { testUi.onTyped(); return; }
    renderTyping();
    if (context === 'turn') {
      const now = Date.now();
      if (now - lastProgressSent > 120 || box.isComplete()) {
        lastProgressSent = now;
        socket.emit('player:progress', { typed: box.value });
      }
      if (box.isComplete() && !submitting) submitWord();
    }
  }

  function renderTyping() {
    osk.highlight(box.nextKey());
    if (context !== 'turn') return;
    renderTiles($('turnWord'), box.target, box.value);
    input.classList.toggle('error', box.progress().hasError);
  }

  /** Draw the secret code on the keypad screen: green = right, red = fix this. */
  function renderTiles(el, target, typed) {
    if (target == null) { el.innerHTML = ''; return; }
    const t = Array.from(target);
    const typedN = TextMatch.normalize(typed);
    const correct = TextMatch.correctPrefixLength(typedN, target);
    const hasError = typedN.length > correct;
    el.classList.toggle('sentence', t.length > 12);
    el.innerHTML = t.map((ch, i) => {
      let cls = 'tile';
      if (ch === ' ') cls += ' space';
      if (i < correct) cls += ' ok';
      else if (hasError && i === correct) cls += ' bad';
      else if (!hasError && i === correct) cls += ' cursor';
      return `<div class="${cls}">${ch === ' ' ? '&nbsp;' : esc(ch)}</div>`;
    }).join('');
  }

  /** The little lights above the keypad: one per bolt, green = already open. */
  function renderLeds(team) {
    const n = state.settings.dials;
    $('turnLeds').innerHTML = Array.from({ length: n }, (_, i) =>
      `<span class="led ${i < team.dialsOpen ? 'on' : ''} ${i === team.dialsOpen ? 'now' : ''}"></span>`).join('');
    $('turnSub').textContent = `bolt ${team.dialsOpen + 1} of ${n} · enter the secret code`;
  }

  function submitWord() {
    submitting = true;
    const stats = box.getStats();
    const sentForTurn = turnKey;
    socket.emit('player:wordDone', { typed: box.value, stats }, (res) => {
      if (res && res.ok) {
        // (If this kid ALSO has the next turn, a new word may already be loaded — don't lock it.)
        if (turnKey === sentForTurn) box.setEnabled(false);
        $('turnScreen').classList.add('flash-good');
        setTimeout(() => $('turnScreen').classList.remove('flash-good'), 700);
      } else {
        submitting = false; // let them try again
      }
    });
  }

  socket.on('yourTurn', () => { box.focus(); checkFocus(); });

  // ---------- Keeping the keyboard connected (focus) ----------
  function checkFocus() {
    setTimeout(() => {
      const needs = context !== 'none' && document.activeElement !== input;
      $('tapHint').classList.toggle('hidden', !needs);
    }, 150);
  }
  input.addEventListener('blur', checkFocus);
  $('tapHint').addEventListener('click', () => { box.focus(); $('tapHint').classList.add('hidden'); });
  document.addEventListener('click', (e) => {
    if (context !== 'none' && e.target.tagName !== 'BUTTON') box.focus();
  });

  // =========================================================
  //  PLACEMENT TYPING TEST  (Monkeytype style)
  //  The kid types flowing sentences. SPACE moves to the next word
  //  (even if it has a mistake — it is just counted as wrong).
  //  Speed counts only words typed correctly; accuracy counts every key.
  // =========================================================
  const flow = new FlowText($('flowBox'));
  $('flowBox').addEventListener('click', () => box.focus());

  const testUi = {
    active: false,
    words: [], index: 0, correctChars: 0, keystrokes: 0, errors: 0,
    durationMs: 0, timer: null, endAt: 0, language: 'english',

    start({ words, language, startsInMs, durationMs }) {
      Object.assign(this, { active: true, words, language, index: 0, correctChars: 0, keystrokes: 0, errors: 0, durationMs });
      show('testScreen');
      setContext('none');
      $('testFinished').classList.add('hidden');
      $('testRunning').classList.add('hidden');
      $('testCountdown').classList.remove('hidden');
      $('testCountdown').textContent = '';
      clearInterval(this.timer);
      const startAt = Date.now() + startsInMs;
      this.endAt = startAt + durationMs;
      this.timer = setInterval(() => {
        const now = Date.now();
        if (now < startAt) {
          const n = Math.ceil((startAt - now) / 1000);
          if ($('testCountdown').textContent !== String(n)) { $('testCountdown').textContent = n; Sounds.tick(); }
          return;
        }
        if (context !== 'test') this.begin();
        $('testTimer').textContent = Math.max(0, Math.ceil((this.endAt - now) / 1000));
        if (now >= this.endAt) this.finish();
      }, 100);
    },

    begin() {
      $('testCountdown').classList.add('hidden');
      $('testRunning').classList.remove('hidden');
      flow.setWords(this.words);              // must be visible first, so it can measure lines
      setContext('test', this.target(), this.language);
      flow.update(0, '');
    },

    /** Each word's target includes the space after it. */
    target() {
      return this.words[this.index] + ' ';
    },

    onTyped() {
      const v = box.value;
      osk.highlight(box.nextKey());
      if (v === ' ') { // space at the start of a word: ignore it (don't count it)
        box.stats.keystrokes = Math.max(0, box.stats.keystrokes - 1);
        box.stats.errors = Math.max(0, box.stats.errors - 1);
        box.clear();
        return;
      }
      if (v.endsWith(' ')) { // SPACE = next word
        const typed = v.slice(0, -1);
        const s = box.getStats();
        this.keystrokes += s.keystrokes;
        this.errors += s.errors;
        if (TextMatch.isMatch(typed, this.words[this.index])) {
          this.correctChars += Array.from(this.words[this.index]).length + 1; // +1 for the space
        }
        flow.commit(this.index, typed);
        this.index += 1;
        if (this.index >= this.words.length) { this.finish(); return; }
        box.setTarget(this.target());
        flow.update(this.index, '');
        return;
      }
      flow.update(this.index, v);
    },

    finish() {
      if (!this.active || context !== 'test') return;
      clearInterval(this.timer);
      // The half-typed word: right letters count for speed, every key for accuracy.
      const s = box.getStats();
      const p = box.progress();
      const partial = p.hasError ? 0 : p.correct;
      const stats = {
        chars: this.correctChars + partial,
        keystrokes: this.keystrokes + s.keystrokes,
        errors: this.errors + s.errors,
        ms: this.durationMs,
      };
      setContext('none');
      $('testRunning').classList.add('hidden');
      $('testFinished').classList.remove('hidden');
      $('testResult').innerHTML = '<div><div class="k">calculating…</div></div>';
      socket.emit('player:testDone', stats);
    },

    stop() {
      clearInterval(this.timer);
      this.active = false;
      if (context === 'test') setContext('none');
      $('testCountdown').classList.add('hidden');
      render();
    },
  };

  socket.on('test:start', (data) => testUi.start(data));
  socket.on('test:cancel', () => testUi.stop());
  socket.on('test:end', () => setTimeout(() => testUi.stop(), 6000)); // show the result for a few seconds
  socket.on('test:result', (r) => {
    $('testResult').innerHTML =
      `<div><div class="k">wpm</div><div class="v">${Math.round(r.wpm)}</div></div>` +
      `<div><div class="k">acc</div><div class="v">${Math.round(r.acc)}%</div></div>`;
  });

  // =========================================================
  //  MY OWN NUMBERS (only this iPad sees them)
  // =========================================================
  socket.on('myStats', ({ test, lastWord, round }) => {
    const parts = [];
    if (lastWord) parts.push(`Last word: <b>${lastWord.wpm}</b> WPM · <b>${lastWord.acc}%</b>`);
    if (round) parts.push(`This round: <b>${round.wpm}</b> WPM · <b>${round.acc}%</b>`);
    if (test) parts.push(`Test: <b>${test.wpm}</b> WPM · <b>${test.acc}%</b>`);
    $('footerStats').innerHTML = parts.join(' &nbsp;|&nbsp; ');
    $('footerStats').classList.toggle('hidden', !parts.length);
    if (test) {
      $('lobbyStats').innerHTML = `Your typing test: <b>${test.wpm}</b> WPM · <b>${test.acc}%</b> accuracy`;
      $('lobbyStats').classList.remove('hidden');
    }
    if (round) {
      $('overStats').innerHTML = `Your round: <b>${round.wpm}</b> WPM · <b>${round.acc}%</b> accuracy`;
      $('overStats').classList.remove('hidden');
    }
  });

  socket.on('fx', (fx) => {
    const team = myTeam();
    if (!team || fx.teamId !== team.id) return;
    if (fx.type === 'win') { confetti(); Sounds.cheer(); }
    if (fx.type === 'open') { confetti([team.color, '#facc15']); Sounds.open(); }
  });
})();
