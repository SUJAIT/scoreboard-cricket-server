# Fajr United Score Board - Server

Cricket score management backend for local matches, built for an umpire scoring on a phone.
Express + TypeScript + MongoDB (Mongoose) + Firebase Auth. Follows the boilerplate module layout
(`controller / service / router / model / interface / validation`).

## Run

```bash
npm install
cp .env.example .env     # fill DATABASE_URL and the Firebase service account
npm run dev              # http://localhost:5000
npm test                 # cricket rules unit tests (vitest)
npm run build && npm start
```

> **Security:** the `.env` inside the boilerplate zip contained a real MongoDB Atlas URL. Rotate that
> database password, and keep `.env` out of git (it is ignored in `.gitignore` now).

Hosting: live viewers use Server-Sent Events, which need a long-running server (Render, Railway, Fly,
a VPS). Plain serverless (Vercel functions) cannot hold the stream open. Run one instance, or move
`live.hub.ts` to Redis pub/sub when you scale out.

## Design in one minute

* **The ball log is the source of truth.** Every delivery is stored as a `Ball`. Runs, wickets, overs,
  extras and scorecards are always recomputed from the log, so undo / correction can never drift.
* **Each ball stores the crease before it** (striker, non-striker, bowler), so *Undo* restores the exact
  previous state, even across an over, an innings or a finished match.
* **The server runs the cricket rules** (`scoring.engine.ts`, pure + tested): strike rotation, over end,
  wides / no balls / byes / leg byes, free hit, wicket rules, all out, target, result text.
* **Every response is a "snapshot"** with `pending` telling the UI what to ask next
  (`toss`, `toss_decision`, `start_match`, `start_innings`, `new_batsman`, `new_bowler`) plus
  dropdown lists (`availableBatsmen`, `availableBowlers`), so the mobile UI needs almost no logic.
* **Bad network safe:** send a random `clientId` with every ball; a retried request is never counted twice.
* **Live for everyone:** each scoring action pushes the new snapshot to everyone watching the share link.

## Auth

The app signs in with Firebase (Google popup or email + password) and sends the ID token:
`Authorization: Bearer <firebase id token>`. After sign-in call `POST /users/sync` once.
All `/users` and `/matches` routes need the token. `/public` routes do not.

Base URL: `/api/v1`. Success: `{ success, message, data, meta? }`. Error: `{ success: false, message, code?, details? }`.

## Match flow (matches your spec)

1. `POST /matches` - team names optional (default Team A / Team B), `overs`, players optional.
   Players: send `teamA.players: ["Rafi", null, ...]` (null = "Player 2", rename later) or just
   `playersPerTeam: 5` for placeholders. Teams may have different sizes. Optional `settings.maxOversPerBowler`.
2. Toss: `POST /matches/:id/toss` `{ mode: "app" }` (server flips a coin, Team A calls heads)
   or `{ mode: "manual", wonBy: "A", decision: "bat" }`. For `app` mode pick afterwards with
   `POST /matches/:id/toss/decision` `{ decision: "bat" | "bowl" }`.
3. `POST /matches/:id/start` `{ striker, nonStriker, bowler }` (player ids) - the umpire starts play.
4. Score: `POST /matches/:id/balls`.
5. Innings break: `POST /matches/:id/innings/next` with the openers of the chasing side.
6. Result is written automatically (`"United won by 2 wickets (8 balls left)"`, runs, or tie).

## Scoring input

```jsonc
POST /matches/:id/balls
{
  "runs": 1,                     // runs RUN (wide: extra runs beyond the 1 penalty; no ball: off the bat)
  "extra": "none",               // none | wide | noball | bye | legbye
  "boundary": true,              // optional; send false if 4 / 6 were run, not hit
  "wicket": { "kind": "caught", "playerOut": "<id>", "fielder": "Sam" },  // optional; playerOut defaults to striker
  "clientId": "9f1c2e7a-...."    // optional idempotency key
}
```

Wicket kinds: `bowled caught lbw run_out stumped hit_wicket obstructing_field`.
Rules enforced: no bowled/caught/lbw on a wide, no-ball or free hit; only a run out can dismiss the
non-striker; free hit after a no ball (a wide does not use it up; switch off with `freeHitOnNoBall: false`).

| Action | Endpoint |
|---|---|
| Wrong decision? Replace last ball | `PUT /matches/:id/balls/last` (same body as add) |
| Undo last ball | `DELETE /matches/:id/balls/last` |
| New batsman after a wicket | `POST /matches/:id/batsman` `{ playerId }` |
| New bowler for the over | `POST /matches/:id/bowler` `{ playerId, midOver? }` |
| Fix who is on strike | `POST /matches/:id/swap-strike` |
| Declare / time up | `POST /matches/:id/end-innings` |
| Abandon (rain...) | `POST /matches/:id/abandon` `{ reason? }` |
| Ball log (newest first) | `GET /matches/:id/balls?innings=1` |

Ball labels in `live.thisOver[]` carry a `tone` for the colours you asked for:
`wide` (orange), `noball` (red), `dot / runs` (green), plus `boundary`, `wicket`, `bye`.

## All endpoints

| | |
|---|---|
| `POST /users/sync` `GET /users/me` `PATCH /users/me` | profile |
| `POST /matches` `GET /matches?status=active\|live\|completed&page=&limit=` | create / history |
| `GET /matches/:id` | live snapshot (owner) |
| `GET /matches/:id/scorecard` | full batting / bowling cards, fall of wickets, over by over |
| `PATCH /matches/:id` | title, venue, `isPublic`, team names, `maxOversPerBowler` (overs / free hit only before start) |
| `DELETE /matches/:id` | delete match and all its balls |
| `POST /matches/:id/share/regenerate` | new share link (old one stops working) |
| `POST /matches/:id/teams/:A\|B/players` `PATCH /matches/:id/players/:playerId` | add late player / rename |
| `GET /public/matches/:shareId` | snapshot + scorecards (no login) |
| `GET /public/matches/:shareId/stream` | **live** SSE stream (no login) |
| `GET /public/matches?status=live\|completed` | public live / recent matches |

Live page (frontend):

```js
const es = new EventSource(`${API}/public/matches/${shareId}/stream`);
es.addEventListener('snapshot', (e) => setMatch(JSON.parse(e.data)));
```

## Folder map

```
src/
  app.ts, server.ts
  types/express.d.ts                req.user
  app/
    config/  errors/  lib/firebase.ts  middlewares/  utils/  routes/
    modules/
      user/      profile sync
      match/     create, toss, start, players, history, share
      scoring/   scoring.engine.ts (rules)  scorecard.ts (cards + snapshot)  ball.model.ts  service
      live/      public endpoints + SSE hub
```

## Ideas for next versions

Co-scorers (let a second phone score), saved teams and players, player career stats across matches,
super over, powerplay / retired-hurt, PDF scorecard export, push notifications on wickets.
