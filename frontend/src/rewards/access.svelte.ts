import { Rewards } from '../../bindings/questline/api/index.js';
import type { Allowance } from '../../bindings/questline/restrictors/models.js';
import { messageOf } from '../game.svelte.js';

export function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') +
    two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60);
}

class Access {
  /** What is left of everything that only opens for time. */
  allowances = $state.raw<Allowance[]>([]);
  emergency = $state(0);
  error = $state('');
  #request = 0;

  async refresh(): Promise<void> {
    const request = ++this.#request;
    try {
      const policy = await Rewards.Meter([]);
      if (request !== this.#request) return;
      this.allowances = policy.allowances ?? [];
      this.emergency = Math.max(0, policy.emergencyUntil - policy.now);
      this.error = '';
    } catch (error) {
      if (request === this.#request) this.error = messageOf(error);
    }
  }
}

export const access = new Access();
