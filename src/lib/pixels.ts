// Runs the page. The name's pixels rise out of the ground on load, turn into
// whatever is being pointed at, spell what you type, and fall when hit. The
// walker goes wherever you point. Left alone, it tours the year by itself.
import { ground, type RGB, type Year } from "./ground";
import { spread } from "./light";
import { moon } from "./moon";
import { ART, CONTRIBUTIONS, PIXELS, SCENES, WORDS, canType, centered, fitText, spell, type Scene } from "./scenes";

type Pixel = {
  hx: number; hy: number; // home
  x: number; y: number; // centre, in page pixels
  px: number; py: number; // where it came from, as physics tells it (velocity is the difference)
  ox: number; oy: number; // where it really was a step ago, for drawing in between
  tx: number; ty: number; // where it is heading
  goal: RGB;
  wait: number; // steps before it notices a change, so changes ripple
  k: number; // spring stiffness, varied so they don't move as one block
  rgb: RGB;
  loose: boolean;
  held: boolean; // resting on something
  rest: number; // steps spent within a hair of ax, ay
  ax: number; ay: number;
  tired: number; // steps spent leaning on things; tired pixels settle for less
  lean: number; // which way it slips off a perfect stack
};

const STEP = 1000 / 120;
const IDLE = 4000; // before the tour starts
const STOP = 3000; // at each project on the tour
const LINGER = 5000; // on whatever a finger last touched

const root = document.documentElement;
const stage = document.querySelector<HTMLElement>("#stage")!;
const words = [...stage.querySelectorAll("svg")];
const land = document.querySelector<HTMLElement>("#ground")!;
const caption = document.querySelector<HTMLElement>("#caption")!;
const intro = caption.textContent!;
const themeButton = document.querySelector<HTMLElement>("#theme")!;
const barColor = document.querySelector<HTMLMetaElement>("meta[name=theme-color]")!;
const canvas = document.querySelector<HTMLCanvasElement>("#pixels")!;
const ctx = canvas.getContext("2d")!;
const still = matchMedia("(prefers-reduced-motion: reduce)");
// In the order they were started, which is also left to right on the ground.
const projects = [...document.querySelectorAll<HTMLElement>("[data-day]")].sort(
  (a, b) => Number(a.dataset.day) - Number(b.dataset.day),
);

console.log(
  `%c${ART}\n\n%cyou found the console.\nhit my name, type something, or use the arrow keys.\nsay hi → mokshagnareddy45@gmail.com`,
  "font-family:monospace;line-height:1",
  "font-family:monospace;color:#8a8a8a",
);

const pixels: Pixel[] = Array.from({ length: PIXELS }, () => ({
  hx: 0, hy: 0, x: 0, y: 0, px: 0, py: 0, ox: 0, oy: 0, tx: 0, ty: 0, goal: [0, 0, 0], wait: 0,
  k: 0.014 + Math.random() * 0.016, rgb: [0, 0, 0], loose: false,
  held: false, rest: 0, ax: 0, ay: 0, tired: 0, lean: (Math.random() - 0.5) * 0.2,
}));
let byX: Pixel[] = [];
let size = 10;
let dpr = 1;
let origin = { x: 0, y: 0 };
let columns = 76;
let year: Year = JSON.parse(land.dataset.year!);
let pegs: DOMRect[] = [];
let fg: RGB = [255, 255, 255];
let dim: RGB = [61, 61, 61];

let scene: Scene | null = null;
let order: number[] = []; // pixel → cell of the current scene
let sceneTime = 0;
let pointer: { x: number; y: number } | null = null;
let lit: HTMLElement | null = null; // what's being pointed at
let typed = "";
let steer = 0; // arrow keys: -1, 0 or 1
let running = false;
let frozen = false; // while the light changes
let last = 0;
let acc = 0;
let leaveTimer = 0;
let healTimer = 0;
let typeTimer = 0;
let idleTimer = 0;
let touring = false;
let touch = false; // was the last press a finger? (Safari's clicks don't say)
let primed: HTMLElement | null = null; // tapped once, opens on the next tap

// ---------------------------------------------------------------- measuring

