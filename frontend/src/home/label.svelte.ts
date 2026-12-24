export interface Label {
  text: string;
  /** Said more quietly beside it. */
  note?: string;
  x: number;
  y: number;
}

/** The one label in the gallery. It names whatever is under the pointer, on a shelf or on a stand. */
class Labels {
  current = $state.raw<Label | null>(null);

  /** Shows a label above an element for as long as it is pointed at or focused. */
  on =
    (read: () => { text: string; note?: string }) =>
    (node: HTMLElement): (() => void) => {
      let mine: Label | null = null;
      const show = () => {
        const box = node.getBoundingClientRect();
        this.current = mine = { ...read(), x: box.x + box.width / 2, y: box.y };
      };
      // Removing an element can blur it in the middle of an update, when nothing else may change. So it waits a moment.
      const hide = () => {
        const old = mine;
        mine = null;
        queueMicrotask(() => {
          if (old && this.current === old) this.current = null;
        });
      };
      // It follows what it says about something that changes under the pointer.
      $effect(() => {
        read();
        if (mine) show();
      });
      const events: [string, () => void][] = [
        ['pointerenter', show], ['focus', () => node.matches(':focus-visible') && show()], ['pointerleave', hide], ['blur', hide],
      ];
      for (const [name, handler] of events) node.addEventListener(name, handler);
      return () => {
        hide();
        for (const [name, handler] of events) node.removeEventListener(name, handler);
      };
    };
}

export const label = new Labels();
