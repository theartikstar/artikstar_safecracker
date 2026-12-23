/*
 * textMatch.js — decides whether a typed word "counts".
 * Shared by the browser AND the server so both agree.
 *
 * We forgive things that are not the kid's fault:
 *   - iPad "smart" quotes and dashes  (’ “ — become ' " -)
 *   - Armenian "եւ" typed as two letters vs. the single letter "և"
 *   - different Unicode forms of the same letter (NFC)
 */
(function (root) {
  'use strict';

  function normalize(s) {
    return String(s || '')
      .normalize('NFC')
      .replace(/[‘’ʼ´]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[–—]/g, '-')
      .replace(/…/g, '...')
      .replace(/եւ/g, 'և')
      .replace(/ /g, ' ');
  }

  /** true when the typed text exactly equals the target (after normalising). */
  function isMatch(typed, target) {
    return normalize(typed) === normalize(target);
  }

  /** How many characters at the start are correct? */
  function correctPrefixLength(typed, target) {
    const a = normalize(typed);
    const b = normalize(target);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  }

  const api = { normalize, isMatch, correctPrefixLength };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TextMatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
