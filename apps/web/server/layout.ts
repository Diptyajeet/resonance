/**
 * Decides where sculptures stand in the gallery, so that related music stands close together.
 * Pure functions: the same input gives the same floor plan.
 */
export type Place = [x: number, y: number];

export interface Guest {
  id: string;
  /** Of length 1, so that the dot product is the similarity. */
  vector: readonly number[];
  /** Null for a piece that has just arrived. */
  at: Place | null;
  /** Where it was first placed, if it has been. */
  home?: Place | null;
}

/** No two pieces ever stand closer than this. A form is at most 2 wide. */
export const CLOSEST = 2.4;
/** Opens the sunflower pattern just enough that its closest neighbours are CLOSEST apart. */
const SPREAD = 1.6;
/** How far a piece may ever stand from where it was first placed. */
export const LONGEST_MOVE = 2;
const NEIGHBOURS = 8;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const likeness = (a: readonly number[], b: readonly number[]): number => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
};

const apart = (a: Place, b: Place): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Finds who stands near a point without asking everyone. */
class Floor {
  private cells = new Map<string, Map<string, Place>>();

  private cell = (value: number) => Math.floor(value / CLOSEST);
  private key = ([x, y]: Place) => `${this.cell(x)} ${this.cell(y)}`;

  put(id: string, at: Place): void {
    const key = this.key(at);
    if (!this.cells.has(key)) this.cells.set(key, new Map());
    this.cells.get(key)!.set(id, at);
  }

  take(id: string, at: Place): void {
    this.cells.get(this.key(at))?.delete(id);
  }

  free(at: Place): boolean {
    const [column, row] = [this.cell(at[0]), this.cell(at[1])];
    // Whole steps between cells. Adding distances first could round past a neighbour.
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const near = this.cells.get(`${column + dx} ${row + dy}`);
        for (const other of near?.values() ?? []) if (apart(at, other) < CLOSEST) return false;
      }
    }
    return true;
  }

  /** The nearest free point to a wish, looking outwards in a spiral. */
  freeNear(wish: Place): Place {
    for (let i = 0; ; i++) {
      const angle = i * GOLDEN;
      const reach = 0.35 * Math.sqrt(i);
      const at: Place = [wish[0] + Math.cos(angle) * reach, wish[1] + Math.sin(angle) * reach];
      if (this.free(at)) return at;
    }
  }
}

function nearest(guest: Guest, others: readonly Guest[], most = NEIGHBOURS): [Guest, number][] {
  return others
    .filter((other) => other !== guest)
    .map((other): [Guest, number] => [other, likeness(guest.vector, other.vector)])
    .sort((a, b) => b[1] - a[1])
    .slice(0, most);
}

/** The middle of the most similar pieces, the closest ones counting most. */
function wishOf(friends: [Guest, number][], places: ReadonlyMap<string, Place>): Place {
  const best = friends[0]?.[1] ?? 0;
  let [x, y, total] = [0, 0, 0];
  for (const [friend, alike] of friends) {
    const at = places.get(friend.id);
    if (!at) continue;
    const weight = Math.exp((alike - best) * 40);
    x += at[0] * weight;
    y += at[1] * weight;
    total += weight;
  }
  return total ? [x / total, y / total] : [0, 0];
}

/** A place for one newcomer, beside the music it is most like. Nobody else moves. */
export function placeFor(vector: readonly number[], placed: readonly Guest[]): Place {
  const floor = new Floor();
  const places = new Map<string, Place>();
  for (const guest of placed) {
    if (!guest.at) continue;
    floor.put(guest.id, guest.at);
    places.set(guest.id, guest.at);
  }
  const friends = nearest({ id: '', vector, at: null }, placed, 3);
  return floor.freeNear(wishOf(friends, places));
}

/** The direction in which the vectors differ most, found by repeated multiplication. */
function mainDirection(rows: number[][]): number[] {
  let direction = rows[0]!.map((_, i) => Math.cos(i * 1.7) + 0.1);
  for (let step = 0; step < 60; step++) {
    const next = direction.map(() => 0);
    for (const row of rows) {
      const share = likeness(row, direction);
      row.forEach((value, i) => (next[i]! += value * share));
    }
    const length = Math.hypot(...next) || 1;
    direction = next.map((value) => value / length);
  }
  return direction;
}

