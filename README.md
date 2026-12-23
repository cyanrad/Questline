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
- `core/gallery/` holds what pearls buy. Its catalog of artifacts, titles and themes is in `catalog.go`.
- `services/` exposes the core to the frontend.
- `platform/` holds OS-specific code.
- `frontend/src/themes/` holds themes. `steel.css` defines every token a theme can override.
  To add one, write its stylesheet, import it in `main.ts` and list it in the gallery's catalog.
- `frontend/src/reward/` holds the reward animations, and `frontend/src/bosses/` the boss art.
- `frontend/src/gallery/` holds the 3D gallery. `sculpt.ts` turns flat outlines into solid pieces, and `scene.ts` shows them.

## Credits

Boss art, reward pictures, sculptures and title emblems come from [game-icons.net](https://game-icons.net), used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
They are by Lorc, Delapouite, Skoll, Faithtoken, Caro Asercion, Rihlsul, Guard13007, Lord Berandas, sbed and various artists.
The boss art and sculptures have been changed.

The fonts are Space Grotesk, Fraunces, VT323 and Monocraft, all under the SIL Open Font License.
