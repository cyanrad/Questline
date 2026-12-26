# The robot

It lives on a page of its own, and makes things for the house and for the dungeon on request.
For the house those are furniture, rooms, medals, themes and rewards.
For the dungeon they are classes, items, nodes of a skill tree, rooms, enemies, bosses, consumables, resources and whole worlds.
Everything it makes is an idea until the user approves it.

## How it works

- `core/agent/` talks to a model through the command line program of its maker, Claude Code or Codex.
  How the programs are found, started and read follows Steel.
  Pictures go along with a message, answers are read while they are written, and a conversation goes on where it ended.
- Everything a program could act with is switched off.
  All it can use are the tools of `core/ideas/tools.go`, which it reaches over a small server that listens only on this computer and only for that one answer.
  Programs whose own tools can't be switched off, like Cursor and Gemini, are left out for that reason.
- Without an API key a program uses its own login.
  Keys are kept in the system's keychain and handed over in the environment, never on a command line.
- `core/chat/` keeps the conversations.
  When the user changes to another provider in the middle, that one is told what was said before.
- Before every message the robot hears which of its ideas were approved or turned down.
- After drawing something it gets to see it.
  Only the app can paint a drawing, so the core asks for it with an event.
  Without an answer it goes on for the house, but not for the dungeon, because only the app can check those things.

## Its skills

- `core/ideas/skills/` has one file for each thing it can make, which says how that has to look, sound and play.
  What several of them share is in `house.md`, `dungeon.md` and `effects.md`.
- It has to read the skill first.
  `make_...` refuses until `read_skill` was called for that kind in the same conversation.
- With a skill come the exact form of the thing, the facts of the game that it has to fit to, and an example that passed every check.
- `forms/` and `facts/` are written by `frontend/scripts/dungeon-forms.ts` from the game itself.
  Never edit them by hand: run `npm run forms` in `frontend` after changing the game's data, and a test fails if that was forgotten.
- When what it makes comes out wrong, change the skill.
  When it comes out unfair or broken, add a check, because a skill can be ignored and a check can't.

## What it may decide

| | The robot chooses | Go decides |
| --- | --- | --- |
| Furniture | Name, room, tier, place, light, what has to be done for it, the drawing | What a tier costs, and with a chance of one in five that nothing has to be done |
| Medals | Name, story, tier, form, metal, colors, emblem, what has to be done for it | The same |
| Rooms | Name, materials, colors, window, what is drawn on walls, floor and ceiling | The price, which goes up with every room |
| Themes | Name, tier, colors, fonts, roundness, a pattern | What a tier costs, and that everything can be read |
| Rewards | Name, picture, length, price | The limits of the price, and that nothing exists twice |

- The limits are in `core/config/config.go`.
- A tool that refuses says why, and the robot tries again.
- A need is a metric and a goal from `core/home/needs.go`.
  The robot can't invent new ones, and the app writes the sentence that describes it.
- Approving goes through the same code as making something by hand, so locks and the rules against duplicates apply.

## Things for the dungeon

- All of them go through one tool, `make_for_dungeon`, with a kind and its content.
- Before one is kept, the app tries it out (`frontend/src/robot/dungeon.ts`).
  `frontend/src/dungeon/rules/made/check.ts` compares it to what exists: damage, health, prices, how long an attack is announced, whether a room can be walked through, whether a figure can be seen in the dark.
  If something is wrong the robot gets a list of it, and otherwise a sheet of pictures out of the real game.
- What is made is data, never code.
  Abilities and traits are put together from the moments, conditions and effects of `frontend/src/dungeon/rules/made/engine.ts`.
- Each thing has a key like `made-12`, which other things can refer to.
  A world needs its rooms, and those need their enemies.
  Approving a world approves what it needs, and nothing can be taken out while something else needs it.
- A changed version keeps the key of the first one, and the newest approved version is the one in the game.
- **Try it out** on its card plays it in a room that counts for nothing, before anything is approved.
- The dungeon runs without a server, so what is approved is also kept on the device.
- A class costs pearls once it is approved, like any other class. The rest is found or earned in the game.

## Drawings

- Models draw with plain SVG shapes, so no image model is needed.
- `core/drawing/` takes a drawing apart and puts it together again from the few shapes and attributes that are allowed.
  Then it adds the rough edges, the wash and the specks of the house style, with the same filter as `art/ink.mjs`.
- For a medal the robot only draws the emblem.
  It is struck onto one of the blanks in `core/drawing/medals.json`, which `art/templates.mjs` makes from the built-in medals.
- A room is built from materials in `core/drawing/room.go`, with drawings on top.
- A theme is a set of tokens on top of a built-in one. See `core/home/themes.go` and `frontend/src/themes/custom.ts`.
- Approved things live in the `creations` table, so they are part of every backup.
  Their keys start with `my-` and never collide with built-in ones.
- The app paints a drawing once and keeps the picture in the webview's cache.
