// Downloads one file, and does not take a stuck or an outdated copy for an answer.
// size: the length it should have, if known. onBytes(n) counts what arrived; n is negative when a try is thrown away.
export async function grab(url, { size = 0, onBytes = () => {}, stall = 12000, wait = 1500, tries = 4, get = (u, o) => fetch(u, o) } = {}) {
  let kept = null, error = null;
  for (let k = 0; k < tries; k++) {
    if (k > 1) await new Promise(r => setTimeout(r, wait * (k - 1)));
    const stop = new AbortController(); let got = 0, timer, hung;
    const quiet = new Promise((_, no) => { hung = () => { clearTimeout(timer); timer = setTimeout(() => { no(new Error('stalled: ' + url)); stop.abort(); }, stall); }; });
    quiet.catch(() => {});
    try {
      hung(); const res = await Promise.race([get(k > 1 ? `${url}?again=${Date.now()}` : url, { cache: k ? 'reload' : 'default', signal: stop.signal }), quiet]);
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      const parts = [], rd = res.body.getReader();
      for (;;) { hung(); const { done, value } = await Promise.race([rd.read(), quiet]); if (done) break; parts.push(value); got += value.length; onBytes(value.length); }
      clearTimeout(timer);
      if (!size || got === size) return parts;
      kept = parts;                                       // an older version: ask again, and use it only if nothing better comes
    } catch (e) { clearTimeout(timer); error = e; }
    onBytes(-got);
  }
  if (kept) return kept;
  throw error;
}
