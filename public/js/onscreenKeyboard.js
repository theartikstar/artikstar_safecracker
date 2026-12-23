/*
 * onscreenKeyboard.js — the small picture of the keyboard.
 * In Armenian mode each key shows its Armenian letter (big) and the
 * English key (small). The next key to press glows.
 */
(function () {
  'use strict';
  const AP = window.ArmenianPhonetic;

  const ROWS = [
    ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace'],
    ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash'],
    ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
    ['ShiftLeft', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'ShiftRight'],
    ['Space'],
  ];
  const US = {
    Backquote: '`', Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5', Digit6: '6',
    Digit7: '7', Digit8: '8', Digit9: '9', Digit0: '0', Minus: '-', Equal: '=', BracketLeft: '[',
    BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
    Backspace: '⌫', ShiftLeft: '⇧', ShiftRight: '⇧', Space: 'space',
  };
  const usLabel = (code) => US[code] || code.replace('Key', '');

  class OnscreenKeyboard {
    constructor(container) {
      this.el = container;
      this.mode = null;
      this.keys = {};
      this.setMode('armenian');
    }

    setMode(mode) {
      if (mode === this.mode) return;
      this.mode = mode;
      this.el.innerHTML = '';
      this.el.classList.add('osk');
      this.keys = {};
      ROWS.forEach((row) => {
        const r = document.createElement('div');
        r.className = 'osk-row';
        row.forEach((code) => {
          const k = document.createElement('div');
          k.className = 'osk-key k-' + code;
          const arm = mode === 'armenian' && AP.LAYOUT[code] ? AP.LAYOUT[code][0] : '';
          k.innerHTML = arm
            ? `<span class="osk-arm">${arm}</span><span class="osk-us">${usLabel(code)}</span>`
            : `<span class="osk-main">${usLabel(code)}</span>`;
          r.appendChild(k);
          this.keys[code] = k;
        });
        this.el.appendChild(r);
      });
    }

    /** Make the next key glow. key = {code, shift} or null */
    highlight(key) {
      Object.values(this.keys).forEach((k) => k.classList.remove('next'));
      if (!key) return;
      const k = this.keys[key.code];
      if (k) k.classList.add('next');
      if (key.shift) {
        this.keys.ShiftLeft.classList.add('next');
        this.keys.ShiftRight.classList.add('next');
      }
    }

    /** Show a key being pressed (for the keyboard test page). */
    press(code, down) {
      const k = this.keys[AP.normCode(code)];
      if (!k) return;
      k.classList.toggle('pressed', down);
      // Some iPads don't send "key up" for every key, so un-press it by itself
      if (down) {
        clearTimeout(k._t);
        k._t = setTimeout(() => k.classList.remove('pressed'), 300);
      }
    }
  }

  window.OnscreenKeyboard = OnscreenKeyboard;
})();
