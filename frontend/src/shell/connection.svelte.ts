import { Events } from '@wailsio/runtime';
import { Connection as App } from '../../bindings/questline/client/index.js';
import { Status, type State } from '../../bindings/questline/client/models.js';
import { forgetPictures } from '../home/art.js';
import { phone } from '../lib/phone.js';

export { Status };

/** Where the server can be found and whether it answers. This is the only part that isn't on the server. */
class Connection {
  state = $state.raw<State>({ server: '', servers: [], status: Status.Connecting, message: '', loggedIn: false, version: '', update: '' });
  /** Goes up every time the server is reached, because whatever was announced in between was missed. */
  round = $state(0);
  /** Whether the settings are open. */
  settings = $state(false);
  /** Whether the app is about to restart as the newer version. */
  updating = $state(false);

  start(): () => void {
    const off = Events.On('connection', ({ data }) => this.#take(data));
    // It may have been made before anybody listened.
    void App.State().then((state) => this.#take(state));
    return off;
  }

  #take(state: State): void {
    const before = this.state;
    this.state = state;
    if (before.server && before.server !== state.server) void forgetPictures();
    if (state.status === Status.Online && before.status !== Status.Online) this.round++;
  }

  add = (address: string): Promise<void> => App.Add(address);
  remove = (address: string): Promise<void> => App.Remove(address);
  raise = (address: string): Promise<void> => App.Raise(address);
  login = (): Promise<void> => App.Login();
  logout = (): Promise<void> => App.Logout();
  retry = (): Promise<void> => App.Retry();
  /** Opens the page of a login that the server waits for. */
  browse = (page: string): Promise<void> => App.Browse(page);
  /** Becomes the newer version that is ready. A phone asks its user first. */
  update = async (): Promise<void> => {
    if (this.updating) return;
    this.updating = true;
    try {
      await (phone ? phone.install() : App.Update());
    } finally {
      this.updating = false;
    }
  };
}

export const connection = new Connection();
