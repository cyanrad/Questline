interface Branch {
  id: number;
  parentId: number | null;
}

/** A skill followed by its ancestors, up to the root. */
export function lineage<T extends Branch>(tags: T[], id: number): T[] {
  const byId = new Map(tags.map((t) => [t.id, t]));
  const line: T[] = [];
  for (let at = byId.get(id); at && !line.includes(at); at = at.parentId === null ? undefined : byId.get(at.parentId)) {
    line.push(at);
  }
  return line;
}

/** Corners and edges of the ring of lights: a circle, or a hexagon for a root. */
export function ringPoints(count: number, radius: number, hexagon: boolean): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => {
    if (!hexagon) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2;
      return { x: Math.cos(a) * radius, y: Math.sin(a) * radius };
    }
    const along = (i / count) * 6;
    const side = Math.floor(along);
    const corner = (n: number) => {
      const a = (n / 6) * Math.PI * 2 - Math.PI / 2;
      return { x: Math.cos(a) * radius, y: Math.sin(a) * radius };
    };
    const [from, to, t] = [corner(side), corner(side + 1), along - side];
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  });
}
