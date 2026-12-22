// The edge of the light as it spreads: squares on the page's own pixel grid,
// flickering on just ahead of the rest.
const FRINGE = 4; // how many squares deep the edge is

export type Lamp = { x: number; y: number; radius: number };

/** Clip-paths from nothing to everything. Played backwards, the light drains. */
export const spread = (lamp: Lamp, width: number, height: number, block: number, grid: { x: number; y: number }, steps: number) => {
  const left = (((grid.x % block) + block) % block) - block;
  const top = (((grid.y % block) + block) % block) - block;
  const rows: number[][] = []; // when each square lights up, in squares from the lamp
  let last = 0;
  for (let y = top; y < height; y += block) {
    const row: number[] = [];
    for (let x = left; x < width; x += block) {
      const dx = x + block / 2 - lamp.x;
      const dy = y + block / 2 - lamp.y;
      // Fixed noise, so it is the same edge every time and in both directions.
      const noise = Math.abs(Math.sin(row.length * 12.9898 + rows.length * 78.233) * 43758.5453) % 1;
      const out = (Math.hypot(dx, dy) - lamp.radius) / block;
      // The lamp itself turns over in one go.
      row.push(out <= 0 ? 0 : out + noise * FRINGE);
      last = Math.max(last, row.at(-1)!);
    }
    rows.push(row);
  }
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const now = (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2) * last;
    let d = "";
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const from = c;
        while (c < row.length && i > 0 && row[c] <= now) c++;
        if (c > from) d += `M${left + from * block} ${top + r * block}h${(c - from) * block}v${block}h${(from - c) * block}z`;
      }
    });
    return `path("${d || "M0 0z"}")`;
  });
};
