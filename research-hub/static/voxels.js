"use strict";
// A tiny isometric block renderer, and the small block pieces used around the page.
const Voxels = (() => {
  // Repeatable random numbers, so the world looks the same on every visit.
  function random(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return h >>> 0;
  }
  function shade(hex, amount) { // amount below 0 darkens, above 0 lightens
    const target = amount < 0 ? 12 : 255;
    const k = Math.abs(amount);
    return "rgb(" + [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16);
      return Math.round(v + (target - v) * k);
    }).join(",") + ")";
  }

  class Model {
    constructor() { this.cells = new Map(); }
    set(x, y, z, color) { this.cells.set(`${x},${y},${z}`, { x, y, z, color }); return this; }
    has(x, y, z) { return this.cells.has(`${x},${y},${z}`); }
    box(x0, x1, y0, y1, z0, z1, color) {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
        this.set(x, y, z, typeof color === "function" ? color(x, y, z) : color);
      }
      return this;
    }
  }

  // u is half the width of one block in pixels; (ox, oy) is where block 0,0,0 sits.
  function draw(ctx, model, u, ox, oy, { edge = 0.16 } = {}) {
    const face = (points, color, line) => {
      ctx.beginPath();
      points.forEach(([x, y], i) => ctx[i ? "lineTo" : "moveTo"](x, y));
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(0.6, u * 0.045);
      ctx.fill();
      ctx.stroke();
    };
    const cells = [...model.cells.values()].sort((a, b) => a.x + a.y + a.z - (b.x + b.y + b.z));
    for (const { x, y, z, color } of cells) {
      const cx = ox + (x - y) * u;
      const cy = oy + (x + y) * u * 0.5 - z * u * 1.08;
      const h = u * 1.08;
      const top = shade(color, 0.2), left = color, right = shade(color, -0.3);
      const line = (amount) => edge ? shade(color, amount) : null;
      if (!model.has(x, y, z + 1)) face([[cx, cy - u / 2], [cx + u, cy], [cx, cy + u / 2], [cx - u, cy]], top, line(0.2 + edge) || top);
      if (!model.has(x, y + 1, z)) face([[cx - u, cy], [cx, cy + u / 2], [cx, cy + u / 2 + h], [cx - u, cy + h]], left, line(-edge) || left);
      if (!model.has(x + 1, y, z)) face([[cx + u, cy], [cx, cy + u / 2], [cx, cy + u / 2 + h], [cx + u, cy + h]], right, line(-0.3 - edge) || right);
    }
  }

  function prepare(canvas, width, height) {
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.lineJoin = "round";
    return ctx;
  }

  const BLUES = ["#1f46c9", "#2450d6", "#1b3fb6", "#2b59e0"];
  const STONES = ["#2b2d3a", "#383a49", "#454858", "#565a6b", "#30323f", "#6d7183"];

  function cat() {
    const fur = "#eff0f4", m = new Model();
    m.box(0, 3, 0, 4, 0, 4, fur).box(0, 0, 5, 5, 0, 1, fur).box(3, 3, 5, 5, 0, 1, fur);
    m.box(4, 4, 0, 0, 0, 0, fur).box(5, 5, 0, 1, 0, 3, fur);
    m.box(-1, 4, 2, 6, 5, 9, fur);
    for (const x of [-1, 4]) m.box(x, x, 4, 4, 10, 11, fur);
    m.set(0, 6, 7, "#1c1d27").set(3, 6, 7, "#1c1d27").set(1, 6, 6, "#e59a92").set(2, 6, 6, "#e59a92");
    m.box(0, 3, 4, 4, 4, 4, "#3f6ce8");
    return m;
  }

  function fit(canvas, model, u, { headroom = 0, after, ...options } = {}) { // a canvas exactly as big as the model
    const xs = [], ys = [];
    for (const { x, y, z } of model.cells.values()) {
      xs.push((x - y - 1) * u, (x - y + 1) * u);
      ys.push((x + y) * u * 0.5 - z * u * 1.08 - u / 2, (x + y) * u * 0.5 - z * u * 1.08 + u * 1.58);
    }
    const left = Math.min(...xs) - 1, top = Math.min(...ys) - 1 - headroom;
    const width = Math.max(...xs) - left + 1, height = Math.max(...ys) - top + 1;
    const ctx = prepare(canvas, width, height);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    draw(ctx, model, u, -left, -top, options);
    if (after) after(ctx, -left, -top);
    return canvas;
  }

  const block = (color, u) => fit(document.createElement("canvas"), new Model().set(0, 0, 0, color), u);

  // A small block sculpture grown from a name, so every lab gets its own mark.
  function emblem(name) {
    const r = random(hash(name)), m = new Model();
    const cells = [];
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) {
      const height = Math.max(x + y === 0 ? 2 : 1, Math.floor(r() * (4.4 - (x + y) * 0.75)));
      for (let z = 0; z < height; z++) { m.set(x, y, z, STONES[Math.floor(r() * 5)]); if (z === height - 1) cells.push([x, y, z]); }
    }
    for (let i = 0; i < 3; i++) m.set(...cells[Math.floor(r() * cells.length)], BLUES[Math.floor(r() * 4)]);
    return fit(document.createElement("canvas"), m, 9);
  }

  // One floating step per class: blue once completed, dark stone while still ahead. The cat waits on the next step.
  function climb(steps, next) {
    const u = 11, r = random(41), m = new Model();
    steps.forEach((done, i) => m.box(i * 2, i * 2 + 1, 0, 2, i * 2, i * 2, () => {
      const colors = done ? BLUES : STONES;
      return colors[Math.floor(r() * colors.length)];
    }));
    const after = (ctx, ox, oy) => {
      if (next < 0) return;
      const x = next * 2 + 0.1, y = 0.1, z = next * 2 + 1;
      draw(ctx, cat(), u * 0.36, ox + (x - y) * u, oy + (x + y) * u * 0.5 - z * u * 1.08 + u * 0.7, { edge: 0.14 });
    };
    return fit(document.createElement("canvas"), m, u, { headroom: 30, after });
  }

  return { climb, emblem, block };
})();
