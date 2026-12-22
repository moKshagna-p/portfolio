// Everything the name's pixels can turn into. Pure data and maths, no DOM.
// Units are grid cells; the stage is ROWS tall and as wide as the name.
export type Cell = [x: number, y: number, color?: string];

/** Returns the same number of cells, in the same order, for every `t`. */
export type Scene = (t: number, width: number) => Cell[];

export const ROWS = 18;
const DIM = "dim";

// Block-letter art: each char is one column of two square pixels.
const art = [
  "             █         █                                         ▄    ▄",
  "█▀▀▄▀▀▄ █▀▀█ █ ▄▀ ▄▀▀▀ █▀▀▄  ▀▀█ ▄▀▀█ █▀▀▄  ▀▀█     █▀▀▄ █▀▀█ █▀▀█ █▀▀█ █  █",
  "█  █  █ █  █ █▀▄   ▀▀▄ █  █ ▄▀▀█ ▀▄▄█ █  █ ▄▀▀█     █    █▀▀▀ █  █ █  █ ▀▄▄█",
  "▀  ▀  ▀ ▀▀▀▀ ▀  ▀ ▀▀▀  ▀  ▀  ▀▀▀  ▄▄▀ ▀  ▀  ▀▀▀     ▀    ▀▀▀▀ ▀▀▀▀ ▀▀▀▀  ▄▄▀",
];
export const ART = art.join("\n");

const word = (from: number, to: number) => ({
  cols: to - from,
  rows: art.length * 2,
  cells: art.flatMap((line, row) =>
    [...line.slice(from, to)].flatMap((ch, x): Cell[] => [
      ...("█▀".includes(ch) ? [[x, row * 2] as Cell] : []),
      ...("█▄".includes(ch) ? [[x, row * 2 + 1] as Cell] : []),
    ]),
  ),
});
export const WORDS = [word(0, 47), word(52, 76)];
export const PIXELS = WORDS[0].cells.length + WORDS[1].cells.length;

export const path = (cells: Cell[]) =>
  cells.map(([x, y]) => `M${x} ${y}h.92v.92h-.92z`).join("");

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const bitmap = (rows: string[], x0 = 0, y0 = 0, color?: string): Cell[] =>
  rows.flatMap((row, y) =>
    [...row].flatMap((c, x): Cell[] => (c === "#" ? [[x0 + x, y0 + y, color]] : [])),
  );

const disc = (cx: number, cy: number, r2: number, color?: string): Cell[] =>
  range(17 * 17)
    .map((i) => [(i % 17) - 8, Math.floor(i / 17) - 8])
    .filter(([x, y]) => x * x + y * y <= r2)
    .map(([x, y]) => [cx + x, cy + y, color]);

/** `n` cells spread around the outline of a box. */
const outline = (x: number, y: number, w: number, h: number, n: number, color?: string): Cell[] => {
  const edge: Cell[] = [
    ...range(w - 1).map((i): Cell => [x + i, y, color]),
    ...range(h - 1).map((i): Cell => [x + w - 1, y + i, color]),
    ...range(w - 1).map((i): Cell => [x + w - 1 - i, y + h - 1, color]),
    ...range(h - 1).map((i): Cell => [x, y + h - 1 - i, color]),
  ];
  return range(n).map((i) => edge[Math.floor((i * edge.length) / n)]);
};

const STAR = ["..#..", "..#..", "#####", ".###.", "#...#"];
const BOAT = [
  "......#.....", "......##....", "......###...", "...#..####..", "..##..#####.",
  ".###..######", "......#.....", "############", ".##########.", "..########..",
];
const MOTH = [
  "...#.......", "..#........", "#....####..", "##.#######.", "###########", "######.####",
  "##########.", "########...", "#.######...", "#.#######..", "#..######..", "#...####...", "#....##....",
];