const parsed = new Map<string, RGB>();
const hex = (color: string): RGB => {
  let rgb = parsed.get(color);
  if (!rgb) {
    const n = parseInt(color.slice(1), 16);
    parsed.set(color, (rgb = [n >> 16, (n >> 8) & 255, n & 255]));
  }
  return rgb;
};
const paintOf = (color?: string) => (!color ? fg : color === "dim" ? dim : hex(color));

const readColors = () => {
  const css = getComputedStyle(root);
  const read = (name: string) => hex(css.getPropertyValue(name).trim());
  fg = read("--fg");
  dim = read("--unlit");
  ground.colors = { fg, soft: read("--soft"), earth: read("--ground"), light: root.dataset.theme === "light" };
  for (const pin of ground.pins) {
    const color = SCENES[pin.name](2, 76).find(([, , c]) => c && c !== "dim")?.[2];
    pin.color = paintOf(color);
  }
  ground.stacks.forEach((s, i) => (s.rgb = [...ground.tint(s, i)]));
};

const pageRect = (el: Element) => {
  const r = el.getBoundingClientRect();
  return new DOMRect(r.x + scrollX, r.y + scrollY, r.width, r.height);
};

const measure = (grow = false) => {
  dpr = Math.min(devicePixelRatio || 1, 3);
  canvas.width = document.body.clientWidth * dpr;
  canvas.height = document.body.clientHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const box = pageRect(stage);
  const rects = words.map(pageRect);
  const old = size;
  size = rects[0].width / WORDS[0].cols;
  origin = { x: box.x, y: box.y };
  columns = Math.round(box.width / size);
  if (old !== size) heal();

  let i = 0;
  WORDS.forEach((word, w) => {
    for (const [x, y] of word.cells) {
      const p = pixels[i++];
      const home = [rects[w].x + (x + 0.46) * size, rects[w].y + (y + 0.46) * size];
      if ((!running && !p.loose) || old !== size) [p.x, p.y] = [p.px, p.py] = [p.tx, p.ty] = home;
      [p.hx, p.hy] = home;
    }
  });
  byX = [...pixels].sort((a, b) => a.hx - b.hx);
  // One bumper per line of names: pixels got wedged in the gaps between words.
  pegs = [];
  for (const r of [...document.querySelectorAll("[data-peg]")].map(pageRect)) {
    const line = pegs.at(-1);
    if (line && Math.abs(line.y - r.y) < 2) line.width = r.right - line.x;
    else pegs.push(r);
  }

  const g = pageRect(land);
  ground.layout(size, g.width, g.bottom, year, grow);
  if (!running) {
    ground.walker.y = ground.top(ground.walker.x);
    draw(1);
  }
};

// ------------------------------------------------------------------ physics

/** Loose pixels that have stopped are frozen, or a pile shivers forever. */
const asleep = (p: Pixel) => p.rest >= 20;
/** How far it may wobble, in pixels of the name, and still count as stopped. */
const slack = (p: Pixel) => 0.1 + Math.min(p.tired, 180) * 0.004;
const speed = (p: Pixel) => Math.hypot(p.x - p.px, p.y - p.py);

