/** Where to draw the cards of a world, as balls held together by their links. Also used by the page. */

export interface Point { x: number; y: number }
/** Two places in the list of balls. `pull`: 1 for a strong link, less for a weak one. */
export interface Pull { a: number; b: number; pull: number }

/** The space that a ball wants around it, for its name. */
const SPACE = 90;

/**
 * Balls push each other away, and links bring them closer. The same world always gives the same picture.
 * The balls without any link are in rows, under the others.
 */
export function layOut(count: number, links: Pull[]): Point[] {
  const linked = new Set(links.flatMap(({ a, b }) => [a, b])), all = Array.from({ length: count }, (_, i) => i);
  const inside = all.filter((i) => linked.has(i)), alone = all.filter((i) => !linked.has(i));
  const points: Point[] = all.map(() => ({ x: 0, y: 0 })), degree = new Map<number, number>();
  for (const { a, b } of links) for (const i of [a, b]) degree.set(i, (degree.get(i) ?? 0) + 1);
  // A spiral, like the seeds of a sunflower: no two start at the same place.
  inside.forEach((i, n) => { const far = SPACE * 0.7 * Math.sqrt(n + 0.5), turn = n * 2.39996; points[i] = { x: far * Math.cos(turn), y: far * Math.sin(turn) }; });

  const steps = Math.round(Math.min(400, Math.max(40, 2e7 / Math.max(1, inside.length ** 2))));
  for (let step = 0; step < steps; step++) {
    const moves = points.map(() => ({ x: 0, y: 0 })), heat = SPACE * 0.6 * (1 - step / steps) + 0.5;
    for (let m = 0; m < inside.length; m++) {
      const i = inside[m]!, p = points[i]!, move = moves[i]!;
      for (let n = m + 1; n < inside.length; n++) {
        const j = inside[n]!, q = points[j]!, x = p.x - q.x, y = p.y - q.y, push = SPACE * SPACE / Math.max(1, x * x + y * y);
        move.x += x * push; move.y += y * push;
        moves[j]!.x -= x * push; moves[j]!.y -= y * push;
      }
      // Towards the middle, so that groups without a link stay in sight. Less so sideways: screens are wide.
      move.x -= p.x * 0.3; move.y -= p.y * 0.9;
    }
    for (const { a, b, pull } of links) {
      const p = points[a]!, q = points[b]!, x = p.x - q.x, y = p.y - q.y;
      // A card that everybody names does not bring everybody on top of it.
      const by = 0.7 * pull * Math.hypot(x, y) / SPACE / Math.sqrt(Math.min(degree.get(a)!, degree.get(b)!));
      moves[a]!.x -= x * by; moves[a]!.y -= y * by;
      moves[b]!.x += x * by; moves[b]!.y += y * by;
    }
    for (const i of inside) {
      const { x, y } = moves[i]!, far = Math.hypot(x, y), part = far > heat ? heat / far : 1;
      points[i]!.x += x * part; points[i]!.y += y * part;
    }
  }

  // What is still too close is set apart.
  const least = SPACE * 0.55;
  for (let round = 0, isDone = false; round < 40 && !isDone; round++) {
    isDone = true;
    for (let m = 0; m < inside.length; m++) {
      const p = points[inside[m]!]!;
      for (let n = m + 1; n < inside.length; n++) {
        const q = points[inside[n]!]!, x = p.x - q.x, y = p.y - q.y;
        if (Math.abs(x) >= least || Math.abs(y) >= least) continue;
        const far = Math.hypot(x, y) || 0.01, by = (least - far) / 2 / far;
        if (by <= 0) continue;
        isDone = false;
        p.x += (x || 0.01) * by; p.y += y * by;
        q.x -= (x || 0.01) * by; q.y -= y * by;
      }
    }
  }

  const xs = inside.map((i) => points[i]!.x), ys = inside.map((i) => points[i]!.y);
  const wide = Math.max(inside.length ? xs.reduce((m, x) => Math.max(m, x)) - xs.reduce((m, x) => Math.min(m, x)) : 0, SPACE * Math.ceil(Math.sqrt(alone.length * 2)));
  const columns = Math.max(1, Math.floor(wide / SPACE)), middle = inside.length ? (xs.reduce((m, x) => Math.max(m, x)) + xs.reduce((m, x) => Math.min(m, x))) / 2 : 0;
  const top = inside.length ? ys.reduce((m, y) => Math.max(m, y)) + SPACE * 1.4 : 0;
  alone.forEach((i, n) => {
    const row = Math.floor(n / columns), inRow = Math.min(columns, alone.length - row * columns);
    points[i] = { x: middle + (n % columns - (inRow - 1) / 2) * SPACE, y: top + row * SPACE * 0.7 };
  });
  return points;
}
