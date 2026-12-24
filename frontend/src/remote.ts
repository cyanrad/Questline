import { CancellablePromise } from '@wailsio/runtime';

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

async function call(method: string, args: unknown[]): Promise<unknown> {
  const response = await fetch('/api/call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, args }),
  });
  const body = (await response.json().catch(() => ({ error: 'the server said something strange' }))) as { result?: unknown; error?: string };
  if (!response.ok || body.error) throw new Error(body.error ?? 'the server said something strange');
  return body.result;
}
