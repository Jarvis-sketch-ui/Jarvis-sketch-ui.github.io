// ../hausaufgaben-app/supabase/functions/_shared/render/pdf.js
var PDFDocument, rgb, LineCapStyle;

// ../hausaufgaben-app/supabase/functions/_shared/render/math.js
var SYMBOLS = {
  cdot: "\xB7",
  times: "\xD7",
  div: "\xF7",
  pm: "\xB1",
  mp: "\u2213",
  le: "\u2264",
  leq: "\u2264",
  ge: "\u2265",
  geq: "\u2265",
  neq: "\u2260",
  ne: "\u2260",
  approx: "\u2248",
  pi: "\u03C0",
  infty: "\u221E",
  to: "\u2192",
  rightarrow: "\u2192",
  Rightarrow: "\u21D2",
  Leftrightarrow: "\u21D4",
  alpha: "\u03B1",
  beta: "\u03B2",
  gamma: "\u03B3",
  delta: "\u03B4",
  Delta: "\u0394",
  circ: "\xB0",
  degree: "\xB0",
  lbrace: "{",
  rbrace: "}",
  cdots: "\u2026",
  ldots: "\u2026",
  lt: "<",
  gt: ">",
  "%": "%",
  "{": "{",
  "}": "}",
  "#": "#",
  "&": "&"
};
var SPACES = { ",": 0.15, ";": 0.3, ":": 0.25, quad: 1, qquad: 2, " ": 0.3 };
var IGNORE = /* @__PURE__ */ new Set(["left", "right", "displaystyle", "big", "Big", "bigl", "bigr"]);
function parseMath(src) {
  let i = 0;
  function readCommand() {
    i++;
    if (i < src.length && !/[a-zA-Z]/.test(src[i])) return src[i++];
    let name = "";
    while (i < src.length && /[a-zA-Z]/.test(src[i])) name += src[i++];
    return name;
  }
  function skipWs() {
    while (i < src.length && src[i] === " ") i++;
  }
  function readArg() {
    skipWs();
    if (src[i] === "{") {
      i++;
      const items = readSeq("}");
      i++;
      return { t: "group", items };
    }
    return readAtom();
  }
  function readAtom() {
    skipWs();
    const c = src[i];
    if (c === void 0) return null;
    if (c === "{") {
      i++;
      const items = readSeq("}");
      i++;
      return { t: "group", items };
    }
    if (c === "\\") {
      const name = readCommand();
      if (IGNORE.has(name)) return readAtom();
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const num = readArg();
        const den = readArg();
        return { t: "frac", num, den };
      }
      if (name === "sqrt") return { t: "sqrt", inner: readArg() };
      if (name === "text" || name === "mathrm" || name === "textrm" || name === "mathbf") {
        skipWs();
        if (src[i] === "{") {
          i++;
          let s = "";
          while (i < src.length && src[i] !== "}") s += src[i++];
          i++;
          return { t: "group", items: [...s].map((ch) => ch === " " ? { t: "space", em: 0.3 } : { t: "ch", c: ch }) };
        }
        return readAtom();
      }
      if (name in SPACES) return { t: "space", em: SPACES[name] };
      if (name in SYMBOLS) return { t: "ch", c: SYMBOLS[name] };
      return { t: "group", items: [...name].map((ch) => ({ t: "ch", c: ch })) };
    }
    i++;
    if (c === "*") return { t: "ch", c: "\xB7" };
    return { t: "ch", c };
  }
  function readSeq(end) {
    const items = [];
    while (i < src.length && src[i] !== end) {
      skipWs();
      if (i >= src.length || src[i] === end) break;
      if (src[i] === "^" || src[i] === "_") {
        const kind = src[i] === "^" ? "sup" : "sub";
        i++;
        const arg = readArg();
        let prev = items.pop() || { t: "group", items: [] };
        if (prev.t !== "scripts") prev = { t: "scripts", base: prev };
        prev[kind] = arg;
        items.push(prev);
        continue;
      }
      const a = readAtom();
      if (a) items.push(a);
    }
    return items;
  }
  return { t: "group", items: readSeq(null) };
}
var SPACED = /* @__PURE__ */ new Set(["=", "+", "-", "\u2212", "\xB7", "\xD7", "\xF7", "\xB1", "\u2264", "\u2265", "\u2260", "\u2248", "<", ">", "\u2192", "\u21D2", "\u21D4"]);

