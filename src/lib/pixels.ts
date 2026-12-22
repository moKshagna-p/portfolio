// Runs the name: its pixels lean away from the cursor, turn into whichever
// project is under it, spell what you type, and fall down the page when hit.
import { ART, CONTRIBUTIONS, PIXELS, SCENES, WORDS, canType, centered, fitText, path, spell, terrain, type Cell, type Scene } from "./scenes";

type RGB = [number, number, number];
type Pixel = {
  hx: number; hy: number; // home
  x: number; y: number; // centre, in page pixels
  px: number; py: number; // last step (velocity is the difference)
  k: number; // spring stiffness, varied so they don't move as one block
  rgb: RGB;
  loose: boolean;
};

const STEP = 1000 / 120;
const GROUND_ROWS = 7;

const stage = document.querySelector<HTMLElement>("#stage")!;
const words = [...stage.querySelectorAll("svg")];
const ground = document.querySelector<SVGSVGElement>("#ground")!;
const canvas = document.querySelector<HTMLCanvasElement>("#pixels")!;
const ctx = canvas.getContext("2d")!;
const still = matchMedia("(prefers-reduced-motion: reduce)");

console.log(
  `%c${ART}\n\n%cyou found the console.\nhit my name, then type something.\nsay hi → mokshagnareddy45@gmail.com`,
  "font-family:monospace;line-height:1",
  "font-family:monospace;color:#8a8a8a",
);

const pixels: Pixel[] = Array.from({ length: PIXELS }, () => ({
  hx: 0, hy: 0, x: 0, y: 0, px: 0, py: 0, k: 0.014 + Math.random() * 0.016, rgb: [0, 0, 0], loose: false,
}));
let byX: Pixel[] = [];
let size = 10;
let origin = { x: 0, y: 0 };
let columns = 76;
let counts: number[] = JSON.parse(ground.dataset.counts!);
let heights: number[] = [];
let groundY = 0;
let pegs: DOMRect[] = [];
let fg: RGB = [255, 255, 255];
let dim: RGB = [138, 138, 138];

let scene: Scene | null = null;
let order: number[] = []; // pixel → cell of the current scene
let sceneTime = 0;
let pointer: { x: number; y: number } | null = null;
let typed = "";
let running = false;
let last = 0;
let acc = 0;
let leaveTimer = 0;
let healTimer = 0;
let typeTimer = 0;

const parsed = new Map<string, RGB>();
const hex = (color: string): RGB => {
  let rgb = parsed.get(color);
  if (!rgb) {
    const n = parseInt(color.slice(1), 16);
    parsed.set(color, (rgb = [n >> 16, (n >> 8) & 255, n & 255]));
  }
  return rgb;
};

const readColors = () => {
  const css = getComputedStyle(document.documentElement);
  fg = hex(css.getPropertyValue("--fg").trim());
  dim = hex(css.getPropertyValue("--unlit").trim());
};

const pageRect = (el: Element) => {
  const r = el.getBoundingClientRect();
  return new DOMRect(r.x + scrollX, r.y + scrollY, r.width, r.height);
};

const measure = () => {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = document.body.clientWidth * dpr;
  canvas.height = document.body.clientHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const box = pageRect(stage);
  const rects = words.map(pageRect);
  const old = size;
  size = rects[0].width / WORDS[0].cols;
  origin = { x: box.x, y: box.y };
  columns = Math.round(box.width / size);

  let i = 0;
  WORDS.forEach((word, w) => {
    for (const [x, y] of word.cells) {
      const p = pixels[i++];
      const home = [rects[w].x + (x + 0.46) * size, rects[w].y + (y + 0.46) * size];
      if (!running || old !== size) [p.x, p.y] = [p.px, p.py] = home;
      [p.hx, p.hy] = home;
    }
  });
  byX = [...pixels].sort((a, b) => a.hx - b.hx);

  pegs = [...document.querySelectorAll("[data-peg]")].map(pageRect).filter((r) => r.width);
  const g = pageRect(ground);
  groundY = g.bottom;
  heights = terrain(counts, Math.ceil(g.width / size), GROUND_ROWS);
  ground.setAttribute("viewBox", `0 0 ${g.width / size} ${GROUND_ROWS}`);
  ground.firstElementChild!.setAttribute(
    "d",
    path(heights.flatMap((h, x) => Array.from({ length: h }, (_, y): Cell => [x, GROUND_ROWS - 1 - y]))),
  );
};

