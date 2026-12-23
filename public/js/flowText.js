/*
 * flowText.js — the Monkeytype-style text for the typing test.
 *
 * Shows a few lines of sentences. Letters start grey; they turn white
 * when typed right and red when typed wrong. A gold caret slides to
 * the next letter, and the text scrolls up a line at a time.
 *
 *   const flow = new FlowText(boxElement);
 *   flow.setWords(['The', 'cat', 'is', 'fast.', ...]);
 *   flow.update(index, typedSoFar);      // while typing a word
 *   flow.commit(index, typedWord);       // when space is pressed
 */
(function () {
  'use strict';
  const TM = window.TextMatch;

  class FlowText {
    constructor(box) {
      this.box = box;
      box.classList.add('flow');
      box.innerHTML = '<div class="flow-inner"><div class="flow-caret"></div></div>';
      this.inner = box.querySelector('.flow-inner');
      this.caret = box.querySelector('.flow-caret');
      this.words = [];
      this.wordEls = [];
    }

    setWords(words) {
      this.words = words.map((w) => TM.normalize(w));
      this.inner.querySelectorAll('.word').forEach((w) => w.remove());
      const frag = document.createDocumentFragment();
      this.wordEls = this.words.map((w) => {
        const el = document.createElement('div');
        el.className = 'word';
        el.innerHTML = Array.from(w).map((ch) => `<span class="ch">${esc(ch)}</span>`).join('');
        frag.appendChild(el);
        return el;
      });
      this.inner.appendChild(frag);
      this.inner.style.transform = 'translateY(0)';
      this.update(0, '');
    }

    /** Colour the word being typed and move the caret. */
    update(index, typed) {
      const el = this.wordEls[index];
      if (!el) return;
      this._paint(el, this.words[index], typed);
      this.wordEls.forEach((w, i) => w.classList.toggle('active', i === index));
      this._moveCaret(el, Array.from(TM.normalize(typed)).length);
      this._scroll(el);
    }

    /** The kid pressed space: lock in that word (underlined red if wrong). */
    commit(index, typed) {
      const el = this.wordEls[index];
      if (!el) return;
      this._paint(el, this.words[index], typed);
      el.classList.toggle('error', TM.normalize(typed) !== this.words[index]);
    }

    _paint(el, word, typed) {
      const t = Array.from(TM.normalize(typed));
      const w = Array.from(word);
      let html = '';
      w.forEach((ch, i) => {
        let cls = 'ch';
        if (i < t.length) cls += t[i] === ch ? ' ok' : ' bad';
        html += `<span class="${cls}">${esc(ch)}</span>`;
      });
      // letters typed past the end of the word
      for (let i = w.length; i < t.length && i < w.length + 10; i++) {
        html += `<span class="ch extra">${esc(t[i])}</span>`;
      }
      el.innerHTML = html;
    }

    _moveCaret(el, pos) {
      const letters = el.querySelectorAll('.ch');
      let x;
      let y;
      if (pos === 0 || !letters.length) {
        x = el.offsetLeft;
        y = el.offsetTop;
      } else {
        // (letters are measured from .flow-inner, the nearest positioned box)
        const l = letters[Math.min(pos, letters.length) - 1];
        x = l.offsetLeft + l.offsetWidth;
        y = el.offsetTop;
      }
      this.caret.style.transform = `translate(${x}px, ${y}px)`;
      this.caret.style.height = el.offsetHeight + 'px';
      // restart the blink so the caret is solid while typing
      this.caret.classList.remove('blink');
      void this.caret.offsetWidth;
      this.caret.classList.add('blink');
    }

    /** Keep the current line as the 2nd visible line (like Monkeytype). */
    _scroll(el) {
      const lineH = el.offsetHeight + parseFloat(getComputedStyle(el).marginBottom || 0);
      const top = el.offsetTop;
      const shift = Math.max(0, top - lineH);
      this.inner.style.transform = `translateY(${-shift}px)`;
    }
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  window.FlowText = FlowText;
})();
