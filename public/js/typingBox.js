/*
 * ============================================================
 *  typingBox.js — the typing input used by the test, the game
 *  and the keyboard-test page.
 * ============================================================
 *
 *  ENGLISH MODE: the browser types normally. We just read the text.
 *
 *  ARMENIAN MODE: WE decide what goes in the box. The box's text is
 *  kept in `this.value` and the input only *shows* it. For every key:
 *
 *    1. keydown  — look at the PHYSICAL key (event.code, e.g. "KeyA"),
 *                  convert it with armenianPhonetic.js, add the letter,
 *                  and call preventDefault() so the browser adds nothing.
 *                  We remember "this key press is already handled".
 *
 *    2. beforeinput — if the browser tries to insert something anyway
 *                  (this is what made the old site "sticky"/doubled):
 *                    • key was already handled → cancel it (no double)
 *                    • key was NOT handled (code was "Unidentified",
 *                      "Process", missing...) → convert it now, from the
 *                      code if we have it, otherwise from the character
 *                      (e.g. "[" or a smart quote "’") → insert ONCE.
 *
 *    3. input / compositionend — final safety net. If the box's text is
 *                  different from this.value (e.g. a dead key started a
 *                  "composition"), we convert anything un-handled and
 *                  then put our own text back.
 *
 *  So every key press is turned into a letter in exactly ONE place.
 *  Held-down keys (event.repeat) are ignored, except Backspace.
 * ============================================================
 */