// ../hausaufgaben-app/supabase/functions/_shared/render/layout.js
var DEFAULT_STYLE = {
  paper: "kariert",
  gridMm: 5.47,
  marginLeftMm: 8,
  marginRightMm: 10,
  marginTopMm: 20,
  marginBottomMm: 15,
  lineHeightMm: 5.47,
  capHeightMm: 2.9,
  slantDeg: 0,
  colors: { text: "#1e1b1b", heading: "#1e1b1b", label: "#1e1b1b", result: "#1e1b1b", underline: "#1e1b1b" },
  heading: { underline: true, scale: 1.1 },
  result: { style: "unterstrichen" },
  date: { show: true, position: "ecke", format: "DD.MM.YY" },
  header: true,
  // großer Fach-Titel oben wie in Jans Heft
  beautify: 0.5,
  // 0 = genau wie aufgenommen, 1 = stark verschönert (gerade, gleich groß, glatt)
  variation: 0.5,
  // wie unterschiedlich gleiche Buchstaben aussehen
  topicScale: 2,
  // Größe der Themen-Überschrift
  topicMarker: true,
  // Themen-Überschrift farbig mit Marker
  penWidthMm: 0.3,
  labelIndentMm: 0,
  lineIndentMm: 3
};
function mergeStyle(s = {}) {
  return {
    ...DEFAULT_STYLE,
    ...s,
    colors: { ...DEFAULT_STYLE.colors, ...s.colors || {} },
    heading: { ...DEFAULT_STYLE.heading, ...s.heading || {} },
    result: { ...DEFAULT_STYLE.result, ...s.result || {} },
    date: { ...DEFAULT_STYLE.date, ...s.date || {} }
  };
}
var PAGE_W = 210;
var PAGE_H = 297;
var EM = 120;
var SUPERS = { "\xB2": "2", "\xB3": "3", "\xB9": "1" };
var rnd = (a) => (Math.random() * 2 - 1) * a;
var XH = new Set("acemnorsuvwxz\xE4\xF6\xFC\u0131\xE6\u0153".split(""));
var ASC = new Set("bdfhklt".split("").concat("\xDF"));
var DESC = new Set("gjpqy".split(""));
var CAPS = (c) => /[A-ZÄÖÜ0-9]/.test(c);
var median = (a) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? b[Math.floor(b.length / 2)] : 0;
};
var bbox = (g) => {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const st of g.strokes) for (const [x, y] of st) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, x1, y0, y1 };
};
function despike(st, maxLen = EM * 0.09) {
  let pts = st;
  for (let pass = 0; pass < 4; pass++) {
    const out = [pts[0]];
    let changed = false;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
      const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      if (lu && lv && (ux * vx + uy * vy) / (lu * lv) < -0.75 && Math.min(lu, lv) < maxLen) {
        changed = true;
        continue;
      }
      out.push(b);
    }
    if (pts.length > 1) out.push(pts[pts.length - 1]);
    pts = out;
    if (!changed) break;
  }
  return pts;
}
var chaikin = (st) => {
  if (st.length < 3) return st;
  const o = [st[0]];
  for (let i = 0; i < st.length - 1; i++) {
    const [ax, ay] = st[i], [bx, by] = st[i + 1];
    o.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
  }
  o.push(st[st.length - 1]);
  return o;
};
function raster(g) {
  const b = bbox(g), w = Math.max(1, b.x1 - b.x0), h = Math.max(1, b.y1 - b.y0), N = 10, grid = new Float32Array(N * N);
  for (const st of g.strokes) for (let i = 0; i < st.length; i++) {
    const [x0, y0] = st[i], [x1, y1] = st[Math.min(i + 1, st.length - 1)];
    for (let t = 0; t <= 1; t += 0.25) {
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      const gx = Math.min(N - 1, Math.floor((x - b.x0) / w * N)), gy = Math.min(N - 1, Math.floor((y - b.y0) / h * N));
      grid[gy * N + gx] = 1;
    }
  }
  return { grid, ar: w / h };
}
function dropOutliers(vs) {
  if (vs.length < 4) return vs;
  const r = vs.map(raster), n = vs.length, d = Array.from({ length: n }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let s = 0;
    for (let k = 0; k < 100; k++) s += Math.abs(r[i].grid[k] - r[j].grid[k]);
    s += Math.abs(Math.log(r[i].ar / r[j].ar)) * 12;
    d[i][j] = d[j][i] = s;
  }
  const tot = d.map((row) => row.reduce((a, b) => a + b, 0)), med = tot.indexOf(Math.min(...tot));
  const dist = d[med], lim = median([...dist].filter((_, i) => i !== med)) * 1.2 + 2;
  const keep = vs.filter((_, i) => dist[i] <= lim);
  return keep.length >= 2 ? keep : vs;
}
var normCache = /* @__PURE__ */ new WeakMap();
function normalizeGlyphs(map, beautify = 0.5) {
  if (!map || typeof map !== "object") return map;
  const ck = Math.round(beautify * 10);
  if (!normCache.has(map)) normCache.set(map, /* @__PURE__ */ new Map());
  const cache = normCache.get(map);
  if (cache.has(ck)) return cache.get(ck);
  const strength = Math.min(1, 0.35 + 0.65 * beautify), smooth = (st) => beautify > 1.3 ? chaikin(chaikin(chaikin(st))) : beautify > 0.65 ? chaikin(chaikin(st)) : chaikin(st);
  const tops = { xh: [], asc: [], cap: [] }, bots = { desc: [] };
  for (const [ch, vs] of Object.entries(map)) for (const g of vs || []) {
    if (!g?.strokes?.length) continue;
    const b = bbox(g);
    if (XH.has(ch)) tops.xh.push(b.y0);
    else if (ASC.has(ch)) tops.asc.push(b.y0);
    else if (CAPS(ch)) tops.cap.push(b.y0);
    if (DESC.has(ch)) bots.desc.push(b.y1);
  }
  const X = median(tops.xh) || -EM * 0.6, A = median(tops.asc) || -EM, C = median(tops.cap) || -EM, D = median(bots.desc) || EM * 0.4;
  const out = {}, kkBy = {};
  for (const [ch, vs] of Object.entries(map)) {
    out[ch] = dropOutliers((vs || []).filter((g) => g?.strokes?.length)).map((g) => {
      if (!g?.strokes?.length) return g;
      const b = bbox(g);
      let top = null, bot = 0;
      if (XH.has(ch)) top = X;
      else if (ASC.has(ch)) top = A;
      else if (CAPS(ch)) top = C;
      else if (DESC.has(ch)) {
        top = X;
        bot = D;
      }
      if (g.multi) return g;
      if (top === null) return { ...g, strokes: g.strokes.map((st) => smooth(despike(st))) };
      const want = (DESC.has(ch) ? bot : 0) - top, have = b.y1 - b.y0 || 1;
      const k = 1 + (want / have - 1) * strength, kk = Math.min(1.35, Math.max(0.75, k));
      const yRef = DESC.has(ch) ? b.y0 : b.y1, yTo0 = DESC.has(ch) ? top : 0, yTo = yRef + (yTo0 - yRef) * Math.min(1, strength + 0.15);
      const strokes = g.strokes.map((st) => smooth(despike(st.map(([x, y]) => [(x - b.x0) * kk, yTo + (y - yRef) * kk]))));
      (kkBy[ch] ||= []).push(kk);
      return { ...g, strokes, w: (b.x1 - b.x0) * kk };
    });
  }
  for (const [ch, vs] of Object.entries(out)) {
    if (!vs.some((g) => g?.multi)) continue;
    const ks = [...ch].map((c) => median(kkBy[c] || [1]));
    const kk = ks.reduce((a, b) => a + b, 0) / ks.length;
    out[ch] = vs.map((g) => {
      if (!g?.multi) return g;
      const b = bbox(g);
      return { ...g, strokes: g.strokes.map((st) => smooth(despike(st.map(([x, y]) => [(x - b.x0) * kk, y * kk])))), w: (b.x1 - b.x0) * kk };
    });
  }
  cache.set(ck, out);
  return out;
}
function createLayouter(glyphMapIn, style) {
  const glyphMap = normalizeGlyphs(glyphMapIn, style.beautify ?? 0.5);
  const calm = Math.max(0.15, 1 - Math.max(0, (style.beautify ?? 0.5) - 1));
  const V = 2 * (style.variation ?? 0.5) * calm;
  const LS = style.letterSpacing ?? 1, WS = style.wordSpacing ?? 1;
  let phase = Math.random() * 6.28;
  const cap = style.capHeightMm;
  const missing = /* @__PURE__ */ new Set();
  let inMath = false;
  const shear = Math.tan((style.slantDeg || 0) * Math.PI / 180);
  function pickVariant(variants, ctx) {
    let pool = variants;
    if (ctx && Math.random() < 0.8) {
      const sc = (v) => v.ctx ? (v.ctx.p === ctx.p ? 1 : 0) + (v.ctx.n === ctx.n ? 1 : 0) + (v.ctx.p === "^" === (ctx.p === "^") ? 0.3 : 0) + (v.ctx.n === "$" === (ctx.n === "$") ? 0.3 : 0) : 0;
      const best = Math.max(...pool.map(sc));
      if (best >= 0.6) pool = pool.filter((v) => sc(v) >= best - 0.31);
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }
  const useMulti = (style.beautify ?? 0.5) <= 0.8 && style.context !== false;
  function wordBoxes(w, k, color) {
    const chars = [...w];
    if (useMulti && chars.length >= 2 && glyphMap[w]?.length && Math.random() < 0.85) return [glyphBox(w, k, color)];
    const out = [];
    for (let i = 0; i < chars.length; i++) {
      const pair = chars[i] + (chars[i + 1] || "");
      if (useMulti && chars[i + 1] && glyphMap[pair]?.length && Math.random() < 0.45) {
        out.push(glyphBox(pair, k, color, { p: chars[i - 1] || "^", n: chars[i + 2] || "$" }));
        i++;
        continue;
      }
      out.push(glyphBox(chars[i], k, color, { p: chars[i - 1] || "^", n: chars[i + 1] || "$" }));
    }
    return out;
  }
  function glyphBox(ch, k, color, ctx) {
    const variants = glyphMap[ch] || (ch === "\u2212" ? glyphMap["-"] : null);
    if ((!variants || !variants.length) && SUPERS[ch] && glyphMap[SUPERS[ch]]) {
      const b = glyphBox(SUPERS[ch], k * 0.65, color);
      const up = cap * k * 0.55;
      return { w: b.w, asc: up + b.asc, desc: 0, items: b.items.map((it) => shift(it, 0, -up)) };
    }
    if (!variants || !variants.length) {
      if (ch.trim()) missing.add(ch);
      return { w: cap * 0.5 * k, asc: cap * k, desc: 0, items: [] };
    }
    const g = pickVariant(variants, ctx);
    const s = cap / EM * k * (1 + rnd(0.035 * V));
    const sx = 1 + rnd(0.05 * V);
    const rot = rnd(0.028 * V);
    const sh = shear + rnd(0.05 * V);
    const a1 = rnd(EM * 0.018 * V), a2 = rnd(EM * 0.018 * V), f1 = 0.02 + Math.random() * 0.02, f2 = 0.02 + Math.random() * 0.02, p1 = Math.random() * 6.28, p2 = Math.random() * 6.28;
    phase += 0.35 + Math.random() * 0.25;
    const dy = (Math.sin(phase) * 0.09 + Math.sin(phase * 0.37 + 1.3) * 0.06 + rnd(0.025)) * k * Math.max(0, V * Math.max(0.05, 1.2 - (style.beautify ?? 0.5)));
    let minY = 0, maxY = 0;
    const pts = g.strokes.map((st) => st.map(([x, y]) => {
      const nx = x + a1 * Math.sin(y * f1 + p1), ny = y + a2 * Math.sin(x * f2 + p2);
      const rx = nx * Math.cos(rot) - ny * Math.sin(rot), ry = nx * Math.sin(rot) + ny * Math.cos(rot);
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
      return [rx * sx, ry];
    }));
    const real = typeof g.ga === "number" && ctx && ctx.n !== "$" ? Math.min(Math.max(g.ga, -EM * 0.08), EM * 0.45) * s : null;
    const gap = ((real !== null ? real * 0.7 + cap * 0.14 * k * 0.3 : cap * 0.14 * k) + rnd(cap * 0.035 * calm)) * LS;
    const pad = SPACED.has(ch) ? cap * 0.3 * k : 0;
    const after = ch === ";" && inMath ? cap * 0.35 * k : 0;
    const strokes = pts.map((st) => st.map(([x, y]) => [pad + x * s - y * s * sh, y * s + dy]));
    return {
      w: pad * 2 + g.w * s * sx + gap + after,
      asc: Math.max(-minY * s, 0),
      desc: Math.max(maxY * s, 0),
      items: [{ kind: "strokes", strokes, color }]
    };
  }
  const gapAfterLast = (ln) => cap * 0.14;
  function wobblyLine(x1, y1, x2, y2, color, width = 0.35) {
    const n = Math.max(2, Math.round(Math.abs(x2 - x1) / 4));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([x1 + (x2 - x1) * t + rnd(0.1), y1 + (y2 - y1) * t + rnd(0.18)]);
    }
    return { kind: "strokes", strokes: [pts], color, width };
  }
  function hbox(boxes) {
    let x = 0, asc = 0, desc = 0, frac = false;
    const items = [];
    for (const b of boxes) {
      for (const it of b.items) items.push(shift(it, x, 0));
      x += b.w;
      asc = Math.max(asc, b.asc);
      desc = Math.max(desc, b.desc);
      frac = frac || !!b.frac;
    }
    return { w: x, asc, desc, items, frac };
  }
  function shift(it, dx, dy) {
    return { ...it, strokes: it.strokes.map((st) => st.map(([x, y]) => [x + dx, y + dy])) };
  }
  function mathBox(node, k, color) {
    switch (node.t) {
      case "ch":
        return glyphBox(node.c, k, color);
      case "space":
        return { w: cap * node.em * k, asc: 0, desc: 0, items: [] };
      case "group":
        return hbox(node.items.map((n) => mathBox(n, k, color)));
      case "scripts": {
        const base = mathBox(node.base, k, color);
        const parts = [base];
        let w = 0, asc = base.asc, desc = base.desc;
        const items = [];
        if (node.sup) {
          const sb = mathBox(node.sup, k * 0.65, color);
          const up = Math.max(cap * k * 0.55, base.asc - sb.asc * 0.5);
          for (const it of sb.items) items.push(shift(it, base.w, -up));
          w = Math.max(w, sb.w);
          asc = Math.max(asc, up + sb.asc);
        }
        if (node.sub) {
          const sb = mathBox(node.sub, k * 0.65, color);
          const down = cap * k * 0.35;
          for (const it of sb.items) items.push(shift(it, base.w, down));
          w = Math.max(w, sb.w);
          desc = Math.max(desc, down + sb.desc);
        }
        return { w: base.w + w + cap * 0.08, asc, desc, items: [...parts[0].items, ...items] };
      }
      case "frac": {
        const num = mathBox(node.num, k * 0.9, color);
        const den = mathBox(node.den, k * 0.9, color);
        const pad = cap * 0.2 * k;
        const w = Math.max(num.w, den.w) + pad * 2;
        const axis = -cap * k * 0.45, gap = cap * 0.25 * k;
        const nb = axis - gap - num.desc, db = axis + gap + den.asc;
        const items = [
          ...num.items.map((it) => shift(it, (w - num.w) / 2, nb)),
          ...den.items.map((it) => shift(it, (w - den.w) / 2, db)),
          wobblyLine(pad * 0.3, axis, w - pad * 0.3, axis, color)
        ];
        return { w: w + cap * 0.15, asc: -(nb - num.asc), desc: db + den.desc, items, frac: k > 0.8 };
      }
      case "sqrt": {
        const inner = mathBox(node.inner, k, color);
        const hw = cap * 0.55 * k, top = -inner.asc - cap * 0.25 * k, bot = inner.desc + cap * 0.1;
        const rad = {
          kind: "strokes",
          color,
          strokes: [[
            [0, -cap * 0.35 * k],
            [hw * 0.3, -cap * 0.45 * k],
            [hw * 0.6, bot],
            [hw, top],
            [hw + inner.w + cap * 0.1, top + rnd(0.15)]
          ]]
        };
        return { w: hw + inner.w + cap * 0.25, asc: -top + 0.3, desc: bot, items: [rad, ...inner.items.map((it) => shift(it, hw + cap * 0.05, 0))] };
      }
      default:
        return { w: 0, asc: 0, desc: 0, items: [] };
    }
  }
  function tokens(text, k, color) {
    const out = [];
    const parts = String(text || "").split(/(\$[^$]*\$)/);
    for (const p of parts) {
      if (!p) continue;
      if (p.startsWith("$") && p.endsWith("$") && p.length > 1) {
        inMath = true;
        out.push({ box: mathBox(parseMath(p.slice(1, -1)), k, color) });
        inMath = false;
      } else {
        const words = p.split(/(\s+)/);
        for (const w of words) {
          if (!w) continue;
          if (/^\s+$/.test(w)) out.push({ space: true });
          else out.push({ box: hbox(wordBoxes(w, k, color)) });
        }
      }
    }
    return out;
  }
  function wrap(toks, maxW) {
    const lines = [];
    let cur = [];
    let w = 0;
    const spaceW = cap * 0.5 * WS;
    for (const t of toks) {
      if (t.space) {
        if (cur.length) {
          cur.push({ w: spaceW + rnd(0.3), asc: 0, desc: 0, items: [] });
          w += spaceW;
        }
        continue;
      }
      if (w + t.box.w > maxW && cur.length) {
        while (cur.length && !cur[cur.length - 1].items.length) cur.pop();
        lines.push(hbox(cur));
        cur = [];
        w = 0;
      }
      cur.push(t.box);
      w += t.box.w;
    }
    while (cur.length && !cur[cur.length - 1].items.length) cur.pop();
    if (cur.length) lines.push(hbox(cur));
    return lines;
  }
  return { tokens, wrap, hbox, glyphBox, wobblyLine, gapAfterLast, shift, missing };
}
function formatDate(fmt, d = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return fmt.replace("DD", p(d.getDate())).replace("MM", p(d.getMonth() + 1)).replace("YYYY", d.getFullYear()).replace("YY", String(d.getFullYear()).slice(2));
}
var SUBJECTS = [
  [/^(m|ma|mathe|mathematik)$/i, "MATHE", "#3e7f86", "#84ff80"],
  [/^(d|de|deutsch)$/i, "DEUTSCH", "#ffa47f"],
  [/^(e|en|engl|englisch|e1|e2)$/i, "ENGLISCH", "#7fb8ff"],
  [/^(f|fr|franz|französisch|f2|f3)$/i, "FRANZ\xD6SISCH", "#9fa8ff"],
  [/^(l|la|lat|latein|l1|l2|l3)$/i, "LATEIN", "#ff8fa3"],
  [/^(gk|gmk|gemeinschaftskunde|pol|politik|sk|sowi)$/i, "GEMEINSCHAFTSKUNDE", "#b58cff"],
  [/^(g|ge|gesch|geschichte)$/i, "GESCHICHTE", "#d9a066"],
  [/^(geo|ek|erdkunde|geographie)$/i, "GEOGRAPHIE", "#7fd0b0"],
  [/^(bio|bi|biologie)$/i, "BIO", "#7fd88f"],
  [/^(ph|phy|physik)$/i, "PHYSIK", "#7fb2ff"],
  [/^(ch|che|chemie)$/i, "CHEMIE", "#ffd36b"],
  [/^(inf|info|informatik)$/i, "INFORMATIK", "#8fd3ff"],
  [/^(wbs|wirtschaft|wi)$/i, "WBS", "#f2b26b"],
  [/^(rel|ev|evr|rk|ethik|eth)$/i, "RELIGION", "#c9a0ff"]
];
function subjectTitle(subject) {
  const s = String(subject || "").trim();
  for (const [re, name, col, line] of SUBJECTS) if (re.test(s)) return { name, col, line };
  return s ? { name: s.toUpperCase(), col: "#8fb8ff" } : null;
}
var deepMerge = (a, b) => {
  const o = { ...a || {} };
  for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === "object" && !Array.isArray(v) ? deepMerge(a?.[k], v) : v;
  return o;
};
function layoutPages(blocks, glyphMap, styleIn, date = /* @__PURE__ */ new Date(), opts = {}) {
  const st0 = subjectTitle(opts.subject), ps = st0 && styleIn?.perSubject?.[st0.name];
  const style = mergeStyle(ps ? deepMerge(styleIn, ps) : styleIn);
  const L = createLayouter(glyphMap, style);
  let C = style.colors;
  const q = style.paper === "kariert" ? style.gridMm : style.lineHeightMm;
  const off = style.paper === "kariert" ? style.gridOffsetYMm || 0 : 0;
  const snapAbs = (v) => off + Math.ceil((v - off) / q - 1e-6) * q;
  const snap = (v) => Math.ceil(v / q - 1e-6) * q;
  const top0 = style.paper === "kariert" ? snapAbs(style.marginTopMm) : style.marginTopMm;
  const left = style.marginLeftMm, right = PAGE_W - style.marginRightMm;
  const bottom = PAGE_H - style.marginBottomMm;
  const pages = [];
  let page;
  let rowTop;
  const newPage = () => {
    page = { items: [] };
    pages.push(page);
    rowTop = top0;
  };
  newPage();
  function place(box, x) {
    const cap = style.capHeightMm;
    const std = Math.max(q, snap(cap + 0.6));
    const extraAbove = box.frac ? q : Math.max(0, box.asc - cap * 1.6);
    const base = rowTop + std + (extraAbove > 0.15 ? snap(extraAbove) : 0);
    const extraBelow = box.frac ? Math.max(box.desc, q * 0.5) : Math.max(0, box.desc - cap * 1);
    let h = Math.max(1, Math.ceil((base - rowTop + (extraBelow > 0.15 ? extraBelow + 0.4 : 0)) / style.lineHeightMm - 1e-6)) * style.lineHeightMm;
    if (rowTop + h > bottom) {
      newPage();
      return place(box, x);
    }
    const drift = rnd(0.25), slope = rnd(0.6) / Math.max(box.w, 1);
    for (const it of box.items) {
      page.items.push({ ...it, strokes: it.strokes.map((st) => st.map(([px, py]) => [px + x, py + base + drift + px * slope])) });
    }
    rowTop += h;
    return base;
  }
  const subj = subjectTitle(opts.subject);
  const head = style.header !== false ? subj : null;
  if (style.fachfarbe && subj) C = { ...C, heading: subj.col, label: subj.col, underline: subj.col };
  const lighten = (hx, f) => {
    const n = parseInt(hx.slice(1), 16);
    const m = (c) => Math.round(c + (255 - c) * f).toString(16).padStart(2, "0");
    return `#${m(n >> 16)}${m(n >> 8 & 255)}${m(n & 255)}`;
  };
  const hlCol = style.fachfarbe && subj ? lighten(subj.col, 0.55) : C.highlight || "#ffe066";
  const hStyle = style.heading.style || (style.heading.underline === false ? "keine" : "unterstrichen");
  const tStyle = style.topicStyle || (style.topicMarker === false ? "normal" : "marker");
  const gridTop = off || q * 2;
  const putAt = (box, x, base) => {
    for (const it of box.items) page.items.push({ ...it, strokes: it.strokes.map((st) => st.map(([px, py]) => [px + x, py + base])) });
  };
  function drawHead() {
    if (style.date.show && style.date.position === "ecke") {
      const d = L.hbox(L.tokens(formatDate(style.date.format, date), 1.05, C.text).map((t2) => t2.box || { w: 1.5, asc: 0, desc: 0, items: [] }));
      putAt(d, PAGE_W - 6 - d.w, Math.max(4.5, gridTop - 4.2));
    }
    if (!head) return;
    let k = 9 / style.capHeightMm;
    let t = L.hbox(L.tokens(head.name, k, head.col).map((x2) => x2.box || { w: 3, asc: 0, desc: 0, items: [] }));
    if (t.w > 130) {
      k *= 130 / t.w;
      t = L.hbox(L.tokens(head.name, k, head.col).map((x2) => x2.box || { w: 3, asc: 0, desc: 0, items: [] }));
    }
    const base = gridTop - 0.6, x = (PAGE_W - t.w) / 2;
    const thin = (st) => {
      const o = [st[0]];
      for (const p of st) {
        const l = o[o.length - 1];
        if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 0.9) o.push(p);
      }
      if (o.length > 1 && st.length > 1) o.push(st[st.length - 1]);
      return o;
    };
    for (const it of t.items) page.items.push({ ...it, width: 0.95, strokes: it.strokes.map((st) => thin(st.map(([px, py]) => [px + x, py + base]))) });
    if (head.line) page.items.push({ ...L.wobblyLine(x + t.w + 1.5, base - 0.4, PAGE_W, base - 0.4, head.line), width: 0.5 });
  }
  drawHead();
  if (style.date.show && style.date.position !== "ecke") {
    const d = L.hbox(L.tokens(formatDate(style.date.format, date), 0.9, C.text).map((t) => t.box || { w: 1.5, asc: 0, desc: 0, items: [] }));
    const x = style.date.position === "links" ? left : right - d.w;
    const save = rowTop;
    place(d, x);
    if (style.date.position === "rechts") rowTop = save;
  }
  let firstHeading = true;
  let pendingLabel = null;
  const contentW = right - left;
  function boxAround(ln, x, base, col) {
    const t = base - ln.asc - 1.1, b = base + Math.max(ln.desc, 0.6) + 1, l = x - 1.6, r = x + ln.w - L.gapAfterLast(ln) + 1.6;
    page.items.push(L.wobblyLine(l, t, r, t, col), L.wobblyLine(r, t, r, b, col), L.wobblyLine(r, b, l, b, col), L.wobblyLine(l, b, l, t, col));
  }
  function wave(x1, y, x2, col, w = 0.35) {
    const pts = [];
    for (let x = x1; x <= x2; x += 0.6) pts.push([x, y + Math.sin((x - x1) / 1.2) * 0.4 + rnd(0.04)]);
    page.items.push({ kind: "strokes", strokes: [pts], color: col, width: w });
  }
  function figure(b) {
    flushLabel();
    const H2 = Math.min(110, Math.max(20, Number(b.height) || 48));
    if (rowTop + H2 + q > bottom) newPage();
    const y0 = rowTop + q * 0.6, x0 = left + (style.lineIndentMm || 0), W2 = Math.min(contentW - 6, Number(b.width) || H2 * 1.35);
    const col = b.color || C.text, line = (a, c, d, e, cc = col, w) => page.items.push({ ...L.wobblyLine(a, c, d, e, cc), ...w ? { width: w } : {} });
    const label = (t, x, y, k = 0.8, cc = col) => {
      const bx = L.hbox(L.tokens(String(t), k, cc).map((z) => z.box || { w: 1, asc: 0, desc: 0, items: [] }));
      putAt(bx, x, y);
      return bx.w;
    };
    const kind = b.kind || "graph";
    if (kind === "graph") {
      const [xa, xb] = b.x || [-4, 4], [ya, yb] = b.y || [-3, 5];
      const sx = W2 / (xb - xa), sy = H2 / (yb - ya), X = (v) => x0 + (v - xa) * sx, Y = (v) => y0 + (yb - v) * sy;
      line(X(xa), Y(0), X(xb), Y(0));
      line(X(0), Y(ya), X(0), Y(yb));
      line(X(xb) - 1.4, Y(0) - 0.9, X(xb), Y(0));
      line(X(xb) - 1.4, Y(0) + 0.9, X(xb), Y(0));
      line(X(0) - 0.9, Y(yb) + 1.4, X(0), Y(yb));
      line(X(0) + 0.9, Y(yb) + 1.4, X(0), Y(yb));
      for (let v = Math.ceil(xa); v <= xb - 0.5; v++) if (v) {
        line(X(v), Y(0) - 0.6, X(v), Y(0) + 0.6);
        if (Math.abs(v) % (b.step || 1) === 0) label(v, X(v) - 0.8, Y(0) + 3.6, 0.62);
      }
      for (let v = Math.ceil(ya); v <= yb - 0.5; v++) if (v) {
        line(X(0) - 0.6, Y(v), X(0) + 0.6, Y(v));
        if (Math.abs(v) % (b.step || 1) === 0) label(v, X(0) - 3.4, Y(v) + 1, 0.62);
      }
      label("x", X(xb) - 1, Y(0) - 1.6, 0.75);
      label("y", X(0) + 1.4, Y(yb) + 1.8, 0.75);
      const cols = [C.result !== C.text ? C.result : "#1d4ed8", "#c2410c", "#15803d"];
      (b.fns || []).slice(0, 3).forEach((f, i) => {
        const fn = (x) => (Number(f.a) || 0) * x * x + (Number(f.m ?? f.b1) || 0) * x + (Number(f.b ?? f.c) || 0);
        const pts = [];
        for (let x = xa; x <= xb + 1e-9; x += (xb - xa) / 80) {
          const y = fn(x);
          if (y >= ya && y <= yb) pts.push([X(x) + rnd(0.08), Y(y) + rnd(0.08)]);
          else if (pts.length) break;
        }
        if (pts.length > 1) page.items.push({ kind: "strokes", strokes: [pts], color: f.color || cols[i], width: 0.4 });
        if (f.name && pts.length) label(f.name, pts.at(-1)[0] - 6, pts.at(-1)[1] - 1.5, 0.75, f.color || cols[i]);
      });
    } else if (kind === "dreieck" || kind === "triangle") {
      const A = [x0 + 2, y0 + H2 - 2], B = [x0 + W2 - 2, y0 + H2 - 2], Cp = [x0 + W2 * (b.top ?? 0.35), y0 + 3];
      line(...A, ...B);
      line(...B, ...Cp);
      line(...Cp, ...A);
      const n = b.labels || ["A", "B", "C"];
      label(n[0], A[0] - 4, A[1] + 3);
      label(n[1], B[0] + 1, B[1] + 3);
      label(n[2], Cp[0] - 1, Cp[1] - 1.5);
      const s = b.sides || [];
      if (s[0]) label(s[0], (A[0] + B[0]) / 2 - 2, A[1] + 4.2, 0.75);
      if (s[1]) label(s[1], (B[0] + Cp[0]) / 2 + 1.5, (B[1] + Cp[1]) / 2, 0.75);
      if (s[2]) label(s[2], (A[0] + Cp[0]) / 2 - 6, (A[1] + Cp[1]) / 2, 0.75);
      if (b.rightAngle) {
        const r = 3;
        line(A[0] + r, A[1], A[0] + r, A[1] - r);
        line(A[0], A[1] - r, A[0] + r, A[1] - r);
      }
    } else if (kind === "rechteck" || kind === "rect") {
      const w = W2 * 0.8, h = H2 * 0.7, a = x0 + 4, t = y0 + 3;
      line(a, t, a + w, t);
      line(a + w, t, a + w, t + h);
      line(a + w, t + h, a, t + h);
      line(a, t + h, a, t);
      if (b.w) label(b.w, a + w / 2 - 3, t + h + 4.5, 0.75);
      if (b.h) label(b.h, a + w + 1.5, t + h / 2 + 1, 0.75);
    } else if (kind === "kreis" || kind === "circle") {
      const r = Math.min(W2, H2) / 2 - 2, cx = x0 + r + 2, cy = y0 + H2 / 2, pts = [];
      for (let t = 0; t <= Math.PI * 2 + 0.2; t += 0.12) pts.push([cx + Math.cos(t) * r * (1 + rnd(0.01)), cy + Math.sin(t) * r * (1 + rnd(0.01))]);
      page.items.push({ kind: "strokes", strokes: [pts], color: col });
      line(cx, cy, cx + r, cy);
      label(b.r || "r", cx + r / 2 - 1, cy - 1.2, 0.75);
    } else if (kind === "pfeile" || kind === "flow") {
      const items = (b.items || []).slice(0, 5);
      let cx = x0;
      const mid = y0 + H2 / 2;
      items.forEach((t, i) => {
        const lb = L.hbox(L.tokens(String(t), 0.8, col).map((z) => z.box || { w: 1, asc: 0, desc: 0, items: [] }));
        const w = lb.w + 5;
        putAt(lb, cx + 2.5, mid + 1);
        line(cx, mid - 4.5, cx + w, mid - 4.5);
        line(cx + w, mid - 4.5, cx + w, mid + 3);
        line(cx + w, mid + 3, cx, mid + 3);
        line(cx, mid + 3, cx, mid - 4.5);
        cx += w;
        if (i < items.length - 1) {
          line(cx + 1.5, mid - 0.7, cx + 7.5, mid - 0.7);
          line(cx + 6, mid - 2, cx + 7.5, mid - 0.7);
          line(cx + 6, mid + 0.6, cx + 7.5, mid - 0.7);
          cx += 9;
        }
      });
    }
    rowTop = snap(y0 + H2 + (kind === "graph" ? 5 : 3) - off) + off;
  }
  function flushLabel() {
    if (pendingLabel) {
      place(pendingLabel, left + style.labelIndentMm);
      pendingLabel = null;
    }
  }
  function textBlock(text, color, isResult) {
    const indent = style.lineIndentMm;
    const toks = L.tokens(text, 1, color);
    let firstX = left + indent;
    let lab = null;
    if (pendingLabel) {
      lab = pendingLabel;
      pendingLabel = null;
      firstX = Math.max(left + style.labelIndentMm + lab.w + style.capHeightMm * 0.6, left + indent);
    }
    const lines = L.wrap(toks, right - firstX);
    lines.forEach((ln, i) => {
      let box = ln, x = i === 0 ? firstX : left + indent;
      if (i === 0 && lab) {
        const offset = firstX - (left + style.labelIndentMm);
        box = {
          w: offset + ln.w,
          asc: Math.max(lab.asc, ln.asc),
          desc: Math.max(lab.desc, ln.desc),
          items: [...lab.items, ...ln.items.map((it) => L.shift(it, offset, 0))]
        };
        x = left + style.labelIndentMm;
      }
      const startX = x + (box.w - ln.w);
      const base = place(box, x);
      if (isResult) decorate(startX, base, ln);
    });
  }
  function decorate(x, base, ln) {
    const st = style.result.style, col = C.underline;
    const w = ln.w - style.capHeightMm * 0.05;
    if (st === "unterstrichen" || st === "doppelt_unterstrichen") {
      const y = base + Math.max(ln.desc, 0.4) + 0.7;
      page.items.push(L.wobblyLine(x - 0.5, y, x + w + 0.5, y, col));
      if (st === "doppelt_unterstrichen") page.items.push(L.wobblyLine(x - 0.5, y + 0.8, x + w + 0.5, y + 0.8, col));
    } else if (st === "kasten") {
      const t = base - ln.asc - 1.2, b = base + ln.desc + 1, l = x - 1.5, r = x + w + 1.5;
      page.items.push(L.wobblyLine(l, t, r, t, col), L.wobblyLine(r, t, r, b, col), L.wobblyLine(r, b, l, b, col), L.wobblyLine(l, b, l, t, col));
    }
  }
  for (const b of blocks || []) {
    if (b.type === "heading") {
      flushLabel();
      if (!firstHeading && rowTop > top0 + style.lineHeightMm * 1.5 && style.lineHeightMm < 8) rowTop += style.lineHeightMm;
      const centered = firstHeading;
      firstHeading = false;
      const k = centered ? style.topicScale || 2 : style.heading.scale || 1.1;
      const col = centered && subj && tStyle !== "normal" ? subj.col : C.heading;
      const lines = L.wrap(L.tokens(b.text, k, col), contentW * (centered ? 0.9 : 0.75));
      for (const ln of lines) {
        const x = centered ? (PAGE_W - ln.w) / 2 : left;
        if (centered) {
          const save = page.items.length;
          const base = place(ln, x);
          if (tStyle === "marker") for (let i = save; i < page.items.length; i++) page.items[i] = { ...page.items[i], width: 0.75 };
          if (tStyle === "kasten") {
            boxAround(ln, x, base, col);
            if (style.capHeightMm > 3.1) rowTop += style.lineHeightMm;
          }
          if (tStyle === "welle") wave(x - 1, base + Math.max(ln.desc, 0.8) + 1.4, x + ln.w - L.gapAfterLast(ln) + 1, col, 0.45);
          if (tStyle === "unterstrichen" || tStyle === "doppelt") {
            const y = base + Math.max(ln.desc, 0.8) + 1.2;
            page.items.push(L.wobblyLine(x - 1, y, x + ln.w - L.gapAfterLast(ln) + 1, y, col, 0.5));
            if (tStyle === "doppelt") page.items.push(L.wobblyLine(x - 1, y + 1.3, x + ln.w - L.gapAfterLast(ln) + 1, y + 1.3, col, 0.5));
          }
        } else {
          const save = page.items.length;
          const base = place(ln, x);
          const x2 = x + ln.w - L.gapAfterLast(ln);
          if (hStyle === "marker") {
            const h = Math.max(2.4, (ln.asc + Math.max(ln.desc, 0)) * 0.85), y = base - ln.asc * 0.38;
            page.items.splice(save, 0, { ...L.wobblyLine(x - 1, y, x2 + 1, y, hlCol, h), width: h });
          } else if (hStyle === "kasten") {
            boxAround(ln, x, base, C.underline);
            if (style.capHeightMm > 3.1) rowTop += style.lineHeightMm;
          } else if (hStyle === "welle") wave(x - 0.4, base + 1.1, x2, C.underline, 0.35);
          else if (hStyle === "marker-unter") {
            const y = base + 0.2, h = Math.max(1.6, ln.asc * 0.45);
            page.items.splice(save, 0, { ...L.wobblyLine(x - 0.8, y - h * 0.35, x2 + 0.8, y - h * 0.35, hlCol, h), width: h });
          } else if (hStyle === "unterstrichen" || hStyle === "doppelt") {
            const y = base + Math.max(ln.desc, 0.5) + 0.7;
            page.items.push(L.wobblyLine(x - 0.4, y, x2, y, C.underline));
            if (hStyle === "doppelt") page.items.push(L.wobblyLine(x - 0.4, y + 1, x2, y + 1, C.underline));
          }
        }
      }
    } else if (b.type === "label") {
      flushLabel();
      pendingLabel = L.hbox(L.tokens(b.text, 1, C.label).map((t) => t.box || { w: 1.5, asc: 0, desc: 0, items: [] }));
    } else if (b.type === "line") {
      textBlock(b.text, C.text, false);
    } else if (b.type === "result") {
      textBlock(b.text, C.result, true);
    } else if (b.type === "figure") {
      figure(b);
    } else if (b.type === "marker") {
      const save = page.items.length;
      textBlock(b.text, C.text, false);
      const added = page.items.slice(save);
      let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
      for (const it of added) for (const st of it.strokes) for (const [px, py] of st) {
        x1 = Math.min(x1, px);
        x2 = Math.max(x2, px);
        y1 = Math.min(y1, py);
        y2 = Math.max(y2, py);
      }
      if (isFinite(x1)) {
        const h = Math.max(2.4, (y2 - y1) * 0.75);
        page.items.splice(save, 0, { ...L.wobblyLine(x1 - 1, (y1 + y2) / 2 + 0.3, x2 + 1, (y1 + y2) / 2 + 0.3, b.color || hlCol, h), width: h });
      }
    } else if (b.type === "gap") {
      flushLabel();
      rowTop += style.lineHeightMm;
      if (rowTop > bottom) newPage();
    }
  }
  flushLabel();
  return { pages, style, missing: [...L.missing] };
}

