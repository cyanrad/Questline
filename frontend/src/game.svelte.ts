import { Events } from '@wailsio/runtime';
import type { Award } from '../bindings/questline/core/event/models.js';
import { Kind as UnlockKind, type PursuitKind, type State as HomeState } from '../bindings/questline/core/home/models.js';
import type { Balances, Gain } from '../bindings/questline/core/ledger/models.js';
import { Status as ProjectStatus, type Input as ProjectInput, type Project } from '../bindings/questline/core/projects/models.js';
import { Currency, type Input as RewardInput, type Purchase, type Reward } from '../bindings/questline/core/rewards/models.js';
import type { UI } from '../bindings/questline/core/settings/models.js';
import type { Move, Tag } from '../bindings/questline/core/tags/models.js';
import { Status, type Input, type Task } from '../bindings/questline/core/tasks/models.js';
import { Home, Player, Projects, Rewards, Tags, Tasks } from '../bindings/questline/services/index.js';
import type { SortKey } from './lib/sort.js';
import { elapsed, timerMinutes } from './lib/timer.js';

export { Currency, ProjectStatus, Status, UnlockKind };
export type { Award, Gain, Input, Move, Project, ProjectInput, Purchase, Reward, RewardInput, Tag, Task };

export type Page = 'tasks' | 'projects' | 'skills' | 'rewards' | 'home';

/** A task can take at most a week. Go enforces it; this only decides when to ask. */
const MAX_MINUTES = 7 * 24 * 60;

/** Go errors are lowercase by convention. Show them as a sentence. */
export function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Everything the UI shows. Go owns the truth; this holds the latest copy of it. */
class Game {
  ready = $state(false);
  tasks = $state<Task[]>([]);
  projects = $state<Project[]>([]);
  tags = $state<Tag[]>([]);
  rewards = $state<Reward[]>([]);
  /** Everything ever bought, latest first. */
  purchases = $state<Purchase[]>([]);
  /** The levels each unfinished task would bring if it were finished next. */
  gains = $state<Record<string, Gain[] | null | undefined>>({});
  home = $state.raw<HomeState | null>(null);
  ui = $state<UI>({ theme: 'steel', layout: 'default', medal: '', sort: {} });
  /** A theme being tried on before it is bought. */
  trying = $state<string | null>(null);
  theme = $derived(this.trying ?? this.ui.theme);
  /** The medal being worn. */
  medal = $derived(this.home?.medals?.find((m) => m.key === this.ui.medal) ?? null);
  error = $state('');

  /** Balances as shown. They lag the real ones while a reward is still flying toward them. */
  balances = $state<Balances>({ coins: 0, gems: 0, pearls: 0 });
  award = $state<Award | null>(null);
  #landed: Balances | null = null;