export const SCENES: Record<string, Scene> = {
  // A record on the platter, and the rating it's getting.
  musico: (t, w) => {
    const ring = (r: number, n: number, color: (a: number) => string | undefined): Cell[] =>
      range(n).map((i) => {
        const a = (i / n) * Math.PI * 2;
        return [Math.round(8 + r * Math.cos(a)), Math.round(8 + r * Math.sin(a)), color(a)];
      });
    const shine = (a: number) => (Math.cos((a - t * 3) * 2) > 0.55 ? undefined : DIM);
    const gap = Math.min(8, Math.floor((w - 20) / 5));
    const lit = Math.floor(t * 4) % 9;
    return [
      ...ring(8, 48, () => undefined),
      ...ring(5, 30, shine),
      ...disc(8, 8, 5, "#ff5a36"),
      ...range(5).flatMap((i) => bitmap(STAR, 21 + i * gap, 6, i < lit ? "#ffc53d" : DIM)),
    ];
  },

  sailor: (t, w) => {
    const swell = (x: number) => Math.round(Math.sin(x * 0.28 - t * 2.4) * 1.2);
    const x = Math.round((w - 12) / 2 + Math.sin(t * 0.5) * (w / 4));
    return [
      ...bitmap(BOAT, x, 3 + swell(x + 6)),
      ...range(w).map((i): Cell => [i, 14 + swell(i), "#3b9dff"]),
      ...range(Math.floor(w / 2)).map((i): Cell => [i * 2, 16 + swell(i * 2 + 5), "#1f5fae"]),
    ];
  },

  // Three windows that keep re-tiling, with focus moving between them.
  opentile: (t) => {
    const beat = Math.floor(t / 1.1);
    const [left, top] = [[18, 6], [22, 4], [18, 8], [14, 6]][beat % 4];
    const focus = (i: number) => (beat % 3 === i ? "#5b8cff" : undefined);
    return [
      ...outline(0, 2, left, 13, 66, focus(0)),
      ...outline(left + 1, 2, 37 - left, top, 54, focus(1)),
      ...outline(left + 1, 3 + top, 37 - left, 12 - top, 54, focus(2)),
    ];
  },

  moth: (t) => {
    const flap = 0.45 + 0.55 * Math.abs(Math.cos(t * 5));
    const cx = 17 + Math.round(Math.sin(t * 0.9) * 6);
    const top = 3 + Math.round(Math.sin(t * 1.7) * 2);
    return MOTH.flatMap((row, y) =>
      [...row].flatMap((c, x): Cell[] => {
        if (c !== "#") return [];
        if (x === 0) return [[cx, top + y]];
        const dx = Math.round(x * flap);
        const color = y > 7 ? "#c9955c" : "#ecd2a4";
        return [[cx - dx, top + y, color], [cx + dx, top + y, color]];
      }),
    );
  },

  // ~/. and a blinking cursor.
  dotfiles: (t) => {
    const big = (cells: Cell[]) =>
      cells.flatMap(([x, y, c]): Cell[] => [[x, y, c], [x + 1, y, c], [x, y + 1, c], [x + 1, y + 1, c]]);
    const glyphs = bitmap([".........#...", ".##..#...#...", "#..##...#....", ".......#.....", ".......#...#."]);
    const cursor = range(3 * 5).map((i): Cell => [14 + (i % 3), Math.floor(i / 3), t % 1 < 0.5 ? "#7ee787" : DIM]);
    return big([...glyphs, ...cursor].map(([x, y, c]) => [x * 2, 4 + y * 2, c]));
  },

  // The layers icon, breathing.
  "mo-stack": (t) => {
    const lift = 3 + Math.round(0.5 - Math.cos(t * 2.5) / 2);
    const sheet = range(21 * 9)
      .map((i) => [(i % 21) - 10, Math.floor(i / 21) - 4])
      .filter(([x, y]) => Math.abs(x) / 10.5 + Math.abs(y) / 4.2 <= 1)
      .map(([x, y]): Cell => [10 + x, 4 + y, "#ff8a5b"]);
    const edge = (layer: number, color?: string) =>
      range(42).map((i): Cell => {
        const x = i >> 1;
        return [x, 4 + layer * lift + Math.round(4 - Math.abs(x - 10) * 0.4) + (i % 2), color];
      });
    return [...sheet, ...edge(1), ...edge(2, DIM)];
  },

  "letterboxd-CLI": (t) => {
    const gap = 8 + Math.round(1 - Math.cos(t * 2));
    return ["#ff8000", "#00e054", "#40bcf4"].flatMap((color, i) => disc(14 + (i - 1) * gap, 8, 17, color));
  },

  // Five red lights, then out.
  "f1-cli": (t) => {
    const lit = t % 4.2 < 3.4 ? Math.floor((t % 4.2) / 0.5) + 1 : 0;
    const lamp = [".####.", "######", "######", "######", "######", ".####."];
    return range(5).flatMap((i) => bitmap(lamp, i * 9, 6, i < lit ? "#ff2d20" : DIM));
  },

  // Lyrics, filled in as they're sung.
  lrc: (t) => {
    const lines = [[4, 7, 2, 9, 5], [6, 3, 8, 4], [2, 9, 5, 3, 8], [7, 4, 6], [5, 8, 3, 6, 4]];
    const speed = 22;
    let sung = (t * speed) % 190;
    return lines.flatMap((words, row) => {
      let x = 0;
      return words.flatMap((len) => {
        const cells = range(len).map((i): Cell => [x + i, 2 + row * 3, sung-- > 0 ? undefined : DIM]);
        x += len + 1;
        return cells;
      });
    });
  },

  cinder: (t) =>
    range(11).flatMap((bar) => {
      const wave = Math.sin(t * 5 + bar * 0.9) + Math.sin(t * 3.1 - bar * 1.7);
      const height = Math.max(1, Math.round(4.5 + wave * 2));
      return range(16).map((i): Cell => {
        const up = Math.min(i >> 1, height - 1);
        return [bar * 4 + (i % 2), 13 - up, ["#c81d11", "#e8390f", "#ff5a1f", "#ff7a1f", "#ff9a2e", "#ffb93d", "#ffd75e", "#ffe99a"][up]];
      });
    }),

  // Easy, medium, hard.
  LeetBar: (t) => {
    const fill = 1 - Math.pow(1 - Math.min(t / 1.4, 1), 3);
    return [["#00b8a3", 0.86], ["#ffc01e", 0.58], ["#ff375f", 0.24]].flatMap(([color, done], row) =>
      range(29 * 2).map((i): Cell => {
        const x = i >> 1;
        return [x, 3 + row * 5 + (i % 2), x < 29 * (done as number) * fill ? (color as string) : DIM];
      }),
    );
  },
};