const groundAt = (x: number) => {
  const h = heights[Math.min(Math.max(Math.floor(x / size), 0), heights.length - 1)] ?? 1;
  return groundY - h * size;
};

const collide = (p: Pixel, r: number, right: number) => {
  const vx = p.x - p.px;
  const vy = p.y - p.py;

  for (const b of pegs) {
    const up = p.y + r - b.top;
    const down = b.bottom - (p.y - r);
    const l = p.x + r - b.left;
    const rr = b.right - (p.x - r);
    const depth = Math.min(up, down, l, rr);
    if (depth <= 0) continue;
    if (depth === up) {
      // Text is a bumper, not a shelf: whatever lands rolls off the near end.
      p.y -= up;
      p.py = p.y + vy * 0.35;
      p.px = p.x - vx - Math.sign(p.x - b.left - b.width / 2 || 1) * size * 0.012;
    } else if (depth === down) {
      p.y += down;
      p.py = p.y + vy * 0.35;
    } else {
      p.x += depth === l ? -l : rr;
      p.px = p.x + vx * 0.4;
    }
  }

  if (p.x < r || p.x > right - r) {
    p.x = Math.min(Math.max(p.x, r), right - r);
    p.px = p.x + vx * 0.4;
  }
  // Cliffs first (from the side), then the floor of the column it's over.
  for (const side of [-1, 1]) {
    const edge = p.x + side * r;
    if (p.y + r > groundAt(edge) + size * 0.6 && p.py + r > groundAt(edge) && groundAt(edge) < groundAt(p.x)) {
      const wall = (Math.floor(edge / size) + (side < 0 ? 1 : 0)) * size;
      p.x = wall - side * r;
      p.px = p.x + vx * 0.3;
    }
  }
  const floor = groundAt(p.x);
  if (p.y + r > floor) {
    p.y = floor - r;
    p.py = p.y + vy * 0.3;
    p.px = p.x - vx * 0.94;
  }
};

const simulate = () => {
  const cells = scene?.(sceneTime, columns);
  sceneTime += STEP / 1000;
  const reach = size * 7;
  let moving = Boolean(scene);

  byX.forEach((p, i) => {
    const cell = cells?.[order[i]];
    const goal = cell?.[2] ? (cell[2] === "dim" ? dim : hex(cell[2])) : fg;
    for (let c = 0; c < 3; c++) p.rgb[c] += (goal[c] - p.rgb[c]) * 0.09;

    let vx = p.x - p.px;
    let vy = p.y - p.py;
    p.px = p.x;
    p.py = p.y;
    if (p.loose) {
      moving = true;
      p.x += vx * 0.997;
      p.y += vy * 0.997 + size * 0.0085;
      return;
    }
    let tx = p.hx;
    let ty = p.hy;
    if (cell) {
      tx = origin.x + (cell[0] + 0.46) * size;
      ty = origin.y + (cell[1] + 0.46) * size;
    } else if (pointer) {
      const dx = tx - pointer.x;
      const dy = ty - pointer.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < reach) {
        const push = (1 - d / reach) ** 2 * size * 2.6;
        tx += (dx / d) * push;
        ty += (dy / d) * push;
      }
    }
    const keep = 1 - 1.7 * Math.sqrt(p.k);
    vx = (vx + (tx - p.x) * p.k) * keep;
    vy = (vy + (ty - p.y) * p.k) * keep;
    p.x += vx;
    p.y += vy;
    if (Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy) + Math.abs(vx) + Math.abs(vy) > 0.15) moving = true;
  });

  // ponytail: O(n²) pair checks, fine for the 179 pixels in the name.
  const loose = pixels.filter((p) => p.loose);
  for (let i = 0; i < loose.length; i++) {
    for (let j = i + 1; j < loose.length; j++) {
      const a = loose[i];
      const b = loose[j];
      // A hair of noise, or stacked pixels balance forever instead of slumping.
      const dx = b.x - a.x + (Math.random() - 0.5) * size * 0.02;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= size || d === 0) continue;
      const push = ((size - d) / d) * 0.4;
      a.x -= dx * push;
      a.y -= dy * push;
      b.x += dx * push;
      b.y += dy * push;
    }
  }
  const right = document.body.clientWidth;
  for (const p of loose) collide(p, size / 2, right);
  return moving;
};

