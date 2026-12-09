/* TEMPORARY theme lab: pick a background + highlight colour live.
 * Delete this file and its <script> tag in index.html once a theme is chosen
 * (then bake the chosen values into :root in style.css).
 */
(() => {
  const BG = [
    ["cream (current)", "#f3efe6"],
    ["chalk", "#f2f3f5"],
    ["white", "#ffffff"],
    ["fog blue", "#e6ebf1"],
    ["sage", "#e4ebe4"],
    ["lilac", "#ebe7f3"],
    ["concrete", "#d6d6d3"],
    ["graphite", "#1b1b1d"],
    ["midnight", "#0f1218"],
    ["navy", "#0e1a2b"],
  ];
  const HL = [
    ["tomato (current)", "#ff4d1c"],
    ["cobalt", "#2b50ff"],
    ["hot pink", "#ff2e88"],
    ["violet", "#7a3cff"],
    ["emerald", "#00a870"],
    ["teal", "#0aa5a5"],
    ["signal red", "#e8202a"],
    ["safety yellow", "#ffbf00"],
    ["lime", "#a6e22e"],
    ["cyan", "#22d3ee"],
  ];
  const COMBOS = [
    ["original", "#f3efe6", "#ff4d1c"],
    ["chalk + cobalt", "#f2f3f5", "#2b50ff"],
    ["white + tomato", "#ffffff", "#ff4d1c"],
    ["fog + hot pink", "#e6ebf1", "#ff2e88"],
    ["sage + violet", "#e4ebe4", "#7a3cff"],
    ["lilac + emerald", "#ebe7f3", "#00a870"],
    ["concrete + signal red", "#d6d6d3", "#e8202a"],
    ["graphite + lime", "#1b1b1d", "#a6e22e"],
    ["midnight + cyan", "#0f1218", "#22d3ee"],
    ["navy + safety yellow", "#0e1a2b", "#ffbf00"],
  ];

  /* ---------- colour helpers ---------- */
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgb2hex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => v + (B[i] - v) * t)); };
  const lum = (h) => {
    const [r, g, b] = hex2rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  function hsl(hex) {
    let [r, g, b] = hex2rgb(hex).map((v) => v / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    let h = 0, s = 0;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function fromHsl(h, s, l) {
    h = ((h % 360) + 360) % 360;
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return rgb2hex([f(0), f(8), f(4)].map((v) => v * 255));
  }
  // heatmap peak: hue-shifted, lighter sibling of the highlight (orange → yellow)
  const hot = (hex) => { const [h, s, l] = hsl(hex); return fromHsl(h + 38, Math.min(1, s * 1.05), Math.min(0.74, l + 0.14)); };

  function derive(bg, hl) {
    if (bg === "#f3efe6" && hl === "#ff4d1c") {   // the original, exactly
      return { paper: bg, accent: hl, "accent-2": "#ffc21a", ink: "#161513", muted: "#6d6a63", surface: "#fffdf8", "surface-2": "#ece6d9" };
    }
    const dark = lum(bg) < 0.2;
    return {
      paper: bg,
      accent: hl,
      "accent-2": hot(hl),
      ink: dark ? "#f0efec" : "#141414",
      muted: dark ? "#9d9c98" : "#6a6a67",
      surface: dark ? mix(bg, "#ffffff", 0.09) : mix(bg, "#ffffff", 0.75),
      "surface-2": dark ? mix(bg, "#ffffff", 0.18) : mix(bg, "#000000", 0.07),
    };
  }

  /* ---------- state ---------- */
  let cur = { bg: "#f3efe6", hl: "#ff4d1c" };
  try { cur = { ...cur, ...JSON.parse(localStorage.getItem("themeLab") || "{}") }; } catch (e) {}

  function apply() {
    const v = derive(cur.bg, cur.hl);
    for (const k in v) document.documentElement.style.setProperty("--" + k, v[k]);
    localStorage.setItem("themeLab", JSON.stringify(cur));
    window.__retheme && window.__retheme();
    if (ui) refresh();
  }

  /* ---------- panel ---------- */
  const css = `
  .theme-lab { position: fixed; left: 16px; bottom: 16px; z-index: 300; width: 286px;
    background: #fff; color: #111; border: 1.5px solid #111; border-radius: 14px;
    box-shadow: 4px 4px 0 #111; font: 12px/1.4 "JetBrains Mono", ui-monospace, monospace; padding: 12px 14px 12px; }
  .theme-lab.min { width: auto; padding: 8px 12px; }
  .theme-lab.min > :not(header) { display: none; }
  .theme-lab header { display: flex; align-items: center; justify-content: space-between; font-weight: 500; gap: 10px; }
  .theme-lab header small { color: #888; font-weight: 400; }
  .theme-lab button { font: inherit; color: inherit; background: none; border: 0; padding: 0; }
  .tl-min { width: 22px; height: 22px; border: 1.5px solid #111 !important; border-radius: 50% !important; line-height: 1; }
  .tl-sec { margin: 10px 0 5px; color: #888; }
  .tl-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .tl-sw { width: 22px; height: 22px; border-radius: 50%; border: 1.5px solid rgba(0,0,0,.25) !important; position: relative; }
  .tl-sw.on { outline: 2px solid #111; outline-offset: 2px; }
  .tl-combo { width: 30px; height: 30px; border-radius: 50%; border: 1.5px solid rgba(0,0,0,.25) !important; position: relative; }
  .tl-combo i { position: absolute; inset: 9px; border-radius: 50%; }
  .tl-combo.on { outline: 2px solid #111; outline-offset: 2px; }
  .tl-wheel { width: 22px; height: 22px; border-radius: 50%; position: relative; overflow: hidden;
    background: conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); border: 1.5px solid rgba(0,0,0,.25); }
  .tl-wheel input { position: absolute; inset: -6px; width: 40px; height: 40px; opacity: 0; }
  .tl-out { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #ccc; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .tl-name { color: #111; }
  .tl-hex { color: #888; }
  .tl-copy { border: 1.5px solid #111 !important; border-radius: 999px !important; padding: 2px 9px !important; }
  @media (max-width: 560px) { .theme-lab { left: 8px; right: 8px; bottom: 8px; width: auto; } }
  /* over the panel: use the normal system cursor and hide the custom one */
  .has-cursor .theme-lab, .has-cursor .theme-lab * { cursor: default !important; }
  .has-cursor .theme-lab button, .has-cursor .theme-lab label, .has-cursor .theme-lab input { cursor: pointer !important; }
  body:has(.theme-lab:hover) .cursor-dot, body:has(.theme-lab:hover) .cursor-ring { opacity: 0 !important; }
  `;
  document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));

  const ui = document.createElement("div");
  ui.className = "theme-lab";
  ui.innerHTML = `
    <header><span>theme lab <small>(temporary)</small></span><button class="tl-min" title="minimise">–</button></header>
    <div class="tl-sec">suggested combos</div><div class="tl-row tl-combos"></div>
    <div class="tl-sec">background</div><div class="tl-row tl-bgs"></div>
    <div class="tl-sec">highlight</div><div class="tl-row tl-hls"></div>
    <div class="tl-out"><div><div class="tl-name"></div><div class="tl-hex"></div></div><button class="tl-copy">copy</button></div>`;
  document.body.appendChild(ui);

  const sw = (cls, title, color, onPick) => {
    const b = document.createElement("button");
    b.className = cls; b.title = title; b.style.background = color;
    b.addEventListener("click", onPick);
    return b;
  };
  const wheel = (key) => {
    const l = document.createElement("label");
    l.className = "tl-wheel"; l.title = "any colour…";
    const i = document.createElement("input");
    i.type = "color"; i.value = cur[key];
    i.addEventListener("input", () => { cur[key] = i.value; apply(); });
    l.appendChild(i);
    return l;
  };

  const combos = ui.querySelector(".tl-combos");
  COMBOS.forEach(([n, bg, hl]) => {
    const b = sw("tl-combo", n, bg, () => { cur = { bg, hl }; apply(); });
    const dot = document.createElement("i"); dot.style.background = hl; b.appendChild(dot);
    b.dataset.bg = bg; b.dataset.hl = hl;
    combos.appendChild(b);
  });
  const bgs = ui.querySelector(".tl-bgs");
  BG.forEach(([n, c]) => { const b = sw("tl-sw", n, c, () => { cur.bg = c; apply(); }); b.dataset.c = c; bgs.appendChild(b); });
  bgs.appendChild(wheel("bg"));
  const hls = ui.querySelector(".tl-hls");
  HL.forEach(([n, c]) => { const b = sw("tl-sw", n, c, () => { cur.hl = c; apply(); }); b.dataset.c = c; hls.appendChild(b); });
  hls.appendChild(wheel("hl"));

  ui.querySelector(".tl-min").addEventListener("click", () => {
    ui.classList.toggle("min");
    ui.querySelector(".tl-min").textContent = ui.classList.contains("min") ? "+" : "–";
  });
  const label = () => {
    const c = COMBOS.find(([, b, h]) => b === cur.bg && h === cur.hl);
    const bn = (BG.find(([, x]) => x === cur.bg) || ["custom"])[0];
    const hn = (HL.find(([, x]) => x === cur.hl) || ["custom"])[0];
    return c ? c[0] : `${bn} + ${hn}`;
  };
  ui.querySelector(".tl-copy").addEventListener("click", (e) => {
    navigator.clipboard && navigator.clipboard.writeText(`${label()}: bg ${cur.bg}, highlight ${cur.hl}`);
    e.target.textContent = "copied"; setTimeout(() => (e.target.textContent = "copy"), 1200);
  });

  function refresh() {
    ui.querySelectorAll(".tl-combo").forEach((b) => b.classList.toggle("on", b.dataset.bg === cur.bg && b.dataset.hl === cur.hl));
    bgs.querySelectorAll(".tl-sw").forEach((b) => b.classList.toggle("on", b.dataset.c === cur.bg));
    hls.querySelectorAll(".tl-sw").forEach((b) => b.classList.toggle("on", b.dataset.c === cur.hl));
    ui.querySelectorAll(".tl-wheel input")[0].value = cur.bg;
    ui.querySelectorAll(".tl-wheel input")[1].value = cur.hl;
    ui.querySelector(".tl-name").textContent = label();
    ui.querySelector(".tl-hex").textContent = `bg ${cur.bg} · hl ${cur.hl}`;
  }

  apply();
})();
