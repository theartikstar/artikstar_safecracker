/*
 * safeView.js — draws one team's BANK VAULT DOOR.
 * Used big on the projector and small on each kid's iPad.
 *
 *   const safe = new SafeView(team, dials, { mini: false });
 *   container.appendChild(safe.el);
 *   safe.update(team, namesById);   // call whenever the state changes
 *
 * What the kids see:
 *   • Round steel vault door with locking BOLTS around the edge
 *     (one bolt per code word). A correct word pulls one bolt back
 *     and its light turns green.
 *   • The combination dial in the middle spins with every crack.
 *   • When every bolt is open, the spoke wheel turns, the door swings
 *     open, and the gold inside is revealed.
 *
 * The drawing is SVG (shapes described in code). Only CSS classes and
 * transforms change on update, so the animations in style.css play smoothly.
 */
(function () {
  'use strict';
  let uid = 0;

  class SafeView {
    /**
     * @param team  { id, color, name? }
     * @param dials number of bolts (3–10)
     * @param opts  { mini: smaller version, decor: just a decoration (join screen) }
     */
    constructor(team, dials, opts = {}) {
      this.teamId = team.id;
      this.dials = dials;
      this.mini = !!opts.mini;
      const id = 'v' + uid++;

      const el = document.createElement('div');
      el.className = 'safe-card' + (this.mini ? ' mini' : '') + (opts.decor ? ' decor' : '');
      el.style.setProperty('--team', team.color);
      el.innerHTML = `
        ${opts.decor ? '' : '<div class="plaque"><span class="safe-name"></span><span class="safe-wins"></span></div>'}
        <div class="vault">
          ${frameSvg(id, dials)}
          <div class="vault-place"></div>
          <div class="vault-door">${doorSvg(id, dials)}</div>
        </div>
        ${opts.decor ? '' : `
        <div class="status-panel">
          <div class="leds">${Array.from({ length: dials }, () => '<span class="led"></span>').join('')}</div>
          <div class="safe-status"></div>
          <div class="safe-progress"><div class="bar"></div></div>
        </div>`}`;
      this.el = el;
      this.$ = (sel) => el.querySelector(sel);
    }

    /**
     * @param team   a team from the public state
     * @param names  { playerId: name }
     */
    update(team, names) {
      this.el.style.setProperty('--team', team.color);
      this.$('.safe-name').textContent = team.name;
      this.$('.safe-wins').textContent = team.wins ? '⭐'.repeat(Math.min(team.wins, 5)) + (team.wins > 5 ? '×' + team.wins : '') : '';

      // Bolts & lights: the first `dialsOpen` are unlocked
      const open = team.dialsOpen;
      this.el.querySelectorAll('.bolt').forEach((b, i) => b.classList.toggle('open', i < open));
      this.el.querySelectorAll('.frame-led').forEach((b, i) => b.classList.toggle('on', i < open));
      this.el.querySelectorAll('.leds .led').forEach((b, i) => {
        b.classList.toggle('on', i < open);
        b.classList.toggle('now', i === open && !!team.currentPlayerId);
      });
      // Spin the combination dial a different amount for each crack
      this.$('.combo').style.transform = `rotate(${open * 317 + (open % 2 ? -40 : 25)}deg)`;

      // Door
      const done = team.finished && team.turns.length > 0;
      this.el.classList.toggle('finished', done);
      this.el.classList.toggle('winner', done && team.place === 1);
      this.$('.vault-place').textContent = done ? placeText(team.place) : '';

      // Status line on the little screen under the door
      let status = '';
      if (done) status = team.place === 1 ? '🏆 VAULT CRACKED FIRST!' : '🎉 VAULT OPEN!';
      else if (team.currentPlayerId) {
        status = `✏️ <b>${esc(names[team.currentPlayerId] || '?')}</b> is cracking…`;
        if (team.nextPlayerId && !this.mini) status += `<small>next: ${esc(names[team.nextPlayerId] || '?')}</small>`;
      } else if (!team.turns.length) status = '<small>no crew</small>';
      this.$('.safe-status').innerHTML = status;
      if (!team.currentPlayerId) this.setProgress(0, 1, false);
    }

    /** Bar under the door showing how far the current typist is. */
    setProgress(correct, total, hasError) {
      const bar = this.$('.safe-progress .bar');
      if (!bar) return;
      bar.style.width = total ? Math.round((correct / total) * 100) + '%' : '0%';
      bar.classList.toggle('error', !!hasError);
    }
  }

  // ---------------------------------------------------------
  //  SVG DRAWINGS  (viewBox is 440×440, centre at 220,220)
  // ---------------------------------------------------------
  const C = 220;      // centre
  const DOOR_R = 168; // door radius

  /** The wall around the door: steel frame, lights, dark hole, gold inside. */
  function frameSvg(id, n) {
    let leds = '';
    for (let i = 0; i < n; i++) {
      const a = angle(i, n);
      const x = C + Math.cos(a) * 205;
      const y = C + Math.sin(a) * 205;
      leds += `<circle class="frame-led" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/>`;
    }
    // Gold bars: a little pyramid (3 + 2 + 1)
    const bar = (x, y) =>
      `<g transform="translate(${x} ${y})"><path d="M-34 0 L34 0 L26 -22 L-26 -22 Z" fill="url(#gold${id})" stroke="#8a6512" stroke-width="2"/>` +
      `<path d="M-22 -18 L22 -18" stroke="#fff6c8" stroke-width="3" opacity=".7"/></g>`;
    return `<svg class="vault-frame" viewBox="0 0 440 440" aria-hidden="true">
      <defs>
        <linearGradient id="wall${id}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#5b6472"/><stop offset=".5" stop-color="#3a414c"/><stop offset="1" stop-color="#262b33"/>
        </linearGradient>
        <radialGradient id="hole${id}" cx=".5" cy=".45" r=".6">
          <stop offset="0" stop-color="#3b2f12"/><stop offset=".7" stop-color="#14110a"/><stop offset="1" stop-color="#050505"/>
        </radialGradient>
        <linearGradient id="gold${id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff1a8"/><stop offset=".45" stop-color="#facc15"/><stop offset="1" stop-color="#b7860b"/>
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="432" height="432" rx="28" fill="url(#wall${id})" stroke="#1b1f25" stroke-width="6"/>
      ${[[24, 24], [416, 24], [24, 416], [416, 416]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="#9aa3af" stroke="#1f242b" stroke-width="2"/>`).join('')}
      <circle cx="${C}" cy="${C}" r="${DOOR_R + 14}" fill="#1b1f25"/>
      <circle cx="${C}" cy="${C}" r="${DOOR_R + 4}" fill="url(#hole${id})"/>
      <g class="loot">
        ${bar(150, 300)}${bar(220, 300)}${bar(290, 300)}
        ${bar(185, 278)}${bar(255, 278)}
        ${bar(220, 256)}
        <text x="120" y="215" font-size="38">💰</text><text x="268" y="222" font-size="32">💎</text>
        <text x="196" y="200" font-size="34">🪙</text>
      </g>
      ${leds}
    </svg>`;
  }

  /** The round door itself: bolts, steel, rivets, spoke wheel, combination dial. */
  function doorSvg(id, n) {
    let bolts = '';
    for (let i = 0; i < n; i++) {
      const deg = (angle(i, n) * 180) / Math.PI;
      bolts += `<g transform="rotate(${deg.toFixed(1)} ${C} ${C})">
        <rect class="bolt" x="${C + 132}" y="${C - 10}" width="62" height="20" rx="6"/></g>`;
    }
    let rivets = '';
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      rivets += `<circle cx="${(C + Math.cos(a) * 152).toFixed(1)}" cy="${(C + Math.sin(a) * 152).toFixed(1)}" r="4.5" fill="#cfd5dd" stroke="#4b5563" stroke-width="1.5"/>`;
    }
    let ticks = '';
    for (let i = 0; i < 100; i += 2) {
      const a = (i / 100) * Math.PI * 2 - Math.PI / 2;
      const r1 = i % 10 === 0 ? 46 : 52;
      ticks += `<line x1="${(C + Math.cos(a) * r1).toFixed(1)}" y1="${(C + Math.sin(a) * r1).toFixed(1)}" x2="${(C + Math.cos(a) * 58).toFixed(1)}" y2="${(C + Math.sin(a) * 58).toFixed(1)}" stroke="#e5e7eb" stroke-width="${i % 10 === 0 ? 3 : 1.5}"/>`;
    }
    let nums = '';
    for (let i = 0; i < 100; i += 20) {
      const a = (i / 100) * Math.PI * 2 - Math.PI / 2;
      nums += `<text x="${(C + Math.cos(a) * 36).toFixed(1)}" y="${(C + Math.sin(a) * 36 + 5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700" fill="#f3f4f6" font-family="Oswald, sans-serif">${i}</text>`;
    }
    const spoke = (deg) => `<g transform="rotate(${deg} ${C} ${C})">
        <rect x="${C - 7}" y="${C - 128}" width="14" height="128" rx="6" fill="url(#spoke${id})" stroke="#374151" stroke-width="2"/>
        <circle cx="${C}" cy="${C - 128}" r="14" fill="url(#knob${id})" stroke="#374151" stroke-width="2"/></g>`;

    return `<svg viewBox="0 0 440 440" aria-hidden="true">
      <defs>
        <radialGradient id="steel${id}" cx=".35" cy=".3" r=".85">
          <stop offset="0" stop-color="#f1f4f8"/><stop offset=".45" stop-color="#b8c0cb"/><stop offset="1" stop-color="#6b7480"/>
        </radialGradient>
        <radialGradient id="inner${id}" cx=".4" cy=".35" r=".8">
          <stop offset="0" stop-color="#dfe4ea"/><stop offset="1" stop-color="#8b95a1"/>
        </radialGradient>
        <linearGradient id="spoke${id}" x1="0" x2="1"><stop offset="0" stop-color="#e5e7eb"/><stop offset=".5" stop-color="#9ca3af"/><stop offset="1" stop-color="#e5e7eb"/></linearGradient>
        <radialGradient id="knob${id}" cx=".35" cy=".35"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#9ca3af"/></radialGradient>
        <radialGradient id="dial${id}" cx=".4" cy=".35"><stop offset="0" stop-color="#4b5563"/><stop offset="1" stop-color="#111827"/></radialGradient>
      </defs>
      ${bolts}
      <circle cx="${C}" cy="${C}" r="${DOOR_R}" fill="url(#steel${id})" stroke="#4b5563" stroke-width="4"/>
      <circle class="team-ring" cx="${C}" cy="${C}" r="${DOOR_R - 6}" fill="none" stroke-width="7"/>
      ${rivets}
      <circle cx="${C}" cy="${C}" r="138" fill="url(#inner${id})" stroke="#6b7280" stroke-width="3"/>
      <circle cx="${C}" cy="${C}" r="118" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="2"/>
      <g class="wheel">${spoke(0)}${spoke(120)}${spoke(240)}</g>
      <circle cx="${C}" cy="${C}" r="66" fill="#1f2937" stroke="#9ca3af" stroke-width="4"/>
      <g class="combo">
        <circle cx="${C}" cy="${C}" r="60" fill="url(#dial${id})"/>
        ${ticks}${nums}
        <circle cx="${C}" cy="${C}" r="20" fill="url(#knob${id})" stroke="#374151" stroke-width="2"/>
      </g>
      <path d="M${C - 9} ${C - 82} L${C + 9} ${C - 82} L${C} ${C - 67} Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.5"/>
    </svg>`;
  }

  /** Bolts start at the top and go round clockwise. */
  function angle(i, n) {
    return (i / n) * Math.PI * 2 - Math.PI / 2;
  }

  function placeText(p) {
    return ['', '1st 🥇', '2nd 🥈', '3rd 🥉', '4th'][p] || '';
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  /** Confetti burst — gold coins and team colours raining down. */
  function confetti(colors = ['#facc15', '#fde68a', '#22c55e', '#ef4444', '#3b82f6', '#f59e0b']) {
    const c = document.createElement('canvas');
    c.className = 'confetti';
    document.body.appendChild(c);
    const ctx = c.getContext('2d');
    c.width = innerWidth;
    c.height = innerHeight;
    const bits = Array.from({ length: 170 }, () => ({
      x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.5,
      vx: Math.random() * 4 - 2, vy: 2 + Math.random() * 4,
      r: Math.random() * Math.PI, vr: Math.random() * 0.2 - 0.1,
      w: 8 + Math.random() * 8, h: 4 + Math.random() * 6,
      coin: Math.random() < 0.35,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));
    let frames = 0;
    (function draw() {
      ctx.clearRect(0, 0, c.width, c.height);
      bits.forEach((b) => {
        b.x += b.vx; b.y += b.vy; b.r += b.vr; b.vy += 0.03;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r);
        if (b.coin) { // a spinning gold coin
          ctx.scale(Math.abs(Math.cos(b.r * 3)) + 0.15, 1);
          ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2; ctx.stroke();
        } else {
          ctx.fillStyle = b.color; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        }
        ctx.restore();
      });
      if (++frames < 260) requestAnimationFrame(draw);
      else c.remove();
    })();
  }

  window.SafeView = SafeView;
  window.confetti = confetti;
  window.esc = esc;
})();
