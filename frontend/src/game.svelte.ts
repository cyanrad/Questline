import { Events } from '@wailsio/runtime';
import { SvelteSet } from 'svelte/reactivity';
import type { Award } from '../bindings/questline/core/event/models.js';
import { Kind as UnlockKind, PursuitKind, type State as HomeState } from '../bindings/questline/core/home/models.js';
import type { Idea } from '../bindings/questline/core/ideas/models.js';
import type { Prize, State as ChestState } from '../bindings/questline/core/chests/models.js';
import type { Balances, Gain } from '../bindings/questline/core/ledger/models.js';
import type { Block, Session } from '../bindings/questline/core/planner/models.js';
import { Status as ProjectStatus, Vertical, type Input as ProjectInput, type Project } from '../bindings/questline/core/projects/models.js';
import type { Reward as Mastery } from '../bindings/questline/core/mastery/models.js';
import { Currency, type Input as RewardInput, type Purchase, type Reward } from '../bindings/questline/core/rewards/models.js';
import type { UI } from '../bindings/questline/core/settings/models.js';
import type { Color, Move, Tag } from '../bindings/questline/core/tags/models.js';
import { Status, type Input, type Task, type Worth } from '../bindings/questline/core/tasks/models.js';
import { Chests, Home, Ideas, Mastery as Masteries, Planner, Player, Projects, Rewards, Tags, Tasks } from '../bindings/questline/api/index.js';
import type { SortKey } from './lib/sort.js';
import { localDay, minute, moment, spent } from './planner/calendar.js';
import { clock } from './ui/clock.js';

export { Currency, ProjectStatus, Status, UnlockKind, Vertical };
export type { Award, ChestState, Gain, Idea, Input, Mastery, Move, Prize, Project, ProjectInput, Purchase, Reward, RewardInput, Tag, Task };

export type Page = 'tasks' | 'planner' | 'projects' | 'skills' | 'rewards' | 'home' | 'robot';

/** Go errors are lowercase by convention. Show them as a sentence. */
export function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Everything the UI shows. Go owns the truth; this holds the latest copy of it. */
class Game {
  ready = $state(false);
  #listed = $state.raw<Task[]>([]);
  /** What unfinished tasks are worth that already took longer than their estimate. */
  #worth = $state.raw<Record<string, Worth | undefined>>({});
  projects = $state<Project[]>([]);
  tags = $state<Tag[]>([]);
  rewards = $state<Reward[]>([]);
  /** Everything ever bought, latest first. */
  purchases = $state<Purchase[]>([]);
  /** The levels each unfinished task would bring if it were finished next. */
  #gains = $state.raw<Record<string, Gain[] | null | undefined>>({});
  gains = $derived({ ...this.#gains, ...Object.fromEntries(Object.entries(this.#worth).map(([id, w]) => [id, w!.gains])) });
  home = $state.raw<HomeState | null>(null);
  /** What skills give back at a level, claimed or not. */
  mastery = $state.raw<Mastery[]>([]);
  chest = $state.raw<ChestState | null>(null);
  /** What the robot made, decided or not. */
  ideas = $state.raw<Idea[]>([]);
  /** Pages on which something new is waiting. */
  fresh = new SvelteSet<Page>();
  ui = $state<UI>({ theme: 'steel', layout: 'default', medal: '', sort: {}, hidden: [] });
  /** A theme being tried on before it is bought. */
  trying = $state<string | null>(null);
  /** The idea of the robot that is being looked at in the house. */
  looking = $state<number | null>(null);
  theme = $derived(this.trying ?? this.ui.theme);
  /** The medal being worn. */
  medal = $derived(this.home?.medals?.find((m) => m.key === this.ui.medal) ?? null);
  error = $state('');

  /** Balances as shown. They lag the real ones while a reward is still flying toward them. */
  balances = $state<Balances>({ coins: 0, gems: 0, pearls: 0 });
  award = $state<Award | null>(null);
  #landed: Balances | null = null;
  #adjusted: Promise<unknown> = Promise.resolve();

  /** Every time that is set aside for a task, first to last. */
  sessions = $state.raw<Session[]>([]);
  /** The same for each task. */
  plans = $derived(Map.groupBy(this.sessions, (s) => s.taskId));
  tasks = $derived(
    this.#listed.map((t) => {
      const worth = t.status === Status.Done ? undefined : this.#worth[t.id];
      return worth ? { ...t, coins: worth.coins, shine: worth.shine, xp: worth.xp, boss: worth.boss } : t;
    }),
  );