(function () {
  'use strict';
  const AP = window.ArmenianPhonetic;
  const TM = window.TextMatch;
  const SAME_KEY_WINDOW_MS = 600; // beforeinput/input this soon after keydown = same key press

  class TypingBox {
    /**
     * @param {HTMLInputElement} input
     * @param {object} opts
     *   onChange(value)   – text changed
     *   onEnter()         – Enter pressed
     *   onKey(code, type) – a key went down/up (for the on-screen keyboard)
     *   onLog(entry)      – every event, for the debug log
     */
    constructor(input, opts = {}) {
      this.input = input;
      this.opts = opts;
      this.mode = 'english';
      this.enabled = true;
      this.value = '';
      this.pending = null;   // the key press we are in the middle of
      this.composing = false;
      this.target = null;
      this.resetStats();

      // Turn off everything "smart" the iPad might do
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('enterkeyhint', 'done');
      input.spellcheck = false;

      const on = (type, fn) => input.addEventListener(type, fn.bind(this));
      on('keydown', this._keydown);
      on('keyup', this._keyup);
      on('beforeinput', this._beforeinput);
      on('input', this._input);
      on('compositionstart', this._compositionstart);
      on('compositionupdate', (e) => this._log(e));
      on('compositionend', this._compositionend);
      on('paste', (e) => { e.preventDefault(); this._log(e); }); // no pasting answers :)
      on('drop', (e) => e.preventDefault());
    }

    // ---------------- public methods ----------------

    setMode(mode) {
      this.mode = mode === 'armenian' ? 'armenian' : 'english';
      this.input.setAttribute('lang', this.mode === 'armenian' ? 'hy' : 'en');
      this.clear();
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (!on) this.clear();
    }

    /** Start a new word: clears the box and the stats. */
    setTarget(word) {
      this.target = word == null ? null : TM.normalize(word);
      this.clear();
      this.resetStats();
    }

    clear() {
      this.value = '';
      this._render();
    }

    focus() {
      try { this.input.focus({ preventScroll: true }); } catch (e) { this.input.focus(); }
    }

    resetStats() {
      this.stats = { keystrokes: 0, errors: 0, firstAt: 0, lastAt: 0 };
    }

    /** Numbers for the current word: chars, keystrokes, errors, ms. */
    getStats() {
      const s = this.stats;
      return {
        chars: this.target ? this.target.length : this.value.length,
        keystrokes: s.keystrokes,
        errors: s.errors,
        ms: s.firstAt ? Math.max(300, s.lastAt - s.firstAt + 300) : 0,
      };
    }

    /** Is the typed text exactly the target? */
    isComplete() {
      return this.target != null && TM.isMatch(this.value, this.target);
    }

    /** How many letters at the start are right, and is there a mistake? */
    progress() {
      if (this.target == null) return { correct: 0, total: 0, hasError: false };
      const typed = TM.normalize(this.value);
      const correct = TM.correctPrefixLength(typed, this.target);
      return { correct, total: this.target.length, hasError: typed.length > correct };
    }

    /** Which key should be pressed next? → { code, shift } or null */
    nextKey() {
      if (this.target == null) return null;
      const p = this.progress();
      if (p.hasError) return { code: 'Backspace', shift: false };
      const ch = this.target[p.correct];
      if (ch == null) return null;
      if (ch === ' ') return { code: 'Space', shift: false };
      return this.mode === 'armenian' ? AP.keyForArmenianChar(ch) : AP.keyForUsChar(ch);
    }

    // ---------------- event handlers ----------------

    _keydown(e) {
      this._log(e);
      const code = codeOf(e);
      if (this.opts.onKey) this.opts.onKey(code, 'down');
      if (e.ctrlKey || e.metaKey) return; // let Cmd+R, Cmd+Tab etc. work

      if (e.key === 'Enter' || code === 'Enter' || code === 'NumpadEnter') {
        e.preventDefault();
        if (this.opts.onEnter) this.opts.onEnter();
        return;
      }
      if (!this.enabled) {
        if (code !== 'Tab') e.preventDefault();
        return;
      }

      // ---------- English: let the browser type, just block held-key repeats ----------
      if (this.mode === 'english') {
        if (e.repeat && code !== 'Backspace') e.preventDefault();
        return;
      }

      // ---------- Armenian ----------
      const now = performance.now();
      this.pending = { code, shift: e.shiftKey, caps: caps(e), handled: false, t: now };

      if (e.altKey) { // Option/Alt + key would type a special symbol: ignore
        e.preventDefault();
        this.pending.handled = true;
        return;
      }
      if (code === 'Backspace') {
        e.preventDefault();
        this._backspace();
        this.pending.handled = true;
        return;
      }
      if (e.repeat) { // key held down: ignore the repeats
        e.preventDefault();
        this.pending.handled = true;
        return;
      }
      if (code === 'Space') {
        e.preventDefault();
        this._insert(' ');
        this.pending.handled = true;
        return;
      }
      if (/^Arrow|^Home$|^End$|^Delete$|^PageUp$|^PageDown$/.test(code)) {
        e.preventDefault(); // keep the cursor at the end
        this.pending.handled = true;
        return;
      }
      const ch = code ? AP.charForCode(code, e.shiftKey, caps(e)) : null;
      if (ch) {
        e.preventDefault();
        this._insert(ch);
        this.pending.handled = true;
      }
      // else: we couldn't tell which key it was → beforeinput will handle it
    }

    _keyup(e) {
      this._log(e);
      if (this.opts.onKey) this.opts.onKey(codeOf(e), 'up');
    }

    _beforeinput(e) {
      this._log(e);
      if (this.mode === 'english') {
        if (!this.enabled) e.preventDefault();
        return;
      }
      // Composition text can't always be cancelled; we fix it at compositionend.
      if (e.inputType === 'insertCompositionText' || e.isComposing) return;

      e.preventDefault(); // In Armenian mode the browser never edits the box itself.
      if (!this.enabled) return;

      const p = this._recentPending();
      if (p && p.handled) return; // keydown already did this key → this would be a DOUBLE. Cancelled.

      if (e.inputType && e.inputType.startsWith('delete')) {
        this._backspace();
      } else if (e.data) {
        this._insertConverted(e.data, p);
      }
      if (p) p.handled = true;
    }

    _input(e) {
      this._log(e);
      if (this.mode === 'english') {
        if (!this.enabled) { this.input.value = ''; return; }
        this._englishInput();
        return;
      }
      if (!this.composing) this._reconcile();
    }

    _compositionstart(e) {
      this._log(e);
      this.composing = true;
    }

    _compositionend(e) {
      this._log(e);
      this.composing = false;
      if (this.mode === 'english') return;
      // Some browsers send one more 'input' after compositionend; check now and again after it.
      this._reconcile(e.data);
      setTimeout(() => this._reconcile(), 0);
    }

    // ---------------- helpers ----------------

    _recentPending() {
      const p = this.pending;
      return p && performance.now() - p.t < SAME_KEY_WINDOW_MS ? p : null;
    }

    /** The input shows something different from this.value: fix it. */
    _reconcile(compositionData) {
      const shown = this.input.value;
      if (shown === this.value) return;
      const p = this._recentPending();
      if (this.enabled && !(p && p.handled)) {
        const extra = compositionData || (shown.startsWith(this.value) ? shown.slice(this.value.length) : '');
        if (extra) this._insertConverted(extra, p);
        if (p) p.handled = true;
      }
      this._render();
    }

    /**
     * Convert characters the browser wanted to type into Armenian.
     * If we know the physical key (pending.code), use that — this also
     * undoes iPad smart punctuation, because we ignore the character.
     */
    _insertConverted(text, pending) {
      let usedPending = false;
      for (const c of text) {
        let ch = null;
        if (pending && pending.code && !usedPending) {
          ch = AP.charForCode(pending.code, pending.shift, pending.caps);
          usedPending = true;
        }
        if (!ch) {
          if (c === ' ') ch = ' ';
          else if (AP.isArmenianLetter(c)) ch = c; // already Armenian (e.g. Armenian keyboard)
          else {
            const k = AP.keyForUsChar(c);
            if (k) ch = AP.charForCode(k.code, k.shift, false);
          }
        }
        if (ch) this._insert(ch);
      }
    }

    _insert(ch) {
      if (!this.enabled || this.value.length > 300) return;
      this.value += ch;
      this._count(ch);
      this._render();
    }

    _backspace() {
      if (!this.value) return;
      this.value = Array.from(this.value).slice(0, -1).join('');
      this._render();
    }

    /** English mode: the browser changed the text; update this.value and the stats. */
    _englishInput() {
      const shown = this.input.value;
      const old = this.value;
      if (shown.length > old.length && shown.startsWith(old)) {
        for (const c of shown.slice(old.length)) { this.value += c; this._count(c); }
      } else {
        this.value = shown; // deletion or iPad replaced something
      }
      if (this.opts.onChange) this.opts.onChange(this.value);
    }

    /** Count a typed character for accuracy. Wrong = makes the text stop matching. */
    _count() {
      const now = performance.now();
      const s = this.stats;
      if (!s.firstAt) s.firstAt = now;
      s.lastAt = now;
      s.keystrokes += 1;
      if (this.target != null && this.progress().hasError) s.errors += 1;
    }

    _render() {
      if (this.input.value !== this.value) this.input.value = this.value;
      try {
        const n = this.input.value.length;
        this.input.setSelectionRange(n, n);
      } catch (e) { /* not focused yet */ }
      if (this.opts.onChange) this.opts.onChange(this.value);
    }

    _log(e) {
      if (!this.opts.onLog) return;
      this.opts.onLog({
        type: e.type,
        key: e.key,
        code: e.code,
        repeat: e.repeat,
        isComposing: e.isComposing,
        inputType: e.inputType,
        data: e.data,
        mode: this.mode,
        value: this.value,
      });
    }
  }

  /** Which physical key? Uses event.code, with fallbacks if the keyboard doesn't say. */
  function codeOf(e) {
    if (e.code && e.code !== 'Unidentified') return AP.normCode(e.code);
    if (e.key === 'Backspace' || e.keyCode === 8) return 'Backspace';
    if (e.key === ' ' || e.keyCode === 32) return 'Space';
    if (e.key === 'Enter' || e.keyCode === 13) return 'Enter';
    if (e.key && e.key.length === 1) {
      const k = AP.keyForUsChar(e.key);
      if (k) return k.code;
    }
    return ''; // unknown — beforeinput will work it out from the character
  }

  function caps(e) {
    return !!(e.getModifierState && e.getModifierState('CapsLock'));
  }

  window.TypingBox = TypingBox;
  window.TypingBox.codeOf = codeOf;
})();
