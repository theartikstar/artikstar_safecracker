/*
 * host.js — the host page (/host).
 *
 * Two views:
 *   CONTROLS  (private) settings, typing-test results, skill scores, teams
 *   PROJECTOR (public)  join code, safes, live feed, winner — no speeds!
 *
 * If your laptop MIRRORS to the projector, switch to the 📽 Projector tab
 * while the kids are watching. If the projector is a SECOND screen, click
 * "↗ Projector window" and drag that window onto the projector.
 *
 * The server sends:
 *   'state'      public info (same as the iPads get)
 *   'hostState'  private info (skills, test results, word lists, season)
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const socket = io();
  const STORE = 'safecracker:host';
  const stageOnly = new URLSearchParams(location.search).has('stage');

  let creds = JSON.parse(localStorage.getItem(STORE) || 'null'); // { code, hostToken }
  let state = null;   // public
  let priv = null;    // private (host only)
  let view = stageOnly ? 'stage' : 'controls';
  let stageWin = null;

  if (stageOnly) document.body.classList.add('stage-only');

  // =========================================================
  //  CONNECTING
  // =========================================================
  socket.on('connect', () => {
    if (creds) {
      socket.emit('host:rejoin', creds, (res) => {
        if (res && res.ok) return;
        if (stageOnly) return alert('Open /host first to create a session.');
        createSession();
      });
    } else if (!stageOnly) createSession();
  });

  function createSession() {
    socket.emit('host:create', {}, (res) => {
      creds = { code: res.code, hostToken: res.hostToken };
      localStorage.setItem(STORE, JSON.stringify(creds));
    });
  }

  /** Send a host button press to the server. */
  function act(type, data = {}) {
    Sounds.unlock();
    socket.emit('host:action', { type, ...data }, (res) => {
      if (res && res.error) alert(res.error);
    });
  }

  socket.on('state', (s) => { state = s; renderAll(); });
  socket.on('hostState', (p) => { priv = p; renderControls(); });

  // =========================================================
  //  HEADER, TABS, BUTTONS
  // =========================================================
  $('joinUrl').textContent = location.host;

  function setView(v) {
    view = v;
    $('controls').classList.toggle('hidden', v !== 'controls');
    $('stage').classList.toggle('hidden', v !== 'stage');
    $('stagebar').classList.toggle('hidden', v !== 'stage');
    $('header').classList.toggle('hidden', stageOnly);
    $('tabControls').classList.toggle('active', v === 'controls');
    $('tabStage').classList.toggle('active', v === 'stage');
    renderAll();
  }
  $('tabControls').onclick = () => setView('controls');
  $('tabStage').onclick = () => setView('stage');
  $('sbControls').onclick = () => setView('controls');
  $('stageWinBtn').onclick = () => { stageWin = window.open('/host?stage=1', 'safecracker-stage', 'width=1280,height=800'); };
  $('privacyBtn').onclick = () => document.body.classList.toggle('private-hidden');
  $('newSessionBtn').onclick = () => {
    if (!confirm('Start a brand new session? Kids will need the new code.')) return;
    localStorage.removeItem(STORE);
    creds = null;
    createSession();
  };

  const updateMute = () => ($('muteBtn').textContent = Sounds.muted ? '🔇' : '🔊');
  $('muteBtn').onclick = () => { Sounds.setMuted(!Sounds.muted); updateMute(); };
  updateMute();

  // Settings
  $('listSelect').onchange = (e) => act('settings', { settings: { listId: e.target.value } });
  $('dialsInput').onchange = (e) => act('settings', { settings: { dials: e.target.value } });
  $('testInput').onchange = (e) => act('settings', { settings: { testSeconds: e.target.value } });
  $('testTextSelect').onchange = (e) => act('settings', { settings: { testText: e.target.value } });
  $('teamSeg').onclick = (e) => {
    const n = e.target.dataset.n;
    if (n) act('settings', { settings: { teamCount: Number(n) } });
  };
  $('reloadLists').onclick = () => act('reloadLists');

  // Test / teams / rounds
  $('startTest').onclick = () => act('startTest');
  $('cancelTest').onclick = () => act('cancelTest');
  $('useSaved').onclick = () => act('useSaved');
  $('balance').onclick = () => act('makeTeams');
  $('shuffle').onclick = () => act('shuffleTeams');
  $('startRound').onclick = () => act('startRound');
  $('nextRound').onclick = () => act('nextRound');
  $('resetRound').onclick = () => act('resetRound');
  $('endRound').onclick = () => act('endRound');
  $('backToSetup').onclick = () => act('backToSetup');
  $('sbStart').onclick = () => act('startRound');
  $('sbNext').onclick = () => act('nextRound');
  $('sbEnd').onclick = () => act('endRound');

  function renderAll() {
    if (!state) return;
    $('joinCode').textContent = state.code;
    if (view === 'stage') renderStage();
    renderControls();
    // Stage bar: show only the buttons that make sense now
    $('sbStart').classList.toggle('hidden', state.phase !== 'lobby');
    $('sbNext').classList.toggle('hidden', state.phase !== 'roundOver');
    $('sbEnd').classList.toggle('hidden', state.phase !== 'playing');
  }

  // =========================================================
  //  CONTROLS VIEW (private)
  // =========================================================
  let boardDirty = false;

  function renderControls() {
    if (!state || !priv || stageOnly) return;
    const s = priv.settings;

    // Settings
    const sel = $('listSelect');
    const opts = priv.lists.map((l) =>
      `<option value="${l.id}">${esc(l.name)}${l.difficulty ? ' — ' + esc(l.difficulty) : ''} (${l.count})</option>`).join('');
    if (sel.dataset.opts !== opts) { sel.innerHTML = opts; sel.dataset.opts = opts; }
    sel.value = s.listId;
    if (document.activeElement !== $('dialsInput')) $('dialsInput').value = s.dials;
    if (document.activeElement !== $('testInput')) $('testInput').value = s.testSeconds;
    $('testTextSelect').value = s.testText || 'sentences';
    document.querySelectorAll('#teamSeg .btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.n) === s.teamCount));

    // Status lines
    const online = Object.values(priv.players).filter((p) => p.online).length;
    $('testStatus').textContent = state.phase === 'test'
      ? `Test running… ${priv.testSubmitted || 0} of ${online} finished`
      : `${Object.keys(priv.players).length} kids joined (${online} online)`;
    const phaseText = { lobby: 'Setup', test: 'Typing test', playing: 'Round ' + state.roundNumber + ' running', roundOver: 'Round ' + state.roundNumber + ' finished' };
    $('roundStatus').textContent = phaseText[state.phase] + (priv.recycled ? ' · word list ran out and started again' : '');

    // Team board: don't redraw while you're typing in it
    const a = document.activeElement;
    if (a && $('board').contains(a) && a.tagName === 'INPUT') boardDirty = true;
    else renderBoard();

    renderResults();
    renderSeason();
  }

  function renderBoard() {
    boardDirty = false;
    const P = priv.players;
    const cols = [{ id: null, name: 'Not on a team', color: '#9ca3af', order: state.unassigned.map((m) => m.id) }]
      .concat(state.teams.map((t) => ({ ...t, order: t.members.map((m) => m.id) })));

    $('board').innerHTML = cols.map((c) => {
      const skills = c.order.map((id) => P[id] && P[id].skill).filter((x) => typeof x === 'number');
      const avg = skills.length ? (skills.reduce((a, b) => a + b, 0) / skills.length).toFixed(1) : '–';
      const head = c.id
        ? `<input class="team-name" data-team="${c.id}" value="${esc(c.name)}">${state.phase === 'playing' ? `<button class="btn small skip" data-team="${c.id}" title="The current typist isn't here: give the word to the next teammate">Skip ⏭</button>` : ''}`
        : `<span class="title">${c.name}</span>`;
      return `<div class="col" data-team="${c.id || ''}" style="--c:${c.color}">
        <div class="col-head">${head}</div>
        <div class="col-meta">${c.order.length} kids · avg skill <span class="priv">${avg}</span></div>
        ${c.order.map((id, i) => kidCard(P[id], i, c)).join('')}
      </div>`;
    }).join('');
  }

  function kidCard(p, i, col) {
    if (!p) return '';
    const typing = state.teams.some((t) => t.currentPlayerId === p.id);
    const test = p.test ? `${p.test.wpm}wpm ${p.test.acc}%` : p.prevTest ? `last: ${p.prevTest.wpm}wpm ${p.prevTest.acc}%` : '';
    return `<div class="kid ${p.online ? '' : 'offline'} ${typing ? 'typing' : ''}" draggable="true" data-id="${p.id}">
      ${col.id ? `<span class="num">${i + 1}</span>` : ''}
      <span class="dot" title="${p.online ? 'online' : 'offline'}"></span>
      <span class="nm" title="${esc(p.name)}">${esc(p.name)}</span>
      ${p.flag ? `<span class="flag" title="${esc(p.flag)}">⚠</span>` : ''}
      <span class="priv" style="display:flex;flex-direction:column;align-items:end">
        <input class="skill" type="number" step="0.1" min="0" data-id="${p.id}" value="${p.skill == null ? '' : p.skill}" placeholder="skill" title="Skill score (${p.skillSource || 'none'})">
        <span class="mini">${test}</span>
      </span>
      ${col.id ? `<button data-up="${p.id}" data-team="${col.id}" title="Earlier in order">▲</button><button data-down="${p.id}" data-team="${col.id}" title="Later in order">▼</button>` : ''}
      <button data-kick="${p.id}" title="Remove from session">✕</button>
    </div>`;
  }

  // Board events (one listener for everything inside the board)
  const board = $('board');
  board.addEventListener('change', (e) => {
    const t = e.target;
    if (t.classList.contains('skill')) act('setSkill', { playerId: t.dataset.id, skill: t.value });
    if (t.classList.contains('team-name')) act('renameTeam', { teamId: t.dataset.team, name: t.value });
  });
  board.addEventListener('focusout', () => setTimeout(() => { if (boardDirty) renderBoard(); }, 50));
  board.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
  board.addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.up) act('moveInOrder', { teamId: t.dataset.team, playerId: t.dataset.up, dir: -1 });
    if (t.dataset.down) act('moveInOrder', { teamId: t.dataset.team, playerId: t.dataset.down, dir: 1 });
    if (t.dataset.kick && confirm('Remove this player from the session?')) act('kick', { playerId: t.dataset.kick });
    if (t.classList.contains('skip')) act('skipTurn', { teamId: t.dataset.team });
  });

  // Drag and drop kids between teams
  let dragId = null;
  board.addEventListener('dragstart', (e) => {
    const kid = e.target.closest('.kid');
    if (!kid) return;
    dragId = kid.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  board.addEventListener('dragover', (e) => {
    const col = e.target.closest('.col');
    if (!col || !dragId) return;
    e.preventDefault();
    board.querySelectorAll('.col').forEach((c) => c.classList.toggle('drag-over', c === col));
  });
  board.addEventListener('dragleave', (e) => { if (!board.contains(e.relatedTarget)) clearDrag(); });
  board.addEventListener('drop', (e) => {
    const col = e.target.closest('.col');
    if (!col || !dragId) return;
    e.preventDefault();
    // Dropped on top of a kid? Insert before them. Otherwise add to the end.
    const overKid = e.target.closest('.kid');
    let index;
    if (overKid && overKid.dataset.id !== dragId) {
      index = [...col.querySelectorAll('.kid')].filter((k) => k.dataset.id !== dragId).indexOf(overKid);
    }
    act('movePlayer', { playerId: dragId, teamId: col.dataset.team || null, index });
    clearDrag();
  });
  board.addEventListener('dragend', clearDrag);
  function clearDrag() {
    dragId = null;
    board.querySelectorAll('.col').forEach((c) => c.classList.remove('drag-over'));
  }

  // Test results (alphabetical — never a ranking)
  function renderResults() {
    const rows = Object.values(priv.players)
      .filter((p) => p.test || p.prevTest)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => {
        const t = p.test;
        const prev = p.prevTest;
        return `<tr><td>${esc(p.name)}</td>
          <td class="priv">${t ? t.wpm : '–'}</td><td class="priv">${t ? t.acc + '%' : '–'}</td><td class="priv">${t ? t.skill : '–'}</td>
          <td class="priv">${prev ? `${prev.wpm} wpm · ${prev.acc}% · skill ${prev.skill}` : '–'}</td>
          <td class="warn">${p.flag ? '⚠ ' + esc(p.flag) : ''}</td></tr>`;
      }).join('');
    $('results').innerHTML = rows
      ? `<table><tr><th>Name</th><th>WPM</th><th>Accuracy</th><th>Skill</th><th>Previous test</th><th></th></tr>${rows}</table>`
      : '<div class="status">No results yet. Run the typing test, or use the last saved results.</div>';
  }

  function renderSeason() {
    const sz = priv.season;
    const wins = Object.entries(sz.teamWins).sort((a, b) => b[1] - a[1])
      .map(([n, w]) => `<tr><td>${esc(n)}</td><td>${'🏆'.repeat(Math.min(w, 10))} ${w}</td></tr>`).join('');
    const kids = sz.players.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.tests}</td>
      <td class="priv">${p.last ? `${p.last.wpm} wpm · ${p.last.acc}% · skill ${p.last.skill}` : '–'}</td>
      <td>${p.last ? new Date(p.last.date).toLocaleDateString() : ''}</td></tr>`).join('');
    $('season').innerHTML = `<div class="status">${sz.roundsPlayed} rounds played this season (saved in data/season.json)</div>
      ${wins ? `<table><tr><th>Team</th><th>Wins</th></tr>${wins}</table>` : ''}
      ${kids ? `<br><table><tr><th>Kid</th><th>Tests</th><th>Last test</th><th>Date</th></tr>${kids}</table>` : ''}`;
  }

  // =========================================================
  //  PROJECTOR VIEW (public — no speeds or skills here!)
  // =========================================================
  let safes = {};       // teamId -> SafeView
  let safesKey = '';    // rebuild safes when teams/dials change
  let stageMode = '';

  function names() {
    const n = {};
    state.teams.forEach((t) => t.members.forEach((m) => (n[m.id] = m.name)));
    return n;
  }

  function renderStage() {
    const st = $('stage');
    const ph = state.phase;

    if (ph === 'lobby') {
      stageMode = 'lobby';
      const hasTeams = state.teams.some((t) => t.members.length);
      const chips = (list) => `<div class="chips">${list.map((m) => `<span class="chip">${esc(m.name)}</span>`).join('')}</div>`;
      st.innerHTML = `<div class="stage-lobby">
        <div class="bank-sign"><div class="bank">🏦 FIRST BANK OF TYPING</div><div class="sub">vault level B2 · authorised crews only</div></div>
        <div><div class="join-lcd">
          <div class="url"><small>go to</small>${esc(location.host)}</div>
          <div class="code">${state.code}</div>
        </div></div>
        ${hasTeams ? `<div class="team-cols">${state.teams.map((t) => `<div class="team-col" style="--c:${t.color}">
            <h2>${esc(t.name)} ${'⭐'.repeat(Math.min(t.wins, 5))}</h2>${t.members.map((m) => `<div>${esc(m.name)}</div>`).join('')}</div>`).join('')}</div>
          ${state.unassigned.length ? chips(state.unassigned) : ''}` : chips(state.unassigned)}
      </div>`;
      safesKey = '';
      return;
    }

    if (ph === 'test') {
      if (stageMode !== 'test') {
        stageMode = 'test';
        st.innerHTML = `<div class="stage-test"><div class="stencil-title" style="font-size:3.4rem">🔒 SECURITY CHECK</div>
          <div class="muted" style="font-family:var(--label);letter-spacing:.3em;font-size:1.3rem">TYPING TEST IN PROGRESS</div>
          <div class="t" id="stageTimer"></div>
          <div style="font-family:var(--label);font-size:1.6rem">Type the sentences on your iPad. Press <b>space</b> for the next word.</div></div>`;
        startStageTimer();
      }
      return;
    }

    // playing or roundOver: the safes
    const key = state.teams.map((t) => t.id + t.color).join() + '|' + state.settings.dials + '|' + state.roundNumber;
    if (stageMode !== 'safes' || key !== safesKey) {
      stageMode = 'safes';
      safesKey = key;
      safes = {};
      const active = state.teams.filter((t) => t.turns.length);
      st.innerHTML = `<div class="safes" id="safes" style="grid-template-columns:repeat(${Math.max(1, active.length)},1fr)"></div>
        <div class="feed" id="feed"></div><div id="bannerBox"></div>`;
      active.forEach((t) => {
        safes[t.id] = new SafeView(t, state.settings.dials);
        $('safes').appendChild(safes[t.id].el);
      });
    }
    const n = names();
    state.teams.forEach((t) => safes[t.id] && safes[t.id].update(t, n));
    $('feed').innerHTML = state.feed.slice(0, 6).map((f) => `<div>${esc(f.text)}</div>`).join('');

    // Round over banner
    const sum = state.roundSummary;
    if (ph === 'roundOver' && sum) {
      const w = state.teams.find((t) => t.id === sum.winnerTeamId);
      const places = sum.places.map((id, i) => {
        const t = state.teams.find((x) => x.id === id);
        return t ? `${['🥇', '🥈', '🥉', '4️⃣'][i]} ${esc(t.name)}` : '';
      }).join(' &nbsp; ');
      $('bannerBox').innerHTML = `<div class="banner"><div class="card">
        <div class="alarm">🚨 vault cracked 🚨</div>
        <div class="win" style="color:${w ? w.color : '#fff'}">🏆 ${w ? esc(w.name) : 'Round over'}</div>
        ${sum.mostImproved ? `<div class="imp">⭐ Most Improved: ${esc(sum.mostImproved.name)}</div>` : ''}
        <div class="places">${places}</div></div></div>`;
    } else $('bannerBox').innerHTML = '';
  }

  let stageTimer = null;
  function startStageTimer() {
    clearInterval(stageTimer);
    const startAt = Date.now() + state.test.startsInMs;
    const endAt = Date.now() + state.test.endsInMs;
    stageTimer = setInterval(() => {
      const el = $('stageTimer');
      if (!el) return clearInterval(stageTimer);
      const now = Date.now();
      if (now < startAt) el.textContent = Math.ceil((startAt - now) / 1000);
      else el.textContent = Math.max(0, Math.ceil((endAt - now) / 1000));
    }, 200);
  }

  // Live progress bar of whoever is typing
  socket.on('progress', ({ teamId, correct, total, hasError }) => {
    if (safes[teamId]) safes[teamId].setProgress(correct, total, hasError);
  });

  // Sounds & confetti. If a separate projector window is open, only it plays sounds.
  socket.on('fx', (fx) => {
    const soundsHere = stageOnly || !(stageWin && !stageWin.closed);
    if (soundsHere) {
      if (fx.type === 'dial') Sounds.click();
      if (fx.type === 'open') Sounds.open();
      if (fx.type === 'win') Sounds.cheer();
      if (fx.type === 'roundStart') Sounds.tick();
    }
    if (view === 'stage' && (fx.type === 'win' || fx.type === 'open')) {
      const t = state && state.teams.find((x) => x.id === fx.teamId);
      confetti(fx.type === 'win' ? undefined : [t ? t.color : '#fff', '#facc15']);
    }
  });

  setView(view);
})();
