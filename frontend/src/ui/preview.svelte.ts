/**
 * Keeps an answer from Go current while its inputs are being edited.
 * The question is asked again whenever anything it reads changes.
 */
export function preview<T>(initial: T, ask: () => PromiseLike<T>) {
  let answer = $state.raw(initial);
  $effect(() => {
    let stale = false;
    ask().then(
      (fresh) => {
        if (!stale) answer = fresh;
      },
      // An unfinished form can be unanswerable. The last answer stays until it makes sense again.
      () => {},
    );
    return () => {
      stale = true;
    };
  });
  return {
    get value() {
      return answer;
    },
  };
}
