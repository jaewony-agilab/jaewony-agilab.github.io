/* Jaewon Youm, personal site.
 * Background: a grid of "taxels" (tactile pixels). The pointer presses on it,
 * pressure shows as a heatmap, and the markers get dragged sideways like the
 * marker dots on a GelSight pad. Also: letters you can push, an "o" that is a
 * servo joint, an "o" that is a tactile sensor,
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
  const TEXT = ".kicker, .name .word, .tagline, section h2, section p, .timeline li, footer";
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

  // theme colours for the canvas, read from the CSS variables
  let INK = [240, 239, 236], ACC = [102, 255, 0], ACC2 = [71, 255, 114], MUTED = [157, 156, 152];
  function rgbOf(v, fallback) {
    v = v.trim();
    let m = v.match(/^#([0-9a-f]{3})$/i);
    if (m) return m[1].split("").map((h) => parseInt(h + h, 16));
    m = v.match(/^#([0-9a-f]{6})/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = v.match(/rgba?\(([^)]+)\)/);
    if (m) return m[1].split(",").slice(0, 3).map(Number);
    return fallback;
  }
  function readTheme() {
    const cs = getComputedStyle(root);
    INK = rgbOf(cs.getPropertyValue("--ink"), INK);
    ACC = rgbOf(cs.getPropertyValue("--accent"), ACC);
    ACC2 = rgbOf(cs.getPropertyValue("--accent-2"), ACC2);
    MUTED = rgbOf(cs.getPropertyValue("--muted"), MUTED);
    if (still) stepGrid();
  }
  readTheme();

  // pressure → colour: faint ink → accent → hot accent-2, scaled by openness
  const lerp = (a, b, t) => (a + (b - a) * t) | 0;
  function heat(p, f) {
    if (p < 0.5) {
      const t = p / 0.5;
      return `rgba(${lerp(INK[0], ACC[0], t)},${lerp(INK[1], ACC[1], t)},${lerp(INK[2], ACC[2], t)},${(0.16 + t * 0.7) * f})`;
    }
    const t = (p - 0.5) / 0.5;
    return `rgba(${lerp(ACC[0], ACC2[0], t)},${lerp(ACC[1], ACC2[1], t)},${lerp(ACC[2], ACC2[2], t)},${0.92 * f})`;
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
      if (n.nodeType !== 3) return;               // leave the o-glyphs alone
      const frag = document.createDocumentFragment();
      for (const ch of n.textContent) {
        if (ch.trim() === "") continue;
        const s = document.createElement("span");
        s.className = "l";
        s.textContent = ch;
        frag.appendChild(s);
        letters.push({ el: s, ch, cx: 0, cy: 0, x: 0, y: 0, vx: 0, vy: 0, sq: 0, rot: 0, held: false, gx: 0, gy: 0 });
      }
      word.replaceChild(frag, n);
    });
  });
  // the two special o's can be picked up too
  document.querySelectorAll(".name .o-glyph").forEach((e) =>
    letters.push({ el: e, ch: "o", cx: 0, cy: 0, x: 0, y: 0, vx: 0, vy: 0, sq: 0, rot: 0, held: false, gx: 0, gy: 0 }));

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

  function stepLetters() {
    const R = 120;
    for (const L of letters) {
      if (L.held) {
        // carried by the gripper: glue to the tool centre point, slide into the pinch
        L.gx *= 0.85; L.gy *= 0.85;
        const nx = A.tcp.x + L.gx - L.cx, ny = A.tcp.y + scrollY + L.gy - L.cy;
        L.vx = nx - L.x; L.vy = ny - L.y;
        L.x = nx; L.y = ny;
        L.rot += (Math.max(-28, Math.min(28, L.vx * 2.5)) - L.rot) * 0.2;   // dangle
        L.el.style.transform = `translate(${L.x.toFixed(2)}px,${L.y.toFixed(2)}px) rotate(${L.rot.toFixed(2)}deg) scale(0.94,1.07)`;
        L.el.classList.add("hot");
        continue;
      }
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
      // just let go: a softer, slower spring home; otherwise the usual snappy one
      const kS = L.homing ? 0.035 : 0.09, damp = L.homing ? 0.86 : 0.78;
      L.vx = (L.vx + fx - L.x * kS) * damp;
      L.vy = (L.vy + fy - L.y * kS) * damp;
      L.x += L.vx; L.y += L.vy;
      if (L.homing && Math.hypot(L.x, L.y) < 0.6 && Math.hypot(L.vx, L.vy) < 0.3) L.homing = false;
      L.sq += (near - L.sq) * 0.2;
      L.rot *= 0.86;
      const sy = 1 - L.sq * 0.28, sx = 1 + L.sq * 0.16;
      L.el.style.transform = `translate(${L.x.toFixed(2)}px,${L.y.toFixed(2)}px) rotate(${L.rot.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
      L.el.classList.toggle("hot", near > 0.45);
    }
  }

  /* ---------- the two o's ----------
   * Jaewon's "o" is a servo joint: encoder ticks + a horn that turns to point
   * at you, speed-capped like a real servo.
   * Youm's "o" is a tactile sensor pad: marker dots that light up and get
   * pushed aside on the side the cursor presses from (GelSight-style).
   */
  const SVGNS = "http://www.w3.org/2000/svg";
  const add = (tag, attrs, parent) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.appendChild(e);
    return e;
  };
  const glyphSvg = (el) => add("svg", { viewBox: "-50 -50 100 100", "aria-hidden": "true" }, el);

  const servoEl = document.querySelector(".o-servo");
  const servo = { a: -Math.PI / 2, horn: null };
  if (servoEl) {
    const s = glyphSvg(servoEl);
    add("circle", { r: 43, class: "o-rim" }, s);
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * 2 * Math.PI, c = Math.cos(t), n = Math.sin(t);
      add("line", { x1: c * 27, y1: n * 27, x2: c * 33, y2: n * 33, class: "o-tick" }, s);
    }
    servo.horn = add("g", {}, s);
    add("rect", { x: -8, y: -8, width: 40, height: 16, rx: 8, class: "o-horn" }, servo.horn);
    add("circle", { cx: 24, r: 3.2, class: "o-hole" }, servo.horn);
    add("circle", { r: 9, class: "o-hub" }, s);
  }

  const tactEl = document.querySelector(".o-tactile");
  const marks = [];
  if (tactEl) {
    const s = glyphSvg(tactEl);
    add("circle", { r: 43, class: "o-rim" }, s);
    for (let row = -3; row <= 3; row++) {
      for (let col = -4; col <= 4; col++) {
        const x = col * 10 + (row % 2 ? 5 : 0), y = row * 9.5;
        if (x * x + y * y > 31 * 31) continue;
        marks.push({ x, y, p: 0, c: add("circle", { cx: x, cy: y, r: 2.4, class: "o-mark" }, s) });
      }
    }
  }

  const tcol = (p) => {
    const [a, b, t] = p < 0.5 ? [MUTED, ACC, p / 0.5] : [ACC, ACC2, (p - 0.5) / 0.5];
    return `rgb(${lerp(a[0], b[0], t)},${lerp(a[1], b[1], t)},${lerp(a[2], b[2], t)})`;
  };

  function stepOs() {
    if (servo.horn) {
      const r = servoEl.getBoundingClientRect();
      const want = P.inside
        ? Math.atan2(P.y - (r.top + r.height / 2), P.x - (r.left + r.width / 2))
        : -Math.PI / 2 + 0.7 * Math.sin(performance.now() / 1500);      // idle sweep
      let d = want - servo.a;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      servo.a += Math.max(-0.1, Math.min(0.1, d * 0.2));
      servo.horn.setAttribute("transform", `rotate(${((servo.a * 180) / Math.PI).toFixed(2)})`);
    }
    if (marks.length) {
      const r = tactEl.getBoundingClientRect();
      const sc = r.width / 100, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const R = r.width * 1.15;
      const held = letters.some((L) => L.el === tactEl && L.held);
      for (const m of marks) {
        let p = 0, dx = 0, dy = 0;
        if (P.inside) {
          const vx = cx + m.x * sc - P.x, vy = cy + m.y * sc - P.y;
          const d = Math.hypot(vx, vy) || 1;
          p = Math.max(0, 1 - d / R);
          p *= p;
          dx = (vx / d) * p * 6; dy = (vy / d) * p * 6;     // pushed away from the press
        }
        if (held) p = Math.max(p, 0.7 + 0.15 * Math.sin(performance.now() / 90 + m.x));
        m.p += (p - m.p) * 0.25;
        m.c.setAttribute("cx", (m.x + dx).toFixed(2));
        m.c.setAttribute("cy", (m.y + dy).toFixed(2));
        m.c.setAttribute("r", (2.4 + m.p * 2.6).toFixed(2));
        m.c.style.fill = m.p > 0.02 ? tcol(m.p) : "";
      }
    }
  }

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
    // in the robot's reach the ring becomes a spinning target lock (and stays visible over text)
    const lock = !target && (A.inReach || A.grasping);
    ring.classList.toggle("lock", lock);
    ring.classList.toggle("gripping", !!A.grasping);
    const open = target || lock ? 1 : openness(P.x, P.y + scrollY);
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
    } else if (lock) {
      // target lock: bigger, round, slowly spinning; snaps tight while gripping
      w = h = A.grasping ? 26 : 46;
      a = C.a + 0.09;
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
    tcp: { x: -999, y: -999 }, held: null,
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
    // where the name/tagline text actually starts and ends
    let textLeft = Infinity, textRight = 0;
    const rg = document.createRange();
    document.querySelectorAll(".name .word, .tagline").forEach((el) => {
      rg.selectNodeContents(el);
      for (const r of rg.getClientRects()) {
        textLeft = Math.min(textLeft, r.left);
        textRight = Math.max(textRight, r.right);
      }
    });
    if (A.wide) {                       // stand just right of the text
      A.L1 = A.L2 = Math.min(150, gutter * 0.55);
      bx = Math.min(textRight + A.L1 * 1.1, W - A.L1 * 0.9);
      // the "floor" is level with the "I teach robots to feel things" line,
      // so the arm towers up beside the name
      const tr = document.querySelector(".tagline").getBoundingClientRect();
      by = tr.top + scrollY + tr.height * 0.55;
    } else {                            // tuck into the hero's bottom-right corner
      A.L1 = A.L2 = Math.max(62, Math.min(95, W * 0.19));
      bx = W - A.L1 * 0.75;
      by = bottom - 150;                // leave room underneath for the how-to + readout
    }
    A.L3 = A.L1 * 0.6;                   // wrist joint → tool centre point (between the pads)
    const k = A.L1 / 140;                // stroke/size scale
    A.k = k;
    A.sx = bx; A.sy = by - 40 * k; A.by = by;

    armSvg.setAttribute("width", W);
    armSvg.setAttribute("height", bottom + 80);
    armSvg.innerHTML = "";

    const gw = 70 * k;
    const g0 = mk("g", { transform: `translate(${bx},${by})` }, armSvg);
    // workspace boundary
    const reach = A.L1 + A.L2 + A.L3, wy = A.sy - by;
    A.R.ws = mk("path", { class: "arm-ws",
      d: `M${-reach},${wy} A${reach},${reach} 0 0 1 ${reach},${wy}` }, g0);
    // ground (engineering-drawing hatching), base plate, pedestal
    mk("line", { x1: -gw, y1: 0, x2: gw, y2: 0, class: "arm-line" }, g0);
    for (let x = -gw + 6; x <= gw; x += 9) mk("line", { x1: x, y1: 1, x2: x - 7, y2: 9, class: "arm-hatch" }, g0);
    mk("rect", { x: -46 * k, y: -9 * k, width: 92 * k, height: 9 * k, rx: 2 * k, class: "arm-body" }, g0);
    mk("path", { d: `M${-33 * k},${-9 * k} L${-24 * k},${-40 * k} L${24 * k},${-40 * k} L${33 * k},${-9 * k} z`,
      class: "arm-body" }, g0);
    for (const x of [-37, 37]) mk("circle", { cx: x * k, cy: -4.5 * k, r: 1.8 * k, class: "arm-bolt" }, g0);

    // a tapered link with a panel seam, like a cast aluminium arm segment
    const link = (parent, L, wa, wb) => {
      mk("path", { d: `M0,${-wa / 2} L${L},${-wb / 2} L${L},${wb / 2} L0,${wa / 2} z`, class: "arm-body" }, parent);
      mk("line", { x1: wa * 0.5, y1: -wa * 0.2, x2: L - wb * 0.5, y2: -wb * 0.2, class: "arm-seam" }, parent);
    };
    // joint housing: drum + cap + pin
    const housing = (parent, r, led) => {
      const g = mk("g", {}, parent);
      mk("circle", { r, class: "arm-body" }, g);
      mk("circle", { r: r * 0.64, class: "arm-cap" + (led ? " led" : "") }, g);
      mk("circle", { r: r * 0.2, class: "arm-pin" }, g);
      return g;
    };

    const base = mk("g", { transform: `translate(0,${A.sy - by})` }, g0);
    A.R.g1 = mk("g", {}, base);
    link(A.R.g1, A.L1, 40 * k, 31 * k);
    housing(A.R.g1, 27 * k);
    A.R.g2 = mk("g", {}, A.R.g1);
    link(A.R.g2, A.L2, 31 * k, 23 * k);
    housing(A.R.g2, 22 * k);
    A.R.g3 = mk("g", {}, A.R.g2);

    /* parallel-jaw gripper (local x = approach direction, tool centre at x = L3)
     * wrist drum → flange → actuator housing → two sliding fingers with
     * rubber pads; each pad carries a little row of taxels.               */
    const T = A.L3, w3 = 22 * k, Lw = T * 0.3;
    const xb = Lw + 5 * k + 19 * k;              // front face of the housing
    const G = 28 * k;                            // housing half-height
    const tip = T + 9 * k;                       // fingertips run a bit past the TCP
    mk("rect", { x: 0, y: -w3 / 2, width: Lw, height: w3, class: "arm-body" }, A.R.g3);
    mk("rect", { x: Lw, y: -w3 / 2 - 5 * k, width: 5 * k, height: w3 + 10 * k, rx: 1.5 * k, class: "arm-body" }, A.R.g3);
    mk("rect", { x: Lw + 5 * k, y: -G, width: 19 * k, height: 2 * G, rx: 4 * k, class: "arm-body" }, A.R.g3);
    mk("line", { x1: xb - 4 * k, y1: -G + 5 * k, x2: xb - 4 * k, y2: G - 5 * k, class: "arm-seam" }, A.R.g3);
    A.R.f = [-1, 1].map((s) => {
      const g = mk("g", {}, A.R.g3);
      const o = s;                               // outward side
      const mid = xb + (tip - xb) * 0.42;
      mk("path", { d: `M${xb - 3 * k},0 L${tip},0 L${tip},${o * 6 * k} L${mid},${o * 12 * k} L${xb - 3 * k},${o * 12 * k} z`,
        class: "arm-body" }, g);
      // rubber pad on the inner face, protruding toward the other finger
      const px = T - 9 * k, pl = tip - 1.5 * k - px, ph = 4.5 * k;
      mk("rect", { x: px, y: o < 0 ? 0 : -ph, width: pl, height: ph, rx: 1.5 * k, class: "arm-pad" }, g);
      const taxels = [];
      for (let i = 0; i < 4; i++) {
        taxels.push(mk("circle", { cx: px + pl * (i + 0.5) / 4, cy: o < 0 ? ph / 2 : -ph / 2,
          r: 1.15 * k, class: "arm-taxel" }, g));
      }
      return { g, s, taxels };
    });
    housing(A.R.g3, 16 * k, true);              // wrist drum with a status ring


    // draw order: each joint housing above its own link, next link above that
    A.R.g1.appendChild(A.R.g2);
    A.R.g2.appendChild(A.R.g3);

    // telemetry
    // on small screens, right-align the readout to the page edge so it never clips
    const hx = A.wide ? bx - gw : W - 26;
    // a quiet how-to: to the right of the robot on wide screens, under it on small ones
    const tips = [fine ? "click & hold to grab" : "tap & hold to grab", "release to let go"];
    const tipX = A.wide ? bx + gw + 18 : hx;
    const tipY = A.wide ? A.sy - 18 * k : by + 22 * Math.max(k, 0.8);
    const howto = mk("text", { class: "arm-tip" + (A.wide ? "" : " small"), x: tipX, y: tipY,
      "text-anchor": A.wide ? "start" : "end" }, armSvg);
    tips.forEach((s, i) => (mk("tspan", { x: tipX, dy: i ? "1.5em" : 0 }, howto).textContent = s));
    const ly = A.wide ? by + 22 * Math.max(k, 0.8) - 16 : tipY + 2 * 1.5 * 12;
    const hud = mk("text", { class: "arm-hud" + (A.wide ? "" : " small"), x: hx, y: ly + (A.wide ? 20 : 16),
      "text-anchor": A.wide ? "start" : "end" }, armSvg);
    A.R.hud = ["/joint_states", "", "", ""].map((s, i) =>
      mk("tspan", { x: hx, dy: i ? "1.35em" : 0 }, hud));
    A.R.hud[0].textContent = "/joint_states";
    // placeholder readout (overwritten every few frames) so the panel fits the widest line
    A.R.hud[1].textContent = A.wide ? "q   [ -100.0°, -100.0°, -100.0° ]" : "q [-100°, -100°, -100°]";
    A.R.hud[2].textContent = A.wide ? "grip 36.0 mm   f 0.00 N" : "grip 36mm · 0.00N";
    A.R.hud[3].textContent = A.wide ? "out of workspace   (99 grasps)" : "out of workspace (9 grasps)";

    // a very subtle backdrop panel: above the dot grid, behind the robot
    const boxes = [howto.getBBox(), hud.getBBox()];
    const pad = 22 * Math.max(k, 0.7);
    const x0 = Math.min(bx - gw, ...boxes.map((b) => b.x)) - pad;
    const x1 = Math.min(W - 8, Math.max(bx + gw, ...boxes.map((b) => b.x + b.width)) + pad);
    const y0 = A.sy - A.L1 * 0.95;
    const y1 = Math.max(...boxes.map((b) => b.y + b.height)) + pad * 0.8;
    const panel = document.createElementNS(NS, "rect");
    for (const [a, v] of Object.entries({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 20 * Math.max(k, 0.6), class: "arm-panel" }))
      panel.setAttribute(a, v);
    armSvg.insertBefore(panel, armSvg.firstChild);
  }

  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const deg = (a) => (a * 180) / Math.PI;

  function ik(tx, ty) {
    const { L1, L2, L3 } = A;
    const belowTable = ty < 0;
    ty = Math.max(ty, 6);                            // nothing below the table
    // approach direction: radial for high targets, top-down for low/close
    // ones (like picking something off a table), blended in between
    const radial = Math.atan2(ty, tx);
    const s = Math.max(0, Math.min(1, (ty - 0.25 * L1) / (0.9 * L1)));
    const app = -Math.PI / 2 + wrap(radial + Math.PI / 2) * s;
    const ux = Math.cos(app), uy = Math.sin(app);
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
    return { q: sols[0].q, reachable: reachable && !belowTable };
  }

  function stepArm() {
    if (!A.R.g1) return;
    const hb = hero.getBoundingClientRect().bottom;
    if (hb < -40) { A.inReach = false; return; }     // scrolled away: sleep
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

    A.tcp.x = eeX; A.tcp.y = eeY;
    // is the actual cursor (not the clamped IK target) inside the workspace?
    const cxr = P.x - A.sx, cyr = A.sy - (P.y + scrollY);
    A.inReach = P.inside && !idle && cyr > -4 && Math.hypot(cxr, cyr) < A.L1 + A.L2 + A.L3 - 4;
    // close when the cursor is between the pads; once closed, hold on until release
    // (the arm may lag behind a fast drag; that shouldn't drop the payload)
    const grasp = P.inside && P.down && (A.grasping || (!idle && dCur < 30));
    if (grasp && !A.grasping) {
      A.grasps++;
      // anything under the pads? pick the closest letter (or o-glyph)
      let best = null, bd = Infinity;
      for (const L of letters) {
        const r = L.el.getBoundingClientRect();
        const d = Math.hypot(r.left + r.width / 2 - eeX, r.top + r.height / 2 - eeY);
        if (d < Math.max(r.width, r.height) * 0.6 && d < bd) { best = L; bd = d; }
      }
      if (best) {
        const r = best.el.getBoundingClientRect();
        best.held = true;
        best.gx = r.left + r.width / 2 - eeX;
        best.gy = r.top + r.height / 2 - eeY;
        A.held = best;
        armSvg.classList.add("holding");     // gripper in front of the text while carrying
      }
    }
    if (!grasp && A.held) {                  // let go: the spring in stepLetters brings it home
      A.held.held = false;
      A.held.homing = true;
      A.held.vx *= 0.4; A.held.vy *= 0.4;    // don't fling it off at full drag speed
      A.held = null;
      armSvg.classList.remove("holding");
    }
    A.grasping = grasp;
    // A.grip = half gap between pad faces, in scaled units
    const gripT = A.held ? 5 : grasp ? 0.6 : !idle && dCur < 140 ? 16 : 9;
    A.grip += (gripT - A.grip) * 0.25;
    const k = A.k;
    const contact = grasp && A.grip < (A.held ? 6.5 : 2);

    A.R.g1.setAttribute("transform", `rotate(${-deg(q1)})`);
    A.R.g2.setAttribute("transform", `translate(${A.L1},0) rotate(${-deg(q2)})`);
    A.R.g3.setAttribute("transform", `translate(${A.L2},0) rotate(${-deg(q3)})`);
    for (const f of A.R.f) {
      f.g.setAttribute("transform", `translate(0,${f.s * ((A.grip + 4.5) * k + 3)})`);
      // pressure ripples along the pad: middle taxels press hardest
      f.taxels.forEach((t, i) => t.setAttribute("class", "arm-taxel" +
        (contact ? (i === 1 || i === 2 ? " hot" : " on") : "")));
    }
    A.R.ws.classList.toggle("show", !idle && !reachable);

    if (A.frame % 4 === 0) {
      const fmt = (a) => (deg(wrap(a)) >= 0 ? " " : "") + deg(wrap(a)).toFixed(1).padStart(6) + "°";
      const force = contact ? ((A.held ? 1.9 : 0.82) + 0.06 * Math.sin(A.t * 11)).toFixed(2) : "0.00";
      const status = A.held ? `holding "${A.held.ch}"` : grasp ? "grasp ✓" : idle ? "idle: scanning" : reachable ? "tracking" : "out of workspace";
      const n = A.grasps ? `${A.wide ? "   " : " "}(${A.grasps} grasp${A.grasps > 1 ? "s" : ""})` : "";
      if (A.wide) {
        A.R.hud[1].textContent = `q   [${fmt(q1)},${fmt(q2)},${fmt(q3)} ]`;
        A.R.hud[2].textContent = `grip ${(A.grip * 2 + 4).toFixed(1).padStart(4)} mm   f ${force} N`;
      } else {
        const r = (a) => Math.round(deg(wrap(a)));
        A.R.hud[1].textContent = `q [${r(q1)}°, ${r(q2)}°, ${r(q3)}°]`;
        A.R.hud[2].textContent = `grip ${Math.round(A.grip * 2 + 4)}mm · ${force}N`;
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
    stepOs();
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
