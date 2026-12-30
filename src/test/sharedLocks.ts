/** `navigator.locks` as the tabs of one browser share it. */
export function sharedLocks() {
  const held = new Map<string, Promise<unknown>>();
  const run = async (name: string, task: (lock: object | null) => Promise<unknown>) => {
    const previous = held.get(name);
    const current = (async () => {
      await previous?.catch(() => undefined);
      return task({ name });
    })();
    held.set(name, current);
    try {
      return await current;
    } finally {
      if (held.get(name) === current) held.delete(name);
    }
  };
  return {
    async request(
      name: string,
      options: { ifAvailable?: boolean },
      task: (lock: object | null) => Promise<unknown>
    ) {
      return options.ifAvailable && held.has(name) ? task(null) : run(name, task);
    },
  };
}
