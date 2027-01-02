import { Rewards } from '../../bindings/questline/api/index.js';
import * as Local from '../../bindings/questline/client/localrules.js';
import type { Allowance, Policy } from '../../bindings/questline/restrictors/models.js';
import { messageOf } from '../game.svelte.js';
import { phone } from '../lib/phone.js';
import { Status, connection } from '../shell/connection.svelte.js';

export function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') +
    two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60);
}

/** How long the server may take until this device is asked instead. */
const PATIENCE = 3000;

/** Asks the server, or this device while the server is out of reach. It measures either way. */
async function reach<T>(server: () => Promise<T>, device: () => Promise<T>): Promise<{ value: T; local: boolean }> {
  let problem: unknown;
  if (connection.state.status === Status.Online) {
    try {
      const late = new Promise<never>((_, fail) => setTimeout(() => fail(new Error('the server takes too long')), PATIENCE));
      return { value: await Promise.race([server(), late]), local: false };
    } catch (error) {
      problem = error;
    }
  }
  try {
    return { value: await device(), local: true };
  } catch (error) {
    throw problem ?? error;
  }
}

/** The app around the page answers these on a phone. */
const ask = async (path: string): Promise<Policy> => (await fetch(`/restrictors/${path}`)).json() as Promise<Policy>;

class Access {
  /** What is left of everything that only opens for time. */
  allowances = $state.raw<Allowance[]>([]);
  emergency = $state(0);
  /** Whether this is what the device knows, because the server is out of reach. */
  local = $state(false);
  error = $state('');
  #request = 0;

  async refresh(): Promise<void> {
    const request = ++this.#request;
    try {
      const { value: policy, local } = await reach(() => Rewards.Meter([]), () => (phone ? ask('policy') : Local.Policy()));
      if (request !== this.#request) return;
      this.allowances = policy.allowances ?? [];
      this.emergency = Math.max(0, policy.emergencyUntil - policy.now);
      this.local = local;
      this.error = '';
    } catch (error) {
      if (request === this.#request) this.error = messageOf(error);
    }
  }

  /** Opens everything for ten minutes: on every device, or only on this one without a server. */
  async rescue(): Promise<void> {
    await reach<unknown>(() => Rewards.Emergency(), () => (phone ? ask('emergency') : Local.Emergency()));
  }
}

export const access = new Access();