/** Pushes loose pixels apart, lands them, and lets the ones that stop sleep. */
const settle = (right: number) => {
  const loose = pixels.filter((p) => p.loose);
  for (const p of loose) p.held = false;
  // ponytail: O(n²) pair checks, fine for the 179 pixels in the name.
  for (let i = 0; i < loose.length; i++) {
    for (let j = i + 1; j < loose.length; j++) {
      const a = loose[i];
      const b = loose[j];
      const dx = b.x - a.x + b.lean - a.lean;
      const dy = b.y - a.y;
      if (Math.abs(dx) > size * 1.1 || Math.abs(dy) > size * 1.1) continue;
      const d = Math.hypot(dx, dy) || 1;
      if (d < size * 1.05) {
        // Held up by what's below, or wedged against what's beside.
        if (dy > -size / 2) a.held = true;
        if (dy < size / 2) b.held = true;
      }
      if (d >= size) continue;
      if (asleep(a) && speed(b) > size * slack(a) * 0.6) a.rest = 0;
      if (asleep(b) && speed(a) > size * slack(b) * 0.6) b.rest = 0;
      const wa = asleep(a) ? 0 : 1;
      const wb = asleep(b) ? 0 : 1;
      if (!wa && !wb) continue;
      const push = ((size - d) / d) * (0.8 / (wa + wb));
      // Touching pixels drag on each other, which is what calms a pile down.
      const rx = (b.x - b.px - a.x + a.px) * 0.12;
      const ry = (b.y - b.py - a.y + a.py) * 0.12;
      a.px -= rx * wa;
      a.py -= ry * wa;
      b.px += rx * wb;
      b.py += ry * wb;
      a.x -= dx * push * wa;
      a.y -= dy * push * wa;
      b.x += dx * push * wb;
      b.y += dy * push * wb;
    }
  }
  for (const p of loose) {
    collide(p, size / 2, right);
    if (p.held) p.tired++;
    if (Math.hypot(p.x - p.ax, p.y - p.ay) > size * slack(p) || !p.held) {
      p.ax = p.x;
      p.ay = p.y;
      p.rest = 0;
    } else if (!asleep(p)) p.rest++;
    if (asleep(p)) [p.px, p.py] = [p.x, p.y];
  }
};

const collide = (p: Pixel, r: number, right: number) => {
  if (asleep(p) && !ground.walker.speed) return void (p.held ||= p.y + r > ground.top(p.x) - size * 0.05);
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
      // Text is a bumper, not a shelf: whatever lands rolls outwards off the line.
      p.y -= up;
      p.py = p.y + vy * 0.35;
      p.px = p.x - vx - Math.sign(p.x - right / 2 || 1) * size * 0.02;
    } else if (depth === down) {
      p.y += down;
      p.py = p.y + vy * 0.35;
    } else {
      p.x += depth === l ? -l : rr;
      p.px = p.x + vx * 0.4;
    }
  }

  // The walker boots whatever is in the way.
  const w = ground.walker;
  if (w.speed && speed(p) < size * 0.1 && Math.abs(p.x - w.x) < size * 1.9 && Math.abs(p.y - w.y + size * 1.5) < size * 2) {
    p.rest = p.tired = 0;
    p.px = p.x - Math.sign(w.speed) * size * (0.12 + Math.random() * 0.12);
    p.py = p.y + size * (0.08 + Math.random() * 0.12);
    return;
  }

  if (p.x < r || p.x > right - r) {
    p.x = Math.min(Math.max(p.x, r), right - r);
    p.px = p.x + vx * 0.4;
  }
  // Cliffs first (from the side), then the floor of the column it's over.
  for (const side of [-1, 1]) {
    const edge = p.x + side * r;
    const top = ground.top(edge);
    if (p.y + r > top + size * 0.6 && p.oy + r > top && top < ground.top(p.x)) {
      const wall = (Math.floor(edge / size) + (side < 0 ? 1 : 0)) * size - side * r;
      p.x += (wall - p.x) * 0.35; // eased, or it pops sideways as it drops in
      p.px = p.x;
      p.held = true;
    }
  }
  const floor = ground.top(p.x);
  if (p.y + r > floor) {
    p.y = floor - r;
    p.py = p.y + (vy > size * 0.05 ? vy * 0.3 : 0); // no endless tiny bounces
    p.px = p.x - vx * 0.9;
  }
  if (p.y + r > floor - size * 0.05) p.held = true;
};

