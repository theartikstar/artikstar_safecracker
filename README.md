# 🏦 Safecracker — a team typing relay

Crews race to crack their bank vault. One kid per team types at a time; each
correct code word pulls back one of the vault door's locking bolts. When every
bolt is open, the wheel spins, the door swings open and the gold is revealed.
The first crew in wins.

Built with **Node.js + Express + Socket.IO**. No database: everything runs from
this folder, and the season scoreboard is saved in `data/season.json`.

---

## 1. Install (one time)

1. Install **Node.js** (the "LTS" version) from https://nodejs.org.
2. Install **cloudflared**:
   - Mac: `brew install cloudflared`
   - Windows: `winget install --id Cloudflare.cloudflared`
3. Unzip this folder and open it in **VS Code** (File → Open Folder…).
4. Open the terminal in VS Code (View → Terminal) and run:

   ```
   npm install
   ```

## 2. Run the game

In the VS Code terminal:

```
npm start
```

You should see `🔐 Safecracker is running!`. Leave this terminal open.
(To stop the game: click in the terminal and press **Ctrl + C**.)

> Tip: `npm run dev` restarts the server by itself every time you save a file.
> It's handy while you're editing the code.

## 3. Share it with the iPads (cloudflared tunnel)

Open a **second** terminal (the **+** button in the terminal panel) and run:

```
cloudflared tunnel --url http://localhost:3000
```

After a few seconds it prints an address like
`https://shiny-word-word-word.trycloudflare.com`. That address is your game.
It changes every time you start the tunnel.

| Who | Opens |
|---|---|
| **You (laptop / projector)** | `https://…trycloudflare.com/host` |
| **Kids (iPads, Chrome)** | `https://…trycloudflare.com` |
| **Keyboard check** | `https://…trycloudflare.com/keyboard-test` |

Open `/host` with the **tunnel address**, not `localhost`. That way the
projector shows the address the kids need to type.

## 4. Running a session

1. **Open `/host`.** A 4-digit join code appears.
2. **Kids join** on their iPads: they type their name and the code, then tap **Join**.
   (Tapping Join also connects the Bluetooth keyboard to the typing box.)
3. **Projector:** there are two ways to show the game.
   - **Mirroring** (the projector shows your laptop screen): use the **📽 Projector**
     tab while kids are watching. The **🎛 Controls** tab shows skill scores, so only
     open it when the projector is off or frozen. **🙈 Hide numbers** blurs the scores.
   - **Second screen:** click **↗ Projector window** and drag the new window onto the
     projector. You can keep Controls on your laptop.
4. **Typing test** (optional): choose the test length and **Test text**, then press
   **▶ Start test**. The test looks like Monkeytype: whole sentences flow across
   three lines, letters turn white when right and red when wrong, and a gold
   caret slides along. **Space** moves to the next word. Speed counts only words
   typed correctly, and accuracy counts every key. Kids see their own WPM and
   accuracy at the end. You see everyone's results in Controls, and teams are
   balanced automatically.
   - **Test text: Sentences** uses `sentences.txt` (English) or
     `armenian-sentences.txt` (when an Armenian list is picked).
     **Words from the word list** uses the round's word list instead.
   - A ⚠ next to a name means the kid scored much lower than last time. Maybe they
     typed slowly on purpose? Type a new number in their skill box to fix it.
   - You can skip the test. Use **📂 Use last saved results**, or just drag kids into teams.
5. **Teams:** drag kids between teams. ▲▼ changes who types first. **🔀 Shuffle teams**
   makes new balanced teams. Click a team name to rename it.
