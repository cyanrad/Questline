# The agent

It suggests rewards, mastery rewards, furniture and medals.
Everything it does is an idea until the user approves it.

## How it works

- `core/agent/` asks a model a question and gets JSON back.
  It uses the command line program of the provider, Claude Code or Codex, with every tool switched off and in an empty folder.
  Without an API key the program uses its own login.
  Keys are kept in the system's keychain and handed over in the environment, never on a command line.
- `core/ideas/` decides what to ask and what to accept.
  A model that ignores a rule gets one more try with the reason, and after that the idea is dropped.
- When no model can be reached, `core/ideas/spares.json` takes its place for rewards and mastery rewards.
  Drawings have no replacement, so there the reason is shown.
- Approving goes through the same code as making something by hand, so the 7-day lock and the rules against duplicates apply.

## What it may decide

| | The model chooses | Go decides |
| --- | --- | --- |
| Rewards | Name, picture, length, price | The currency, and the limits of the price |
| Mastery rewards | Skill, level, name, picture, type, price in gems for gear | The price in pearls |
| Furniture and medals | Name, tier, what has to be done for it, the drawing | What a tier costs, and with a chance of 80% that it has to be earned at all |

- The limits are in `core/config/config.go`.
- A need is a metric and a goal from `core/home/needs.go`.
  The model can't invent new ones, and the app writes the sentence that describes it.
  A goal has to be ahead of the user, but not out of reach.

## Drawings

- Models draw with plain SVG shapes, which every model can do, so no image model is needed.
- `core/drawing/` takes a drawing apart and puts it together again from the few shapes and attributes that are allowed.
  Then it adds the rough edges, the wash and the specks of the house style, with the same filter as `art/ink.mjs`.
- For a medal the model only draws the emblem.
  It is struck onto one of the blanks in `core/drawing/medals.json`, which `art/templates.mjs` makes from the built-in medals.
- Approved ones live in the `creations` table, so they are part of every backup.
  Their keys start with `my-` and never collide with built-in ones.
- Rooms can't be generated so far.
