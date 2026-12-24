/* ============================================================
   NEIGE DE DÉCEMBRE — flocons, accumulation & bonhomme de neige
   ------------------------------------------------------------
   · Ne s'active qu'en décembre (?snow=1 pour forcer, ?snow=0 pour couper)
   · Les flocons tombent, dérivent au vent et esquivent la souris
   · La neige s'accumule sur le terminal, la barre de nav et le sol
   · Clic + glisser sur un tas = on roule une boule qui grossit ;
     on la lâche, on en empile 3 → bonhomme de neige
   ============================================================ */
(() => {
  "use strict";

  /* ---------------- Activation ---------------- */
  const qs = new URLSearchParams(location.search);
  const force = qs.get("snow");
  if (force === "0") return;
  if (force !== "1" && new Date().getMonth() !== 11) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const STORE = "snow-off";
  const FINE = matchMedia("(pointer: fine)").matches;

  const TXT = {
    fr: {
      on: "Couper la neige",
      off: "Remettre la neige",
      hint: "Attrape un tas de neige et roule une boule ❄",
      stack: "Empile des boules de plus en plus petites ⛄",
      snowman: "⛄ Bonhomme de neige !",
    },
    en: {
      on: "Turn the snow off",
      off: "Turn the snow back on",
      hint: "Grab a pile of snow and roll a snowball ❄",
      stack: "Stack smaller and smaller balls ⛄",
      snowman: "⛄ Snowman complete!",
    },
  };
  const t = (k) => TXT[document.documentElement.lang === "en" ? "en" : "fr"][k];

  /* ---------------- DOM ---------------- */
  const canvas = document.createElement("canvas");
  canvas.id = "snow-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const toast = document.createElement("div");
  toast.id = "snow-toast";
  toast.setAttribute("role", "status");
  document.body.appendChild(toast);
  let toastTimer = 0;
  function say(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 4500);
  }

  const btn = document.createElement("button");
  btn.id = "snow-toggle";
  btn.type = "button";
  btn.textContent = "❄";
  document.body.appendChild(btn);

  let enabled = localStorage.getItem(STORE) !== "1";
  function syncBtn() {
    btn.classList.toggle("off", !enabled);
    btn.title = enabled ? t("on") : t("off");
    btn.setAttribute("aria-label", btn.title);
    canvas.style.display = enabled ? "" : "none";
    document.documentElement.classList.toggle("snowing", enabled);
  }
  btn.addEventListener("click", () => {
    enabled = !enabled;
    localStorage.setItem(STORE, enabled ? "0" : "1");
    if (!enabled) reset();
    syncBtn();
  });
  syncBtn();
  new MutationObserver(syncBtn).observe(document.documentElement, { attributeFilter: ["lang"] });

  /* ---------------- Dimensions ---------------- */
  let W = 0, H = 0;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const widthChanged = W !== innerWidth;
    W = innerWidth;
    H = innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (widthChanged) buildFlakes();
  }

  /* ---------------- Surfaces d'accumulation ----------------
     Chaque surface est un champ de hauteurs : des « bacs » de BIN px
     qui mémorisent l'épaisseur de neige au-dessus d'une ligne d'appui.
     La ligne peut être inclinée (le terminal est légèrement pivoté). */
  const BIN = 5;
  const PANELS = [
    { sel: "#terminal", cap: 26, rate: 0.016 },
    { sel: ".nav",      cap: 13, rate: 0.016 },
  ];

  function makeSurface(el, cap, rate) {
    return {
      el, cap, rate,
      bins: new Float32Array(1), caps: new Float32Array(1), seed: Math.random() * 6.2832,
      left: 0, right: 0, y0: 0, slope: 0, bottom: 0, live: false,
    };
  }
  const ground = makeSurface(null, 46, 0.022);
  const surfaces = [ground];
  for (const p of PANELS) {
    const el = document.querySelector(p.sel);
    if (el) surfaces.push(makeSurface(el, p.cap, p.rate));
  }

  /* Arête supérieure réelle d'un élément, transformations CSS comprises. */
  function topEdge(el) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    /* un bord très arrondi (nav en pilule) ne porte pas la neige sur toute
       sa largeur : on rentre un peu, sans jamais dépasser le raisonnable */
    const radius = parseFloat(cs.borderTopLeftRadius) || 0;
    const inset = Math.min(radius, (h || r.height) / 2, r.width * 0.12) * 0.7;
    let left = r.left, right = r.right, y0 = r.top, slope = 0;

    const tr = cs.transform;
    if (tr && tr !== "none" && w && h && typeof DOMMatrix === "function") {
      try {
        const m = new DOMMatrix(tr);
        const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
        const raw = (x, y) => {
          const q = m.transformPoint(new DOMPoint(x, y, 0, 1));
          const k = q.w || 1;
          return { x: q.x / k, y: q.y / k };
        };
        /* on se repère sur le centre transformé : toute translation déjà
           contenue dans getBoundingClientRect() s'annule ainsi */
        const o = raw(0, 0);
        const map = (x, y) => {
          const q = raw(x, y);
          return { x: cx + q.x - o.x, y: cy + q.y - o.y };
        };
        const a = map(-w / 2, -h / 2), b = map(w / 2, -h / 2);
        if (isFinite(a.x) && isFinite(b.x) && isFinite(a.y) && isFinite(b.y) &&
            Math.abs(b.x - a.x) > 1) {
          slope = (b.y - a.y) / (b.x - a.x);
          left = Math.min(a.x, b.x);
          right = Math.max(a.x, b.x);
          y0 = a.x <= b.x ? a.y : b.y;
        }
      } catch (_) { /* transform exotique : on garde la boîte englobante */ }
    }
    return {
      left: left + inset,
      right: right - inset,
      y0: y0 + inset * slope,
      slope,
      bottom: r.bottom,
      live: r.width > 0 && r.bottom > 0 && r.top < H,
    };
  }

  function updateGeometry(s) {
    if (!s.el) {
      s.left = 0; s.right = W; s.y0 = H + 1; s.slope = 0; s.bottom = H + 1; s.live = true;
    } else {
      Object.assign(s, topEdge(s.el));
    }
    const n = Math.max(1, Math.ceil((s.right - s.left) / BIN));
    if (s.bins.length !== n) {
      const old = s.bins;
      s.bins = new Float32Array(n);
      for (let i = 0, m = Math.min(n, old.length); i < m; i++) s.bins[i] = old[i];
      s.caps = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const wave = 0.8 + 0.13 * Math.sin(i * 0.13 + s.seed) + 0.07 * Math.sin(i * 0.37 + s.seed * 2);
        const edge = s.el ? Math.sqrt(Math.min(1, (Math.min(i, n - 1 - i) + 0.5) / 9)) : 1;
        s.caps[i] = s.cap * wave * edge;
      }
    }
  }

  const baseY = (s, x) => s.y0 + (x - s.left) * s.slope;

  function heightAt(s, x) {
    const i = Math.floor((x - s.left) / BIN);
    return i < 0 || i >= s.bins.length ? 0 : s.bins[i];
  }
  function isFull(s, x) {
    const i = Math.floor((x - s.left) / BIN);
    return i >= 0 && i < s.bins.length && s.bins[i] >= s.caps[i] - 0.05;
  }
  const topY = (s, x) => baseY(s, x) - heightAt(s, x);

  function addSnow(s, x, amount) {
    const i = Math.floor((x - s.left) / BIN);
    if (i < 0 || i >= s.bins.length) return;
    s.bins[i] += amount * 0.6;
    if (i > 0) s.bins[i - 1] += amount * 0.2;
    if (i < s.bins.length - 1) s.bins[i + 1] += amount * 0.2;
  }

  /* Couche régulière : la vraie épaisseur vient de là, les flocons qui se
     posent n'ajoutent que des bosses locales (sinon il faudrait des milliers
     de flocons pour blanchir une surface). */
  function grow(s, dt, time) {
    const b = s.bins, n = b.length, rate = s.rate * dt;
    for (let i = 0; i < n; i++) {
      if (b[i] >= s.caps[i]) continue;
      const w = 0.55 + 0.45 * Math.sin(i * 0.11 + time * 0.00032) * Math.sin(i * 0.029 + 1.7);
      b[i] += rate * Math.max(0.2, w);
    }
  }

  /* Avalanche : la neige ne tient pas en colonnes, elle s'étale. */
  function relax(s) {
    const b = s.bins, n = b.length, MAX = 2.4;
    for (let i = 0; i < n - 1; i++) {
      const d = b[i] - b[i + 1];
      if (d > MAX) { const q = (d - MAX) * 0.33; b[i] -= q; b[i + 1] += q; }
    }
    for (let i = n - 1; i > 0; i--) {
      const d = b[i] - b[i - 1];
      if (d > MAX) { const q = (d - MAX) * 0.33; b[i] -= q; b[i - 1] += q; }
    }
    for (let i = 0; i < n; i++) {
      if (b[i] > s.caps[i]) b[i] = s.caps[i];
      else if (b[i] < 0.0005) b[i] = 0;
    }
  }

  /* ---------------- Flocons ---------------- */
  let flakes = [];
  function buildFlakes() {
    const target = Math.round(Math.min(330, (W * H) / 6400));
    flakes = [];
    for (let i = 0; i < target; i++) flakes.push(newFlake(true));
  }
  function newFlake(spread) {
    const depth = Math.random();            // 0 = loin, 1 = près
    return {
      x: Math.random() * W,
      y: spread ? Math.random() * H : -12 - Math.random() * 70,
      r: 0.8 + depth * 2.5,
      depth,
      vy: 0.5 + depth * 1.5,
      vx: 0,
      ph: Math.random() * 6.2832,
      sw: 0.4 + Math.random() * 0.9,
    };
  }

  /* ---------------- Pointeur ---------------- */
  const ptr = { x: -999, y: -999, px: -999, py: -999, vx: 0, vy: 0, down: false, inside: false };
  addEventListener("pointermove", (e) => {
    ptr.x = e.clientX; ptr.y = e.clientY;
    if (!ptr.inside) { ptr.px = ptr.x; ptr.py = ptr.y; }   // pas de « coup de vent » à l'entrée
    ptr.inside = true;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { ptr.inside = false; });

  /* ---------------- Boules & bonhomme ---------------- */
  const balls = [];
  let rolling = null;
  let hintShown = false, stackHintShown = false, snowmanShown = false;

  function pileUnder(x, y) {
    for (const s of surfaces) {
      if (!s.live || x < s.left - 8 || x > s.right + 8) continue;
      if (heightAt(s, x) < 2.5) continue;
      const top = topY(s, x);
      if (y > top - 36 && y < baseY(s, x) + 24) return s;
    }
    return null;
  }
  function ballUnder(x, y) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (b.resting && !b.above && Math.hypot(b.x - x, b.y - y) < b.r + 6) return b;
    }
    return null;
  }

  addEventListener("pointerdown", (e) => {
    if (!enabled || !FINE || e.button !== 0 || rolling) return;
    if (e.target.closest && e.target.closest("a, button, input, textarea")) return;
    const grabbed = ballUnder(e.clientX, e.clientY);
    if (grabbed) {
      e.preventDefault();
      if (grabbed.base) grabbed.base.above = null;
      balls.splice(balls.indexOf(grabbed), 1);
      ptr.down = true;
      rolling = { x: grabbed.x, y: grabbed.y, r: grabbed.r, vol: Math.PI * grabbed.r * grabbed.r };
      return;
    }
    if (!pileUnder(e.clientX, e.clientY)) return;
    e.preventDefault();
    ptr.down = true;
    rolling = { x: e.clientX, y: e.clientY, r: 7, vol: Math.PI * 49 };
  });

  /* pas de sélection de texte pendant qu'on roule une boule */
  addEventListener("selectstart", (e) => { if (rolling) e.preventDefault(); });
  addEventListener("mousedown", (e) => { if (rolling) e.preventDefault(); });

  function release() {
    ptr.down = false;
    if (!rolling) return;
    balls.push({
      x: rolling.x, y: rolling.y, r: rolling.r,
      vx: Math.max(-13, Math.min(13, ptr.vx * 0.4)),
      vy: Math.min(6, ptr.vy * 0.3),
      resting: false, base: null, above: null,
    });
    rolling = null;
    while (balls.length > 12) {
      const i = balls.findIndex((b) => !b.base && !b.above);
      if (i < 0) break;                       // on ne casse jamais un bonhomme
      balls.splice(i, 1);
    }
  }
  addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse") ptr.inside = false;
    release();
  });
  addEventListener("pointercancel", () => { ptr.inside = false; release(); });
  addEventListener("blur", () => { ptr.inside = false; release(); });

  function depthOf(b) {
    let d = 1, cur = b;
    while (cur.base) { d++; cur = cur.base; }
    return d;
  }

  function eatSnow(ball, moved) {
    const bite = Math.min(2.6, 0.45 + moved * 0.4);
    for (const s of surfaces) {
      if (!s.live) continue;
      const base = baseY(s, ball.x);
      if (ball.y + ball.r < base - heightAt(s, ball.x) - 12 || ball.y - ball.r > base + 28) continue;
      const i0 = Math.max(0, Math.floor((ball.x - ball.r - s.left) / BIN));
      const i1 = Math.min(s.bins.length - 1, Math.ceil((ball.x + ball.r - s.left) / BIN));
      for (let i = i0; i <= i1; i++) {
        const take = Math.min(s.bins[i], bite);
        if (take <= 0) continue;
        s.bins[i] -= take;
        ball.vol += take * BIN * 0.6;
      }
    }
    ball.r = Math.min(74, Math.sqrt(ball.vol / Math.PI));
  }

  function supportFor(b, prevY) {
    let y = H - heightAt(ground, b.x), on = null;
    for (const o of balls) {
      if (o === b || !o.resting || o.above || depthOf(o) >= 3) continue;
      /* on ne s'empile que sur une boule plus grosse, et seulement
         en arrivant par le dessus */
      if (Math.abs(o.x - b.x) < Math.max(20, o.r * 1.15) && b.r < o.r * 0.95) {
        const top = o.y - o.r;
        if (prevY < top && top < y) { y = top; on = o; }
      }
    }
    return { y, on };
  }

  function land(b, sup) {
    b.resting = true;
    b.vx = b.vy = 0;
    if (sup.on) {
      b.base = sup.on;
      sup.on.above = b;
      b.x = sup.on.x;
      b.y = sup.on.y - sup.on.r - b.r + b.r * 0.16;
      if (depthOf(b) >= 3 && !snowmanShown) { snowmanShown = true; say(t("snowman")); }
    } else {
      b.base = null;
      /* posée au sol contre une autre boule : elle se range à côté */
      for (let k = 0; k < 4; k++) {
        const o = balls.find((q) => q !== b && q.resting && !q.base &&
          Math.abs(q.x - b.x) < (q.r + b.r) * 0.96);
        if (!o) break;
        const gap = o.r + b.r;
        let side = b.x >= o.x ? 1 : -1;
        if (o.x + side * gap < b.r || o.x + side * gap > W - b.r) side = -side;
        b.x = o.x + side * gap;
      }
      b.y = H - heightAt(ground, b.x) - b.r;
      if (!stackHintShown && !snowmanShown) { stackHintShown = true; say(t("stack")); }
    }
  }

  function restack() {
    for (const b of balls) {
      if (!b.resting || b.base) continue;
      b.y = H - heightAt(ground, b.x) - b.r;
      let cur = b;
      while (cur.above) {
        cur.above.x = cur.x;
        cur.above.y = cur.y - cur.r - cur.above.r + cur.above.r * 0.16;
        cur = cur.above;
      }
    }
  }

  function reset() {
    balls.length = 0;
    rolling = null;
    for (const s of surfaces) s.bins.fill(0);
    ctx.clearRect(0, 0, W, H);
  }

  /* ---------------- Rendu ---------------- */
  function drawPile(s) {
    const b = s.bins, n = b.length;
    let max = 0;
    for (let i = 0; i < n; i++) if (b[i] > max) max = b[i];
    if (max < 0.4) return;

    /* contour : un point par bac, plus deux points de fuite aux extrémités
       pour que le tas s'affine au lieu de se couper net */
    const pts = [];
    if (s.el) pts.push({ x: s.left - 5, y: baseY(s, s.left - 5) });
    else pts.push({ x: s.left, y: baseY(s, s.left) - b[0] });
    for (let i = 0; i < n; i++) {
      const x = s.left + (i + 0.5) * BIN;
      pts.push({ x, y: baseY(s, x) - b[i] });
    }
    if (s.el) pts.push({ x: s.right + 5, y: baseY(s, s.right + 5) });
    else pts.push({ x: s.right, y: baseY(s, s.right) - b[n - 1] });

    const first = pts[0], lastP = pts[pts.length - 1];
    const bl = baseY(s, first.x), br = baseY(s, lastP.x);
    ctx.beginPath();
    ctx.moveTo(first.x, bl + 1.5);
    ctx.lineTo(first.x, first.y);
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      ctx.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    ctx.lineTo(lastP.x, lastP.y);
    ctx.lineTo(lastP.x, br + 1.5);
    ctx.closePath();

    const hi = Math.min(bl, br) - max - 4, lo = Math.max(bl, br) + 2;
    const g = ctx.createLinearGradient(0, hi, 0, lo);
    g.addColorStop(0, "rgba(255,255,255,0.97)");
    g.addColorStop(0.5, "rgba(234,245,255,0.93)");
    g.addColorStop(1, "rgba(183,210,243,0.82)");
    ctx.fillStyle = g;
    ctx.fill();
  }

  function drawBall(b) {
    const g = ctx.createRadialGradient(
      b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.08,
      b.x, b.y, b.r
    );
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.62, "#f1f7ff");
    g.addColorStop(1, "#c2d6ee");
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, 6.2832);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawFeatures(b) {
    const d = depthOf(b), r = b.r;
    if (d < 2) return;

    if (!b.above) {
      /* tête : yeux, carotte, sourire */
      ctx.fillStyle = "#1b2230";
      ctx.beginPath(); ctx.arc(b.x - r * 0.33, b.y - r * 0.24, Math.max(1.4, r * 0.1), 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x + r * 0.33, b.y - r * 0.24, Math.max(1.4, r * 0.1), 0, 6.2832); ctx.fill();

      ctx.beginPath();
      ctx.moveTo(b.x, b.y - r * 0.04);
      ctx.lineTo(b.x + r * 1.0, b.y + r * 0.08);
      ctx.lineTo(b.x, b.y + r * 0.22);
      ctx.closePath();
      ctx.fillStyle = "#f59549";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(b.x, b.y + r * 0.2, r * 0.46, 0.55, Math.PI - 0.55);
      ctx.strokeStyle = "#1b2230";
      ctx.lineWidth = Math.max(1.2, r * 0.08);
      ctx.stroke();

      if (d >= 3) {                           /* chapeau */
        ctx.fillStyle = "#3b455c";
        ctx.fillRect(b.x - r * 0.98, b.y - r * 1.0, r * 1.96, r * 0.16);
        ctx.fillRect(b.x - r * 0.56, b.y - r * 1.72, r * 1.12, r * 0.78);
        ctx.fillStyle = "#22d3ee";
        ctx.fillRect(b.x - r * 0.56, b.y - r * 1.1, r * 1.12, r * 0.14);
      }
    }

    if (d === 2 && b.above) {
      /* tronc : bras, boutons, écharpe */
      ctx.strokeStyle = "#8a5a33";
      ctx.lineWidth = Math.max(1.4, r * 0.09);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(b.x - r * 0.78, b.y - r * 0.12);
      ctx.lineTo(b.x - r * 1.72, b.y - r * 0.62);
      ctx.moveTo(b.x - r * 1.34, b.y - r * 0.4);
      ctx.lineTo(b.x - r * 1.48, b.y - r * 0.92);
      ctx.moveTo(b.x + r * 0.78, b.y - r * 0.12);
      ctx.lineTo(b.x + r * 1.72, b.y - r * 0.62);
      ctx.moveTo(b.x + r * 1.34, b.y - r * 0.4);
      ctx.lineTo(b.x + r * 1.48, b.y - r * 0.92);
      ctx.stroke();
      ctx.lineCap = "butt";

      ctx.fillStyle = "#1b2230";
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(b.x, b.y + i * r * 0.36, Math.max(1.2, r * 0.09), 0, 6.2832);
        ctx.fill();
      }
      ctx.fillStyle = "#f472b6";
      ctx.fillRect(b.x - r * 0.64, b.y - r * 1.04, r * 1.28, r * 0.2);
      ctx.fillRect(b.x + r * 0.2, b.y - r * 0.98, r * 0.22, r * 0.72);
    }
  }

  function drawFlake(f) {
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, 6.2832);
    ctx.fillStyle = "rgba(255,255,255," + (0.3 + f.depth * 0.62).toFixed(3) + ")";
    ctx.fill();
    if (f.depth > 0.85) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * 2.3, 0, 6.2832);
      ctx.fillStyle = "rgba(255,255,255,0.055)";
      ctx.fill();
    }
  }

  /* ---------------- Boucle ---------------- */
  let last = performance.now();
  let windPhase = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    if (!enabled || document.hidden) { last = now; return; }

    const dt = Math.min(2.6, (now - last) / 16.667);
    last = now;

    ptr.vx = ptr.x - ptr.px;
    ptr.vy = ptr.y - ptr.py;
    ptr.px = ptr.x;
    ptr.py = ptr.y;

    windPhase += 0.0016 * dt;
    const wind = Math.sin(windPhase) * 0.75 + Math.sin(windPhase * 2.3) * 0.3;

    for (const s of surfaces) {
      updateGeometry(s);
      if (s.live) grow(s, dt, now);
    }

    /* --- flocons --- */
    const R = 120, R2 = R * R;
    for (const f of flakes) {
      const prevY = f.y;

      f.ph += 0.018 * dt;
      f.vx += (wind * (0.25 + f.depth * 0.5) - f.vx) * 0.04 * dt;

      if (ptr.inside) {
        const dx = f.x - ptr.x, dy = f.y - ptr.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < R2 && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = (1 - d / R) * (0.5 + f.depth * 0.95);
          f.vx += (dx / d) * push * 1.6 * dt;
          f.vy += (dy / d) * push * 1.15 * dt - push * 0.22 * dt;
          f.vx += ptr.vx * 0.013 * push * dt;
          f.vy += ptr.vy * 0.011 * push * dt;
        }
      }

      f.vy += (0.5 + f.depth * 1.5 - f.vy) * 0.03 * dt;
      f.x += (f.vx + Math.sin(f.ph) * f.sw * 0.45) * dt;
      f.y += f.vy * dt;

      if (f.x < -20) f.x += W + 40;
      else if (f.x > W + 20) f.x -= W + 40;

      /* dépôt sur la première surface rencontrée */
      let hit = null, hitY = Infinity;
      for (const s of surfaces) {
        if (!s.live || f.x < s.left || f.x > s.right) continue;
        const top = topY(s, f.x);
        if (prevY <= top + 1 && f.y >= top && top < hitY) { hit = s; hitY = top; }
      }
      if (hit) {
        if (hit.el && isFull(hit, f.x)) {
          f.y = hit.bottom + 2;               // le tas déborde : le flocon continue
        } else {
          addSnow(hit, f.x, 0.5 + f.r * 0.3);
          Object.assign(f, newFlake(false));
        }
      } else if (f.y > H + 30) {
        Object.assign(f, newFlake(false));
      }
    }

    for (const s of surfaces) relax(s);

    /* --- boule en cours de roulage --- */
    if (rolling && ptr.down) {
      const nx = rolling.x + (ptr.x - rolling.x) * 0.3 * dt;
      const ny = rolling.y + (ptr.y - rolling.y) * 0.3 * dt;
      const moved = Math.hypot(nx - rolling.x, ny - rolling.y);
      rolling.x = nx;
      rolling.y = ny;
      eatSnow(rolling, moved);
    }

    /* --- boules lâchées --- */
    for (const b of balls) {
      if (b.resting) continue;
      const prevY = b.y;
      b.vy += 0.5 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < b.r) { b.x = b.r; b.vx = -b.vx * 0.4; }
      if (b.x > W - b.r) { b.x = W - b.r; b.vx = -b.vx * 0.4; }
      const sup = supportFor(b, prevY);
      if (b.y + b.r >= sup.y) {
        if (b.vy > 3.4 && !sup.on) {          // petit rebond
          b.y = sup.y - b.r;
          b.vy *= -0.25;
          b.vx *= 0.7;
        } else {
          land(b, sup);
        }
      }
    }
    restack();

    /* --- dessin --- */
    ctx.clearRect(0, 0, W, H);
    for (const s of surfaces) if (s.live) drawPile(s);
    for (const b of balls) drawBall(b);
    for (const b of balls) drawFeatures(b);
    if (rolling) drawBall(rolling);
    for (const f of flakes) drawFlake(f);

    if (!hintShown && FINE && heightAt(ground, W / 2) > 10) {
      hintShown = true;
      say(t("hint"));
    }
  }

  addEventListener("resize", resize);
  resize();
  requestAnimationFrame(frame);
})();
