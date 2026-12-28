# Questline

Work, as a game.
Finishing tasks earns coins, finishing projects earns gems, and levelling up skills earns pearls.

## Run it

Requires [Go](https://go.dev/) 1.26, [Node.js](https://nodejs.org/) 24 and the Wails CLI:

```bash
go install github.com/wailsapp/wails/v3/cmd/wails3@v3.1.0
```

```bash
wails3 build        # build/release/questline.exe
wails3 dev          # hot reload
wails3 task check   # go vet, Go tests, svelte-check, frontend tests
```

The release build starts at login by default.
Turn that off from the tray menu.

## Time blocks

Open the calendar beside Tasks with **Ctrl+B**. Drag across empty time to create a block, drag a block to move it, or pull either edge to resize it. Click or tap for exact times and notes. Ctrl+scroll zooms, and Today returns to the current time.

- Drag a task from the list onto the week, tap it, or use the calendar button in the task editor. A task can have several sessions across different days. A session uses its project's color and opens the same timer and completion flow as the board. Removing a session leaves the task alone.
- Open a saved, one-off personal block and choose **Convert to task**. Review the project, estimate and status, then save. The block becomes the task's first scheduled session. A checked block opens as Done, with its duration as the proposed actual time.
- Use a personal block for rest, travel, meetings or other time. Turn on Repeat to pick weekdays or enter five-field cron, such as `0 8,18 * * MON-FRI`. A habit adds up the minutes of its checked sessions each day. Select a cell in Habits to visit that day.
- Moving, checking or removing one occurrence leaves an exception. Edit the repeat to change future occurrences while keeping earlier days and individual edits. Repeats lists rules even when the current week has no occurrences.
- Ctrl+click selects several blocks. Use Delete to remove them or Ctrl+C and Ctrl+V to copy them to the pointer. Copies keep task links and become independent of any repeat. Ctrl+Z and Ctrl+Y undo and redo calendar changes while the planner is open. They leave timer changes and awards alone.

Update the server as well as the client. The server stores local dates and five-minute intervals in SQLite and expands repeats on demand. A calendar change from another device clears the local undo history.

## The robot

A small robot on a page of his own makes new furniture, rooms, medals, themes and rewards when it is asked to.
It needs Claude Code or Codex, installed and logged in, or an API key for one of them.
It gets to see skill names, recent task and project titles, rewards, balances and what is in the house.
Conversations and attached pictures stay in the data folder.

## Restrictors

Install the updated server first. The [setup guide](docs/restrictors.md) covers Windows, Chromium browsers and Android.
In Rewards, open the shield to enable this device, link time rewards and start a ten-minute emergency break.

## Data

Everything lives in `%APPDATA%\Questline\questline.db`, and pictures attached to messages next to it in `attachments`.
A full backup is written to `backups` next to it before every migration.
Dev builds use `%APPDATA%\Questline Dev` instead, so they never touch real balances.

## Layout

- `core/` holds all business logic and never imports Wails. A test enforces this.
- `core/config/config.go` holds every formula and constant.
- `core/store/migrations/` holds the schema. Never edit a migration that has shipped; add a new one.
- `core/projects/` and `core/tags/` hold gems and the skill tree.
- `core/rewards/` holds the market and purchases. The 7-day lock itself lives in the database, in `0004_rewards.sql`.
- `core/home/` holds the house that pearls build.
  `catalog.json` lists every room, piece of furniture and medal, and what has to be done to earn it.
  `needs.go` holds everything that can be counted toward that.
- `core/chests/`, `core/offers/` and `core/mastery/` hold mystery chests, limited-time offers and what skills give back.
  All three are switched off for now, with `ChestsOn`, `OffersOn` and `MasteryOn` in the config.
- `core/agent/`, `core/chat/` and `core/ideas/` hold the robot, and `core/drawing/` turns what it draws into pictures. See `docs/agent.md`.
- `services/` exposes the core to the frontend.
- `platform/` holds OS-specific code.
- `frontend/src/themes/` holds themes. `steel.css` defines every token a theme can override.
  To add one, write its stylesheet, import it in `main.ts` and list it in `core/home/catalog.go`.
- `frontend/src/reward/` holds the reward animations, and `frontend/src/bosses/` the boss art.
- `frontend/src/home/` shows the house. A room is flat pictures standing in perspective, like a paper theater.
- `art/` draws those pictures. Run `npm install` and `node build.mjs` in it to paint them into `core/home/art/`.
- `docs/` holds the art style guide and how the robot works.

## Credits

Boss art, reward pictures and the emblems on medals come from [game-icons.net](https://game-icons.net), used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
They are by Lorc, Delapouite, Skoll, Faithtoken, Caro Asercion, Rihlsul, Guard13007, Lord Berandas, sbed and various artists.
The boss art and emblems have been changed.

The fonts are Space Grotesk, Archivo, Alegreya, Alegreya Sans, Jost, VT323 and Monocraft, all under the SIL Open Font License.
