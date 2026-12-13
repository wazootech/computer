/**
 * createKeyedQueue runs tasks one at a time per key, in arrival order, while different keys stay concurrent.
 * A rejected task never blocks the next one, and a key with nothing pending is dropped.
 */
export function createKeyedQueue() {
  const tails = new Map<string, Promise<unknown>>();

  return {
    run<T>(key: string, task: () => Promise<T>): Promise<T> {
      const previous = tails.get(key) ?? Promise.resolve();
      const result = previous.then(task, task);
      const tail = result.catch(() => undefined);
      tails.set(key, tail);
      void tail.then(() => {
        if (tails.get(key) === tail) tails.delete(key);
      });
      return result;
    },
    /** Number of keys with work pending or running. */
    get size(): number {
      return tails.size;
    },
  };
}
