// The starlings in the home hero. Plain 2D canvas, no dependencies.
// Each bird follows its nearest neighbours, the flock is drawn to a drifting
// roost, and the pointer acts as the falcon. Pauses off screen, in a hidden tab
// or on request; reduced motion gets one still frame. Nothing runs until the page
// has loaded, and the flock is prepared in short slices to keep the page responsive.
(() => {
  const hero = document.querySelector("[data-flock]");
  const cv = hero && hero.querySelector("canvas");
  const ctx = cv && cv.getContext("2d");
  if (!ctx) return;
  const btn = hero.querySelector("[data-flock-toggle]");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const R = 24, R2 = R * R, SEP2 = 196;
  let W, H, n = 0, cost = 0, count = 0, warming = 0, t = 40, b, falcon = null, seen = true, paused = false, raf = 0, last = 0;

  function size() {
    const w = hero.clientWidth, h = hero.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (w === W && h === H) return;
    W = w; H = h;
    cv.width = w * d; cv.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    // A flying flock follows the roost to its new place; a still one starts again.
    if (!raf) seed(n || (w > 760 ? Math.round(Math.min(1500, w * 0.8)) : 240));
  }

  function roost() {
    const wide = W > 760;
    return [
      W * (wide ? 0.66 : 0.56) + Math.sin(t * 0.23) * W * (wide ? 0.17 : 0.2),
      H * (wide ? 0.33 : 0.27) + Math.sin(t * 0.37 + 1) * H * 0.07,
      Math.sin(t * 0.3) * 40,
    ];
  }

  // Six floats per bird: position, then velocity.
  function seed(k) {
    n = k; b = new Float32Array(n * 6);
    const c = roost();
    for (let i = 0; i < n * 6; i += 6) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random());
      b[i] = c[0] + Math.cos(a) * r * 150;
      b[i + 1] = c[1] + Math.sin(a) * r * 60;
      b[i + 2] = c[2] + (Math.random() - 0.5) * 90;
      b[i + 3] = 1.6 + Math.random(); b[i + 4] = Math.random() - 0.5; b[i + 5] = Math.random() - 0.5;
    }
    if (!warming) setTimeout(warm);
    warming = 150;
  }

  // Let the flock take shape before it is shown, a few milliseconds at a time.
  function warm() {
    const end = performance.now() + 6;
    do step(); while (--warming && performance.now() < end);
    if (warming) { setTimeout(warm); return; }
    draw();
    hero.dataset.flock = "live";
    sync();
  }

  const key = (x, y, z) => ((x + 512) << 20) | ((y + 512) << 10) | (z + 512);

  function step() {
    t += 1 / 60;
    const c = roost(), grid = new Map();
    for (let i = 0; i < n * 6; i += 6) {
      const k = key(Math.floor(b[i] / R), Math.floor(b[i + 1] / R), Math.floor(b[i + 2] / R));
      const cell = grid.get(k);
      if (cell) cell.push(i); else grid.set(k, [i]);
    }
    for (let i = 0; i < n * 6; i += 6) {
      const x = b[i], y = b[i + 1], z = b[i + 2];
      let vx = b[i + 3], vy = b[i + 4], vz = b[i + 5];
      const gx = Math.floor(x / R), gy = Math.floor(y / R), gz = Math.floor(z / R);
      let m = 0, ax = 0, ay = 0, az = 0, px = 0, py = 0, pz = 0, sx = 0, sy = 0, sz = 0;
      for (let o = 0; o < 27; o++) {
        // Own cell first, then the ones around it.
        const q = (o + 13) % 27;
        const cell = grid.get(key(gx + (q % 3) - 1, gy + (((q / 3) | 0) % 3) - 1, gz + ((q / 9) | 0) - 1));
        if (!cell) continue;
        for (let e = 0; e < cell.length; e++) {
          const j = cell[(e + i) % cell.length];
          if (j === i) continue;
          const dx = b[j] - x, dy = b[j + 1] - y, dz = b[j + 2] - z, d = dx * dx + dy * dy + dz * dz;
          if (d > R2) continue;
          if (d < SEP2) { const f = (1 - d / SEP2) / (Math.sqrt(d) + 0.5); sx -= dx * f; sy -= dy * f; sz -= dz * f; }
          if (m === 7) continue; // steer by seven neighbours, avoid all of them
          ax += b[j + 3]; ay += b[j + 4]; az += b[j + 5]; px += dx; py += dy; pz += dz;
          m++;
        }
      }
      if (m) {
        vx += (ax / m - vx) * 0.09 + (px / m) * 0.004 + sx * 0.16;
        vy += (ay / m - vy) * 0.09 + (py / m) * 0.004 + sy * 0.16;
        vz += (az / m - vz) * 0.09 + (pz / m) * 0.004 + sz * 0.16;
      }
      // Home to the roost, plus a slow wind that folds the flock.
      const ex = c[0] - x, ey = c[1] - y, ez = c[2] - z;
      const pull = Math.max(0, Math.hypot(ex / 230, ey / 78, ez / 64) - 0.55) * 0.11;
      const far = Math.hypot(ex, ey, ez) || 1;
      vx += (ex / far) * pull + Math.sin(y * 0.021 + t * 0.9) * 0.028;
      vy += (ey / far) * pull * 1.6 + Math.sin(x * 0.012 - t * 0.7) * 0.03;
      vz += (ez / far) * pull * 1.6 + Math.sin(x * 0.015 + t * 0.5) * 0.026;
      if (falcon) {
        const dx = x - falcon[0], dy = y - falcon[1], d = dx * dx + dy * dy;
        if (d < 16900) { const f = (1 - d / 16900) * 0.55 / (Math.sqrt(d) + 1); vx += dx * f; vy += dy * f; vz += (z < 0 ? -1 : 1) * f * 20; }
      }
      const s = Math.hypot(vx, vy, vz) || 1, k = Math.min(2.9, Math.max(1.5, s)) / s;
      b[i + 3] = vx *= k; b[i + 4] = vy *= k; b[i + 5] = vz *= k;
      b[i] = x + vx; b[i + 1] = y + vy; b[i + 2] = z + vz;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = getComputedStyle(cv).color;
    // Far birds are smaller and fainter.
    for (let layer = 0; layer < 3; layer++) {
      ctx.globalAlpha = 0.5 + layer * 0.22;
      ctx.beginPath();
      for (let i = 0; i < n * 6; i += 6) {
        const z = b[i + 2];
        if ((z < -28 ? 0 : z < 28 ? 1 : 2) !== layer) continue;
        const s = 1 + Math.max(-0.4, Math.min(0.6, z / 160));
        const x = b[i], y = b[i + 1], h = Math.hypot(b[i + 3], b[i + 4]) || 1;
        const ux = b[i + 3] / h, uy = b[i + 4] / h;
        const wing = (0.7 + 1.3 * Math.abs(Math.sin(t * 9 + i))) * s, len = 2.3 * s;
        ctx.moveTo(x + ux * len, y + uy * len);
        ctx.lineTo(x - ux * len * 0.5 - uy * wing, y - uy * len * 0.5 + ux * wing);
        ctx.lineTo(x - ux * len * 0.5 + uy * wing, y - uy * len * 0.5 - ux * wing);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 15) return; // 60 steps a second at most, also on 120 Hz screens
    const slow = now - last > 28 && now - last < 100;
    last = now;
    const begin = performance.now();
    step();
    if (slow) step(); // keep the flight speed at 30 frames a second
    draw();
    // Slow device: let some birds go rather than drop frames.
    cost += performance.now() - begin;
    if (++count === 40) {
      if (cost / count > 7 && n > 160) n = Math.max(160, Math.round(n * 0.8));
      cost = count = 0;
    }
  }

  function sync() {
    const run = !warming && seen && !paused && !still.matches && !document.hidden;
    if (run && !raf) raf = requestAnimationFrame(frame);
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  hero.addEventListener("pointermove", (e) => {
    const r = cv.getBoundingClientRect();
    falcon = [e.clientX - r.left, e.clientY - r.top];
  }, { passive: true });
  hero.addEventListener("pointerleave", () => { falcon = null; });
  btn.addEventListener("click", () => {
    paused = !paused;
    btn.textContent = paused ? "Resume" : "Pause";
    sync();
  });
  document.addEventListener("visibilitychange", sync);
  still.addEventListener("change", sync);
  new MutationObserver(() => { if (!raf && !warming) draw(); }).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  function start() {
    size();
    new ResizeObserver(size).observe(hero);
    new IntersectionObserver((e) => { seen = e[0].isIntersecting; sync(); }).observe(hero);
  }
  if (document.readyState === "complete") start();
  else addEventListener("load", () => setTimeout(start), { once: true });
})();