// ../hausaufgaben-app/supabase/functions/_shared/render/pdf.js
var MM = 72 / 25.4;
var W = 210 * MM;
var H = 297 * MM;
function hex(c) {
  const n = parseInt(String(c || "#1a2a6c").replace("#", ""), 16);
  return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
}
function strokePath(pts) {
  const p = pts.map(([x, y]) => [x * MM, y * MM]);
  if (p.length === 1) return `M ${p[0][0]} ${p[0][1]} L ${p[0][0] + 0.3} ${p[0][1] + 0.3}`;
  let d = `M ${p[0][0].toFixed(2)} ${p[0][1].toFixed(2)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
    d += ` Q ${p[i][0].toFixed(2)} ${p[i][1].toFixed(2)} ${mx.toFixed(2)} ${my.toFixed(2)}`;
  }
  const l = p[p.length - 1];
  return d + ` L ${l[0].toFixed(2)} ${l[1].toFixed(2)}`;
}
function drawPaper(page, style) {
  const grid = rgb(0.72, 0.79, 0.86);
  if (style.paper === "kariert") {
    const g = style.gridMm * MM;
    for (let x = W % g / 2; x <= W; x += g) page.drawLine({ start: { x, y: 0 }, end: { x, y: H }, thickness: 0.35, color: grid });
    for (let y = H; y >= 0; y -= g) page.drawLine({ start: { x: 0, y }, end: { x: W, y }, thickness: 0.35, color: grid });
  } else if (style.paper === "liniert") {
    for (let mm = style.marginTopMm + style.lineHeightMm; mm < 297 - 5; mm += style.lineHeightMm) {
      const y = H - mm * MM;
      page.drawLine({ start: { x: 0, y }, end: { x: W, y }, thickness: 0.4, color: grid });
    }
    const x = (style.marginLeftMm - 4) * MM;
    page.drawLine({ start: { x, y: 0 }, end: { x, y: H }, thickness: 0.5, color: rgb(0.85, 0.45, 0.45) });
  }
}
async function renderPdf(blocks, glyphMap, style, date, opts = {}) {
  const layout = layoutPages(blocks, glyphMap, style, date, opts);
  const doc = await PDFDocument.create();
  for (const pg of layout.pages) {
    const page = doc.addPage([W, H]);
    drawPaper(page, layout.style);
    for (const it of pg.items) {
      for (const st of it.strokes) {
        if (!st.length) continue;
        page.drawSvgPath(strokePath(st), {
          x: 0,
          y: H,
          borderColor: hex(it.color),
          borderWidth: (it.width || (layout.style.penWidthMm || 0.3) * 1.07) * MM,
          borderLineCap: LineCapStyle.Round
        });
      }
    }
  }
  return { bytes: await doc.save(), missing: layout.missing, pageCount: layout.pages.length };
}
var near = (a, b) => Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) < 0.05;
function cleanStroke(st) {
  const seen = [], dup = st.map((p) => {
    const d = seen.some((q) => near(q, p));
    seen.push(p);
    return d;
  });
  const out = [];
  for (let i = 0; i < st.length; i++) {
    if (dup[i]) continue;
    if (i + 1 < st.length && dup[i + 1] && out.length) {
      const last = out[out.length - 1], dl = Math.hypot(last[0] - st[i][0], last[1] - st[i][1]);
      if (dl > 0.5 && out.slice(0, -1).some((q) => Math.hypot(q[0] - st[i][0], q[1] - st[i][1]) < dl)) continue;
    }
    out.push(st[i]);
  }
  return out.length ? out : st.slice(0, 1);
}
function glyphMapFromRows(rows) {
  const map = {};
  for (const r of rows || []) {
    if (!r?.data?.strokes) continue;
    (map[r.ch] ||= []).push({ ...r.data, strokes: r.data.strokes.map(cleanStroke) });
  }
  return map;
}

// ../hausaufgaben-app/supabase/functions/_shared/goodnotes.js
var unzipSync, zipSync, strFromU8, strToU8;
function readVarint(b, i) {
  let r = 0n, s = 0n;
  for (; ; ) {
    const c = b[i++];
    r |= BigInt(c & 127) << s;
    s += 7n;
    if (c < 128) return [r, i];
  }
}
function pbParse(b) {
  const out = [];
  let i = 0;
  while (i < b.length) {
    let key2;
    [key2, i] = readVarint(b, i);
    const f = Number(key2 >> 3n), w = Number(key2 & 7n);
    if (w === 0) {
      let v;
      [v, i] = readVarint(b, i);
      out.push({ f, w, v });
    } else if (w === 1) {
      out.push({ f, w, v: b.slice(i, i + 8) });
      i += 8;
    } else if (w === 5) {
      out.push({ f, w, v: b.slice(i, i + 4) });
      i += 4;
    } else if (w === 2) {
      let l;
      [l, i] = readVarint(b, i);
      l = Number(l);
      out.push({ f, w, v: b.slice(i, i + l) });
      i += l;
    } else throw new Error("wire type " + w);
  }
  return out;
}
function pbFrames(b) {
  const out = [];
  let i = 0;
  while (i < b.length) {
    let l;
    [l, i] = readVarint(b, i);
    l = Number(l);
    out.push(b.slice(i, i + l));
    i += l;
  }
  return out;
}
function varint(n) {
  let v = BigInt(n);
  const out = [];
  do {
    let c = Number(v & 0x7fn);
    v >>= 7n;
    if (v) c |= 128;
    out.push(c);
  } while (v);
  return out;
}
function cat(parts) {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const o = new Uint8Array(len);
  let k = 0;
  for (const p of parts) {
    o.set(p, k);
    k += p.length;
  }
  return o;
}
var key = (f, w) => varint(BigInt(f) << 3n | BigInt(w));
var vInt = (f, n) => Uint8Array.from([...key(f, 0), ...varint(n)]);
var vBytes = (f, bytes) => cat([Uint8Array.from([...key(f, 2), ...varint(bytes.length)]), bytes]);
var vStr = (f, s) => vBytes(f, strToU8(s));
var vF32 = (f, x) => {
  const b = new Uint8Array(5 + 0);
  const dv = new DataView(new ArrayBuffer(4));
  dv.setFloat32(0, x, true);
  return cat([Uint8Array.from(key(f, 5)), new Uint8Array(dv.buffer)]);
};
var msg = (...parts) => cat(parts);
var frame = (b) => cat([Uint8Array.from(varint(b.length)), b]);
var pbEncode = (fields) => cat(fields.map(({ f, w, v }) => w === 0 ? vInt(f, v) : w === 2 ? vBytes(f, v) : cat([Uint8Array.from(key(f, w)), v])));
function lz4LiteralsOnly(src) {
  const n = src.length;
  const head = [];
  if (n < 15) head.push(n << 4);
  else {
    head.push(240);
    let r = n - 15;
    while (r >= 255) {
      head.push(255);
      r -= 255;
    }
    head.push(r);
  }
  return cat([Uint8Array.from(head), src]);
}
function bv41(raw) {
  const block = lz4LiteralsOnly(raw);
  const h = new DataView(new ArrayBuffer(12));
  h.setUint8(0, 98);
  h.setUint8(1, 118);
  h.setUint8(2, 52);
  h.setUint8(3, 49);
  h.setUint32(4, raw.length, true);
  h.setUint32(8, block.length, true);
  return cat([new Uint8Array(h.buffer), block, strToU8("bv4$")]);
}
var SIG = "vuA(v)A(S(uu))A(S(uuuu))vA(f)";
function strokeTpl(points, width) {
  const segs = [];
  if (points.length === 1) points = [points[0], [points[0][0] + 0.3, points[0][1] + 0.3]];
  for (let i = 1; i < points.length - 1; i++) {
    segs.push([points[i][0], points[i][1], (points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2]);
  }
  const l = points[points.length - 1], p = points[points.length - 2];
  segs.push([(p[0] + l[0]) / 2, (p[1] + l[1]) / 2, l[0], l[1]]);
  const sig = strToU8(SIG);
  const size = 8 + sig.length + 1 + 2 + 4 + (4 + 2 * (segs.length + 1)) + (4 + 8) + (4 + 16 * segs.length) + 2 + 4;
  const dv = new DataView(new ArrayBuffer(size));
  const u8 = new Uint8Array(dv.buffer);
  let o = 0;
  u8.set(strToU8("tpl"), 0);
  o = 4;
  dv.setUint32(o, size, true);
  o += 4;
  u8.set(sig, o);
  o += sig.length;
  u8[o++] = 0;
  dv.setUint16(o, 2, true);
  o += 2;
  dv.setFloat32(o, width, true);
  o += 4;
  dv.setUint32(o, segs.length + 1, true);
  o += 4;
  dv.setUint16(o, 0, true);
  o += 2;
  for (let i = 0; i < segs.length; i++) {
    dv.setUint16(o, 1, true);
    o += 2;
  }
  dv.setUint32(o, 1, true);
  o += 4;
  dv.setFloat32(o, points[0][0], true);
  dv.setFloat32(o + 4, points[0][1], true);
  o += 8;
  dv.setUint32(o, segs.length, true);
  o += 4;
  for (const s of segs) {
    for (let k = 0; k < 4; k++) {
      dv.setFloat32(o, s[k], true);
      o += 4;
    }
  }
  dv.setUint16(o, 1, true);
  o += 2;
  dv.setUint32(o, 0, true);
  o += 4;
  if (o !== size) throw new Error("tpl size mismatch");
  return u8;
}
var rand32 = () => Math.random() * 4294967295 >>> 0;
var uuid = () => crypto.randomUUID().toUpperCase();
function rgba(hex2, a = 1) {
  const n = parseInt(String(hex2 || "#1e1b1b").replace("#", ""), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, a];
}
function strokeFrames(points, width, color, index, docHash, seq) {
  const id = uuid(), r = rand32(), rz = rand32();
  const head = msg(vStr(1, id), vBytes(2, msg(vInt(1, 2), vInt(2, r))), vInt(8, docHash), vInt(9, seq), vInt(14, 5381), vInt(16, 24));
  const [cr, cg, cb, ca] = rgba(color);
  const body = msg(
    vStr(1, id),
    vBytes(2, bv41(strokeTpl(points, width))),
    vBytes(4, msg(vF32(1, cr), vF32(2, cg), vF32(3, cb), vF32(4, ca))),
    vBytes(6, new Uint8Array(0)),
    vBytes(7, vBytes(1, msg(index ? vInt(1, index) : new Uint8Array(0), vInt(2, rz)))),
    vBytes(9, new Uint8Array(0)),
    vBytes(15, msg(vInt(1, 2), vInt(2, r))),
    vBytes(20, new Uint8Array(0)),
    vInt(21, 24)
  );
  return cat([frame(head), frame(vBytes(7, body))]);
}
var f32 = (b) => new DataView(b.buffer, b.byteOffset, 4).getFloat32(0, true);
function readTemplate(zipBytes) {
  const files = unzipSync(zipBytes);
  const notesIdx = pbFrames(files["index.notes.pb"]).map((fr) => pbParse(fr));
  const notesPath = strFromU8(notesIdx[0].find((x) => x.f === 2).v);
  let docHash = null, page = { w: 1091.3467, h: 1543.465 }, grid = null, title = null;
  for (const fr of pbFrames(files["index.events.pb"] || new Uint8Array(0))) {
    for (const top of pbParse(fr)) {
      if (top.w !== 2) continue;
      let inner;
      try {
        inner = pbParse(top.v);
      } catch {
        continue;
      }
      if (top.f === 30) {
        const h = inner.find((x) => x.f === 13 && x.w === 0);
        if (h) docHash = h.v;
        const t = inner.find((x) => x.f === 2);
        if (t) {
          const n = pbParse(t.v).find((x) => x.f === 1);
          if (n) title = strFromU8(n.v);
        }
      }
      if (top.f === 2) {
        const sz = inner.find((x) => x.f === 8 && x.w === 2);
        if (sz) {
          const p = pbParse(sz.v);
          if (p.length >= 2 && p[0].w === 5) page = { w: f32(p[0].v), h: f32(p[1].v) };
        }
        const g = inner.find((x) => x.f === 18 && x.w === 2);
        if (g) {
          const gp = pbParse(g.v);
          const box = gp.find((x) => x.f === 1);
          const sp = gp.find((x) => x.f === 2);
          if (box && sp) {
            const [a, b] = pbParse(box.v).map((x) => pbParse(x.v).map((y) => f32(y.v)));
            grid = { x0: a[0], y0: a[1], x1: b[0], y1: b[1], step: f32(sp.v) };
          }
        }
        if (!docHash) {
          const h = inner.find((x) => x.f === 15 && x.w === 0);
          if (h) docHash = h.v;
        }
      }
    }
  }
  if (docHash === null) throw new Error("Vorlage: Dokument-ID nicht gefunden");
  return { files, notesPath, docHash, page, grid, title };
}
function styleForTemplate(styleIn, tpl) {
  const style = mergeStyle(styleIn);
  const k = 210 / tpl.page.w;
  if (!tpl.grid) return style;
  const step = tpl.grid.step * k;
  return { ...style, paper: "kariert", gridMm: step, gridOffsetYMm: tpl.grid.y0 * k % step, lineHeightMm: step * Math.max(1, Math.round(style.lineHeightMm / step)) };
}
function renameDoc(events, newTitle) {
  const frames = pbFrames(events);
  const out = frames.map((fr) => {
    const top = pbParse(fr);
    const d = top.find((x) => x.f === 30 && x.w === 2);
    if (!d) return fr;
    const inner = pbParse(d.v);
    const t = inner.find((x) => x.f === 2 && x.w === 2);
    if (!t) return fr;
    const tf = pbParse(t.v);
    const n = tf.find((x) => x.f === 1);
    if (!n) return fr;
    n.v = strToU8(newTitle);
    t.v = pbEncode(tf);
    d.v = pbEncode(inner);
    return pbEncode(top);
  });
  return cat(out.map(frame));
}
function buildGoodnotes(tpl, pageItems, { title, penWidthMm = 0.3 } = {}) {
  const k = tpl.page.w / 210;
  const parts = [];
  let index = 0;
  const seq0 = 2e5;
  for (const it of pageItems) {
    for (const st of it.strokes) {
      if (!st.length) continue;
      const pts = st.map(([x, y]) => [x * k, y * k]);
      parts.push(strokeFrames(pts, (it.width ? it.width * 0.94 : penWidthMm) * k, it.color, index, tpl.docHash, seq0 + index));
      index++;
    }
  }
  const files = { ...tpl.files, [tpl.notesPath]: cat(parts) };
  if (title && files["index.events.pb"]) files["index.events.pb"] = renameDoc(files["index.events.pb"], title);
  return zipSync(files, { level: 6 });
}
function renderGoodnotes(blocks, glyphMap, style, templateBytes, { title = "Hausaufgabe", date, subject } = {}) {
  const tpl = readTemplate(templateBytes);
  const layout = layoutPages(blocks, glyphMap, styleForTemplate(style, tpl), date, { subject });
  const files = layout.pages.map((pg, i) => ({
    name: layout.pages.length > 1 ? `${title} (${i + 1})` : title,
    bytes: buildGoodnotes(tpl, pg.items, { title: layout.pages.length > 1 ? `${title} (${i + 1})` : title, penWidthMm: layout.style.penWidthMm || 0.3 })
  }));
  return { files, missing: layout.missing };
}

// ../hausaufgaben-app/supabase/functions/_shared/glyph-fallback.js
var UML = { "\xE4": "a", "\xF6": "o", "\xFC": "u", "\xC4": "A", "\xD6": "O", "\xDC": "U" };
function withDots(g, upper) {
  const ys = g.strokes.flat().map((p) => p[1]);
  const top = Math.min(...ys);
  const y = top - (upper ? 26 : 34);
  const dot = (x) => [[x, y], [x + 7, y + 8]];
  return { w: g.w, strokes: [...g.strokes, dot(g.w * 0.28), dot(g.w * 0.68)] };
}
function completeGlyphs(own, demo, { allowLetters = false } = {}) {
  const out = { ...own };
  for (const [u, b] of Object.entries(UML)) {
    if (!out[u]?.length && out[b]?.length) out[u] = out[b].slice(0, 6).map((g) => withDots(g, u !== u.toLowerCase()));
  }
  for (const [ch, list] of Object.entries(demo)) {
    if (!out[ch]?.length && (allowLetters || !/[A-Za-zÄÖÜäöüß]/.test(ch))) out[ch] = list;
  }
  return out;
}
export {
  completeGlyphs,
  glyphMapFromRows,
  renderGoodnotes,
  renderPdf
};

// Abhängigkeiten werden von der Server-Funktion hereingereicht
export function __init(d) {
  ({ PDFDocument, rgb, LineCapStyle } = d.pdflib);
  ({ unzipSync, zipSync, strFromU8, strToU8 } = d.fflate);
}
