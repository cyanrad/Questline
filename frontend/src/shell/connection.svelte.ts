import { Events } from '@wailsio/runtime';
import { Connection as App } from '../../bindings/questline/client/index.js';
import { Status, type State } from '../../bindings/questline/client/models.js';
import { forgetPictures } from '../home/art.js';

export { Status };

/** Where the server can be found and whether it answers. This is the only part that isn't on the server. */
class Connection {
  state = $state.raw<State>({ server: '', servers: [], status: Status.Connecting, message: '', loggedIn: false });
  /** Goes up every time the server is reached, because whatever was announced in between was missed. */
  round = $state(0);
  /** Whether the settings are open. */
  settings = $state(false);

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
}

export const connection = new Connection();
