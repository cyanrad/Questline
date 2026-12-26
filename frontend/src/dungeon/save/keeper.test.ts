import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gainXP } from '../rules/hero.ts';
import { Keeper, type Disk, type Remote, type Version } from './keeper.ts';

let names = 0;
const name = (): string => `n${++names}`;

/** Does what core/dungeon does. */
class Server implements Remote {
  all: Version[] = [];
  /** Offline, or online but the answer to a save gets lost. */
  trouble: 'offline' | 'deaf' | null = null;
  #answer(about: string[]): { latest: Version | null; known: string[] } {
    return { latest: this.all.at(-1) ?? null, known: about.filter((id) => this.all.some((v) => v.id === id)) };
  }
  state = async (about: string[]): Promise<{ latest: Version | null; known: string[] }> => {
    if (this.trouble === 'offline') throw new Error('offline');
    return this.#answer(about);
  };
  save = async (v: Version): Promise<{ latest: Version | null; known: string[] }> => {
    const latest = this.all.at(-1);
    if (!latest || latest.id === v.base) this.all.push(v);
    if (this.trouble === 'deaf') throw new Error('the answer got lost');
    return this.#answer([v.id, v.base]);
  };
}

class Device implements Disk {
  text = '';
  keeper!: Keeper;
  read = async (): Promise<string> => this.text;
  write = async (text: string): Promise<void> => void (this.text = text);
  /** Starts the app, again. */
  async start(): Promise<this> {
    this.keeper = await Keeper.open(this, name);
    return this;
  }
  async play(xp: number): Promise<void> {
    const { hero } = this.keeper;
    gainXP(hero, xp, 'run', name());
    await this.keeper.save(hero);
  }
  sync = (server: Server): Promise<void> => this.keeper.sync(server, 'device', () => true);
  get xp(): number {
    return this.keeper.hero.xp;
  }
}
const device = (): Promise<Device> => new Device().start();

test('progress survives a restart without any server', async () => {
  const a = await device();
  await a.play(30);
  await assert.rejects(a.sync(Object.assign(new Server(), { trouble: 'offline' as const })));
  await a.start();
  assert.equal(a.xp, 30);
  assert.equal(a.keeper.apart, null);
});

test('two devices take turns, and each goes on where the other one stopped', async () => {
  const server = new Server();
  const [a, b] = [await device(), await device()];
  await a.play(30);
  await a.sync(server);
  await b.sync(server);
  assert.equal(b.xp, 30);
  await b.play(20);
  await b.sync(server);
  await a.sync(server);
  assert.equal(a.xp, 50);
  assert.equal(server.all.length, 2, 'nothing is sent that is there already');
  await a.start();
  await a.sync(server);
  assert.deepEqual([a.xp, a.keeper.apart, server.all.length], [50, null, 2]);
});

test('two devices that were played apart keep both saves, until somebody solves it', async () => {
  const server = new Server();
  const [a, b] = [await device(), await device()];
  await a.play(10);
  await a.sync(server);
  await b.sync(server);
  await a.play(30);
  await b.play(50);
  await a.sync(server);
  await b.sync(server);
  assert.equal(b.keeper.apart?.id, server.all.at(-1)!.id);
  assert.deepEqual([a.xp, b.xp, server.all.length], [40, 60, 2]);
  // It is still so after a restart, also without a server.
  await b.start();
  assert.ok(b.keeper.apart);
  await b.sync(server);
  assert.ok(b.keeper.apart);
  // Whoever takes the other one away from the server has solved it.
  server.all.pop();
  await b.sync(server);
  assert.equal(b.keeper.apart, null);
  assert.equal(JSON.parse(server.all.at(-1)!.data).xp, 60);
});

test('two that both began without the server are apart too', async () => {
  const server = new Server();
  const [a, b] = [await device(), await device()];
  await a.play(10);
  await b.play(20);
  await a.sync(server);
  await b.sync(server);
  assert.ok(b.keeper.apart);
});

test('an answer that got lost is no conflict', async () => {
  const server = new Server();
  const [a, b] = [await device(), await device()];
  await a.play(10);
  server.trouble = 'deaf';
  await assert.rejects(a.sync(server));
  await a.start();
  await a.play(5);
  server.trouble = null;
  await a.sync(server);
  assert.deepEqual([a.keeper.apart, server.all.length], [null, 2]);
  // The same, but somebody else has gone on from it by the time that is found out.
  await a.play(5);
  server.trouble = 'deaf';
  await assert.rejects(a.sync(server));
  server.trouble = null;
  await b.sync(server);
  await b.play(7);
  await b.sync(server);
  await a.sync(server);
  assert.deepEqual([a.keeper.apart, a.xp], [null, 27]);
});

test('what happens while it is being sent goes along the next time', async () => {
  const server = new Server();
  const a = await device();
  await a.play(10);
  const { save } = server;
  server.save = async (v) => {
    await a.play(5);
    return save(v);
  };
  await a.sync(server);
  assert.ok(a.keeper.ahead);
  server.save = save;
  await a.sync(server);
  assert.equal(a.keeper.ahead, false);
  assert.equal(JSON.parse(server.all.at(-1)!.data).xp, 15);
});

test('a server that lost everything gets it back, and another game on it is a conflict', async () => {
  const [one, two] = [new Server(), new Server()];
  const [a, b] = [await device(), await device()];
  await a.play(10);
  await a.sync(one);
  await a.sync(new Server());
  one.all = [];
  await a.sync(one);
  assert.equal(one.all.length, 1);
  await b.play(3);
  await b.sync(two);
  await a.sync(two);
  assert.ok(a.keeper.apart);
  assert.equal(a.xp, 10);
});

test('nothing is taken over while somebody plays', async () => {
  const server = new Server();
  const [a, b] = [await device(), await device()];
  await a.play(10);
  await a.sync(server);
  await b.keeper.sync(server, 'device', () => false);
  assert.equal(b.xp, 0);
  await b.sync(server);
  assert.equal(b.xp, 10);
});

test('a save by a newer app is left alone', async () => {
  const a = await device();
  await a.play(10);
  const future = JSON.parse(a.text);
  future.hero.format++;
  a.text = JSON.stringify(future);
  const before = a.text;
  await assert.rejects(a.start(), /newer/);
  assert.equal(a.text, before);
});
