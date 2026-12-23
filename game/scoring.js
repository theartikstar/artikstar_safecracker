/*
 * scoring.js — turns raw typing numbers into WPM, accuracy and skill.
 *
 * The iPad counts, for a stretch of typing:
 *   chars      = characters in the words the kid completed
 *   keystrokes = characters the kid typed (not counting Backspace)
 *   errors     = typed characters that were wrong when typed
 *   ms         = milliseconds spent typing
 */
const { ACCURACY_POWER } = require('./config');

/** Words per minute. A "word" is 5 characters (the usual typing-test rule). */
function wpm(chars, ms) {
  if (!ms || !chars) return 0;
  ms = Math.max(ms, 300); // a very short word typed super fast shouldn't give a silly number
  return Math.min(200, Math.round((chars / 5 / (ms / 60000)) * 10) / 10);
}

/** Accuracy in percent (0–100). */
function accuracy(keystrokes, errors) {
  if (!keystrokes) return 100;
  const pct = ((keystrokes - errors) / keystrokes) * 100;
  return Math.max(0, Math.round(pct * 10) / 10);
}

/** Skill score: speed, heavily weighted by accuracy. */
function skill(wpmValue, accPercent) {
  const s = wpmValue * Math.pow(accPercent / 100, ACCURACY_POWER);
  return Math.round(s * 10) / 10;
}

/** Make sure numbers sent from an iPad are sane (no cheating with huge numbers). */
function cleanStats(raw) {
  const n = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const s = {
    chars: n(raw && raw.chars, 5000),
    keystrokes: n(raw && raw.keystrokes, 10000),
    errors: n(raw && raw.errors, 10000),
    ms: n(raw && raw.ms, 30 * 60 * 1000),
  };
  if (s.errors > s.keystrokes) s.errors = s.keystrokes;
  return s;
}

/** Add one set of stats onto another (used to total up a round). */
function addStats(total, s) {
  total.chars += s.chars;
  total.keystrokes += s.keystrokes;
  total.errors += s.errors;
  total.ms += s.ms;
  return total;
}

function summarize(s) {
  const w = wpm(s.chars, s.ms);
  const a = accuracy(s.keystrokes, s.errors);
  return { wpm: w, acc: a, skill: skill(w, a) };
}

module.exports = { wpm, accuracy, skill, cleanStats, addStats, summarize };