  page = $state<Page>('tasks');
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
    ];
    void this.#load();
    return () => offs.forEach((off) => off());
  }

  async #load(): Promise<void> {
    await this.attempt(async () => {
      const [balances, tasks, rewards, purchases] = await Promise.all([
        Player.Balances(), Tasks.List(), Rewards.List(), Rewards.Purchases(), this.#refresh(),
      ]);
      this.rewards = rewards ?? [];
      this.purchases = purchases ?? [];
      this.balances = balances;
      this.tasks = tasks ?? [];
      this.ready = true;
    });
  }

  async #refresh(): Promise<void> {
    const [projects, tags, gains, home] = await Promise.all([Projects.List(), Tags.List(), Tasks.Gains(), Home.State()]);
    this.projects = projects ?? [];
    this.tags = tags ?? [];
    this.gains = gains ?? {};
    this.#settleIn(home);
  }

  get popupOpen(): boolean {
    return !!(this.editing || this.editingProject || this.editingReward || this.editingSkill !== null);
  }

  go(page: Page): void {
    // Choosing the page you are already on goes back to its top.
    if (page === this.page) this.openProjectId = null;
    this.page = page;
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

  async save(id: number | null, input: Input): Promise<void> {
    this.#put(id === null ? await Tasks.Create(input) : await Tasks.Update(id, input));
  }

  /** Moves a card. Done takes its actual duration from the timer, and only asks if there is nothing on it. */
  async move(task: Task, status: Status): Promise<void> {
    if (task.status === status) return;
    const now = Date.now();
    if (status === Status.Done) {
      const minutes = timerMinutes(task, now);
      if (minutes < 1 || minutes > MAX_MINUTES) this.finishing = task;
      else await this.attempt(async () => this.#put(await Tasks.Move(task.id, status, null)));
      return;
    }
    // Show the move at once; the reply replaces this guess.
    this.#put({ ...task, status, timerMs: elapsed(task, now), runningSince: status === Status.InProgress ? now : null });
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

  async runTimer(id: number, run: boolean): Promise<void> {
    this.#put(await Tasks.RunTimer(id, run));
  }

  /** Makes a task's timer show a number of minutes. 0 resets it. */
  async setTimer(id: number, minutes: number): Promise<void> {
    this.#put(await Tasks.SetTimer(id, minutes));
  }

  async remove(id: number): Promise<void> {
    await Tasks.Delete(id);
    const task = this.tasks.find((t) => t.id === id);
    if (task && (this.page === 'tasks' || this.openProject)) this.burning = [...this.burning, task];
    this.tasks = this.tasks.filter((t) => t.id !== id);
  }

  /** Nothing is left of a card, or nobody is watching it burn any more. */
  burnt(id: number): void {
    if (this.burning.some((t) => t.id === id)) this.burning = this.burning.filter((t) => t.id !== id);
  }

  /** Adds a project from just a name. With no scale it is Indefinite and earns no gems. */
  createProject(title: string): Promise<Project> {
    return this.saveProject(null, {
      title, description: '', importance: 3, scale: null, status: ProjectStatus.Indefinite,
    });
  }

  async saveProject(id: number | null, input: ProjectInput): Promise<Project> {
    const project = id === null ? await Projects.Create(input) : await Projects.Update(id, input);
    this.projects = [...this.projects.filter((p) => p.id !== project.id), project];
    return project;
  }

  async removeProject(id: number): Promise<void> {
    await Projects.Delete(id);
    this.projects = this.projects.filter((p) => p.id !== id);
  }

  async saveReward(id: number | null, input: RewardInput, sure: boolean): Promise<void> {
    const reward = id === null ? await Rewards.Create(input, sure) : await Rewards.Update(id, input, sure);
    this.rewards = [...this.rewards.filter((r) => r.id !== reward.id), reward].sort((a, b) => a.price - b.price || a.id - b.id);
  }

  async removeReward(id: number): Promise<void> {
    await Rewards.Delete(id);
    this.rewards = this.rewards.filter((r) => r.id !== id);
  }

  canAfford(price: number, currency: Currency): boolean {
    return (currency === Currency.Gem ? this.balances.gems : this.balances.coins) >= price;
  }

  async buy(reward: Reward): Promise<Purchase> {
    const purchase = await Rewards.Buy(reward.id);
    this.purchases = [purchase, ...this.purchases];
    return purchase;
  }

  async redeem(purchase: Purchase): Promise<void> {
    const used = await Rewards.Redeem(purchase.id);
    this.purchases = this.purchases.map((p) => (p.id === used.id ? used : p));
  }

  #settleIn(state: HomeState): void {
    this.home = state;
    this.ui = state.ui;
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

  async explore(kind: PursuitKind, name: string): Promise<void> {
    this.#settleIn(await Home.Explore(kind, name));
  }

  putTag(tag: Tag): void {
    this.tags = [...this.tags.filter((t) => t.id !== tag.id), tag].sort((a, b) => a.name.localeCompare(b.name));
  }

  async removeTag(id: number, moves: Move[]): Promise<void> {
    await Tags.Delete(id, moves);
    // Its branches have new parents, and unfinished tasks let go of it.
    this.tasks = (await Tasks.List()) ?? [];
    await this.#refresh();
  }

  /** Saves a skill's name and parent. What tasks would level up can change with it. */
  async saveTag(id: number, name: string, parentId: number | null): Promise<void> {
    this.putTag(await Tags.Update(id, name, parentId));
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
    this.tasks = [task, ...this.tasks.filter((t) => t.id !== task.id)];
  }
}

export const game = new Game();
