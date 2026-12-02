import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveInOrder } from '../src/progressive-import.ts';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

test('releases the first song while later songs are unresolved, preserving order', async () => {
  const gates = [deferred<string>(), deferred<string>(), deferred<string>()];
  const started: number[] = [];
  const stream = resolveInOrder([0, 1, 2], async (index) => {
    started.push(index);
    return gates[index].promise;
  }, { concurrency: 2 });
  const first = stream.next();
  await Promise.resolve();
  assert.deepEqual(started, [0, 1]);
  gates[0].resolve('first');
  assert.deepEqual((await first).value, { index: 0, status: 'matched', value: 'first' });
  const second = stream.next();
  await Promise.resolve();
  assert.deepEqual(started, [0, 1, 2]);
  gates[2].resolve('third');
  gates[1].resolve('second');
  assert.equal((await second).value?.index, 1);
  assert.equal((await stream.next()).value?.index, 2);
  assert.equal((await stream.next()).done, true);
});

test('caps in-flight calls and emits every result exactly once', async () => {
  let active = 0;
  let peak = 0;
  const results = [];
  for await (const result of resolveInOrder(Array.from({ length: 30 }, (_, i) => i), async (i) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise<void>((done) => setImmediate(done));
    active--;
    return i;
  }, { concurrency: 3 })) results.push(result);
  assert.equal(peak, 3);
  assert.deepEqual(results.map((r) => r.index), Array.from({ length: 30 }, (_, i) => i));
});

test('an unavailable match and a provider failure do not discard following tracks', async () => {
  const results = [];
  for await (const result of resolveInOrder([0, 1, 2], async (i) => {
    if (i === 0) return null;
    if (i === 1) throw new Error('Provider unavailable');
    return 'ready';
  })) results.push(result);
  assert.deepEqual(results.map((r) => r.status), ['unavailable', 'failed', 'matched']);
});

test('closing the consumer aborts outstanding resolver work', async () => {
  let captured: AbortSignal | undefined;
  const stream = resolveInOrder([0, 1], async (i, signal) => {
    captured = signal;
    if (i === 0) return 'ready';
    return new Promise<string>((resolve) => {
      signal.addEventListener('abort', () => resolve('cancelled'), { once: true });
    });
  });
  await stream.next();
  await stream.return(undefined);
  assert.equal(captured?.aborted, true);
});

test('external cancellation prevents delivery and further scheduling', async () => {
  const controller = new AbortController();
  const gate = deferred<string>();
  const stream = resolveInOrder([0, 1], async () => gate.promise,
    { concurrency: 1, signal: controller.signal });
  const result = stream.next();
  controller.abort();
  gate.resolve('late');
  await assert.rejects(result, { name: 'AbortError' });
});

test('validates concurrency and accepts empty input', async () => {
  for (const concurrency of [0, -1, 1.5, 33, NaN]) {
    await assert.rejects(resolveInOrder([], async () => null, { concurrency }).next(), RangeError);
  }
  assert.equal((await resolveInOrder([], async () => null).next()).done, true);
});
