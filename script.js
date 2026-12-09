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
  if (hint && !fine) hint.textContent = "psst: touch & drag anywhere, or poke the robot's gripper";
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

  /* ---------- robot arm ----------
   * 3-DoF planar arm + parallel gripper. Analytic 2-link IK puts the wrist
   * behind the target, the gripper points radially at it, and joints move at
   * a capped speed so it feels like servos, not a tween.
   */
  const NS = "http://www.w3.org/2000/svg";
  const armSvg = document.getElementById("arm");
  const hero = document.querySelector(".hero");
  const A = {
    q: [Math.PI * 0.62, -2.5, 1.2],   // start folded up
    grip: 10, grasps: 0, grasping: false, t: 0, frame: 0,
    L1: 0, L2: 0, L3: 0, sx: 0, sy: 0, wide: false, R: {},
  };
  let idleSince = performance.now();
  addEventListener("pointermove", () => (idleSince = performance.now()), { passive: true });

  function mk(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function buildArm() {
    const W = document.documentElement.clientWidth;
    const hr = hero.getBoundingClientRect();
    const mr = document.querySelector("main").getBoundingClientRect();
    const bottom = hr.bottom + scrollY;
    const gutter = W - mr.right;
    A.wide = gutter > 230;
    let bx, by;
    if (A.wide) {                       // stand in the empty right margin
      A.L1 = A.L2 = Math.min(150, gutter * 0.55);
      bx = mr.right + gutter * 0.42;
      // stand on a "floor" just below the contact buttons, so the arm rises
      // right alongside the "I teach robots to feel things" line
      const lr = document.querySelector(".links").getBoundingClientRect();
      by = lr.bottom + scrollY + 22;
    } else {                            // tuck into the hero's bottom-right corner
      A.L1 = A.L2 = Math.max(62, Math.min(95, W * 0.19));
      bx = W - A.L1 * 0.75;
      by = bottom - 34;
    }
    A.L3 = A.L1 * 0.44;
    const k = A.L1 / 140;                // stroke/size scale
    A.sx = bx; A.sy = by - 24 * k;

    armSvg.setAttribute("width", W);
    armSvg.setAttribute("height", bottom + 80);
    armSvg.innerHTML = "";
    const defs = mk("defs", {}, armSvg);
    for (const [id, col] of [["ax", "var(--accent)"], ["ay", "var(--ink)"]]) {
      const m = mk("marker", { id: "arr-" + id, viewBox: "0 0 6 6", refX: 5, refY: 3,
        markerWidth: 5, markerHeight: 5, orient: "auto" }, defs);
      mk("path", { d: "M0,0 L6,3 L0,6 z", fill: col }, m);
    }

    // workspace boundary
    const reach = A.L1 + A.L2 + A.L3;
    A.R.ws = mk("path", { class: "arm-ws",
      d: `M${A.sx - reach},${A.sy} A${reach},${reach} 0 0 1 ${A.sx + reach},${A.sy}` }, armSvg);

    // ground + pedestal (engineering-drawing style hatching)
    const g0 = mk("g", { transform: `translate(${bx},${by})` }, armSvg);
    const gw = 62 * k;
    mk("line", { x1: -gw, y1: 0, x2: gw, y2: 0, class: "arm-line" }, g0);
    for (let x = -gw + 6; x <= gw; x += 9) mk("line", { x1: x, y1: 1, x2: x - 7, y2: 9, class: "arm-hatch" }, g0);
    mk("path", { d: `M${-30 * k},0 L${-18 * k},${-24 * k} L${18 * k},${-24 * k} L${30 * k},0 z`, class: "arm-body" }, g0);

    const w1 = 24 * k, w2 = 19 * k, w3 = 13 * k;
    const link = (parent, L, w) =>
      mk("rect", { x: -w / 2, y: -w / 2, width: L + w, height: w, rx: w / 2, class: "arm-body" }, parent);
    const joint = (parent, r) => {
      mk("circle", { r, class: "arm-joint" }, parent);
      mk("circle", { r: r * 0.38, class: "arm-pin" }, parent);
    };

    const base = mk("g", { transform: `translate(${A.sx - bx},${A.sy - by})` }, g0);
    A.R.g1 = mk("g", {}, base);
    link(A.R.g1, A.L1, w1);
    A.R.g2 = mk("g", {}, A.R.g1);
    link(A.R.g2, A.L2, w2);
    A.R.g3 = mk("g", {}, A.R.g2);

    // wrist + palm + two fingers with tactile pads
    const Lw = A.L3 * 0.36, G = 17 * k, ft = 6 * k;
    mk("rect", { x: -w3 / 2, y: -w3 / 2, width: Lw + w3 / 2, height: w3, rx: 3 * k, class: "arm-body" }, A.R.g3);
    mk("rect", { x: Lw, y: -G, width: 7 * k, height: 2 * G, rx: 2 * k, class: "arm-body" }, A.R.g3);
    A.R.f = [-1, 1].map((s) => {
      const g = mk("g", {}, A.R.g3);
      mk("rect", { x: Lw + 5 * k, y: -ft / 2, width: A.L3 - Lw - 5 * k, height: ft, rx: 2 * k, class: "arm-body" }, g);
      const pad = mk("rect", { x: A.L3 - 10 * k, y: s < 0 ? ft / 2 - 0.5 : -ft / 2 - 3 * k + 0.5,
        width: 8 * k, height: 3 * k, rx: 1, class: "arm-pad" }, g);
      return { g, pad, s };
    });
    // end-effector frame
    const ax = 20 * k;
    mk("line", { x1: A.L3, y1: 0, x2: A.L3 + ax, y2: 0, class: "arm-axis x", "marker-end": "url(#arr-ax)" }, A.R.g3);
    mk("line", { x1: A.L3, y1: 0, x2: A.L3, y2: -ax, class: "arm-axis y", "marker-end": "url(#arr-ay)" }, A.R.g3);

    // joints drawn last so they sit on top of the links
    joint(A.R.g1, w1 * 0.42);
    A.R.j2 = mk("g", {}, A.R.g2); joint(A.R.j2, w2 * 0.42);
    A.R.j3 = mk("g", {}, A.R.g3); joint(A.R.j3, w3 * 0.48);
    A.R.g2.appendChild(A.R.g3);           // keep the chain order after the joint group

    // telemetry
    // on small screens, right-align the readout to the page edge so it never clips
    const hx = A.wide ? bx - gw : W - 12;
    const hud = mk("text", { class: "arm-hud" + (A.wide ? "" : " small"), x: hx, y: by + 22 * Math.max(k, 0.8),
      "text-anchor": A.wide ? "start" : "end" }, armSvg);
    A.R.hud = ["/joint_states", "", "", ""].map((s, i) =>
      mk("tspan", { x: hx, dy: i ? "1.35em" : 0 }, hud));
    A.R.hud[0].textContent = "/joint_states";
  }

  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const deg = (a) => (a * 180) / Math.PI;

  function ik(tx, ty) {
    const { L1, L2, L3 } = A;
    ty = Math.max(ty, 6);                            // nothing below the table
    const d = Math.hypot(tx, ty) || 1;
    const ux = tx / d, uy = ty / d;                  // approach radially
    let wx = tx - ux * L3, wy = ty - uy * L3;
    let r = Math.hypot(wx, wy) || 1;
    const rmax = L1 + L2 - 0.5, rmin = Math.abs(L1 - L2) + L1 * 0.35;
    let reachable = true;
    if (r > rmax) { wx *= rmax / r; wy *= rmax / r; r = rmax; reachable = false; }
    if (r < rmin) { wx *= rmin / r; wy *= rmin / r; r = rmin; }
    const c2 = Math.max(-1, Math.min(1, (r * r - L1 * L1 - L2 * L2) / (2 * L1 * L2)));
    const sols = [Math.acos(c2), -Math.acos(c2)].map((q2) => {
      const q1 = Math.atan2(wy, wx) - Math.atan2(L2 * Math.sin(q2), L1 + L2 * Math.cos(q2));
      const q3 = Math.atan2(uy, ux) - q1 - q2;
      const ok = Math.sin(q1) > -0.05;               // elbow stays above the table
      // stay close to the current pose, but prefer the elbow up (looks like a real arm)
      const cost = Math.abs(wrap(q1 - A.q[0])) + Math.abs(wrap(q2 - A.q[1])) + (ok ? 0 : 10)
        - 0.7 * Math.sin(q1);
      return { q: [q1, q2, q3], cost };
    });
    sols.sort((a, b) => a.cost - b.cost);
    return { q: sols[0].q, reachable };
  }

  function stepArm() {
    if (!A.R.g1) return;
    const hb = hero.getBoundingClientRect().bottom;
    if (hb < -40) return;                            // scrolled away: sleep
    A.t += 1 / 60; A.frame++;

    const idle = !P.inside || performance.now() - idleSince > 6000;
    let tx, ty;
    if (idle) {
      const ang = Math.PI / 2 + 0.95 * Math.sin(A.t * 0.55);
      const rad = (A.L1 + A.L2) * 0.8 + 18 * Math.sin(A.t * 1.3);
      tx = rad * Math.cos(ang); ty = rad * Math.sin(ang);
    } else {
      tx = P.x - A.sx; ty = A.sy - (P.y + scrollY);
    }
    const { q: qT, reachable } = ik(tx, ty);
    const vmax = still ? 1 : 0.075;                  // rad / frame
    for (let i = 0; i < 3; i++) {
      const d = wrap(qT[i] - A.q[i]);
      A.q[i] += Math.max(-vmax, Math.min(vmax, d * 0.2));
    }

    // forward kinematics → where the gripper tip is on the page
    const [q1, q2, q3] = A.q;
    const ex = A.L1 * Math.cos(q1) + A.L2 * Math.cos(q1 + q2) + A.L3 * Math.cos(q1 + q2 + q3);
    const ey = A.L1 * Math.sin(q1) + A.L2 * Math.sin(q1 + q2) + A.L3 * Math.sin(q1 + q2 + q3);
    const eeX = A.sx + ex, eeY = A.sy - ey - scrollY;   // viewport coords
    const dCur = Math.hypot(P.x - eeX, P.y - eeY);

    const grasp = !idle && P.down && dCur < 30;
    if (grasp && !A.grasping) A.grasps++;
    A.grasping = grasp;
    const gripT = grasp ? 3.2 : !idle && dCur < 140 ? 15 : 10;
    A.grip += (gripT - A.grip) * 0.25;
    const k = A.L1 / 140;
    const contact = grasp && A.grip < 4.5;

    A.R.g1.setAttribute("transform", `rotate(${-deg(q1)})`);
    A.R.g2.setAttribute("transform", `translate(${A.L1},0) rotate(${-deg(q2)})`);
    A.R.g3.setAttribute("transform", `translate(${A.L2},0) rotate(${-deg(q3)})`);
    for (const f of A.R.f) {
      f.g.setAttribute("transform", `translate(0,${f.s * (A.grip + 3) * k})`);
      f.pad.classList.toggle("on", contact);
    }
    A.R.ws.classList.toggle("show", !idle && !reachable);

    if (A.frame % 4 === 0) {
      const fmt = (a) => (deg(wrap(a)) >= 0 ? " " : "") + deg(wrap(a)).toFixed(1).padStart(6) + "°";
      const force = contact ? (0.82 + 0.06 * Math.sin(A.t * 11)).toFixed(2) : "0.00";
      const status = grasp ? "grasp ✓" : idle ? "idle: scanning" : reachable ? "tracking" : "out of workspace";
      const n = A.grasps ? `${A.wide ? "   " : " "}(${A.grasps} grasp${A.grasps > 1 ? "s" : ""})` : "";
      if (A.wide) {
        A.R.hud[1].textContent = `q   [${fmt(q1)},${fmt(q2)},${fmt(q3)} ]`;
        A.R.hud[2].textContent = `grip ${(A.grip * 2).toFixed(1).padStart(4)} mm   f ${force} N`;
      } else {
        const r = (a) => Math.round(deg(wrap(a)));
        A.R.hud[1].textContent = `q [${r(q1)}°, ${r(q2)}°, ${r(q3)}°]`;
        A.R.hud[2].textContent = `grip ${Math.round(A.grip * 2)}mm · ${force}N`;
      }
      A.R.hud[3].textContent = status + n;
      A.R.hud[3].setAttribute("class", grasp ? "hl" : "");
    }
  }

  buildArm();
  addEventListener("resize", buildArm);
  addEventListener("load", buildArm);
  document.fonts && document.fonts.ready.then(buildArm);

  /* ---------- main loop ---------- */
  function frame() {
    if (!still) { stepGrid(); stepLetters(); }
    stepEyes();
    stepArm();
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
