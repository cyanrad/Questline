import { Events } from '@wailsio/runtime';
import type { Award } from '../bindings/questline/core/event/models.js';
import type { Balances } from '../bindings/questline/core/ledger/models.js';
import { Status as ProjectStatus, type Input as ProjectInput, type Project } from '../bindings/questline/core/projects/models.js';
import type { UI } from '../bindings/questline/core/settings/models.js';
import type { Tag } from '../bindings/questline/core/tags/models.js';
import { Status, type Input, type Task } from '../bindings/questline/core/tasks/models.js';
import { Player, Projects, Tags, Tasks } from '../bindings/questline/services/index.js';
import type { SortKey } from './lib/sort.js';

export { ProjectStatus, Status };
export type { Award, Input, Project, ProjectInput, Tag, Task };

export type Page = 'tasks' | 'projects' | 'skills';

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
  ui = $state<UI>({ theme: 'steel', layout: 'default', sort: {} });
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
  /** The card being deleted, so the board knows to burn it rather than let it vanish. */
  burning = $state<number | null>(null);
  editingProject = $state<Project | 'new' | null>(null);
  /** A task waiting for its actual duration before it can be Done. */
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
      const [ui, balances, projects, tags, tasks] = await Promise.all([
        Player.UI(), Player.Balances(), Projects.List(), Tags.List(), Tasks.List(),
      ]);
      this.ui = ui;
      this.balances = balances;
      this.projects = projects ?? [];
      this.tags = tags ?? [];
      this.tasks = tasks ?? [];
      this.ready = true;
    });
  }

  async #refresh(): Promise<void> {
    const [projects, tags] = await Promise.all([Projects.List(), Tags.List()]);
    this.projects = projects ?? [];
    this.tags = tags ?? [];
  }

  get popupOpen(): boolean {
    return !!(this.editing || this.editingProject || this.finishing);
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

  /** Moves a card. Done needs an actual duration first, so that asks instead of moving. */
  async move(task: Task, status: Status): Promise<void> {
    if (task.status === status) return;
    if (status === Status.Done) {
      this.finishing = task;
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
  }

  async remove(id: number): Promise<void> {
    await Tasks.Delete(id);
    this.burning = id;
    this.tasks = this.tasks.filter((t) => t.id !== id);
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

  putTag(tag: Tag): void {
    this.tags = [...this.tags.filter((t) => t.id !== tag.id), tag].sort((a, b) => a.name.localeCompare(b.name));
  }

  async removeTag(id: number): Promise<void> {
    await Tags.Delete(id);
    // Its branches have a new parent now.
    this.tags = (await Tags.List()) ?? [];
  }

  setSort(status: Status, key: SortKey): void {
    this.ui.sort = { ...this.ui.sort, [status]: key };
    void this.attempt(() => Player.SaveUI($state.snapshot(this.ui)));
  }

  #put(task: Task): void {
    this.tasks = [task, ...this.tasks.filter((t) => t.id !== task.id)];
  }
}

export const game = new Game();