/** A still picture, bobbing a little so it doesn't look frozen. */
const float = (rows: string[], color?: string): Scene => {
  const cells = bitmap(rows, 0, Math.floor((ROWS - rows.length) / 2), color);
  return (t) => cells.map(([x, y, c]) => [x, y + Math.round(Math.sin(t * 2.2) * 0.8), c]);
};

const OCTOCAT = [
  ".##...........##.", ".####.......####.", ".###############.", ".###############.", "#################",
  "###...........###", "##.............##", "##.............##", "##.............##", "##.............##",
  "###...........###", ".###############.", "...###########...", "......#####......", "......#####......",
  "......#####......", "......#.#.#......",
];
const BULB = [
  "...#####...", "..#######..", ".#########.", "###########", "###########", "###########",
  "###########", ".#########.", ".#########.", "..#######..", "...#####...",
];
const CAP = ["...#####...", "...#####...", "....###...."];
const bulb = (glow: (t: number) => string): Scene => (t) => [
  ...bitmap(BULB, 0, 1, glow(t)),
  ...bitmap(CAP, 0, 13),
];

// The links under the projects.
Object.assign(SCENES, {
  // The octocat, wagging its tail and blinking.
  github: (t) => {
    const blink = t % 2.6 > 2.42;
    const eyes = [3, 4, 12, 13].flatMap((x) => [[x, blink ? 9 : 7], [x, blink ? 9 : 8], [x, 9]] as Cell[]);
    const sway = Math.sin(t * 6);
    const tail = range(6).map((i): Cell => [5 - i, 15 + Math.round(Math.sin(i * 0.9 + t * 6) * 0.9 - i * 0.25 * sway)]);
    return [...bitmap(OCTOCAT, 0, 0), ...eyes, ...tail];
  },
  x: float([
    "###........##", ".###......##.", "..###....##..", "...###..##...", "....#####....", ".....###.....",
    ".....####....", "....##.###...", "...##...###..", "..##.....###.", ".##.......###",
  ]),
  linkedin: float([
    "###...........", "###...........", "..............", "###.###.####..", "###.##########",
    "###.####...###", "###.###....###", "###.###....###", "###.###....###", "###.###....###",
  ], "#3b8eea"),
  discord: float([
    "...###.....###...", "..#############..", ".###############.", ".###############.", "#################",
    "####...###...####", "####...###...####", "####...###...####", "#################", "#################",
    ".####.......####.", "..###.......###..",
  ], "#6b77ff"),
  email: float([
    "###################", "##...............##", "#.##...........##.#", "#...##.......##...#",
    "#.....##...##.....#", "#.......###.......#", "#.................#", "#.................#",
    "#.................#", "#.................#", "###################",
  ]),
  // Catches after a few tries, like the button's own flicker.
  "lights-on": bulb((t) => (t > 0.75 || (t > 0.25 && t < 0.35) || (t > 0.5 && t < 0.62) ? "#ffd75e" : DIM)),
  "lights-off": bulb((t) => (t < 0.35 || (t > 0.5 && t < 0.6) ? "#f2b705" : DIM)),
} satisfies Record<string, Scene>);

