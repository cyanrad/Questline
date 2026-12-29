import { Events } from '@wailsio/runtime';
import { PlanAgent as Core, Planner } from '../../bindings/questline/api/index.js';
import type { State } from '../../bindings/questline/core/chat/models.js';
import { PlanStatus, type Plan, type Planned, type Where } from '../../bindings/questline/core/planner/models.js';
import { game } from '../game.svelte.js';
import { Talk } from '../robot/talk.svelte.js';

export { PlanStatus, type Plan };

/** Whoever plans the calendar with the user: the conversations, and the plans that came out of them. */
class PlanAgent extends Talk {
  #plans = $state.raw(new Map<number, Plan>());
  /** The plan that waits for the user in the open conversation. */
  waiting = $derived([...this.#plans.values()].find((p) => p.chatId === this.id && p.status === PlanStatus.Open) ?? null);
  /** Why the plan that waits can't be carried out any more. */
  stale = $state('');
  /** What the user has in front of them. Only the planner knows. */
  where: () => Where = () => {
    throw new Error('open the planner first');
  };
  /** Told about every change that it makes to the calendar, while the planner is open. */
  onchange: ((done: Planned) => void) | null = null;

  /** Where the records of what the user did are. Null until the server said so. */
  data = $state<string | null>(null);
  /** Whether the user is asked for that address. */
  connecting = $state(false);

  constructor() {
    super({ ...Core, Say: (id, text, images) => Core.Say(id, text, images, this.where()) }, 'planning', 'planner');
  }

  override start(): () => void {
    const offs = [
      super.start(),
      Events.On('plan', ({ data }: { data: Planned }) => {
        this.#take([data.plan]);
        if (!data.revision) return;
        if (this.onchange) this.onchange(data);
        // The board shows on its cards when they are planned.
        else void game.attempt(async () => void (game.sessions = (await Planner.Sessions()) ?? []));
      }),
    ];
    return () => offs.forEach((off) => off());
  }

  #take(plans: Plan[]): void {
    this.#plans = new Map([...this.#plans, ...plans.map((p) => [p.id, p] as const)]);
  }

  plan(id: number): Plan | undefined {
    return this.#plans.get(id);
  }

  protected override async show(state: State): Promise<void> {
    if (state.id && state.id !== this.id) this.#take((await Core.Plans(state.id)) ?? []);
    await super.show(state);
  }

  override async refresh(): Promise<void> {
    await super.refresh();
    if (this.id) this.#take((await Core.Plans(this.id)) ?? []);
  }

  override async load(): Promise<void> {
    await Promise.all([
      super.load(),
      // A server that wasn't updated yet doesn't know this.
      Core.Data().then((address) => (this.data = address), () => {}),
    ]);
  }

  override async say(text?: string): Promise<void> {
    // It may have been connected on another device in the meantime.
    if (this.data === '' && /^\s*\/data(\s|$)/i.test(text ?? this.draft) && !(this.data = await Core.Data())) this.connecting = true;
    else await super.say(text);
  }

  /** The server tries the address before it remembers it. An empty one disconnects. */
  async connect(address: string): Promise<void> {
    this.data = await Core.Connect(address);
  }

  approve = (id: number): Promise<void> => Core.Approve(id);
  discard = (id: number): Promise<void> => Core.Discard(id);
}

export const planAgent = new PlanAgent();
