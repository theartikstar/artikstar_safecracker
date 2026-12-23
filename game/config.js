/*
 * config.js — numbers and names you might want to tweak.
 * Change a value, save, and restart the server (Ctrl+C, then npm start).
 */
module.exports = {
  // Port the website runs on (http://localhost:3000)
  PORT: process.env.PORT || 3000,

  // Starting settings for a new session (all can be changed on /host)
  DEFAULT_SETTINGS: {
    teamCount: 2,      // 2, 3 or 4
    dials: 5,          // 3 to 10
    testSeconds: 60,   // typing test length
    listId: 'home-row', // file name in /wordlists without ".txt"
    testText: 'sentences', // typing test shows: 'sentences' or 'list' (the round's word list)
  },

  // Which sentence file the typing test uses, for each language
  // (file names in /wordlists without ".txt")
  TEST_SENTENCE_LISTS: {
    english: 'sentences',
    armenian: 'armenian-sentences',
  },

  // Team colours and starting names (index 0 = team 1, etc.)
  TEAM_STYLES: [
    { color: '#ef4444', name: 'Red Rockets' },
    { color: '#3b82f6', name: 'Blue Lightning' },
    { color: '#22c55e', name: 'Green Geckos' },
    { color: '#f59e0b', name: 'Golden Lions' },
  ],

  // SKILL SCORE = WPM × (accuracy)^ACCURACY_POWER
  // A bigger power = accuracy matters more.
  // With power 3: 20 WPM at 100% → 20.0   |   30 WPM at 80% → 15.4
  ACCURACY_POWER: 3,

  // Flag a kid on the host screen if their new skill score is below
  // this fraction of their previous saved score (0.7 = 30% lower).
  LOW_SCORE_FLAG_RATIO: 0.7,

  // How long the "3-2-1" countdown is before the typing test starts
  TEST_COUNTDOWN_MS: 3500,

  // Extra time after the test ends to wait for iPads to send results
  TEST_GRACE_MS: 2500,
};
