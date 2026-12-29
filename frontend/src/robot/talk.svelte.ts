import { Events } from '@wailsio/runtime';
import type { Choice, Status } from '../../bindings/questline/core/agent/models.js';
import type { Chat, Message, State } from '../../bindings/questline/core/chat/models.js';
import { Robot as Core } from '../../bindings/questline/api/index.js';
import { game, type Page } from '../game.svelte.js';

/** What a conversation needs from the server, whoever it is with. */
export interface Line {
  Latest(): Promise<State>;
  Open(id: number): Promise<State>;
  Delete(id: number): Promise<State>;
  Say(id: number, text: string, images: string[]): Promise<State>;
  Stop(): Promise<void>;
  Choice(): Promise<Choice>;
  Choose(choice: Choice): Promise<void>;
}

/** Who can answer is the same for everybody. */
const known = $state<{ providers: Status[] }>({ providers: [] });

/** Conversations about one subject. Go owns them; this holds the latest copy of the open one. */
export class Talk {
  chats = $state.raw<Chat[]>([]);
  id = $state(0);
  messages = $state.raw<Message[]>([]);
  /** The conversation that is being answered, or 0. */
  busy = $state(0);
  /** A message is on its way, and nobody has begun to answer it. */
  sending = $state(false);
  choice = $state.raw<Choice | null>(null);
  /** What is being written. It stays when the user looks at something else in between. */
  draft = $state('');
  images = $state.raw<string[]>([]);
  #loaded = false;
  /** The last answer that came to its end. */
  #ended = 0;
  #line: Line;
  #event: 'chat' | 'planning';
  #page: Page;

  constructor(line: Line, event: 'chat' | 'planning', page: Page) {
    this.#line = line;
    this.#event = event;
    this.#page = page;
  }

  get providers(): Status[] {
    return known.providers;
  }

  start(): () => void {
    return Events.On(this.#event, ({ data }: { data: Message }) => {
      if (data.endedAt !== null) {
        this.#ended = data.id;
        if (this.busy === data.chatId) this.busy = 0;
        if (game.page !== this.#page) game.fresh.add(this.#page);
      }
      if (data.chatId !== this.id) return;
      const here = this.messages.some((m) => m.id === data.id);
      this.messages = here ? this.messages.map((m) => (m.id === data.id ? data : m)) : [...this.messages, data];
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
    const [state, choice, providers] = await Promise.all([this.#line.Latest(), this.#line.Choice(), Core.Providers()]).catch((e: unknown) => {
      this.#loaded = false;
      throw e;
    });
    await this.show(state);
    this.choice = choice;
    known.providers = providers ?? [];
  }

  protected async show(state: State): Promise<void> {
    this.chats = state.chats ?? [];
    this.id = state.id;
    this.messages = state.messages ?? [];
    this.busy = state.busy;
  }

  async open(id: number): Promise<void> {
    if (id === 0) [this.id, this.messages] = [0, []];
    else await this.show(await this.#line.Open(id));
  }

  async remove(id: number): Promise<void> {
    const state = await this.#line.Delete(id);
    if (id === this.id) await this.show(state);
    else this.chats = state.chats ?? [];
  }

  /** Sends what is being written, or something else that leaves it alone. */
  async say(text?: string): Promise<void> {
    if (this.sending || this.busy) return;
    this.sending = true;
    try {
      const state = await (text === undefined ? this.#sayDraft() : this.#line.Say(this.id, text, []));
      await this.show(state);
      // It may have given up before the server even got to say that it began.
      if (state.messages?.at(-1)?.id === this.#ended) await this.open(state.id);
    } finally {
      this.sending = false;
    }
  }

  /** The field is free for the next thought at once. What couldn't be sent comes back. */
  async #sayDraft(): Promise<State> {
    const [draft, images] = [this.draft, this.images];
    [this.draft, this.images] = ['', []];
    try {
      return await this.#line.Say(this.id, draft, images);
    } catch (e) {
      this.draft = [draft, this.draft].filter(Boolean).join('\n');
      this.images = [...images, ...this.images];
      throw e;
    }
  }

  async stop(): Promise<void> {
    await this.#line.Stop();
  }

  async attach(data: string): Promise<void> {
    this.images = [...this.images, await Core.Attach(data)];
  }

  async choose(choice: Choice): Promise<void> {
    await this.#line.Choose(choice);
    this.choice = choice;
  }

  async saveKey(key: string): Promise<void> {
    if (this.choice) known.providers = (await Core.SaveKey(this.choice.provider, key)) ?? [];
  }
}
