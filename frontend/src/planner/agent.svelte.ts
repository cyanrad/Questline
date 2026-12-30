import { Events } from '@wailsio/runtime';
import { PlanAgent as Core, Planner } from '../../bindings/questline/api/index.js';
import { Status as LinkStatus, type Link } from '../../bindings/questline/core/activity/models.js';
import type { State } from '../../bindings/questline/core/chat/models.js';
import { PlanStatus, type Plan, type Planned, type Where } from '../../bindings/questline/core/planner/models.js';
import { game } from '../game.svelte.js';
import { Talk } from '../robot/talk.svelte.js';
import { connection } from '../shell/connection.svelte.js';

export { LinkStatus, PlanStatus, type Plan };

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

  /** How the server is connected to the records of what the user did. Null until it said so. */
  link = $state.raw<Link | null>(null);
  /** Whether the user is asked for their address or a login. */
  connecting = $state(false);
  /** Whoever waits for the user to come back from the browser. */
  #back: (() => void)[] = [];

  constructor() {
    super({ ...Core, Say: (id, text, images) => Core.Say(id, text, images, this.where()) }, 'planning', 'planner');
  }

  override start(): () => void {
    const offs = [
      super.start(),
      Events.On('data', ({ data }: { data: Link }) => this.#hear(data)),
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
    if (this.link) await this.#ask();
    if (this.id) this.#take((await Core.Plans(this.id)) ?? []);
  }

  override async load(): Promise<void> {
    // A server that wasn't updated yet doesn't know this.
    await Promise.all([super.load(), this.#ask().catch(() => {})]);
  }

  async #ask(): Promise<void> {
    this.#hear(await Core.Link());
  }

  #hear(link: Link): void {
    this.link = link;
    if (link.status !== LinkStatus.Waiting) for (const go of this.#back.splice(0)) go();
  }

  override async say(text?: string): Promise<void> {
    const said = text ?? this.draft;
    if (this.link && /^\s*\/data(\s|$)/i.test(said)) {
      // The login may have run out, or another device may have connected it.
      await this.#ask();
      if (this.link.status !== LinkStatus.Ready) {
        this.connecting = true;
        if (this.link.status !== LinkStatus.Login) return;
        try {
          await this.connect(this.link.address);
          await this.connected();
        } finally {
          this.connecting = false;
        }
        if (text === undefined && this.draft !== said) return;
      }
    }
    await super.say(text);
  }

  /**
   * The server tries the address before it remembers it. An empty one disconnects. If it needs a login, this opens the
   * browser, and again if it is already waiting for one.
   */
  async connect(address: string): Promise<void> {
    const link = await Core.Connect(address);
    this.#hear(link);
    if (link.status !== LinkStatus.Waiting) return;
    await connection.browse(link.page);
    await this.#ask(); // Whoever is logged in already may be faster than the answer.
  }

  /** Waits until nobody has to log in any more, and complains if that came to nothing. */
  async connected(): Promise<void> {
    if (this.link?.status === LinkStatus.Waiting) await new Promise<void>((go) => this.#back.push(go));
    if (this.link?.message) throw new Error(this.link.message);
  }

  approve = (id: number): Promise<void> => Core.Approve(id);
  discard = (id: number): Promise<void> => Core.Discard(id);
}

export const planAgent = new PlanAgent();