const draw = (blend: number) => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const s = size * 0.92;
  for (const p of pixels) {
    ctx.fillStyle = `rgb(${p.rgb.map(Math.round).join(" ")})`;
    ctx.fillRect(p.px + (p.x - p.px) * blend - s / 2, p.py + (p.y - p.py) * blend - s / 2, s, s);
  }
};

/** Canvas and SVG never show the name at the same time. */
const showCanvas = (on: boolean) => {
  canvas.hidden = !on;
  stage.classList.toggle("live", on);
};

const frame = (now: number) => {
  acc = Math.min(acc + now - last, STEP * 8); // no catch-up after a background tab
  last = now;
  let moving = true;
  while (acc >= STEP) {
    moving = simulate();
    acc -= STEP;
  }
  draw(acc / STEP);
  if (moving) return void requestAnimationFrame(frame);
  running = false;
  showCanvas(false);
};

const start = () => {
  if (still.matches) {
    // No movement: swap straight to the picture, or back to the name.
    const cells = scene?.(2, columns);
    byX.forEach((p, i) => {
      const cell = cells?.[order[i]];
      p.x = p.px = cell ? origin.x + (cell[0] + 0.46) * size : p.hx;
      p.y = p.py = cell ? origin.y + (cell[1] + 0.46) * size : p.hy;
      p.rgb = [...(cell?.[2] ? (cell[2] === "dim" ? dim : hex(cell[2])) : fg)];
    });
    draw(1);
    showCanvas(Boolean(scene));
    return;
  }
  if (running) return;
  running = true;
  for (const p of pixels) p.rgb = [...fg];
  last = performance.now();
  acc = 0;
  draw(1);
  showCanvas(true);
  requestAnimationFrame(frame);
};

const heal = () => {
  clearTimeout(healTimer);
  for (const p of pixels) p.loose = false;
};

const show = (next: Scene | null) => {
  clearTimeout(leaveTimer);
  scene = next && centered(next, columns);
  sceneTime = 0;
  if (scene) {
    heal();
    // Match left to right so paths don't cross; spare pixels double up.
    const cells = scene(0, columns);
    const sorted = cells.map((_, i) => i).sort((a, b) => cells[a][0] - cells[b][0]);
    order = byX.map((_, i) => sorted[Math.floor((i * sorted.length) / byX.length)]);
  }
  start();
};

const knock = (p: Pixel, vx: number, vy: number) => {
  p.loose = true;
  p.px = p.x - vx;
  p.py = p.y - vy;
  clearTimeout(healTimer);
  healTimer = window.setTimeout(heal, 6000);
};

const hit = (x: number, y: number) => {
  if (still.matches || scene) return;
  start();
  const reach = Math.max(size * 4, 28);
  for (const p of pixels) {
    if (p.loose) continue;
    const dx = p.x - x || 0.1;
    const dy = p.y - y || 0.1;
    const d = Math.hypot(dx, dy);
    if (d > reach) continue;
    const speed = size * (0.12 + Math.random() * 0.3);
    knock(p, (dx / d) * speed, (dy / d) * speed - size * 0.12);
  }
};

readColors();
measure();
new ResizeObserver(measure).observe(document.body);
document.fonts.ready.then(measure);

stage.addEventListener("pointerdown", (e) => hit(e.pageX, e.pageY));
stage.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  pointer = { x: e.pageX, y: e.pageY };
  if (e.buttons) hit(e.pageX, e.pageY);
  else if (!still.matches) start();
});
stage.addEventListener("pointerleave", () => (pointer = null));

