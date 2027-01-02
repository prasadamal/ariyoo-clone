/**
 * Waits for something nice to have, but not for ever: what it gave, or null when it failed or took longer than `ms`. It isn't
 * stopped then; it goes on by itself, and a failure after that is nobody's problem.
 */
export async function atMost<T>(ms: number, work: Promise<T>): Promise<T | null> {
  let clock: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>(resolve => {
    clock = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([work.catch(() => null), late]);
  } finally {
    clearTimeout(clock);
  }
}
