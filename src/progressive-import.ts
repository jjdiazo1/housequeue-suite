export type Resolution<T> =
  | { index: number; status: 'matched'; value: T }
  | { index: number; status: 'unavailable' }
  | { index: number; status: 'failed'; error: unknown };

/** Bounded lookahead, ordered output, and early delivery without awaiting a batch.
 * Resolvers must honor the signal and enforce their own network timeout.
 * Returning null marks an unavailable match; throwing records a failed item.
 */
export async function* resolveInOrder<Input, Output>(
  items: readonly Input[],
  resolve: (item: Input, signal: AbortSignal) => Promise<Output | null>,
  options: { concurrency?: number; signal?: AbortSignal } = {},
): AsyncGenerator<Resolution<Output>> {
  const concurrency = options.concurrency ?? 4;
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32) {
    throw new RangeError('Concurrency must be an integer between 1 and 32.');
  }
  const controller = new AbortController();
  const signal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal;
  const pending = new Map<number, Promise<Resolution<Output>>>();
  const start = (index: number) => {
    pending.set(index, Promise.resolve().then(async (): Promise<Resolution<Output>> => {
      try {
        signal.throwIfAborted();
        const value = await resolve(items[index], signal);
        return value === null
          ? { index, status: 'unavailable' }
          : { index, status: 'matched', value };
      } catch (error) {
        return { index, status: 'failed', error };
      }
    }));
  };
  try {
    signal.throwIfAborted();
    for (let index = 0; index < Math.min(concurrency, items.length); index++) start(index);
    for (let index = 0; index < items.length; index++) {
      const result = await pending.get(index)!;
      signal.throwIfAborted();
      pending.delete(index);
      yield result;
      signal.throwIfAborted();
      const next = index + concurrency;
      if (next < items.length) start(next);
    }
  } finally {
    controller.abort();
  }
}
