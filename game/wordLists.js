/*
 * wordLists.js — loads the word list files and picks fair words.
 *
 * WORD LIST FILES live in the /wordlists folder. One word (or short
 * sentence) per line. Lines starting with # are settings:
 *
 *     # name: Home row only
 *     # difficulty: Easy
 *     # language: english        (or: armenian)
 *     ask
 *     dad
 *     ...
 *
 * The file name (without .txt) is the list's id, e.g. "home-row".
 */
const fs = require('fs');
const path = require('path');
const AP = require('../public/js/armenianPhonetic.js');
const { normalize } = require('../public/js/textMatch.js');

const DIR = path.join(__dirname, '..', 'wordlists');
let lists = {}; // id -> { id, name, difficulty, language, words: [] }

function loadAll() {
  const next = {};
  for (const file of fs.readdirSync(DIR)) {
    if (!file.endsWith('.txt')) continue;
    const id = file.replace(/\.txt$/, '');
    const text = fs.readFileSync(path.join(DIR, file), 'utf8').replace(/^﻿/, '');
    const list = { id, name: id, difficulty: '', language: 'english', words: [] };
    const seen = new Set();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#')) {
        const m = line.match(/^#\s*(\w+)\s*:\s*(.+)$/);
        if (m) {
          const key = m[1].toLowerCase();
          if (key === 'name') list.name = m[2].trim();
          if (key === 'difficulty') list.difficulty = m[2].trim();
          if (key === 'language') list.language = /arm|հայ/i.test(m[2]) ? 'armenian' : 'english';
        }
        continue;
      }
      const word = normalize(line).replace(/\s+/g, ' ');
      if (!seen.has(word)) {
        seen.add(word);
        list.words.push(word);
      }
    }
    // Auto-detect Armenian if the header was forgotten
    if (list.words.some((w) => /[Ա-և]/.test(w))) list.language = 'armenian';
    if (list.words.length) next[id] = list;
  }
  lists = next;
  return lists;
}

function has(id) {
  return !!lists[id];
}

function get(id) {
  return lists[id] || Object.values(lists)[0];
}

/** Short info for the host's list picker. */
function catalog() {
  return Object.values(lists)
    .map((l) => ({ id: l.id, name: l.name, difficulty: l.difficulty, language: l.language, count: l.words.length }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * "Difficulty fingerprint" of a word: its length + which keyboard rows
 * it needs. Two words with the same fingerprint are equally hard.
 *   "flag" -> "4|home"      "type" -> "4|top"     "cab" -> "3|bottom,home"
 */
function fingerprint(word, language) {
  const rows = new Set();
  for (const ch of word) {
    const key = language === 'armenian' ? AP.keyForArmenianChar(ch) : AP.keyForUsChar(ch);
    if (key) rows.add(AP.rowOfCode(key.code));
    if (key && key.shift) rows.add('shift');
  }
  rows.delete('space');
  return word.length + '|' + [...rows].sort().join(',');
}

/**
 * WordPicker remembers which words were used in this session, so words
 * don't repeat until the list runs out.
 */
class WordPicker {
  constructor() {
    this.used = {}; // listId -> Set of words
    this.recycled = false;
  }

  /**
   * Pick words for one round.
   * @returns {string[][]} words[teamIndex][dialIndex]
   */
  pickRound(listId, teamCount, dials) {
    const list = get(listId);
    const used = (this.used[list.id] = this.used[list.id] || new Set());
    const result = Array.from({ length: teamCount }, () => []);
    const thisRound = new Set();
    this.recycled = false;

    for (let d = 0; d < dials; d++) {
      let pool = list.words.filter((w) => !used.has(w) && !thisRound.has(w));
      if (pool.length < teamCount) {
        // The list ran out: start again (but not with words from this round)
        used.clear();
        this.recycled = true;
        pool = list.words.filter((w) => !thisRound.has(w));
      }
      if (pool.length < teamCount) pool = list.words.slice(); // tiny list: allow repeats

      const group = this._equalGroup(pool, teamCount, list.language);
      shuffle(group);
      group.forEach((w, t) => {
        result[t].push(w);
        used.add(w);
        thisRound.add(w);
      });
    }
    return result;
  }

  /**
   * Find `count` words that are equally difficult.
   *  1st try: same fingerprint (same length AND same rows)
   *  2nd try: same length
   *  3rd try: the closest lengths we can find
   */
  _equalGroup(pool, count, language) {
    const tryGroups = (keyFn) => {
      const groups = {};
      for (const w of pool) (groups[keyFn(w)] = groups[keyFn(w)] || []).push(w);
      const big = Object.values(groups).filter((g) => g.length >= count);
      if (!big.length) return null;
      const g = big[Math.floor(Math.random() * big.length)];
      return shuffle(g.slice()).slice(0, count);
    };
    if (count <= 1) return [pool[Math.floor(Math.random() * pool.length)]];
    return (
      tryGroups((w) => fingerprint(w, language)) ||
      tryGroups((w) => String(w.length)) ||
      closestLengths(pool, count)
    );
  }

  /**
   * Text for the typing test, as a list of words (like Monkeytype).
   * Sentences are shuffled, then split into words, so the kid types
   * whole sentences one after another. Does not use up game words.
   */
  pickTest(listId, howManyWords = 250) {
    const list = get(listId);
    const out = [];
    while (out.length < howManyWords) {
      for (const line of shuffle(list.words.slice())) out.push(...line.split(' ').filter(Boolean));
    }
    return out.slice(0, howManyWords);
  }
}

function closestLengths(pool, count) {
  const sorted = shuffle(pool.slice()).sort((a, b) => a.length - b.length);
  let best = 0;
  let bestSpread = Infinity;
  for (let i = 0; i + count <= sorted.length; i++) {
    const spread = sorted[i + count - 1].length - sorted[i].length;
    if (spread < bestSpread) { bestSpread = spread; best = i; }
  }
  return sorted.slice(best, best + count);
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

module.exports = { loadAll, get, has, catalog, fingerprint, WordPicker };
