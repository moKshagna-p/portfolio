// The ground: a year of GitHub contributions, a pin where each project began,
// and someone small who walks across it. Draws and moves; decides nothing.
import { pinColumns, terrain, type Column } from "./scenes";

export type RGB = [number, number, number];
export type Year = { end: string; counts: number[] };

const ROWS = 7;
// GitHub's own contribution greens, quiet to busy.
const GREENS: Record<string, RGB[]> = {
  dark: [[22, 27, 34], [14, 68, 41], [0, 109, 50], [38, 166, 65], [57, 211, 83]],
  light: [[208, 213, 220], [155, 233, 168], [64, 196, 99], [48, 161, 78], [33, 110, 57]],
};
// Feet last. Three wide, so its middle column is where it stands.
const BODY = {
  stand: [".#.", "###", ".#.", "#.#"],
  step: [".#.", "###", ".#.", ".#."],
  jump: ["##.", ".##", ".#.", "#.#"],
};

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const ease = (from: RGB, to: RGB, k: number) => {
  for (let i = 0; i < 3; i++) from[i] += (to[i] - from[i]) * k;
};

type Stack = Column & { now: number; wait: number; rgb: RGB; lag: number };
type Pin = { name: string; day: number; color: RGB; column: number; up: number };

export const ground = {
  size: 10,
  base: 0, // page y of the bottom edge
  stacks: [] as Stack[],
  pins: [] as Pin[],
  year: { end: "", counts: [] } as Year,
  colors: { fg: [255, 255, 255] as RGB, soft: [148, 148, 148] as RGB, earth: [31, 31, 31] as RGB, light: false },
  hover: -1, // column under the pointer
  green: false,
  raised: "", // name of the pin being pointed at
  walker: { x: -40, y: 0, vy: 0, goal: null as number | null, pace: 1, stride: 0, speed: 0, air: false },
  arrived: null as (() => void) | null,

  /** `grow` starts flat and rises left to right; otherwise it's simply there. */
  layout(size: number, width: number, base: number, year: Year, grow: boolean) {
    const old = this.stacks;
    this.size = size;
    this.base = base;
    this.year = year;
    this.stacks = terrain(year.counts, Math.ceil(width / size), ROWS).map((c, i) => ({
      ...c,
      now: grow ? (old[i]?.now ?? 0) : c.height,
      wait: grow ? i * (110 / (width / size)) : 0,
      rgb: old[i]?.rgb ?? [...this.colors.earth],
      lag: 0,
    }));
    const at = pinColumns(this.pins.map((p) => p.day), this.stacks);
    this.pins.forEach((p, i) => (p.column = at[i]));
  },

  /** Top surface at page x. */
  top(x: number) {
    const i = Math.min(Math.max(Math.floor(x / this.size), 0), this.stacks.length - 1);
    return this.base - Math.round(this.stacks[i]?.now ?? 1) * this.size;
  },

  pinX(name: string) {
    const pin = this.pins.find((p) => p.name === name);
    return pin && (pin.column + 0.5) * this.size;
  },

  /** What's at page x: the nearest pin if there's one close by, and the days. */
  at(x: number) {
    const i = Math.min(Math.max(Math.floor(x / this.size), 0), this.stacks.length - 1);
    const pin = this.pins.find((p) => Math.abs(p.column - i) <= 1);
    const { from, to, count } = this.stacks[i];
    const day = (n: number) => Date.parse(this.year.end) - (this.year.counts.length - 1 - n) * 864e5;
    const days = date.formatRange(day(from), day(to));
    return { column: i, pin: pin?.name, text: `${days}: ${count} contribution${count === 1 ? "" : "s"}` };
  },

  walk(x: number, pace = 1, arrived: (() => void) | null = null) {
    this.walker.goal = x;
    this.walker.pace = pace;
    this.arrived = arrived;
  },

  jump() {
    if (!this.walker.air) this.walker.vy = -this.size * 0.17;
  },

  /** Switches the contribution greens on or off, spreading from page x. */
  paint(green: boolean, from: number) {
    if (this.green === green) return;
    this.green = green;
    this.stacks.forEach((s, i) => (s.lag = Math.abs(i * this.size - from) / this.size));
  },

  tint(s: Stack, i: number): RGB {
    const { soft, earth, light } = this.colors;
    if (this.green) return GREENS[light ? "light" : "dark"][s.count ? Math.min(4, Math.ceil(((s.height - 1) / (ROWS - 1)) * 5)) : 0];
    return i === this.hover ? soft : earth;
  },

  /** Pins rise when pointed at, or when someone is standing in front of them. */
  lift(p: Pin) {
    const here = this.walker.goal === null && Math.abs(this.walker.x - (p.column + 0.5) * this.size) < this.size;
    return here || p.name === this.raised ? 5 : 3;
  },

  /** One physics step. Returns whether anything is still moving. */
  step(right: number) {
    let moving = false;
    this.stacks.forEach((s, i) => {
      if (s.wait > 0) s.wait--;
      else s.now += (s.height - s.now) * 0.06;
      if (Math.abs(s.height - s.now) > 0.02) moving = true;
      if (s.lag > 0) s.lag--;
      else ease(s.rgb, this.tint(s, i), i === this.hover ? 0.3 : 0.07);
      if (s.lag > 0 || Math.abs(s.rgb[1] - this.tint(s, i)[1]) > 0.5) moving = true;
    });
    for (const p of this.pins) {
      const up = this.lift(p);
      p.up += (up - p.up) * 0.1;
      if (Math.abs(up - p.up) > 0.02) moving = true;
    }

    const w = this.walker;
    const size = this.size;
    w.speed = 0;
    if (w.goal !== null) {
      const goal = Math.min(Math.max(w.goal, size * 1.5), right - size * 1.5);
      const d = goal - w.x;
      w.speed = Math.sign(d) * Math.min(Math.abs(d), Math.min(size * 0.55, Math.max(size * 0.11, Math.abs(d) * 0.03)) * w.pace);
      w.x += w.speed;
      w.stride += Math.abs(w.speed);
      moving = true;
      if (Math.abs(goal - w.x) < 0.5) {
        w.x = goal;
        w.goal = null;
        w.speed = 0;
        const arrived = this.arrived;
        this.arrived = null;
        arrived?.();
      }
    }
    const floor = Math.min(this.top(w.x - size * 0.6), this.top(w.x), this.top(w.x + size * 0.6));
    if (w.y > floor && w.vy >= 0) {
      w.y += (floor - w.y) * 0.22; // climbs, rather than teleporting up a ledge
      if (w.y - floor < 0.3) w.y = floor;
      w.vy = 0;
    } else if (w.y < floor || w.vy < 0) {
      w.vy += size * 0.0065;
      w.y += w.vy;
      if (w.vy > 0 && w.y >= floor) {
        w.y = floor;
        w.vy = 0;
      }
    }
    w.air = w.y < floor - size * 0.5;
    return moving || w.y !== floor;
  },

  draw(ctx: CanvasRenderingContext2D, snap: (n: number) => number) {
    const { size, base, walker: w } = this;
    const s = size * 0.92;
    const cell = (x: number, y: number) => ctx.fillRect(snap(x), snap(y), s, s);
    this.stacks.forEach(({ now, rgb }, i) => {
      ctx.fillStyle = `rgb(${rgb.map(Math.round).join(" ")})`;
      for (let row = 1; row <= Math.round(now); row++) cell(i * size, base - row * size);
    });
    for (const p of this.pins) {
      const x = p.column * size;
      if (this.stacks[p.column].now < 0.5) continue; // not grown yet
      const top = this.top(x + 1);
      ctx.fillStyle = `rgb(${this.colors.soft.join(" ")} / 0.45)`;
      for (let row = 1; row < Math.round(p.up); row++) cell(x, top - row * size);
      ctx.fillStyle = `rgb(${p.color.join(" ")})`;
      cell(x, top - p.up * size);
    }
    const pose = w.air ? BODY.jump : w.speed && Math.floor(w.stride / (size * 1.1)) % 2 ? BODY.step : BODY.stand;
    ctx.fillStyle = `rgb(${this.colors.fg.join(" ")})`;
    pose.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c === "#") cell(w.x + (x - 1.5) * size, w.y + (y - 4) * size);
      }),
    );
  },
};
