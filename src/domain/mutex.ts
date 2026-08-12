/**
 * Concurrency helpers for serializing critical sections.
 *
 * Quote create/accept use a per-symbol mutex so concurrent requests cannot
 * breach that symbol's inventory limit.
 */

/** FIFO promise-chain mutex: each {@link AsyncMutex.run} waits for the previous. */
export class AsyncMutex {
  private tail: Promise<void> = Promise.resolve();

  /** Run `fn` exclusively after any previously queued work on this mutex. */
  run<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.tail.then(fn);
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

/** One {@link AsyncMutex} per string key (e.g. trading symbol). */
export class KeyedAsyncMutex {
  private readonly mutexes = new Map<string, AsyncMutex>();

  /** Run `fn` exclusively for `key`; different keys do not block each other. */
  run<T>(key: string, fn: () => T | Promise<T>): Promise<T> {
    let mutex = this.mutexes.get(key);
    if (!mutex) {
      mutex = new AsyncMutex();
      this.mutexes.set(key, mutex);
    }
    return mutex.run(fn);
  }
}
