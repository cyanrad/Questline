import { CancellablePromise } from '@wailsio/runtime';
import { Pass } from '../bindings/questline/client/connection.js';
import { phone } from './lib/phone.js';

export { CancellablePromise, Create } from '@wailsio/runtime';

/**
 * Takes the place of the Wails runtime in everything that was generated from the server's API (see
 * vite.config.ts). Those calls don't end in this app: it passes them on to the server.
 */
export const Call = {
  ByName(method: string, ...args: unknown[]): CancellablePromise<unknown> {
    return CancellablePromise.resolve(call(method, args));
  },
};

interface Answer {
  result?: unknown;
  error?: string;
}

const STRANGE = 'the server said something strange';

async function call(method: string, args: unknown[]): Promise<unknown> {
  const body = JSON.stringify({ method, args });
  const answer = await (phone ? pass(body) : post(body));
  if (answer.error) throw new Error(answer.error);
  return answer.result;
}

async function post(body: string): Promise<Answer> {
  const response = await fetch('/api/call', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const answer = (await response.json().catch(() => ({ error: STRANGE }))) as Answer;
  return response.ok || answer.error ? answer : { error: STRANGE };
}

/** On Android the body of a request never gets out of the page. An emoji doesn't survive the way either, unless it is escaped. */
async function pass(body: string): Promise<Answer> {
  const plain = body.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  try {
    return JSON.parse(await Pass(plain)) as Answer;
  } catch {
    return { error: STRANGE };
  }
}
