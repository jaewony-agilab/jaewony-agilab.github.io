/* Jaewon Youm, personal site.
 * Background: a grid of "taxels" (tactile pixels). The pointer presses on it,
 * pressure shows as a heatmap, and the markers get dragged sideways like the
 * marker dots on a GelSight pad. Also: letters you can push, eyes that watch,
 * and a jelly cursor that clings to links.
 */
(() => {
  const root = document.documentElement;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (fine) document.body.classList.add("has-cursor");
  else document.body.classList.add("has-touch");

  document.getElementById("year").textContent = new Date().getFullYear();

  /* ---------- small link chores ---------- */
  document.querySelectorAll("[data-email]").forEach((a) => {
    const [u, d] = a.dataset.email.split("|");
    a.href = "mailto:" + u + "@" + d;   // assembled at runtime to dodge scrapers
  });
  document.querySelectorAll("[data-todo]").forEach((a) =>
    a.addEventListener("click", (e) => e.preventDefault())
  );

  /* ---------- pointer state ---------- */
  const P = { x: -999, y: -999, vx: 0, vy: 0, down: false, inside: false };
  let lastMove = 0;
  addEventListener("pointermove", (e) => {
    const now = performance.now();
    const dt = Math.max(8, now - lastMove);
    if (P.inside) {
      P.vx = ((e.clientX - P.x) / dt) * 16;
      P.vy = ((e.clientY - P.y) / dt) * 16;
    }
    P.x = e.clientX; P.y = e.clientY; P.inside = true; lastMove = now;
  }, { passive: true });
  const hint = document.querySelector(".hint");
  if (hint && !fine) hint.textContent = "psst: touch & drag anywhere";
  addEventListener("pointerdown", (e) => {
    // pressing on empty paper shouldn't start a text selection
    if (fine && !e.target.closest("p, h2, h3, li, a, footer, .card")) e.preventDefault();
    P.down = true; P.x = e.clientX; P.y = e.clientY; P.inside = true;
    ripples.push({ x: e.clientX, y: e.clientY + scrollY, t: 0 });
  });
  addEventListener("pointerup", () => { P.down = false; if (!fine) P.inside = false; });
  addEventListener("pointercancel", () => { P.down = false; if (!fine) P.inside = false; });
  document.addEventListener("pointerleave", () => (P.inside = false));
  addEventListener("blur", () => (P.inside = false));

  /* ---------- taxel grid ---------- */
  const cv = document.getElementById("taxels");
  const ctx = cv.getContext("2d");
  const GAP = 24;
  let W, H, cols, rows, pres, ox, oy, dpr, presses = 0;
  const ripples = [];
  const counter = document.getElementById("presses");

  function sizeGrid() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(W / GAP) + 1;
    rows = Math.ceil(H / GAP) + 2;
    pres = new Float32Array(cols * rows);
    ox = new Float32Array(cols * rows);
    oy = new Float32Array(cols * rows);
  }
  sizeGrid();
  addEventListener("resize", sizeGrid);

  /* ---------- text mask ----------
   * Tight boxes around every line of text (page coordinates), so the grid and
   * the cursor can back off and stay out of the way of reading.
   */
  const TEXT = ".kicker, .name .word, .tagline, .hint, section h2, section p, .timeline li, footer";
  const PAD = 6, SOFT = 14;          // breathing room, then a soft fade edge
  let mask = [];
  function measureMask() {
    const out = [];
    const range = document.createRange();
    document.querySelectorAll(TEXT).forEach((el) => {
      range.selectNodeContents(el);
      for (const r of range.getClientRects()) {
        if (r.width < 2 || r.height < 2) continue;
        const top = r.top + scrollY, bot = r.bottom + scrollY;
        // merge pieces that sit on the same line
        const prev = out[out.length - 1];
        if (prev && Math.abs(prev.t - top) < 4 && r.left - prev.r < 24) {
          prev.r = Math.max(prev.r, r.right); prev.b = Math.max(prev.b, bot);
        } else out.push({ l: r.left, r: r.right, t: top, b: bot });
      }
    });
    // cards have their own background: treat the whole card as text
    document.querySelectorAll(".card").forEach((el) => {
      const r = el.getBoundingClientRect();
      out.push({ l: r.left, r: r.right, t: r.top + scrollY, b: r.bottom + scrollY });
    });
    mask = out;
  }
  addEventListener("resize", measureMask);
  addEventListener("load", measureMask);
  document.fonts && document.fonts.ready.then(measureMask);
  setTimeout(measureMask, 1500);
  measureMask();

  // 1 = open paper, FLOOR = right on top of text
  const FLOOR = 0.12;
  function openness(x, py, rects = mask) {
    let f = 1;
    for (const m of rects) {
      const dx = Math.max(m.l - PAD - x, 0, x - m.r - PAD);
      const dy = Math.max(m.t - PAD - py, 0, py - m.b - PAD);
      const d = Math.hypot(dx, dy);
      if (d < SOFT) {
        const v = FLOOR + (1 - FLOOR) * (d / SOFT);
        if (v < f) f = v;
      }
    }
    return f;
  }

  // pressure → colour: faint ink → accent orange → hot yellow, scaled by openness
  function heat(p, f) {
    if (p < 0.5) {
      const t = p / 0.5;
      return `rgba(${22 + t * 233 | 0},${21 + t * 56 | 0},${19 + t * 9 | 0},${(0.16 + t * 0.7) * f})`;
    }
    const t = (p - 0.5) / 0.5;
    return `rgba(255,${77 + t * 117 | 0},${28 - t * 2 | 0},${0.92 * f})`;
  }

  function stepGrid() {
    ctx.clearRect(0, 0, W, H);
    // the grid scrolls with the page (it's paper, not glass)
    const shift = scrollY % GAP;
    const R = P.down ? 110 : 70;
    const amp = P.down ? 0.55 : 0.22;
    const speed = Math.min(1, Math.hypot(P.vx, P.vy) / 30);

    for (const r of ripples) r.t += 1;
    while (ripples.length && ripples[0].t > 60) ripples.shift();

    for (let j = 0; j < rows; j++) {
      const gy = j * GAP - shift;
      const py = gy + scrollY;
      const reach = PAD + SOFT + 10;  // markers can wander a bit
      const rowMask = mask.filter((m) => py > m.t - reach && py < m.b + reach);
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const gx = i * GAP;
        let p = pres[k] * 0.93;

        if (P.inside) {
          const dx = gx - P.x, dy = gy - P.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < R * R) {
            const f = 1 - Math.sqrt(d2) / R;
            p += amp * f * f * (P.down ? 1 : 0.35 + speed);
            // shear: markers get dragged along with the motion
            ox[k] += P.vx * f * 0.09;
            oy[k] += P.vy * f * 0.09;
          }
        }
        for (const r of ripples) {
          const rad = r.t * 6;
          const d = Math.hypot(gx - r.x, gy + scrollY - r.y);
          const band = 1 - Math.abs(d - rad) / 18;
          if (band > 0) p += band * 0.12 * (1 - r.t / 60);
        }

        const before = pres[k];
        p = p > 1 ? 1 : p;
        pres[k] = p;
        if (before < 0.6 && p >= 0.6) presses++;

        // spring the markers back home
        ox[k] *= 0.86; oy[k] *= 0.86;
        if (ox[k] > 9) ox[k] = 9; else if (ox[k] < -9) ox[k] = -9;
        if (oy[k] > 9) oy[k] = 9; else if (oy[k] < -9) oy[k] = -9;

        const x = gx + ox[k], y = gy + oy[k];
        const f = rowMask.length ? openness(x, y + scrollY, rowMask) : 1;
        const rad = 1.15 + p * 5.5 * f;
        ctx.fillStyle = heat(p, f);
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, 6.2832);
        ctx.fill();
      }
    }
    counter.textContent = presses;
    P.vx *= 0.8; P.vy *= 0.8;
  }

  /* ---------- squishy letters ---------- */
  const letters = [];
  document.querySelectorAll(".name .word").forEach((word) => {
    [...word.childNodes].forEach((n) => {
      if (n.nodeType !== 3) return;               // leave the eyes alone
      const frag = document.createDocumentFragment();
      for (const ch of n.textContent) {
        if (ch.trim() === "") continue;
        const s = document.createElement("span");
        s.className = "l";
        s.textContent = ch;
        frag.appendChild(s);
        letters.push({ el: s, cx: 0, cy: 0, x: 0, y: 0, vx: 0, vy: 0, sq: 0 });
      }
      word.replaceChild(frag, n);
    });
  });

  function measureLetters() {
    for (const L of letters) {
      L.el.style.transform = "";
      const r = L.el.getBoundingClientRect();
      L.cx = r.left + r.width / 2;
      L.cy = r.top + r.height / 2 + scrollY;
    }
  }
  addEventListener("load", measureLetters);
  addEventListener("resize", measureLetters);
  document.fonts && document.fonts.ready.then(measureLetters);
  measureLetters();

  letters.forEach((L) =>
    L.el.addEventListener("pointerdown", () => { L.vy -= 14; L.vx += (Math.random() - 0.5) * 8; })
  );

  function stepLetters() {
    const R = 120;
    for (const L of letters) {
      let fx = 0, fy = 0, near = 0;
      if (P.inside) {
        const dx = L.cx + L.x - P.x, dy = L.cy - scrollY + L.y - P.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < R) {
          near = 1 - d / R;
          const push = near * near * 7;
          fx = (dx / d) * push;
          fy = (dy / d) * push;
        }
      }
      L.vx = (L.vx + fx - L.x * 0.09) * 0.78;
      L.vy = (L.vy + fy - L.y * 0.09) * 0.78;
      L.x += L.vx; L.y += L.vy;
      L.sq += (near - L.sq) * 0.2;
      const sy = 1 - L.sq * 0.28, sx = 1 + L.sq * 0.16;
      L.el.style.transform = `translate(${L.x.toFixed(2)}px,${L.y.toFixed(2)}px) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
      L.el.classList.toggle("hot", near > 0.45);
    }
  }

  /* ---------- eyes ---------- */
  const eyes = [...document.querySelectorAll(".eye")];
  function stepEyes() {
    for (const e of eyes) {
      const r = e.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const pupil = e.firstElementChild;
      const max = (r.width - pupil.offsetWidth) / 2 - r.width * 0.12;
      let dx = P.x - cx, dy = P.y - cy;
      if (!P.inside) { dx = 0; dy = 0; }
      const d = Math.hypot(dx, dy) || 1;
      const m = Math.min(max, d / 6);
      pupil.style.transform = `translate(${(dx / d) * m}px,${(dy / d) * m}px)`;
    }
  }
  function blinkOnce() {
    eyes.forEach((e) => e.classList.add("blink"));
    setTimeout(() => eyes.forEach((e) => e.classList.remove("blink")), 140);
  }
  (function idleBlink() {
    blinkOnce();
    setTimeout(idleBlink, 2500 + Math.random() * 4500);
  })();
  eyes.forEach((e) => e.addEventListener("pointerdown", blinkOnce));

  /* ---------- jelly cursor ---------- */
  const dot = document.querySelector(".cursor-dot");
  const ring = document.querySelector(".cursor-ring");
  const C = { x: -100, y: -100, sx: 1, sy: 1, a: 0, fade: 1 };
  let target = null;

  if (fine) {
    document.querySelectorAll("a").forEach((el) => {
      el.addEventListener("pointerenter", () => { target = el; ring.classList.add("on-link"); });
      el.addEventListener("pointerleave", () => { target = null; ring.classList.remove("on-link"); });
    });
    addEventListener("pointerdown", () => ring.classList.add("down"));
    addEventListener("pointerup", () => ring.classList.remove("down"));
  }

  function stepCursor() {
    dot.style.transform = `translate(${P.x}px,${P.y}px)`;
    // fade toward the floor when hovering text (links stay bold)
    const open = target ? 1 : openness(P.x, P.y + scrollY);
    C.fade += (open - C.fade) * 0.18;
    const op = P.inside ? 1 : 0;
    ring.style.opacity = op * (0.18 + 0.82 * C.fade);
    dot.style.opacity = op * (0.35 + 0.65 * C.fade);

    const size = 20 + 16 * C.fade;   // 36px on paper, ~22px over text
    let tx = P.x, ty = P.y, w = size, h = size, sx = 1, sy = 1, a = C.a;
    if (target) {
      // wrap the link like a pill, leaning a little toward the pointer
      const r = target.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      tx = cx + (P.x - cx) * 0.2; ty = cy + (P.y - cy) * 0.2;
      w = r.width + 12; h = r.height + 10; a = 0;
    } else {
      const v = Math.hypot(P.vx, P.vy);
      if (v > 0.5) a = Math.atan2(P.vy, P.vx);
      const s = Math.min(v / 40, 0.5);
      sx = 1 + s; sy = 1 - s * 0.6;
    }
    C.x += (tx - C.x) * 0.22;
    C.y += (ty - C.y) * 0.22;
    C.sx += (sx - C.sx) * 0.2;
    C.sy += (sy - C.sy) * 0.2;
    let da = a - C.a;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    C.a += da * 0.25;
    ring.style.width = w + "px";
    ring.style.height = h + "px";
    ring.style.transform =
      `translate(${C.x}px,${C.y}px) translate(-50%,-50%) rotate(${C.a}rad) scale(${C.sx},${C.sy})`;
  }

  /* ---------- magnetic buttons ---------- */
  if (fine && !still) {
    document.querySelectorAll(".magnet").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        el.style.transform = `translate(${dx * 0.3}px,${dy * 0.35}px)`;
      });
      el.addEventListener("pointerleave", () => {
        el.style.transition = "transform .45s cubic-bezier(.3,1.8,.5,1), background .2s, color .2s";
        el.style.transform = "";
        setTimeout(() => (el.style.transition = ""), 450);
      });
    });
  }

  /* ---------- the word "feel" wobbles ---------- */
  const feel = document.querySelector(".squish");
  if (feel && !still) {
    feel.addEventListener("pointerenter", () => {
      feel.animate(
        [
          { transform: "scale(1,1)" },
          { transform: "scale(1.25,.75)" },
          { transform: "scale(.85,1.15)" },
          { transform: "scale(1.08,.94)" },
          { transform: "scale(1,1)" },
        ],
        { duration: 600, easing: "ease-out" }
      );
    });
  }

  /* ---------- main loop ---------- */
  function frame() {
    if (!still) { stepGrid(); stepLetters(); }
    stepEyes();
    if (fine) stepCursor();
    requestAnimationFrame(frame);
  }
  if (still) {
    // one calm frame of the grid, no physics
    stepGrid();
    addEventListener("resize", stepGrid);
  }
  requestAnimationFrame(frame);
})();
