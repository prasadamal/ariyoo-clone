/**
 * Works on a few at a time and hands the results on in their order. Making ten photos smaller one by one leaves most of the
 * phone idle. One that fails is thrown when its turn comes: everything before it was handed on, nothing after it is started.
 */
export async function inOrder<T, R>(items: readonly T[], work: (item: T, i: number) => Promise<R>, done: (result: R, i: number) => Promise<void> | void, atOnce = 2): Promise<void> {
  const running: Promise<R>[] = [];
  const start = () => {
    const i = running.length;
    if (i >= items.length) return;
    const one = work(items[i], i);
    // Its failure is heard when its turn comes, not before.
    one.catch(() => undefined);
    running.push(one);
  };
  for (let n = 0; n < Math.max(1, atOnce); n++) start();
  for (let i = 0; i < items.length; i++) {
    const result = await running[i];
    start();
    await done(result, i);
  }
}