  page = $state<Page>('tasks');
  /** A task that asked for a place in the calendar. */
  planTaskId = $state<number | null>(null);
  /** The project whose board is showing on the Projects page. */
  openProjectId = $state<number | null>(null);
  openProject = $derived(
    this.page === 'projects' ? (this.projects.find((p) => p.id === this.openProjectId) ?? null) : null,
  );

  /** The open popup: a task being edited, or 'new'. */
  editing = $state<Task | 'new' | null>(null);
  /** Deleted tasks whose cards are still burning on the board. They are gone from everything else. */
  burning = $state.raw<Task[]>([]);
  editingProject = $state<Project | 'new' | null>(null);
  editingReward = $state<Reward | Currency | null>(null);
  editingSkill = $state<number | null>(null);
  /** A task that was dropped on Done and whose card is asking how long it took. */
  finishing = $state<Task | null>(null);

  start(): () => void {
    let changed: ReturnType<typeof setTimeout> | undefined;
    const offs = [
      Events.On('awarded', ({ data }) => {
        this.settle();
        this.award = data;
      }),
      Events.On('balances', ({ data }) => {
        if (this.award) this.#landed = data;
        else this.balances = data;
        // Whatever moved a balance also moved ticket counts or skill levels.
        void this.attempt(() => this.#refresh());
      }),
      // The calendar changed what finished tasks took.
      Events.On('retimed', () => void this.attempt(async () => void (this.#listed = (await Tasks.List()) ?? []))),
      Events.On('ideas', ({ data }) => (this.ideas = data ?? [])),
      // Something was done on another device.
      Events.On('changed', () => {
        clearTimeout(changed);
        changed = setTimeout(() => this.ready && void this.load(), 200);
      }),
      () => clearTimeout(changed),
    ];
    // Offers end at midnight, whether or not anything happens then.
    const midnight = setInterval(() => {
      if (this.home?.offers?.some((o) => o.endsAt <= Date.now())) void this.attempt(() => this.#refresh());
    }, 20_000);
    offs.push(() => clearInterval(midnight), $effect.root(() => this.#appraise()));
    return () => offs.forEach((off) => off());
  }

  /** Reads everything, at the start and whenever the server was gone for a while. */
  async load(): Promise<void> {
    await this.attempt(async () => {
      const [balances, tasks, rewards, purchases, ideas, sessions] = await Promise.all([
        Player.Balances(), Tasks.List(), Rewards.List(), Rewards.Purchases(), Ideas.List(),
        // A server that wasn't updated yet doesn't know this, and everything else still works.
        Planner.Sessions().catch(() => null),
        this.#refresh(),
      ]);
      this.sessions = sessions ?? [];
      this.ideas = ideas ?? [];
      this.rewards = rewards ?? [];
      this.purchases = purchases ?? [];
      if (this.award) this.#landed = balances;
      else this.balances = balances;
      this.#listed = tasks ?? [];
      this.ready = true;
    });
  }

  async #refresh(): Promise<void> {
    const [projects, tags, gains, home] = await Promise.all([Projects.List(), Tags.List(), Tasks.Gains(), Home.State()]);
    this.projects = projects ?? [];
    this.tags = tags ?? [];
    this.#gains = gains ?? {};
    // Reading the home draws the offers of the day, and those change what these cost.
    const [mastery, chest] = await Promise.all([Masteries.List(), Chests.State()]);
    this.mastery = mastery ?? [];
    this.chest = chest;
    this.#settleIn(home);
  }

  /** Asks what tasks are worth now, whenever one that took longer than its estimate took even longer. */
  #appraise(): void {
    const overdue = $derived.by(() => {
      const now = new Date(clock.minute);
      const [today, at] = [localDay(now), minute(now)];
      return this.#listed
        .filter((t) => t.status !== Status.Done && t.spentMinutes === null)
        .map((t) => [t.id, spent(this.plans.get(t.id), today, at), t.expectedMinutes])
        .filter(([, took, expected]) => took > expected)
        .join();
    });
    $effect(() => {
      // Other things about a task change what it is worth too, and so do the levels of its skills.
      void [this.#listed, this.#gains];
      if (!overdue) {
        this.#worth = {};
        return;
      }
      let stale = false;
      // A server that wasn't updated yet doesn't know this, and goes by the estimate.
      Tasks.Worth(moment(new Date())).then((worth) => !stale && (this.#worth = worth ?? {}), () => {});
      return () => (stale = true);
    });
  }

  get popupOpen(): boolean {
    return !!(this.editing || this.editingProject || this.editingReward || this.editingSkill !== null);
  }

  go(page: Page): void {
    // Choosing the page you are already on goes back to its top.
    if (page === this.page) this.openProjectId = null;
    this.page = page;
    this.fresh.delete(page);
  }

  /** The reward animation has reached the counters, so they can show the real balances. */
  settle(): void {
    if (this.#landed) this.balances = this.#landed;
    this.#landed = null;
  }

  finishAward(): void {
    this.settle();
    this.award = null;
  }

  /** Runs an action that has no form of its own to show an error in. */
  async attempt(action: () => Promise<void>): Promise<void> {
    try {
      this.error = '';
      await action();
    } catch (e) {
      this.error = messageOf(e);
    }
  }

  async save(id: number | null, input: Input): Promise<Task> {
    const task = id === null ? await Tasks.Create(input) : await Tasks.Update(id, input);
    return this.#saved(task);
  }

  /** Adds a task that already has its time in the calendar. */
  async scheduleNew(revision: number, slot: Block, input: Input): Promise<Task> {
    return this.#saved(await Planner.Schedule(revision, slot, input));
  }

  async convertBlock(revision: number, block: Block, input: Input): Promise<void> {
    this.#saved(await Planner.Convert(revision, block, input));
  }

  #saved(task: Task): Task {
    this.#put(task);
    this.#reveal(this.projects.find((p) => p.id === task.projectId)?.vertical);
    return task;
  }

  /** Moves a card. Done takes its actual duration from the calendar, and only asks if there is nothing in it. */
  async move(task: Task, status: Status): Promise<void> {
    if (task.status === status) return;
    if (status === Status.Done) {
      const now = new Date();
      if (!(task.spentMinutes ?? spent(this.plans.get(task.id), localDay(now), minute(now)))) this.finishing = task;
      else await this.attempt(async () => this.#put(await Tasks.Finish(task.id, moment(now))));
      return;
    }
    // Show the move at once; the reply replaces this guess.
    this.#put({ ...task, status });
    await this.attempt(async () => {
      try {
        this.#put(await Tasks.Move(task.id, status, null));
      } catch (e) {
        this.#put(task);
        throw e;
      }
    });
  }

  async finish(task: Task, minutes: number): Promise<void> {
    this.#put(await Tasks.Move(task.id, Status.Done, minutes));
    this.finishing = null;
  }

  async remove(id: number): Promise<void> {
    await Tasks.Delete(id);
    const task = this.tasks.find((t) => t.id === id);
    if (task && (this.page === 'tasks' || this.openProject)) this.burning = [...this.burning, task];
    this.#listed = this.#listed.filter((t) => t.id !== id);
  }

  /** Nothing is left of a card, or nobody is watching it burn any more. */
  burnt(id: number): void {
    if (this.burning.some((t) => t.id === id)) this.burning = this.burning.filter((t) => t.id !== id);
  }

  shows(vertical: Vertical): boolean {
    return !this.ui.hidden?.includes(vertical);
  }

  /** The projects of the verticals that are switched on. */
  shownProjects = $derived(this.projects.filter((p) => this.shows(p.vertical)));

  toggleVertical(vertical: Vertical): void {
    const hidden = this.ui.hidden ?? [];
    this.#hide(this.shows(vertical) ? [...hidden, vertical] : hidden.filter((v) => v !== vertical));
  }

  /** Switches a vertical on, so that nothing disappears by being saved into it. */
  #reveal(vertical: Vertical | undefined): void {
    if (vertical && !this.shows(vertical)) this.toggleVertical(vertical);
  }

  #hide(verticals: string[]): void {
    this.ui.hidden = verticals;
    void this.attempt(() => Player.SaveHidden(verticals));
  }

  /** The best guess for a new project: the only vertical on show, or else that of the latest project. */
  get likelyVertical(): Vertical {
    const on = [Vertical.Life, Vertical.Work, Vertical.Tech].filter((v) => this.shows(v));
    if (on.length === 1) return on[0];
    return this.projects.reduce<Project | null>((a, b) => (a && a.id > b.id ? a : b), null)?.vertical ?? Vertical.Work;
  }

  /** Adds a project from just a name. With no scale it is Indefinite and earns no gems. */
  createProject(title: string): Promise<Project> {
    return this.saveProject(null, {
      title, description: '', importance: 3, scale: null, status: ProjectStatus.Indefinite, vertical: this.likelyVertical,
    });
  }

  async saveProject(id: number | null, input: ProjectInput): Promise<Project> {
    const project = id === null ? await Projects.Create(input) : await Projects.Update(id, input);
    this.projects = [...this.projects.filter((p) => p.id !== project.id), project];
    this.#reveal(project.vertical);
    return project;
  }

  /** Moves a project's card. */
  async moveProject(project: Project, status: ProjectStatus): Promise<void> {
    if (project.status === status) return;
    if (!project.scale) {
      // Without a scale it has no end, so it can only be Indefinite. Moving it asks for one.
      this.editingProject = { ...project, status, scale: 3 };
      return;
    }
    // Show the move at once; the reply replaces this guess.
    const put = (p: Project) => (this.projects = [...this.projects.filter((o) => o.id !== p.id), p]);
    put({ ...project, status });
    await this.attempt(async () => {
      const { title, description, importance, scale, vertical } = project;
      try {
        await this.saveProject(project.id, { title, description, importance, scale, status, vertical });
      } catch (e) {
        put(project);
        throw e;
      }
    });
  }

  async removeProject(id: number): Promise<void> {
    await Projects.Delete(id);
    this.projects = this.projects.filter((p) => p.id !== id);
  }

  async saveReward(id: number | null, input: RewardInput, sure: boolean): Promise<void> {
    const reward = id === null ? await Rewards.Create(input, sure) : await Rewards.Update(id, input, sure);
    this.rewards = [...this.rewards.filter((r) => r.id !== reward.id), reward].sort((a, b) => a.price - b.price || a.id - b.id);
    // Whatever was bought from it wears the same picture.
    this.purchases = this.purchases.map((p) => (p.rewardId === reward.id && p.title === reward.title ? { ...p, icon: reward.icon } : p));
  }

  async removeReward(id: number): Promise<void> {
    await Rewards.Delete(id);
    // It stays until what is left of it is used up.
    this.rewards = (await Rewards.List()) ?? [];
  }

  canAfford(price: number, currency: Currency): boolean {
    return (currency === Currency.Gem ? this.balances.gems : this.balances.coins) >= price;
  }

  /** Buys a reward. What is left of it is already the new amount when this returns. */
  async buy(reward: Reward): Promise<Purchase> {
    // A correction that is still on its way would undo it.
    await this.#adjusted;
    const purchase = await Rewards.Buy(reward.id);
    this.purchases = [purchase, ...this.purchases];
    const bought = this.rewards.find((r) => r.id === reward.id);
    if (bought) bought.left += purchase.minutes ?? 1;
    return purchase;
  }

  /** Corrects how much is left. It shows at once, and reaches the server in the order it was done. */
  setLeft(reward: Reward, left: number): void {
    const { id } = reward;
    reward.left = left;
    this.#adjusted = this.#adjusted.then(() =>
      this.attempt(async () => {
        try {
          await Rewards.Adjust(id, left);
        } catch (error) {
          this.rewards = (await Rewards.List()) ?? [];
          throw error;
        }
      }),
    );
  }

  async claim(reward: Mastery): Promise<Purchase> {
    const purchase = await Masteries.Claim(reward.id);
    this.purchases = [purchase, ...this.purchases];
    return purchase;
  }

  async removeMastery(id: number): Promise<void> {
    await Masteries.Remove(id);
    this.mastery = this.mastery.filter((m) => m.id !== id);
  }

  /** Opens a chest. Whatever is in it is the user's from here on. */
  async openChest(): Promise<Prize> {
    const prize = await Chests.Open();
    if (prize.purchase) this.purchases = [prize.purchase, ...this.purchases];
    return prize;
  }

  /** Makes an idea real, and shows it where it belongs. */
  async approve(id: number): Promise<void> {
    const ideas = await Ideas.Approve(id);
    // It is in the house before it stops being an idea, so that there is never a moment without it.
    const [rewards] = await Promise.all([Rewards.List(), this.#refresh()]);
    this.rewards = rewards ?? [];
    this.ideas = ideas ?? [];
  }

  async dismiss(id: number): Promise<void> {
    this.ideas = (await Ideas.Dismiss(id)) ?? [];
  }

  #settleIn(state: HomeState): void {
    this.home = state;
    // How things are sorted and filtered is only ever decided here. A reply that was on its way while the user
    // changed one of them would bring the old choice back.
    const { sort, hidden } = this.ui;
    this.ui = this.ready ? { ...state.ui, sort, hidden } : state.ui;
  }

  async unlock(kind: UnlockKind, key: string): Promise<void> {
    this.#settleIn(await Home.Buy(kind, key));
  }

  async moveFurniture(key: string, x: number, y: number, z: number): Promise<void> {
    this.#settleIn(await Home.Move(key, x, y, z));
  }

  async wear(medal: string): Promise<void> {
    this.#settleIn(await Home.Wear(medal));
  }

  async useTheme(theme: string): Promise<void> {
    this.#settleIn(await Home.UseTheme(theme));
  }

  async explore(kind: PursuitKind, name: string, vertical: Vertical): Promise<void> {
    this.#settleIn(await Home.Explore(kind, name, vertical));
    if (kind === PursuitKind.SideProject) this.#reveal(vertical);
  }

  putTag(tag: Tag): void {
    this.tags = [...this.tags.filter((t) => t.id !== tag.id), tag].sort((a, b) => a.name.localeCompare(b.name));
  }

  async removeTag(id: number, moves: Move[]): Promise<void> {
    await Tags.Delete(id, moves);
    // Its branches have new parents, and unfinished tasks let go of it.
    this.#listed = (await Tasks.List()) ?? [];
    await this.#refresh();
  }

  /** Saves a skill's name, parent and color. What tasks would level up can change with it. */
  async saveTag(id: number, name: string, parentId: number | null, color: Color): Promise<void> {
    this.putTag(await Tags.Update(id, name, parentId, color));
    await this.#refresh();
  }

  async markLevelsSeen(): Promise<void> {
    this.tags = (await Tags.MarkSeen()) ?? [];
  }

  setSort(status: Status, key: SortKey): void {
    this.ui.sort = { ...this.ui.sort, [status]: key };
    void this.attempt(() => Player.SaveSort($state.snapshot(this.ui.sort)));
  }

  #put(task: Task): void {
    this.#listed = [task, ...this.#listed.filter((t) => t.id !== task.id)];
  }
}

export const game = new Game();
