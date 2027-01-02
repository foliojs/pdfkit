import { vi } from 'vitest';
import Readable from '../../lib/stream/browser';

const collect = (stream) =>
  new Promise((resolve) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(chunks));
  });

const iterate = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
};

// A pipe destination that records the chunks written to it. It is full when
// `isFull` returns true for the number written so far, and keeps the `drain`
// listener the stream then waits on.
const destination = (isFull = () => false) => {
  const target = {
    written: [],
    write: (chunk) => {
      target.written.push(chunk);
      return !isFull(target.written.length);
    },
    once: (event, listener) => {
      if (event === 'drain') target.drain = listener;
    },
    end: vi.fn(),
  };
  return target;
};

// Pipes into a destination that is full after every 16 chunks and drains on
// the next microtask, so the stream keeps pausing and resuming.
const pipeWithBackpressure = (stream) =>
  new Promise((resolve) => {
    const target = destination((count) => count % 16 === 0);
    target.once = (event, listener) => queueMicrotask(listener);
    stream.pipe(target);
    stream.on('end', () => resolve(target.written));
  });

describe('browser stream', function () {
  // A document is buffered whole before it is read. Reading a buffer this
  // large with `shift()` was quadratic and ran far past the test timeout.
  test.each([
    ['a data listener', collect],
    ['a pipe with backpressure', pipeWithBackpressure],
    ['async iteration', iterate],
  ])('%s reads a large buffer in order', async function (_, consume) {
    const stream = new Readable();
    const chunks = [...Array(200_000).keys()];
    for (const chunk of chunks) stream.push(chunk);
    stream.push(null);

    expect(await consume(stream)).toEqual(chunks);
  });

  test('emits chunks pushed after a listener is attached', async function () {
    const stream = new Readable();
    const collected = collect(stream);

    stream.push('a');
    stream.push(null);

    expect(await collected).toEqual(['a']);
  });

  test('off removes a listener', function () {
    const stream = new Readable();
    const listener = vi.fn();

    stream.on('pageAdded', listener);
    stream.off('pageAdded', listener);
    stream.emit('pageAdded');

    expect(listener).not.toHaveBeenCalled();
  });

  test('once fires a single time', function () {
    const stream = new Readable();
    const listener = vi.fn();

    stream.once('pageAdded', listener);
    stream.emit('pageAdded');
    stream.emit('pageAdded');

    expect(listener).toHaveBeenCalledTimes(1);
  });

  test.each(['on', 'once'])(
    '%s calls listeners with the stream as this',
    function (method) {
      const stream = new Readable();
      const calls = [];
      stream[method]('pageAdded', function (...args) {
        calls.push({ receiver: this, args });
      });

      stream.emit('pageAdded', 'first', 1);
      stream.emit('pageAdded', 'second', 2);

      expect(calls).toEqual(
        method === 'once'
          ? [{ receiver: stream, args: ['first', 1] }]
          : [
              { receiver: stream, args: ['first', 1] },
              { receiver: stream, args: ['second', 2] },
            ],
      );
    },
  );

  test('pipe writes every chunk and ends the destination', async function () {
    const stream = new Readable();
    const target = destination();

    stream.pipe(target);
    stream.push('a');
    stream.push('b');
    stream.push(null);

    await new Promise((resolve) => stream.on('end', resolve));

    expect(target.written).toEqual(['a', 'b']);
    expect(target.end).toHaveBeenCalled();
  });

  test('pipe waits for drain when the destination is full', async function () {
    const stream = new Readable();
    const target = destination((count) => count === 2);

    stream.pipe(target);
    stream.push('a');
    stream.push('b');
    stream.push('c');
    stream.push(null);

    await Promise.resolve();
    expect(target.written).toEqual(['a', 'b']);
    expect(target.end).not.toHaveBeenCalled();

    target.drain();
    await new Promise((resolve) => stream.on('end', resolve));

    expect(target.written).toEqual(['a', 'b', 'c']);
    expect(target.end).toHaveBeenCalled();
  });

  test('async iteration yields chunks pushed while iterating', async function () {
    const stream = new Readable();
    stream.push('a');

    const chunks = [];
    for await (const chunk of stream) {
      chunks.push(chunk);
      if (chunk === 'a') {
        stream.push('b');
        stream.push(null);
        // Let the stream emit 'b' and end while the iterator is suspended.
        await Promise.resolve();
      }
    }

    expect(chunks).toEqual(['a', 'b']);
  });
});