// 3×5 font for whatever gets typed.
const FONT: Record<string, string> = {
  a: ".#. #.# ### #.# #.#", b: "##. #.# ##. #.# ##.", c: ".## #.. #.. #.. .##",
  d: "##. #.# #.# #.# ##.", e: "### #.. ##. #.. ###", f: "### #.. ##. #.. #..",
  g: ".## #.. #.# #.# .##", h: "#.# #.# ### #.# #.#", i: "### .#. .#. .#. ###",
  j: "..# ..# ..# #.# .#.", k: "#.# #.# ##. #.# #.#", l: "#.. #.. #.. #.. ###",
  m: "#.# ### ### #.# #.#", n: "##. #.# #.# #.# #.#", o: ".#. #.# #.# #.# .#.",
  p: "##. #.# ##. #.. #..", q: ".#. #.# #.# ##. .##", r: "##. #.# ##. #.# #.#",
  s: ".## #.. .#. ..# ##.", t: "### .#. .#. .#. .#.", u: "#.# #.# #.# #.# ###",
  v: "#.# #.# #.# #.# .#.", w: "#.# #.# ### ### #.#", x: "#.# #.# .#. #.# #.#",
  y: "#.# #.# .#. .#. .#.", z: "### ..# .#. #.. ###",
  "0": "### #.# #.# #.# ###", "1": ".#. ##. .#. .#. ###", "2": "##. ..# .#. #.. ###",
  "3": "##. ..# .#. ..# ##.", "4": "#.# #.# ### ..# ..#", "5": "### #.. ##. ..# ##.",
  "6": ".## #.. ### #.# ###", "7": "### ..# .#. .#. .#.", "8": "### #.# ### #.# ###",
  "9": "### #.# ### ..# ##.", "!": ".#. .#. .#. ... .#.", "?": "##. ..# .#. ... .#.",
  ".": "... ... ... ... .#.", "-": "... ... ### ... ...", " ": "... ... ... ... ...",
};
export const canType = (ch: string) => ch.toLowerCase() in FONT;

const spellCells = (text: string) =>
  [...text.toLowerCase()].flatMap((ch, i) => bitmap(FONT[ch].split(" "), i * 4, 6));

/** Drops the oldest letters once the text outgrows the stage or the pixels. */
export const fitText = (text: string, width: number) => {
  while (text.length * 4 - 1 > width || spellCells(text).length > PIXELS) text = text.slice(1);
  return text;
};
export const spell = (text: string): Scene => {
  const cells = spellCells(text);
  return () => cells;
};

/** Shifts a scene so the space it moves around in sits mid-stage. */
export const centered = (scene: Scene, width: number): Scene => {
  const xs = range(60).flatMap((i) => scene(i / 5, width).map(([x]) => x));
  const [min, max] = xs.reduce(([lo, hi], x) => [Math.min(lo, x), Math.max(hi, x)], [Infinity, -Infinity]);
  const shift = Math.floor((width - 1 - min - max) / 2);
  return (t, w) => scene(t, w).map(([x, y, color]) => [x + shift, y, color]);
};

/** Some consecutive days of contributions; `from` and `to` are inclusive indexes. */
export type Column = { from: number; to: number; count: number; height: number };

/** Groups daily counts into `columns` stacks between 1 and `max` high. */
export const terrain = (counts: number[], columns: number, max: number): Column[] => {
  const groups = range(columns).map((c) => {
    const from = Math.floor((c * counts.length) / columns);
    const to = Math.max(from, Math.floor(((c + 1) * counts.length) / columns) - 1);
    return { from, to, count: counts.slice(from, to + 1).reduce((a, b) => a + b, 0) };
  });
  const average = (g: { from: number; to: number; count: number }) => g.count / (g.to - g.from + 1);
  const peak = Math.max(...groups.map(average), 1);
  return groups.map((g) => ({ ...g, height: 1 + Math.round((max - 1) * Math.sqrt(average(g) / peak)) }));
};

/** Columns for pins at these days, moved along where two would touch. */
export const pinColumns = (days: number[], columns: Column[]) => {
  let last = -2;
  return days.map((day) => {
    const at = columns.findIndex((c) => day <= c.to);
    return (last = Math.max(at < 0 ? columns.length - 1 : at, last + 2));
  });
};

// Fetched at build time so the ground is there on first paint, then refreshed
// in the browser. The API is slow and sometimes times out.
export const CONTRIBUTIONS = "https://github-contributions-api.jogruber.de/v4/moKshagna-p?y=last";