const simulate = () => {
  const right = document.body.clientWidth;
  if (steer) ground.walk(ground.walker.x + steer * size * 8, 0.75);
  let moving = ground.step(right) || Boolean(scene) || steer !== 0;

  const cells = scene?.(sceneTime, columns);
  sceneTime += STEP / 1000;
  const reach = size * 7;
  byX.forEach((p, i) => {
    const cell = cells?.[order[i]];
    const waiting = p.wait > 0;
    if (waiting) p.wait--;
    else p.goal = paintOf(cell?.[2]);
    for (let c = 0; c < 3; c++) p.rgb[c] += (p.goal[c] - p.rgb[c]) * 0.09;

    let vx = p.x - p.px;
    let vy = p.y - p.py;
    p.ox = p.px = p.x;
    p.oy = p.py = p.y;
    if (p.loose) {
      if (asleep(p)) return;
      moving = true;
      p.x += vx * 0.997;
      p.y += vy * 0.997 + size * 0.0085;
      return;
    }
    if (!waiting) {
      p.tx = cell ? origin.x + (cell[0] + 0.46) * size : p.hx;
      p.ty = cell ? origin.y + (cell[1] + 0.46) * size : p.hy;
    }
    let { tx, ty } = p;
    if (!cell && !waiting && pointer) {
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
    // Land exactly, or neighbours round to different sides and letters look ragged.
    if (Math.abs(p.x - tx) + Math.abs(p.y - ty) + Math.abs(vx) + Math.abs(vy) < 0.15) {
      p.x = p.px = tx;
      p.y = p.py = ty;
    }
    if (p.x !== p.hx || p.y !== p.hy) moving = true;
  });

  settle(right);
  return moving;
};

const snap = (n: number) => Math.round(n * dpr) / dpr;

const draw = (blend: number) => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ground.draw(ctx, snap);
  const s = size * 0.92;
  for (const p of pixels) {
    ctx.fillStyle = `rgb(${p.rgb.map(Math.round).join(" ")})`;
    ctx.fillRect(snap(p.ox + (p.x - p.ox) * blend - s / 2), snap(p.oy + (p.y - p.oy) * blend - s / 2), s, s);
  }
};

const frame = (now: number) => {
  acc = frozen ? 0 : Math.min(acc + now - last, STEP * 8); // no catch-up after a background tab
  last = now;
  let moving = true;
  while (acc >= STEP) {
    moving = simulate();
    acc -= STEP;
  }
  if (steer) visit(ground.walker.x, false);
  draw(acc / STEP);
  running = moving;
  if (moving) requestAnimationFrame(frame);
};

const start = () => {
  if (still.matches) {
    // No movement: swap straight to the picture, or back to the name.
    const cells = scene?.(2, columns);
    byX.forEach((p, i) => {
      const cell = cells?.[order[i]];
      p.x = p.px = cell ? origin.x + (cell[0] + 0.46) * size : p.hx;
      p.y = p.py = cell ? origin.y + (cell[1] + 0.46) * size : p.hy;
      p.rgb = [...paintOf(cell?.[2])];
    });
    const w = ground.walker;
    if (w.goal !== null) w.x = Math.min(Math.max(w.goal, size * 1.5), document.body.clientWidth - size * 1.5);
    w.goal = null;
    w.y = ground.top(w.x);
    ground.stacks.forEach((s, i) => (s.rgb = [...ground.tint(s, i)]));
    for (const pin of ground.pins) pin.up = ground.lift(pin);
    draw(1);
    return;
  }
  if (running) return;
  running = true;
  last = performance.now();
  acc = 0;
  requestAnimationFrame(frame);
};

// ----------------------------------------------------------- what's showing

const heal = () => {
  clearTimeout(healTimer);
  for (const p of pixels) p.loose = false;
};

const say = (text: string, fade = true) => {
  if (caption.textContent === text) return;
  caption.textContent = text;
  if (fade && !still.matches) caption.animate({ opacity: [0, 1] }, { duration: 260, easing: "ease-out" });
};

