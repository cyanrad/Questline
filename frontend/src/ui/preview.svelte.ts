/**
 * Keeps an amount calculated by Go current while its inputs are being edited.
 * The question is asked again whenever anything it reads changes. Null means there is nothing to ask yet.
 */
export function preview(initial: number, ask: () => PromiseLike<number> | null) {
  let amount = $state(initial);
  $effect(() => {
    const answer = ask();
    if (!answer) {
      amount = 0;
      return;
    }
    let stale = false;
    const show = (n: number) => {
      if (!stale) amount = n;
    };
    answer.then(show, () => show(0));
    return () => {
      stale = true;
    };
  });
  return {
    get value() {
      return amount;
    },
  };
}
