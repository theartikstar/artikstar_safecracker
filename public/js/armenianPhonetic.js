/*
 * ============================================================
 *  armenianPhonetic.js  —  THE KEY-TO-LETTER MAP
 * ============================================================
 *  This is the ONE file that decides which Armenian letter each
 *  physical key types. It follows the Windows "Armenian Phonetic"
 *  layout (KLID 0002042B).
 *
 *  HOW TO READ / EDIT IT
 *  ---------------------
 *  Each line looks like:
 *      KeyA: ['ա', 'Ա'],
 *        ^      ^    ^
 *        |      |    └─ typed with Shift (or Caps Lock)
 *        |      └────── typed normally
 *        └───────────── the PHYSICAL key (event.code). "KeyA" means
 *                       "the key where A is on a US keyboard", even if
 *                       the iPad thinks it's using another language.
 *
 *  To fix a letter, just change the character between the quotes
 *  and save. Restart is NOT needed: refresh the page.
 *
 *  Letters are confirmed against the Windows layout. The punctuation
 *  keys marked "CHECK" were less certain — they are not used by any
 *  of the built-in word lists, but feel free to correct them.
 *
 *  This file works both in the browser (window.ArmenianPhonetic)
 *  and on the server (require('./public/js/armenianPhonetic.js')).
 * ============================================================
 */
