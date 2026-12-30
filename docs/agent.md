# The robot

It lives on a page of its own, and makes things for the house on request: furniture, rooms, medals, themes and rewards.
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
  Without an answer it goes on without having seen it.

## Its skills

- `core/ideas/skills/` has one file for each thing it can make, which says how that has to look and sound.
  What several of them share is in `house.md`.
- It has to read the skill first.
  `make_...` refuses until `read_skill` was called for that kind in the same conversation.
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

## What the user really did

The agent in the time blocks can fill the calendar with what happened, not only with plans.

- The records are in data-central, a server of its own that speaks the Model Context Protocol.
  The user gives its address in the app, and without one the agent has no tools for it.
  The server is what connects to it, so it checks the address before it remembers it.
  `/mcp` at the end and `https://` at the start may be left out.
- If Cloudflare Access stands before the address, the app opens the browser and the server waits for the login, the way `cloudflared access login` does it.
  The server keeps the login with its keys and sends it to that host only.
  It lasts as long as Cloudflare says, and the next message with `/data` opens the browser again.
  See `core/activity/login.go` and `core/activity/book.go`.
- Both servers may run on the same computer.
  Its own address leads nowhere from inside a container, so `core/activity/find.go` then tries `host.containers.internal`.
- The model never talks to data-central itself.
  It gets a few tools that only read, next to those for the calendar.
- `read_activity` is always there.
  `core/activity/` turns a day into steps of five minutes, and `core/planner/activity.go` adds which times are empty and the rules for filling them.
- `search_data`, `describe_data` and `query_data` are only there when a message starts with `/data`.
  Then nothing in the calendar can change before one of the tools has worked.
- Once it has looked, a block with a note is refused, and a title that is long or says nothing is sent back to be improved.
- Names should look like the user's own, so `read_activity` also lists what they called their tasks and blocks lately.
  What the work was about mostly comes from what they typed to coding agents.
- Blocks from records only belong to a task when the user says so, because time on a task pays coins.
