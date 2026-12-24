# Phase 6: the reward agent

What phase 6 has to do, and what is already in place for it.

## The agent

- It looks at the skill tree, recent work, the rewards that exist and the balances, and suggests new ones.
- Go calls the model, never the frontend. The provider can be chosen: Claude through the Claude Code CLI, or OpenAI through the Codex CLI. API keys live in the operating system's keychain.
- What it returns is data that is checked against a schema. It never runs code, and never changes balances, levels or locks.
- It suggests within limits from the config, and nothing new appears before the user approves it. The 7-day lock and the rules against duplicates apply as always.
- When no model can be reached, a built-in set of suggestions takes its place.

## Generated furniture, medals and rooms

- A suggestion is an entry in the same form as `core/home/catalog.json`, with a picture made by an image model.
- Pictures follow `docs/art-style.md`, with existing pictures sent along as references so that the style holds.
- About 80% of what it suggests has to be earned first, like the built-in catalog.
- A need is a metric and a goal from `core/home/needs.go`. The agent picks from those and can't invent new ones. The app writes the sentence that describes it, so it always says what is really counted.
- It chooses a tier from 1 to 6, never a price. `config.TierPrices` sets what a tier costs.
- Approved items are kept in the data folder, in a `home` folder with its own `catalog.json` and `art/`. They survive updates and never enter the repo.

Already in place:

- `home.Load` reads a catalog from any folder and refuses it if a key, name, tier, place, glow, need or picture is wrong.
- `/art/<key>.webp` is served by the core rather than bundled with the frontend, so a picture made while the app runs can be shown right away.
- Rooms, furniture and medals are drawn from the catalog alone. Nothing in the frontend knows any of them by name.

Still to do:

- Lay the catalog from the data folder over the built-in one. Its keys start with `my-`, so that they never collide with built-in ones that come later.
- Check generated pictures before showing them: WebP, within the size limits, transparent at the edges, and not empty.
- Let the user see a generated piece in its room before approving it, and try again with a remark.

## Mastery rewards

- Leveling a skill unlocks fun rewards that have to do with it and involve no work: playtime, gear, access, keepsakes. They are claimed with pearls, and gear costs gems as well.
- Mystery chests and offers never contain one that hasn't been unlocked.
- A need for one particular skill is missing from `needs.go` so far, because built-in items can't know the user's skills.

## Mystery chests

- A random reward from the coin market or the pearl rewards, never from Mastery.
- Suspense, rarity tiers, a satisfying reveal, and a rare one guaranteed after a run of common ones.

## Limited-time offers

- Two that change daily and three that change weekly, at a discount.
