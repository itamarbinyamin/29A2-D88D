import test from 'node:test';
import assert from 'node:assert/strict';
import { grab } from '../js/grab.js';

const bytes = n => new Uint8Array(n);
const full = (...sizes) => ({ ok: true, body: new ReadableStream({ start(c) { sizes.forEach(n => c.enqueue(bytes(n))); c.close(); } }) });
const stuck = n => ({ ok: true, body: new ReadableStream({ start(c) { c.enqueue(bytes(n)); } }) });      // some bytes, then silence
const run = async (answers, size = 10) => {
  let seen = 0, asked = []; const o = { size, stall: 40, wait: 5, onBytes: n => seen += n, get: async (u, q) => { asked.push([u, q.cache]); const a = answers[asked.length - 1]; if (a instanceof Error) throw a; return a; } };
  const out = await grab('x.webp', o).then(p => p.reduce((a, c) => a + c.length, 0), e => e); return { out, seen, asked };
};

test('a good file is taken at once', async () => { const r = await run([full(4, 6)]); assert.deepEqual([r.out, r.seen, r.asked.length], [10, 10, 1]); });
test('a download that goes silent is started again', async () => { const r = await run([stuck(3), full(10)]); assert.deepEqual([r.out, r.seen, r.asked.length], [10, 10, 2]); assert.equal(r.asked[1][1], 'reload'); });
test('a request that never answers is started again', async () => { const r = await run([new Promise(() => {}), full(10)]); assert.equal(r.out, 10); });
test('an outdated copy is replaced when the new one arrives', async () => { const r = await run([full(7), full(7), full(10)]); assert.deepEqual([r.out, r.seen, r.asked.length], [10, 10, 3]); assert.match(r.asked[2][0], /\?again=/); });
test('if only another size exists, it is used', async () => { const r = await run([full(7), full(7), full(7), new Error('gone')]); assert.equal(r.out, 7); });
test('with nothing at all, it says so', async () => { const r = await run([new Error('a'), new Error('b'), new Error('c'), { ok: false, status: 503 }]); assert.match(String(r.out), /503/); });