/** Changes ripple outwards from page position `from`; without one, all at once. */
const show = (next: Scene | null, from?: number) => {
  clearTimeout(leaveTimer);
  for (const p of pixels) p.wait = from === undefined ? 0 : (Math.abs(p.x - from) / size) * 0.45 + Math.random() * 5;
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

/** Everything that happens when something is pointed at; null undoes it. */
const point = (el: HTMLElement | null, walk = true) => {
  lit?.classList.remove("on");
  lit = el;
  if (primed !== el) primed = null;
  el?.classList.add("on");
  if (walk) {
    // Pointing at a link, or at nothing: either way, not at the ground.
    ground.hover = -1;
    land.classList.remove("pinned");
  }
  say(el?.dataset.about ?? intro);
  const name = el?.dataset.scene ?? "";
  const box = el && pageRect(el);
  const x = box ? box.x + box.width / 2 : origin.x + (columns * size) / 2;
  const pin = ground.pinX(name);
  ground.raised = pin ? name : "";
  ground.paint(name === "github", x);
  if (el && walk) ground.walk(pin ?? x);
  // Walking past a pin shouldn't tidy up the mess on the floor.
  if (el && !walk && pixels.some((p) => p.loose)) return;
  show(SCENES[name] ?? null, pin && !walk ? pin : x);
};

/** Looks at the ground at page x: a project if there's a pin, else what day it was. */
const visit = (x: number, walk = true) => {
  const { column, pin, text } = ground.at(x);
  ground.hover = column;
  land.classList.toggle("pinned", Boolean(pin));
  const el = pin ? projects.find((p) => p.dataset.scene === pin)! : null;
  if (el !== lit) point(el, false);
  if (!el) say(text, false);
  if (walk) ground.walk(x);
  start();
};

const knock = (p: Pixel, vx: number, vy: number) => {
  p.loose = true;
  p.rest = p.tired = 0;
  p.px = p.x - vx;
  p.py = p.y - vy;
  clearTimeout(healTimer);
  healTimer = window.setTimeout(() => {
    heal();
    start();
  }, 6000);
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

// -------------------------------------------------------------------- input

addEventListener("pointerdown", (e) => (touch = e.pointerType !== "mouse"), { capture: true });
stage.addEventListener("pointerdown", (e) => hit(e.pageX, e.pageY));
stage.addEventListener("pointermove", (e) => {
  pointer = { x: e.pageX, y: e.pageY };
  if (e.buttons) hit(e.pageX, e.pageY);
  else if (!still.matches) start();
});
stage.addEventListener("pointerleave", () => (pointer = null));

const stopTyping = () => {
  clearTimeout(typeTimer);
  typed = "";
};
// A finger lifts straight away, so give the picture time to be seen.
const linger = (e: PointerEvent) => leave(e.pointerType === "mouse" ? 120 : LINGER);
/** Fingers can't hover, so a first tap shows and the second opens. */
const onlyShows = (el: HTMLElement) => {
  if (!touch || primed === el) return false;
  primed = el;
  caption.ariaLive = "polite";
  say(`${el.dataset.about}\nTap again to open.`, false);
  return true;
};
const leave = (delay: number) => {
  clearTimeout(leaveTimer);
  leaveTimer = window.setTimeout(() => frozen || point(null), delay);
};

for (const el of document.querySelectorAll<HTMLElement>("[data-scene]")) {
  const enter = () => {
    stopTyping();
    stopTour(false);
    point(el);
  };
  el.addEventListener("pointerenter", enter);
  el.addEventListener("pointerleave", linger);
  if (el !== themeButton) el.addEventListener("click", (e) => e.detail && onlyShows(el) && e.preventDefault());
  el.addEventListener("focus", () => el.matches(":focus-visible") && enter());
  el.addEventListener("blur", () => leave(120));
}

const lookAtGround = (e: PointerEvent) => {
  stopTyping();
  stopTour(false);
  clearTimeout(leaveTimer);
  visit(e.pageX);
};
land.addEventListener("pointermove", lookAtGround);
land.addEventListener("pointerdown", lookAtGround);
land.addEventListener("pointerleave", linger);
land.addEventListener("click", () => {
  if (lit instanceof HTMLAnchorElement && !onlyShows(lit)) open(lit.href, "_blank", "noopener");
  else ground.jump();
});

const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key in ARROWS && !still.matches) {
    stopTyping();
    clearTimeout(leaveTimer);
    steer = ARROWS[e.key];
    return start();
  }
  if (e.key === "ArrowUp") {
    ground.jump();
    return start();
  }
  if (e.key === "Backspace" && typed) typed = typed.slice(0, -1);
  else if (e.key.length === 1 && canType(e.key) && (typed || e.key !== " ")) typed = fitText(typed + e.key, columns);
  else return;
  if (e.key === " ") {
    if (e.target instanceof HTMLElement && e.target.matches("button")) return;
    e.preventDefault(); // it's a space in a word, not a page scroll
  }
  clearTimeout(typeTimer);
  if (lit) point(null);
  show(typed.trim() ? spell(typed) : null);
  typeTimer = window.setTimeout(() => {
    typed = "";
    show(null);
  }, 2500);
});
addEventListener("keyup", (e) => {
  if (!(e.key in ARROWS) || !steer) return;
  steer = 0;
  ground.walk(ground.walker.x);
  leave(2200);
});
addEventListener("blur", () => (steer = 0));