/** A first floor plan for an empty gallery. */
function open(guests: readonly Guest[]): Map<string, Place> {
  const size = guests.length;
  const middle = guests[0]!.vector.map(
    (_, i) => guests.reduce((sum, guest) => sum + guest.vector[i]!, 0) / size,
  );
  let rows = guests.map(({ vector }) => vector.map((value, i) => value - middle[i]!));
  const axes: number[][] = [];
  for (let axis = 0; axis < 2; axis++) {
    const direction = mainDirection(rows);
    const shares = rows.map((row) => likeness(row, direction));
    axes.push(shares);
    rows = rows.map((row, r) => row.map((value, i) => value - shares[r]! * direction[i]!));
  }
  // Spots in a sunflower pattern. It has no rows or aisles that would mean something.
  const spots = guests.map((_, i): Place => {
    const reach = SPREAD * Math.sqrt(i + 0.5);
    return [Math.cos(i * GOLDEN) * reach, Math.sin(i * GOLDEN) * reach];
  });
  // Everyone goes to a spot in the direction of their two main differences.
  const angle = (i: number) => Math.atan2(axes[1]![i]!, axes[0]![i]!);
  const far = guests.map((_, i) => Math.hypot(axes[0]![i]!, axes[1]![i]!));
  const order = guests.map((_, i) => i).sort((a, b) => far[a]! - far[b]!);
  const taken: number[] = [];
  const ring = 24;
  for (let from = 0; from < size; from += ring) {
    const people = order.slice(from, from + ring).sort((a, b) => angle(a) - angle(b));
    const here = people
      .map((_, k) => from + k)
      .sort(
        (a, b) => Math.atan2(spots[a]![1], spots[a]![0]) - Math.atan2(spots[b]![1], spots[b]![0]),
      );
    people.forEach((person, k) => (taken[person] = here[k]!));
  }

  // Then pairs trade spots to bring similar music closer together.
  const ties: [number, number][][] = guests.map(() => []);
  const indexOf = new Map(guests.map(({ id }, i) => [id, i]));
  guests.forEach((guest, i) => {
    nearest(guest, guests).forEach(([friend], rank) => {
      const j = indexOf.get(friend.id)!;
      const weight = 1 / (rank + 1);
      ties[i]!.push([j, weight]);
      ties[j]!.push([i, weight]);
    });
  });
  const strain = (person: number, spot: number) =>
    ties[person]!.reduce(
      (sum, [friend, weight]) => sum + weight * apart(spots[spot]!, spots[taken[friend]!]!),
      0,
    );
  let state = 1;
  const roll = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const trades = size * 800;
  for (let trade = 0; trade < trades; trade++) {
    const a = Math.floor(roll() * size);
    // Half of the offers go to someone beside a friend, the rest to anyone.
    const friend = ties[a]![Math.floor(roll() * ties[a]!.length)]?.[0] ?? a;
    const b = roll() < 0.5 ? friend : Math.floor(roll() * size);
    if (a === b) continue;
    const [here, there] = [taken[a]!, taken[b]!];
    const before = strain(a, here) + strain(b, there);
    taken[a] = there;
    taken[b] = here;
    // Early on, trades that make things worse are sometimes accepted. Without them the plan
    // gets stuck with half of a group on each side of the room.
    const patience = CLOSEST * (1 - trade / trades) ** 2;
    const worse = strain(a, there) + strain(b, here) - before;
    if (worse >= -patience * Math.log(1 - roll())) {
      taken[a] = here;
      taken[b] = there;
    }
  }
  return new Map(guests.map(({ id }, i) => [id, spots[taken[i]!]!]));
}

/**
 * Places newcomers and improves the plan a little. Pieces that already stand somewhere keep
 * nearly the same place, so a visitor finds them again.
 */
export function arrange(guests: readonly Guest[]): Map<string, Place> {
  if (!guests.length) return new Map();
  const settled = guests.filter(({ at }) => at);
  if (!settled.length) return open(guests);

  const floor = new Floor();
  const places = new Map<string, Place>();
  for (const { id, at } of settled) {
    floor.put(id, at!);
    places.set(id, at!);
  }
  const friends = new Map(guests.map((guest) => [guest.id, nearest(guest, guests)]));
  for (const { id, at } of guests) {
    if (at) continue;
    const spot = floor.freeNear(wishOf(friends.get(id)!, places));
    floor.put(id, spot);
    places.set(id, spot);
  }
  for (let round = 0; round < 12; round++) {
    for (const { id, at, home = at } of guests) {
      const now = places.get(id)!;
      const wish = wishOf(friends.get(id)!, places);
      const far = apart(now, wish);
      if (far < CLOSEST) continue;
      const step = Math.min(0.3, far) / far;
      const next: Place = [now[0] + (wish[0] - now[0]) * step, now[1] + (wish[1] - now[1]) * step];
      if (home && apart(home, next) > LONGEST_MOVE) continue;
      floor.take(id, now);
      const moved = floor.free(next) ? next : now;
      floor.put(id, moved);
      places.set(id, moved);
    }
  }
  return places;
}