(function (root) {
  'use strict';

  // ---------- 1. The layout: event.code -> [normal, shift] ----------
  const LAYOUT = {
    // Number row
    Backquote:    ['՝', '՜'],   // CHECK  (Armenian comma-like accents)
    Digit1:       ['է', 'Է'],
    Digit2:       ['թ', 'Թ'],
    Digit3:       ['փ', 'Փ'],
    Digit4:       ['ձ', 'Ձ'],
    Digit5:       ['ջ', 'Ջ'],
    Digit6:       ['ւ', 'Ւ'],
    Digit7:       ['և', 'և'],   // և has no capital form
    Digit8:       ['ր', 'Ր'],
    Digit9:       ['չ', 'Չ'],
    Digit0:       ['ճ', 'Ճ'],
    Minus:        ['-', '–'],   // CHECK
    Equal:        ['ժ', 'Ժ'],

    // Top letter row
    KeyQ: ['ք', 'Ք'],
    KeyW: ['ո', 'Ո'],
    KeyE: ['ե', 'Ե'],
    KeyR: ['ռ', 'Ռ'],
    KeyT: ['տ', 'Տ'],
    KeyY: ['ը', 'Ը'],
    KeyU: ['ւ', 'Ւ'],
    KeyI: ['ի', 'Ի'],
    KeyO: ['օ', 'Օ'],
    KeyP: ['պ', 'Պ'],
    BracketLeft:  ['խ', 'Խ'],
    BracketRight: ['ծ', 'Ծ'],
    Backslash:    ['շ', 'Շ'],

    // Home row
    KeyA: ['ա', 'Ա'],
    KeyS: ['ս', 'Ս'],
    KeyD: ['դ', 'Դ'],
    KeyF: ['ֆ', 'Ֆ'],
    KeyG: ['գ', 'Գ'],
    KeyH: ['հ', 'Հ'],
    KeyJ: ['յ', 'Յ'],
    KeyK: ['կ', 'Կ'],
    KeyL: ['լ', 'Լ'],
    Semicolon:    [';', '։'],   // CHECK  (։ is the Armenian full stop)
    Quote:        ['՛', '"'],   // CHECK

    // Bottom row
    IntlBackslash: ['«', '»'],  // extra key left of Z on some (ISO) keyboards
    KeyZ: ['զ', 'Զ'],
    KeyX: ['ղ', 'Ղ'],
    KeyC: ['ց', 'Ց'],
    KeyV: ['վ', 'Վ'],
    KeyB: ['բ', 'Բ'],
    KeyN: ['ն', 'Ն'],
    KeyM: ['մ', 'Մ'],
    Comma:        [',', '«'],   // CHECK
    Period:       ['․', '»'],   // CHECK  (․ is U+2024, used as Armenian period-dot)
    Slash:        ['/', '՞'],   // CHECK  (՞ is the Armenian question mark)
  };

  // ---------- 2. Other names some keyboards report ----------
  // Some Bluetooth keyboards (e.g. Green Lion) report a key with a
  // different code. Map those alternative codes to the code above.
  const CODE_ALIASES = {
    IntlYen: 'Backslash',
    IntlRo: 'Slash',
    Oem102: 'IntlBackslash',
  };

  // ---------- 3. US-English character -> physical key ----------
  // Used when the browser does NOT tell us event.code (it reports ""
  // or "Unidentified"), so we work backwards from the character it
  // tried to insert. Includes iPad "smart punctuation" versions.
  const US_CHAR_TO_CODE = {};
  (function buildUs() {
    const rows = [
      ['Backquote', '`', '~'], ['Digit1', '1', '!'], ['Digit2', '2', '@'],
      ['Digit3', '3', '#'], ['Digit4', '4', '$'], ['Digit5', '5', '%'],
      ['Digit6', '6', '^'], ['Digit7', '7', '&'], ['Digit8', '8', '*'],
      ['Digit9', '9', '('], ['Digit0', '0', ')'], ['Minus', '-', '_'],
      ['Equal', '=', '+'], ['BracketLeft', '[', '{'], ['BracketRight', ']', '}'],
      ['Backslash', '\\', '|'], ['Semicolon', ';', ':'], ['Quote', "'", '"'],
      ['Comma', ',', '<'], ['Period', '.', '>'], ['Slash', '/', '?'],
      ['IntlBackslash', '§', '±'],
    ];
    rows.forEach(([code, n, s]) => {
      US_CHAR_TO_CODE[n] = { code, shift: false };
      US_CHAR_TO_CODE[s] = { code, shift: true };
    });
    'abcdefghijklmnopqrstuvwxyz'.split('').forEach((ch) => {
      const code = 'Key' + ch.toUpperCase();
      US_CHAR_TO_CODE[ch] = { code, shift: false };
      US_CHAR_TO_CODE[ch.toUpperCase()] = { code, shift: true };
    });
    // iPad smart punctuation & friends -> the key that was really pressed
    Object.assign(US_CHAR_TO_CODE, {
      '‘': { code: 'Quote', shift: false },     // ‘
      '’': { code: 'Quote', shift: false },     // ’
      '“': { code: 'Quote', shift: true },      // “
      '”': { code: 'Quote', shift: true },      // ”
      '—': { code: 'Minus', shift: false },     // — (from --)
      '–': { code: 'Minus', shift: false },     // –
      '…': { code: 'Period', shift: false },    // … (from ...)
      '´': { code: 'Quote', shift: false },     // ´
      'ˋ': { code: 'Backquote', shift: false }, // ˋ
    });
  })();

  // ---------- 4. Reverse map: Armenian letter -> key ----------
  // Used to highlight "the next key to press" on the on-screen keyboard.
  const ARM_TO_KEY = {};
  Object.keys(LAYOUT).forEach((code) => {
    const [n, s] = LAYOUT[code];
    if (!(n in ARM_TO_KEY)) ARM_TO_KEY[n] = { code, shift: false };
    if (!(s in ARM_TO_KEY)) ARM_TO_KEY[s] = { code, shift: n !== s };
  });
  // ւ appears on both Digit6 and KeyU; prefer KeyU (more natural).
  ARM_TO_KEY['ւ'] = { code: 'KeyU', shift: false };
  ARM_TO_KEY['Ւ'] = { code: 'KeyU', shift: true };
  ARM_TO_KEY[' '] = { code: 'Space', shift: false };

  // Keys that are "letters" for Caps Lock purposes (everything that
  // types an Armenian letter: real letter keys + number row etc.)
  function isArmenianLetter(ch) {
    return /[Ա-և]/.test(ch);
  }

  /** Normalise a code (handles aliases). */
  function normCode(code) {
    return CODE_ALIASES[code] || code;
  }

  /**
   * Convert a physical key to an Armenian character.
   * @param {string} code     event.code, e.g. "KeyA"
   * @param {boolean} shift   is Shift held?
   * @param {boolean} caps    is Caps Lock on?
   * @returns {string|null}   the character, or null if not mapped
   */
  function charForCode(code, shift, caps) {
    const entry = LAYOUT[normCode(code)];
    if (!entry) return null;
    let upper = !!shift;
    // Caps Lock flips case, but only for Armenian letters (not punctuation)
    if (caps && isArmenianLetter(entry[0])) upper = !upper;
    return upper ? entry[1] : entry[0];
  }

  /** Work backwards from a US character (e.g. "[" or "’") to a key. */
  function keyForUsChar(ch) {
    return US_CHAR_TO_CODE[ch] || null;
  }

  /** Which key (and Shift?) types this Armenian character? */
  function keyForArmenianChar(ch) {
    return ARM_TO_KEY[ch] || null;
  }

  /** Which keyboard row is a code on? Used for "difficulty" matching. */
  function rowOfCode(code) {
    code = normCode(code);
    if (/^Digit|^Backquote$|^Minus$|^Equal$/.test(code)) return 'number';
    if (/^Key[QWERTYUIOP]$|^Bracket|^Backslash$/.test(code)) return 'top';
    if (/^Key[ASDFGHJKL]$|^Semicolon$|^Quote$/.test(code)) return 'home';
    if (/^Key[ZXCVBNM]$|^Comma$|^Period$|^Slash$|^IntlBackslash$/.test(code)) return 'bottom';
    if (code === 'Space') return 'space';
    return 'other';
  }

  const api = {
    LAYOUT,
    CODE_ALIASES,
    charForCode,
    keyForUsChar,
    keyForArmenianChar,
    rowOfCode,
    normCode,
    isArmenianLetter,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api; // Node
  else root.ArmenianPhonetic = api; // Browser
})(typeof window !== 'undefined' ? window : globalThis);
