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

A released app looks for a newer version every ten minutes, and when you return to its window.
It installs one by itself while the window is closed.
While the window is open, **Update** appears at the top and restarts the app when you press it.

## Time blocks

Open **Time blocks** with **Ctrl+B**. Click an empty spot or drag out a span, then choose a task or type `Project - New task`. Under **Block**, pick a color for personal time such as rest, travel or a meeting. On a phone, tap a day in the header and tap the calendar to plan or edit.

**Plan a task.** Drag it from **Tasks** onto the week, or use the calendar button in the list or task editor to find the next free slot. The list is divided by status and sorted like the columns of the board, and finds tasks by their own name or their project's. Questline subtracts the time it already took and time still booked from the estimate. Automatic scheduling looks between 08:00 and 22:00 this week and next. You can split a task across days or open a one-off personal block and choose **Make it a task**.

**Ask the Agent.** Open the robot beside **Tasks**, and tell it what you want in your own words.

- When you say exactly what and when, such as "Put a time box on 12:05", it happens at once.
- When you leave the choice to the agent, such as "Organize my to-dos for today", it shows a plan.
  The plan is drawn on the calendar with dashed outlines, and nothing changes until you press **Approve** or say so.
  You can also ask for changes first.
- When it can't tell what you mean, it asks.

It can add, move, resize, rename and remove blocks, and it knows repeats and habits.
Everything it does at once is one undo step.
A plan stays valid while you edit something else, and turns stale when its own blocks change.

The agent needs Claude Code or Codex, like the robot, but remembers its own choice of model.
It gets to see the date and time, the titles and times on the calendar, and your open tasks without their descriptions.

**Fill in what you did.** Say "Fill the empty blocks today", and the agent looks up what you really did and proposes blocks for the times that are still empty.
It needs a [data-central](docs/agent.md#what-the-user-really-did) server, whose address you give to the agent with the link button above the conversation.
If it is behind Cloudflare Access, your browser opens for the login.
The agent only looks when a request is about what you did.
Start a message with `/data` to make it look first, such as "/data add my last workout to Monday".
What it looks up goes to the model you chose: apps, titles of windows, what you asked or typed to coding agents, meetings, calls, sleep, workouts and trips.
With `/data` it can search everything else in there too.

**Work from the calendar.** Open a session to start or finish the same task you see on the board. Removing a session keeps the task. Board cards show the next session and flag missed plans. The week counts a task's coins once, on its last scheduled day. What a task took is the sum of its sessions up to now, or up to when it was finished, and changing them later corrects what it earned. Type another number into the task to overrule the calendar. Once a task took longer than its estimate, the coins and XP it shows grow with it.

**Repeat a block.** Open a personal block, select **Repeatable** and choose weekdays. Select **Only this one** to make an exception or **All from** to change the series. For more complex schedules, switch to five-field cron, such as `0 8,18 * * MON-FRI`. Choose **Make it a habit** and set the daily minimum. Check off sessions on the calendar to add their minutes together. **Habits** shows twelve weeks of history, streaks and the last 30 days.

Drag a block to move it, pull an edge to resize it, or open it for exact times and notes. Ctrl+scroll zooms. Ctrl+click selects multiple blocks. Delete removes them and Ctrl+C then Ctrl+V copies them to the pointer. Copies keep task links and become independent of repeats. Ctrl+Z and Ctrl+Y undo and redo calendar edits while the planner is open. Changes from another device clear that history.

Update the server and client together. The server stores local dates and five-minute intervals in SQLite and expands repeats on demand.

## The robot

A small robot on a page of his own makes new furniture, rooms, medals and themes when it is asked to.
It needs Claude Code or Codex, installed and logged in, or an API key for one of them.
It gets to see skill names, recent task and project titles, rewards, balances and what is in the house.
Conversations and attached pictures stay in the data folder.

## Restrictors

Install the updated server first. The [setup guide](docs/restrictors.md) covers Windows and Android.
What can be bought is in [`core/rewards/rewards.json`](core/rewards/rewards.json), and what opens for that time is in [`restrictors/`](restrictors).
In Rewards, open the shield to set up this device and to start a ten-minute emergency break.

## Data

Everything lives in `%APPDATA%\Questline\questline.db`, and pictures attached to messages next to it in `attachments`.
A full backup is written to `backups` next to it before every migration.
Dev builds use `%APPDATA%\Questline Dev` instead, so they never touch real balances.

## Layout

- `core/` holds all business logic and never imports Wails. A test enforces this.
- `core/config/config.go` holds every formula and constant.
- `core/store/migrations/` holds the schema. Never edit a migration that has shipped; add a new one.
- `core/projects/` and `core/tags/` hold gems and the skill tree.
- `core/rewards/` holds the market and purchases. What is for sale is in its `rewards.json`.
- `restrictors/` says what only opens for time that was bought. Its folder `device/` measures and closes it.
- `core/home/` holds the house that pearls build.
  `catalog.json` lists every room, piece of furniture and medal, and what has to be done to earn it.
  `needs.go` holds everything that can be counted toward that.
- `core/chests/`, `core/offers/` and `core/mastery/` hold mystery chests, limited-time offers and what skills give back.
  All three are switched off for now, with `ChestsOn`, `OffersOn` and `MasteryOn` in the config.
- `core/activity/` reads what you really did from a data-central server, for the agent in the time blocks.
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
