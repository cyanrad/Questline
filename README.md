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

## The agent

Ideas for new rewards, furniture and medals come from Claude Code or Codex.
Either one has to be installed and logged in, or given an API key in the app.
It gets to see skill names, recent task and project titles, rewards and balances.
Without either, a built-in set of rewards takes over.

## Data

Everything lives in `%APPDATA%\Questline\questline.db`.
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
  Chests and offers are switched off for now, with `ChestsOn` and `OffersOn` in the config.
- `core/ideas/` and `core/agent/` hold the agent that suggests new things, and `core/drawing/` turns what it draws into pictures. See `docs/agent.md`.
- `services/` exposes the core to the frontend.
- `platform/` holds OS-specific code.
- `frontend/src/themes/` holds themes. `steel.css` defines every token a theme can override.
  To add one, write its stylesheet, import it in `main.ts` and list it in `core/home/catalog.go`.
- `frontend/src/reward/` holds the reward animations, and `frontend/src/bosses/` the boss art.
- `frontend/src/home/` shows the house. A room is flat pictures standing in perspective, like a paper theater.
- `art/` draws those pictures. Run `npm install` and `node build.mjs` in it to paint them into `core/home/art/`.
- `docs/` holds the art style guide and how the agent works.

## Credits

Boss art, reward pictures and the emblems on medals come from [game-icons.net](https://game-icons.net), used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
They are by Lorc, Delapouite, Skoll, Faithtoken, Caro Asercion, Rihlsul, Guard13007, Lord Berandas, sbed and various artists.
The boss art and emblems have been changed.

The fonts are Space Grotesk, Archivo, Alegreya, Alegreya Sans, Jost, VT323 and Monocraft, all under the SIL Open Font License.
