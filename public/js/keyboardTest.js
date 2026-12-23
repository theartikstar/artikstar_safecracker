/*
 * keyboardTest.js — the /keyboard-test page.
 * Uses the SAME TypingBox as the game, so if it works here it works in the game.
 * The debug log shows every keyboard/input event the iPad sends.
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const input = $('testInput');
  const osk = new OnscreenKeyboard($('oskBox'));
  const logEl = $('log');
  const lines = [];
  let debug = false;

  const box = new TypingBox(input, {
    onChange: render,
    onKey: (code, type) => {
      osk.press(code, type === 'down');
      if (type === 'down') $('lastKey').textContent = 'Last key: ' + (code || '(unknown)');
    },
    onLog: (e) => { if (debug) addLog(e); },
  });
  box.setMode('armenian');

  // ----- mode buttons -----
  $('modeSeg').onclick = (e) => {
    const m = e.target.dataset.mode;
    if (!m) return;
    document.querySelectorAll('#modeSeg .btn').forEach((b) => b.classList.toggle('active', b === e.target));
    box.setMode(m);
    osk.setMode(m);
    box.setTarget($('practice').value || null);
    box.focus();
  };
  $('practice').onchange = (e) => { box.setTarget(e.target.value || null); box.focus(); };
  $('clearBtn').onclick = () => { box.clear(); box.focus(); };
  $('debugToggle').onchange = (e) => {
    debug = e.target.checked;
    $('debugBox').classList.toggle('hidden', !debug);
    box.focus();
  };

  function render() {
    const t = box.target;
    const tiles = $('targetTiles');
    if (t == null) tiles.innerHTML = '';
    else {
      const p = box.progress();
      tiles.innerHTML = Array.from(t).map((ch, i) => {
        let c = 'tile' + (ch === ' ' ? ' space' : '');
        if (i < p.correct) c += ' ok';
        else if (i === p.correct) c += p.hasError ? ' bad' : ' cursor';
        return `<div class="${c}">${ch === ' ' ? '&nbsp;' : ch}</div>`;
      }).join('');
      if (box.isComplete()) setTimeout(() => { box.setTarget(t); }, 600); // done: start again
    }
    osk.highlight(box.nextKey());
  }

  // ----- debug log -----
  function addLog(e) {
    const time = new Date().toISOString().slice(17, 23);
    let cls = e.type.startsWith('composition') ? 'comp' : e.type;
    // beforeinput/input that carries data in Armenian mode = the browser tried to type itself
    if ((e.type === 'beforeinput' || e.type === 'input') && e.data && e.mode === 'armenian') cls += ' warn';
    const parts = [time, pad(e.type, 17)];
    if (e.type.startsWith('key')) {
      parts.push(`key=${show(e.key)}`, `code=${show(e.code)}`, `repeat=${e.repeat}`, `isComposing=${e.isComposing}`);
    } else if (e.type === 'beforeinput' || e.type === 'input') {
      parts.push(`inputType=${show(e.inputType)}`, `data=${show(e.data)}`, `isComposing=${e.isComposing}`);
    } else {
      parts.push(`data=${show(e.data)}`);
    }
    parts.push(`  → box="${e.value}"`);
    lines.push(parts.join('  '));
    if (lines.length > 500) lines.shift();
    const div = document.createElement('div');
    div.className = cls;
    div.textContent = parts.join('  ');
    logEl.appendChild(div);
    while (logEl.childNodes.length > 500) logEl.removeChild(logEl.firstChild);
    logEl.scrollTop = logEl.scrollHeight;
  }
  const show = (v) => (v === undefined ? '-' : v === null ? 'null' : JSON.stringify(v));
  const pad = (s, n) => (s + ' '.repeat(n)).slice(0, n);

  $('copyLog').onclick = async () => {
    const text = navigator.userAgent + '\n' + lines.join('\n');
    try { await navigator.clipboard.writeText(text); alert('Log copied!'); }
    catch (e) {
      // fallback: select the text so you can copy it by hand
      const r = document.createRange(); r.selectNodeContents(logEl);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
  };
  $('clearLog').onclick = () => { lines.length = 0; logEl.innerHTML = ''; box.focus(); };

  render();
  box.focus();
})();