// --------------------------------------------------------------------- tour

// Like an arcade cabinet: left alone, it walks the year from the start, stops
// at every project, then jumps for joy hard enough to bring the name down, and
// goes round again. Any input stops it.
const tour = () => {
  if (scene || document.hidden || scrollY > size * 4) return rest();
  touring = true;
  caption.ariaLive = "off";
  const stop = (i: number) => {
    if (!touring) return;
    if (i < projects.length) {
      ground.walk(ground.pinX(projects[i].dataset.scene!)!, 0.45, () => {
        point(projects[i], false);
        idleTimer = window.setTimeout(() => stop(i + 1), STOP);
      });
      return start();
    }
    point(null);
    ground.walk(document.body.clientWidth, 0.45, () => {
      ground.jump();
      idleTimer = window.setTimeout(() => {
        touring = false;
        for (const p of pixels) knock(p, (Math.random() - 0.5) * size * 0.3, -Math.random() * size * 0.3);
        rest(); // and round again
        start();
      }, 430);
    });
    start();
  };
  ground.walk(0, 1.4, () => stop(0));
  start();
};
const rest = () => {
  clearTimeout(idleTimer);
  if (!still.matches) idleTimer = window.setTimeout(tour, IDLE);
};
const stopTour = (reset = true) => {
  if (touring) {
    touring = false;
    ground.walk(ground.walker.x);
    if (reset) point(null);
  }
  rest();
};
for (const type of ["pointermove", "pointerdown", "keydown", "scroll", "focusin"]) {
  addEventListener(type, () => stopTour(), { passive: true });
}

// ------------------------------------------------------------- light switch

const tonight = moon(Date.now());
for (const dot of themeButton.querySelectorAll<SVGRectElement>("[data-disc]")) {
  dot.classList.toggle("lit", tonight.lit(dot.x.baseVal.value / 4.5, dot.y.baseVal.value / 4.5));
}
const labelSwitch = () => {
  const light = root.dataset.theme === "light";
  themeButton.ariaLabel = light ? "Lights off" : "Lights on";
  themeButton.dataset.about = light ? "Lights off?" : `Tonight's moon is ${Math.round(tonight.full * 100)}% full. Lights on?`;
};
labelSwitch();

const flipTheme = () => {
  const light = root.dataset.theme !== "light";
  root.dataset.theme = light ? "light" : "dark";
  try {
    localStorage.setItem("theme", root.dataset.theme);
  } catch {}
  readColors();
  barColor.content = getComputedStyle(root).getPropertyValue("--bg").trim();
  labelSwitch();
  for (const p of pixels) {
    p.rgb = [...fg];
    p.goal = fg; // or it fades to the old colour first
  }
  draw(1); // so the snapshot of the new page has the new colours
  return light;
};

