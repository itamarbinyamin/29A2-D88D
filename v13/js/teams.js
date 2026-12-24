// Who plays: two sides, of one player each or of two. Seats go round the table: [a, b] or [a1, b1, a2, b2].

export const isCpu = id => /^cpu[1-4]$/.test(id);
export const seatAt = g => g.turn + 2 * (g.who?.[g.turn] || 0);        // the seat whose shot it is
export const side = (seats, t) => seats.filter((_, i) => i % 2 === t);

// The first four in a room as two pairs; null is a place for a computer. how: one of the ways to pair them.
export const ways = n => n === 2 ? 2 : 3;
export function pairs(ids, how = 0) {
  const p = [0, 1, 2, 3].map(i => ids[i] ?? null), mate = 1 + how % ways(ids.length);
  return [[p[0], p[mate]], p.filter((_, i) => i && i !== mate)].map(s => s.sort((a, b) => (a === null) - (b === null)));
}

// Seats for the next match, and the new queue. queue: everyone here, longest waiting first. last: {seats, winner} of the
// match before. The winners stay, whoever waited comes in, and computers fill what is missing.
export function lineup(queue, { duo = false, how = 0, last = null } = {}) {
  const here = l => l.filter(id => queue.includes(id)), won = last ? here(side(last.seats, last.winner)) : [], lost = last ? here(side(last.seats, 1 - last.winner)) : [];
  const size = duo ? 2 : 1, wait = [...queue.filter(id => !won.includes(id) && !lost.includes(id)), ...lost];
  let a, b;
  if (last && last.seats.length === size * 2) { a = won; b = wait.splice(0, size); while (a.length < size && wait.length) a.push(wait.shift()); }
  else if (duo) [a, b] = pairs(queue, how).map(s => s.filter(Boolean));
  else { const l = [...won, ...wait]; a = l.slice(0, 1); b = l.slice(1, 2); }
  const seated = [...a, ...b]; let k = 0; for (const s of [a, b]) while (s.length < size) s.push('cpu' + ++k);
  return { seats: duo ? [a[0], b[0], a[1], b[1]] : [a[0], b[0]], queue: [...seated, ...[...won, ...wait].filter(id => !seated.includes(id))] };
}
