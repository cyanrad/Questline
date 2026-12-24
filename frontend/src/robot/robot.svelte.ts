import { Events } from '@wailsio/runtime';
import type { Choice, Status } from '../../bindings/questline/core/agent/models.js';
import type { Chat, Message, State } from '../../bindings/questline/core/chat/models.js';
import { Robot as Core } from '../../bindings/questline/api/index.js';
import { game } from '../game.svelte.js';

/** The conversations with the robot. Go owns them; this holds the latest copy of the open one. */
class Robot {
  chats = $state.raw<Chat[]>([]);
  id = $state(0);
  messages = $state.raw<Message[]>([]);
  /** The conversation it is working on, or 0. */
  busy = $state(0);
  providers = $state.raw<Status[]>([]);
  choice = $state.raw<Choice | null>(null);
  /** Whether the user is with it right now. */
  visited = $state(false);
  /** Whether it finished something that nobody has seen. */
  waiting = $state(false);
  /** What is being written. It stays when the user looks at something else in between. */
  draft = $state('');
  images = $state.raw<string[]>([]);
  #loaded = false;

  start(): () => void {
    return Events.On('chat', ({ data }) => {
      if (data.endedAt !== null) {
        if (this.busy === data.chatId) this.busy = 0;
        if (!this.visited) {
          this.waiting = true;
          if (game.page !== 'home') game.fresh.add('home');
        }
      }
      if (data.chatId !== this.id) return;
      const known = this.messages.some((m) => m.id === data.id);
      this.messages = known ? this.messages.map((m) => (m.id === data.id ? data : m)) : [...this.messages, data];
    });
  }

  /** Reads the open conversation again, after the server was gone for a while. */
  async refresh(): Promise<void> {
    if (!this.#loaded) return;
    this.#loaded = false;
    await this.load();
  }

  async load(): Promise<void> {
    if (this.#loaded) return;
    this.#loaded = true;
    const [state, choice, providers] = await Promise.all([Core.Latest(), Core.Choice(), Core.Providers()]).catch((e: unknown) => {
      this.#loaded = false;
      throw e;
    });
    this.#show(state);
    this.choice = choice;
    this.providers = providers ?? [];
  }

  #show(state: State): void {
    this.chats = state.chats ?? [];
    this.id = state.id;
    this.messages = state.messages ?? [];
    this.busy = state.busy;
  }

  async open(id: number): Promise<void> {
    if (id === 0) [this.id, this.messages] = [0, []];
    else this.#show(await Core.Open(id));
  }

  async remove(id: number): Promise<void> {
    const state = await Core.Delete(id);
    if (id === this.id) this.#show(state);
    else this.chats = state.chats ?? [];
  }

  async say(): Promise<void> {
    const [text, images] = [this.draft, this.images];
    this.#show(await Core.Say(this.id, text, images));
    [this.draft, this.images] = ['', []];
  }

  async stop(): Promise<void> {
    await Core.Stop();
  }

  async attach(data: string): Promise<void> {
    this.images = [...this.images, await Core.Attach(data)];
  }

  async choose(choice: Choice): Promise<void> {
    await Core.Choose(choice);
    this.choice = choice;
  }

  async saveKey(key: string): Promise<void> {
    if (this.choice) this.providers = (await Core.SaveKey(this.choice.provider, key)) ?? [];
  }
}

export const robot = new Robot();
