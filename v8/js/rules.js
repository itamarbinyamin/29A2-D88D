// Eight-ball. Pure functions over a small JSON game state, so that both phones,
// the computer player and the tests all judge a shot the same way.

export const groupOf = id => id === 0 ? null : id === 8 ? 'eight' : id < 8 ? 'solid' : 'stripe';
export const other = g => g === 'solid' ? 'stripe' : 'solid';

// turn: the side that shoots, 0 or 1. size: players on a side. who: which of them is next, for each side.
export function newGame(breaker = 0, size = 1) {
  return { turn: breaker, groups: [null, null], broke: false, hand: 'kitchen', winner: null, n: 0, streak: 0, size, who: [0, 0] };
}

// The other side shoots. When this side is back at the table, the partner plays.
export function passTurn(g) {
  const who = [...(g.who || [0, 0])]; who[g.turn] = (who[g.turn] + 1) % (g.size || 1); return { ...g, who, turn: 1 - g.turn, streak: 0 };
}

export const remaining = (balls, g) => balls.filter(b => b.on && groupOf(b.id) === g).length;

export function legalTargets(game, balls, player = game.turn) {
  const g = game.groups[player];
  if (!g) return balls.filter(b => b.on && b.id && b.id !== 8).map(b => b.id);
  const mine = balls.filter(b => b.on && groupOf(b.id) === g).map(b => b.id);
  return mine.length ? mine : balls[8].on ? [8] : [];
}

// before: ids on the table before the shot. Returns {game, foul, potted, respot8, msg}.
export function judge(game, before, events, balls) {
  const me = game.turn, opp = 1 - me, g = { ...game, groups: [...game.groups], n: game.n + 1 };
  const potted = events.filter(e => e.k === 'pot').map(e => e.a), scratch = potted.includes(0);
  const first = events.find(e => e.k === 'ball' && (e.a === 0 || e.b === 0));
  const firstId = first ? first.a || first.b : 0;
  const mine = game.groups[me];
  const wasOn = mine ? before.some(id => groupOf(id) === mine) : true;     // own balls left before the shot
  let foul = null, respot8 = false;

  if (scratch) foul = 'scratch';
  else if (!firstId) foul = 'nohit';
  else if (game.broke) {
    if (!mine ? firstId === 8 : wasOn ? groupOf(firstId) !== mine : firstId !== 8) foul = 'wrong';
    else {
      const t = first.t;
      if (!potted.length && !events.some(e => e.k === 'rail' && e.t >= t)) foul = 'norail';
    }
  } else {
    const rails = new Set(events.filter(e => e.k === 'rail' && e.a).map(e => e.a));
    if (!potted.length && rails.size < 4) foul = 'break';
  }

  const objects = potted.filter(id => id && id !== 8);
  if (potted.includes(8)) {
    if (!game.broke) respot8 = true;
    else {
      g.winner = !foul && mine && !wasOn ? me : opp;
      g.broke = true; g.hand = null;
      return { game: g, foul, potted, respot8, msg: g.winner === me ? 'win' : 'eightloss' };
    }
  }

  let msg = null, keep = false;
  if (!foul) {
    if (!game.broke) keep = objects.length > 0;
    else if (!mine) {
      if (objects.length) {
        g.groups[me] = groupOf(objects[0]); g.groups[opp] = other(g.groups[me]); keep = true; msg = 'groups';
      }
    } else keep = objects.some(id => groupOf(id) === mine);
  }
  g.hand = foul ? (foul === 'scratch' && !game.broke ? 'kitchen' : 'any') : null;
  g.broke = true;
  g.streak = keep ? game.streak + 1 : 0;
  return { game: keep ? g : passTurn(g), foul, potted, respot8, msg };
}
