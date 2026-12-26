# BOOTY CHESS 🍑♟️

Chess with an AI opponent and big friend tournaments, in the same @theb00tyspace arcade style as **Booty Invader**.

**Affiliated with [@theb00tyspace](https://x.com/theb00tyspace)** — dropping soon. The most degen collection on Web3.

Open `index.html` in any modern browser. No build step. PeerJS (online friend matches only) is loaded on demand from a CDN; everything else works offline.

## Modes

- **Play vs AI** — Rookie, Club, Master, Grandmaster. Play Peach (White), Plum (Black) or random.
- **Pass & Play** — two friends on one device, optional auto-flip.
- **Tournament** — 4, 8, 16 or 32 players. Name the cup, add friends (pass & play on this device), and empty slots fill with themed AI. Interactive bracket, standings, AI vs AI watch or skip-to-result, champion screen. Progress is saved in the browser.
- **Online friend match** — create a room, share the 5-character code. Online tournament rooms let remote friends join; the host starts matches and empty slots are AI. If the connection fails, use Pass & Play.

## Rules

Full legal chess: move highlighting, check / checkmate / stalemate, castling both sides, en passant, promotion picker, threefold repetition, 50-move rule, insufficient material. SAN move list, captured pieces and material advantage, hints, undo, flip, resign, draw offers. Click or tap a piece then a square, or drag. Keys: F flip, H hint, U undo, M mute, Esc menu.

## AI

Iterative-deepening negamax with alpha-beta and PVS, quiescence search (including check evasions), MVV-LVA ordering, piece-square tables, bishop pair, passed pawns, and endgame king centralization. Runs in a Web Worker so the page stays responsive.

Rules engine passes perft: start position depth 4 = 197,281; Kiwipete depth 3 = 97,862; plus positions 3–6.

## Score, high scores, whitelist

Points are added to a running total: wins scale with AI difficulty, fast checkmates, and material left; draws and losses give smaller points; tournament placement adds a bonus.

High scores and the @theb00tyspace whitelist use the same LootLocker guest-login flow as Booty Invader, with **separate localStorage keys** (`bootyChessScores_v1`, `bootyChessWhitelist_v1`). The whitelist unlocks at **10,000** total points. Owner export: `#whitelist` (copy addresses or download CSV).

Online boards use the dedicated **Booty Chess** LootLocker game (Game ID 109801, guest login) with boards `bc_scores` (All-Time) and `bc_whitelist`, configured in `js/config.js`. These are separate from Booty Invader's `bi_scores` / `bi_whitelist`. Whitelist entries log in as their own guest player (`bcwl_<lowercase address>`), so an ETH address never replaces an X handle on the high-score board, and the full 42-character address is stored in the player name. If the online boards can't be reached, scores and whitelist entries stay on the player's device.

## Files

```
index.html
css/style.css
js/config.js
js/audio.js
js/sprites.js
js/pieces.js
js/engine.js
js/ai.js
js/ai-worker.js
js/game.js
js/online.js
```

## Tests

```
node tests/perft.mjs
node tests/ai.test.mjs
node tests/smoke.mjs    # Playwright, expects a local server
node tests/online.mjs   # two-browser online match + tournament room
```
