/*
 * teams.js — building balanced teams and a fair running order.
 */

/**
 * SNAKE DRAFT (+ polish)
 * Sort kids from strongest to newest, then deal them out like this
 * (for 3 teams):  A B C  C B A  A B C  C B A ...
 * Each team gets a similar mix of strong and newer typists.
 * Then a few swaps make the team AVERAGES as close as possible.
 *
 * @param {Array<{id, skill}>} players
 * @param {number} teamCount
 * @param {boolean} jitter  add a little randomness (for "Shuffle teams")
 * @returns {Array<Array<id>>} one array of player ids per team
 */
function snakeDraft(players, teamCount, jitter = false) {
  const known = players.map((p) => p.skill).filter((s) => typeof s === 'number');
  const fallback = known.length ? median(known) : 10; // kids with no score count as "average"

  const sorted = players
    .map((p) => {
      const base = typeof p.skill === 'number' ? p.skill : fallback;
      // Jitter: ±15% wiggle so a shuffle gives different (but still fair) teams
      const wiggle = jitter ? base * (Math.random() * 0.3 - 0.15) : Math.random() * 0.001;
      return { id: p.id, score: base + wiggle };
    })
    .sort((a, b) => b.score - a.score);

  const teams = Array.from({ length: teamCount }, () => []);
  sorted.forEach((p, i) => {
    const lap = Math.floor(i / teamCount);
    const pos = i % teamCount;
    const teamIndex = lap % 2 === 0 ? pos : teamCount - 1 - pos; // forwards, then backwards
    teams[teamIndex].push(p.id);
  });

  // Polish: in a relay, a team's AVERAGE skill matters (a small team's best
  // kid types more often). Swap kids between teams while it makes the team
  // averages closer together. Team sizes never change.
  const score = Object.fromEntries(sorted.map((p) => [p.id, p.score]));
  improveBalance(teams, score);
  return teams;
}

function improveBalance(teams, score) {
  const avg = (t) => (t.length ? t.reduce((s, id) => s + score[id], 0) / t.length : 0);
  const spread = () => {
    const avgs = teams.filter((t) => t.length).map(avg);
    return Math.max(...avgs) - Math.min(...avgs);
  };
  for (let round = 0; round < 50; round++) {
    let best = spread();
    let bestSwap = null;
    for (let a = 0; a < teams.length; a++) {
      for (let b = a + 1; b < teams.length; b++) {
        for (let i = 0; i < teams[a].length; i++) {
          for (let j = 0; j < teams[b].length; j++) {
            [teams[a][i], teams[b][j]] = [teams[b][j], teams[a][i]]; // try the swap
            const s = spread();
            if (s < best - 1e-9) { best = s; bestSwap = [a, i, b, j]; }
            [teams[a][i], teams[b][j]] = [teams[b][j], teams[a][i]]; // undo
          }
        }
      }
    }
    if (!bestSwap) break; // no swap helps any more
    const [a, i, b, j] = bestSwap;
    [teams[a][i], teams[b][j]] = [teams[b][j], teams[a][i]];
  }
}

/**
 * RUNNING ORDER (who types first, second, ...)
 * Kids closest to the team's middle skill go first. Why? If a team has
 * fewer kids than dials, the first kids in line type twice. Putting the
 * "middle" kids first means no team gets an advantage from its fastest
 * kid typing twice (and no team is punished by its newest kid typing twice).
 * The host can still change the order by hand.
 */
function fairOrder(players) {
  const known = players.map((p) => p.skill).filter((s) => typeof s === 'number');
  if (!known.length) return players.map((p) => p.id);
  const mid = median(known);
  return players
    .slice()
    .sort((a, b) => dist(a.skill, mid) - dist(b.skill, mid))
    .map((p) => p.id);
}

/**
 * Build the list of turns for one team for one round.
 * If the team has MORE kids than dials, the starting point moves each
 * round so different kids get a turn.
 * @returns {Array<id>} length = dials
 */
function buildTurns(order, dials, roundNumber) {
  const n = order.length;
  if (!n) return [];
  const offset = n > dials ? ((roundNumber - 1) * dials) % n : 0;
  const turns = [];
  for (let d = 0; d < dials; d++) turns.push(order[(d + offset) % n]);
  return turns;
}

function median(nums) {
  const s = nums.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function dist(skill, mid) {
  return typeof skill === 'number' ? Math.abs(skill - mid) : 0;
}

module.exports = { snakeDraft, fairOrder, buildTurns, median };