// Light spreads out of the moon, and drains back the same way. Clicking again
// half way turns it around.
let sweep: Animation | null = null;
// The browser covers the page while the light moves, so the moon can't be
// pressed itself; go by where the press landed. (Safari sends no click for it.)
addEventListener("pointerdown", (e) => {
  if (!sweep || themeButton.contains(e.target as Node)) return;
  const box = themeButton.getBoundingClientRect();
  if (e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom) sweep.reverse();
});
themeButton.addEventListener("click", async () => {
  if (sweep) return sweep.reverse();
  if (frozen) return; // clicked again before it even started
  if (still.matches || !document.startViewTransition) {
    flipTheme();
    if (lit === themeButton) say(themeButton.dataset.about!);
    return;
  }
  frozen = true; // both sides of the edge have to line up
  root.classList.add("flipping");
  for (const fade of caption.getAnimations()) fade.finish();
  let light = false;
  const transition = document.startViewTransition(() => void (light = flipTheme()));
  try {
    await transition.ready;
    const layer = `::view-transition-${light ? "new" : "old"}(root)`;
    const box = themeButton.getBoundingClientRect();
    const { height } = getComputedStyle(root, layer);
    const tall = Math.max(parseFloat(height) || 0, innerHeight);
    // Chrome on Android counts the space behind its address bar as page.
    const bar = /Android/.test(navigator.userAgent) ? tall - innerHeight : 0;
    const lamp = { x: box.x + box.width / 2, y: box.y + box.height / 2 + bar, radius: Math.hypot(box.width, box.height) / 2 };
    const grid = { x: snap(pixels[0].hx - 0.46 * size - scrollX), y: snap(pixels[0].hy - 0.46 * size - scrollY + bar) };
    const shapes = spread(lamp, innerWidth, tall, size * 2, grid, 40);
    if (!light) shapes.reverse();
    // This only keeps time. Animating clip-path itself goes through the GPU in
    // Chrome, which cuts the shape to a quarter of the page on Retina screens.
    sweep = root.animate([{ opacity: 1 }, { opacity: 1 }], {
      duration: 550 + Math.hypot(innerWidth, tall) * 0.3, // about the same pace on any screen
      fill: "both",
      pseudoElement: layer,
    });
    const follow = () => {
      if (!sweep) return;
      const at = sweep.effect!.getComputedTiming().progress ?? 0;
      root.style.setProperty("--light", shapes[Math.floor(at * (shapes.length - 1))]);
      requestAnimationFrame(follow);
    };
    follow();
    await sweep.finished;
  } catch {
    // Cut short, by a resize for example. The theme has still changed.
  }
  if (sweep && sweep.playbackRate < 0) flipTheme(); // turned around, so put it back
  const done = sweep;
  sweep = null;
  await transition.finished.catch(() => {});
  done?.cancel();
  root.style.removeProperty("--light");
  root.classList.remove("flipping");
  frozen = false;
  start();
  // The words wait for the light. Safari takes a moment to
  // notice what's under the mouse again.
  setTimeout(() => {
    if (lit !== themeButton) return;
    if (touch || themeButton.matches(":hover, :focus-visible")) say(themeButton.dataset.about!);
    else point(null);
  }, 250);
});

// ------------------------------------------------------------------ opening

ground.pins = projects.map((el) => ({
  name: el.dataset.scene!, day: Number(el.dataset.day), color: fg, column: 0, up: 3,
}));
readColors();
for (const p of pixels) p.rgb = [...fg];
measure(!still.matches);

// The year grows from left to right, gives up its pixels to spell the name, and
// someone walks in and stops at whatever is being built right now.
const now = () => ground.walk(ground.pinX("musico")!, 0.8);
if (still.matches) {
  now();
} else {
  const right = document.body.clientWidth;
  for (const p of pixels) {
    p.x = p.px = p.tx = (Math.floor((Math.random() * right) / size) + 0.5) * size;
    p.y = p.py = p.ty = ground.base + size;
    p.goal = fg;
    p.wait = 15 + (p.x / right) * 75 + Math.random() * 25;
  }
  ground.walker.y = ground.base - size;
  setTimeout(() => {
    now();
    start();
  }, 1100);
}
start();
stage.classList.add("live");
canvas.hidden = false;
root.classList.remove("intro");
rest();

new ResizeObserver(() => measure()).observe(document.body);
document.fonts.ready.then(() => measure());

fetch(CONTRIBUTIONS)
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then(({ contributions }: { contributions: { date: string; count: number }[] }) => {
    const shift = Math.round((Date.parse(contributions.at(-1)!.date) - Date.parse(year.end)) / 864e5);
    const longer = contributions.length - year.counts.length;
    for (const pin of ground.pins) pin.day += longer - shift; // the window moved on
    year = { end: contributions.at(-1)!.date, counts: contributions.map((day) => day.count) };
    measure(true);
    start();
  })
  .catch(() => {}); // keep the build-time numbers