for (const row of document.querySelectorAll<HTMLElement>("[data-scene]")) {
  const enter = () => {
    clearTimeout(typeTimer);
    typed = "";
    show(SCENES[row.dataset.scene!]);
  };
  const leave = (delay: number) => {
    clearTimeout(leaveTimer);
    leaveTimer = window.setTimeout(() => show(null), delay);
  };
  row.addEventListener("pointerenter", enter);
  // A finger lifts straight away, so give the picture time to be seen.
  row.addEventListener("pointerleave", (e) => leave(e.pointerType === "mouse" ? 120 : 1800));
  row.addEventListener("focus", () => row.matches(":focus-visible") && enter());
  row.addEventListener("blur", () => leave(120));
}

addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Backspace" && typed) typed = typed.slice(0, -1);
  else if (e.key.length === 1 && canType(e.key) && (typed || e.key !== " ")) typed = fitText(typed + e.key, columns);
  else return;
  if (e.key === " ") {
    if (e.target instanceof HTMLElement && e.target.matches("button, summary")) return;
    e.preventDefault(); // it's a space in a word, not a page scroll
  }
  clearTimeout(typeTimer);
  show(typed.trim() ? spell(typed) : null);
  typeTimer = window.setTimeout(() => {
    typed = "";
    show(null);
  }, 2500);
});

/** A blocky circle, `r` blocks in radius, as a clip-path. */
const blob = (x: number, y: number, r: number, block: number, rough: number[]) => {
  const right: string[] = [];
  const left: string[] = [];
  for (let row = -r; row < r; row++) {
    const half = Math.max(0, Math.round(Math.sqrt(r * r - (row + 0.5) ** 2)) - rough[row + rough.length / 2]) * block;
    for (const edge of [row, row + 1]) {
      right.push(`${x + half}px ${y + edge * block}px`);
      left.unshift(`${x - half}px ${y + edge * block}px`);
    }
  }
  return `polygon(${[...right, ...left].join(",") || "0 0"})`;
};

const flipTheme = () => {
  const root = document.documentElement;
  const light = root.dataset.theme !== "light";
  root.dataset.theme = light ? "light" : "dark";
  try {
    localStorage.setItem("theme", root.dataset.theme);
  } catch {}
  readColors();
  start();
  return light;
};

// Light spreads out of the switch in blocks, and drains back into it.
const themeButton = document.querySelector("#theme")!;
themeButton.addEventListener("click", async () => {
  if (still.matches || !document.startViewTransition) return void flipTheme();
  const box = themeButton.getBoundingClientRect();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  let light = false;
  const transition = document.startViewTransition(() => void (light = flipTheme()));
  try {
    await transition.ready;
  } catch {
    return; // skipped, e.g. by a second click; the theme has still changed
  }
  const block = size * 3;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const full = Math.ceil(reach / block) + 3;
  const rough = Array.from({ length: full * 2 }, () => Math.floor(Math.random() * 3));
  const frames = Array.from({ length: 45 }, (_, i) => ({
    clipPath: blob(x, y, Math.round(full * (i / 44) ** 1.6), block, rough),
    easing: "step-end", // hold each frame, so blocks pop in rather than slide
  }));
  const reveal = document.documentElement.animate(light ? frames : frames.reverse(), {
    duration: 750,
    fill: "forwards",
    pseudoElement: `::view-transition-${light ? "new" : "old"}(root)`,
  });
  // Otherwise it stays attached and clips the next change too.
  transition.finished.finally(() => reveal.cancel());
});

fetch(CONTRIBUTIONS)
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then(({ contributions }: { contributions: { count: number }[] }) => {
    counts = contributions.map((day) => day.count);
    measure();
  })
  .catch(() => {}); // keep the build-time numbers

// Left alone, one pixel comes loose. That's the only hint anyone gets.
setTimeout(() => {
  if (running || still.matches || document.hidden || scrollY > size * 4) return;
  start();
  const p = pixels[Math.floor(WORDS[0].cells.length * 0.55)];
  knock(p, size * 0.03, -size * 0.1);
}, 2500);