6. **🔐 Start round.** When a round finishes, use **⏭ Next round** (same teams, new words).
   - **↺ Reset round** restarts the round with new words.
   - **⏹ End round** stops it now; the team with the most dials wins.
   - **⚙ Back to setup** returns to the lobby. Everyone stays connected.
   - **Skip ⏭** (during a round, on a team's column) gives the word to the next
     teammate. Use it if the kid whose turn it is has left or their iPad died.

If an iPad refreshes or loses Wi-Fi, the kid rejoins automatically and keeps
their team and place in line.

## 5. Editing the word lists

Word lists are plain text files in the **`wordlists`** folder. Each file has one word
(or short sentence) per line. Lines starting with `#` are settings:

```
# name: Animals
# difficulty: 2 - Medium
# language: english
cat
dog
horse
```

- **To add a list:** copy any file, rename it (e.g. `animals.txt`) and change the words.
- `language:` must be `english` or `armenian`. Armenian lists are typed with the
  Armenian Phonetic conversion.
- `difficulty:` is just a label shown in the list picker. You can write anything.
- After saving, click **↻ Reload word lists** on the host page. No restart needed.
- Save the files as **UTF-8**. VS Code does this already, so Armenian letters work.

The typing test's sentence files are set in `game/config.js` (`TEST_SENTENCE_LISTS`).
The Armenian sentences have no full stop at the end, so every key is a letter or a space.

How fairness works: each round, every team gets **different** words of **equal
difficulty**. "Equal" means the same length and the same keyboard rows
(home/top/bottom/number/shift). Words don't repeat until a list runs out. When
it does, the host screen says "word list ran out and started again".

## 6. Armenian typing (no Armenian keyboard needed)

When an Armenian list is selected, the website turns each key press into an
Armenian letter itself. It uses the **Windows "Armenian Phonetic"** layout and goes by
the **physical key** (`event.code`), so it works whatever keyboard language the iPad uses.

- **The whole key → letter map is in `public/js/armenianPhonetic.js`.** Each line
  looks like `KeyA: ['ա', 'Ա'],` (normal, Shift). To fix a letter, change it,
  save the file and refresh the page.
- Letters were checked against the Windows layout. A few **punctuation** keys are
  marked `CHECK`; please confirm them if you use them.
- Typing **ե + ւ** counts the same as **և**.

### Checking a keyboard: `/keyboard-test`

Open `/keyboard-test` on an iPad and press every key, especially the number row,
the punctuation keys (- = [ ] ; ' , . / \) and the key left of 1. Each press
should type **one** letter, **once**.
The glowing key on the picture is the next one needed for the practice word.

If a key misbehaves, tick **Debug log**, press the key a few times, then tap
**📋 Copy log**. Every event the iPad sent is listed (keydown, beforeinput,
input, composition…), with key, code, repeat, isComposing, inputType and data.
Lines in red mean the browser tried to type by itself; the site then cancels
or converts that text. If a key shows an unusual `code` (Green Lion keyboards
sometimes do), add it to `CODE_ALIASES` in `armenianPhonetic.js`.

## 7. Season scoreboard

`data/season.json` keeps team wins and each kid's test results and round
accuracy over time. It's matched by name, so kids should use the same name
every week. The host page shows a summary. Delete the file to start a new season.

## 8. Checking nothing is broken

After editing the code, run:

```
npm test
```

This plays a pretend class (7 fake kids, a typing test, two rounds and a
refresh). Each check prints ✅ or ❌. It uses port 3999, so it can run while
the real game is running.

## 9. Where things are (code map)

```
server.js                 starts the website, passes live messages to the Session
game/
  config.js               numbers to tweak: team colours/names, skill formula, flag level
  Session.js              ALL game rules: joining, test, teams, rounds, winners
  teams.js                balanced teams (snake draft) + fair running order
  wordLists.js            reads /wordlists, picks fair words
  scoring.js              WPM, accuracy, skill score
  season.js               saves data/season.json
public/
  index.html + js/player.js         the kids' iPad page
  host.html  + js/host.js           your Controls + Projector page
  keyboard-test.html + js/keyboardTest.js
  js/armenianPhonetic.js  ← the key → Armenian letter map
  js/typingBox.js         the typing box (Armenian conversion, no sticky keys)
  js/textMatch.js         decides if a typed word "counts"
  js/onscreenKeyboard.js  the keyboard picture
  js/safeView.js          draws the vault door (SVG): bolts, lights, dial, wheel, gold + confetti
  js/flowText.js          the Monkeytype-style sentence display for the typing test
  js/sounds.js            sound effects (made by code, no files)
  css/style.css           colours, fonts and animations (vault theme)
  fonts/                  the fonts, bundled so they work offline
wordlists/                your word lists
data/season.json          the season scoreboard (created automatically)
tests/simulate.js         the pretend class for `npm test`
```

## Troubleshooting

- **"No game with that code":** the server was restarted, so make a new session on `/host`.
- **Typing doesn't go into the box:** tap the word "👆 Tap here to start typing".
  iPads only send keyboard keys to a box that was tapped.
- **The tunnel address stopped working:** restart `cloudflared` and use the new address.
- **Port 3000 is busy:** run `PORT=3001 npm start` (Mac). On Windows PowerShell:
  `$env:PORT=3001; npm start`. Then point cloudflared at 3001.
