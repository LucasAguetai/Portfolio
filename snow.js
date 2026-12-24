/* ============================================================
   NEIGE DE DÉCEMBRE — flocons, accumulation & bonhomme de neige
   ------------------------------------------------------------
   · Ne s'active qu'en décembre (?snow=1 pour forcer, ?snow=0 pour couper)
   · Les flocons tombent, dérivent au vent et esquivent la souris
   · La neige s'accumule sur le terminal, la nav, le sol et les cartes les
     plus hautes de chaque partie
   · Clic + glisser sur un tas = on roule une boule qui grossit ;
     on la lâche, on en empile 3 → bonhomme de neige
   · Lâchée de trop haut, ou posée sur plus petite qu'elle, une boule
     éclate et redevient un tas de neige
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
      snowman: "⛄ Bonhomme de neige\u00a0!",
      high: "Lâchée de trop haut, la boule s'est cassée\u00a0!",
      heavy: "Trop grosse pour celle du dessous\u00a0: tout s'écroule\u00a0!",
    },
    en: {
      on: "Turn the snow off",
      off: "Turn the snow back on",
      hint: "Grab a pile of snow and roll a snowball ❄",
      stack: "Stack smaller and smaller balls ⛄",
      snowman: "⛄ Snowman complete!",
      high: "Dropped from too high: the snowball broke!",
      heavy: "Too big for the one below: it all collapsed!",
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
  const said = {};                          // chaque message ne s'affiche qu'une fois
  function sayOnce(k) {
    if (said[k]) return;
    said[k] = true;
    say(t(k));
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
    pickPanels();
  }

  /* ---------------- Surfaces d'accumulation ----------------
     Chaque surface est un champ de hauteurs : des « bacs » de BIN px
     qui mémorisent l'épaisseur de neige au-dessus d'une ligne d'appui.
     La ligne peut être inclinée (le terminal est légèrement pivoté). */
  const BIN = 5;
  const FIXED = [
    { sel: "#terminal", cap: 26 },
    { sel: ".nav",      cap: 13 },
  ];

  /* cap    : épaisseur où la couche se stabilise
     settle : vitesse à laquelle ce qui dépasse cap se tasse (au sol, un tas
              de neige doit tenir quelques minutes) */
  function makeSurface(el, cap, rate, settle) {
    return {
      el, cap, rate, settle,
      bins: new Float32Array(1), caps: new Float32Array(1), seed: Math.random() * 6.2832,
      left: 0, right: 0, y0: 0, slope: 0, bottom: 0, alpha: 1, live: false, ready: false,
    };
  }
  const ground = makeSurface(null, 46, 0.022, 0.0002);
  const surfaces = [ground];

  /* Position dans la page, sans tenir compte des transformations CSS
     (les cartes glissent de quelques pixels en apparaissant). */
  function pageTop(el) {
    let y = 0;
    for (; el; el = el.offsetParent) y += el.offsetTop;
    return y;
  }

  /* Place libre entre une carte et ce qui la précède : la neige ne doit pas
     venir recouvrir le titre ou le texte juste au-dessus. */
  function capFor(card, section) {
    let block = card;
    while (block.parentElement !== section) block = block.parentElement;
    const prev = block.previousElementSibling;
    const gap = prev ? pageTop(card) - pageTop(prev) - prev.offsetHeight : 40;
    return Math.max(8, Math.min(26, gap - 6));
  }

  /* Dans chaque partie, la neige se pose sur la rangée de cartes la plus
     haute : photo + texte côte à côte sur ordinateur, la photo seule sur
     mobile. Recalculé dès que la mise en page change. */
  function pickPanels() {
    const wanted = new Map();
    for (const f of FIXED) {
      const el = document.querySelector(f.sel);
      if (el) wanted.set(el, f.cap);
    }
    for (const section of document.querySelectorAll(".section")) {
      const cards = [...section.querySelectorAll(".glass")]
        .filter((c) => c.offsetHeight && !c.parentElement.closest(".glass"));
      const tops = cards.map(pageTop), highest = Math.min(...tops);
      cards.forEach((c, i) => {
        if (tops[i] - highest < 12) wanted.set(c, capFor(c, section));
      });
    }
    for (let i = surfaces.length - 1; i > 0; i--) {
      if (!wanted.has(surfaces[i].el)) surfaces.splice(i, 1);
    }
    for (const [el, cap] of wanted) {
      const s = surfaces.find((q) => q.el === el);
      if (!s) surfaces.push(makeSurface(el, cap, 0.016, 0.3));
      else if (s.cap !== cap) { s.cap = cap; shapeCaps(s); }
    }
  }

  /* Arête supérieure réelle d'un élément, transformations CSS comprises. */
  function topEdge(el) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    const alpha = parseFloat(cs.opacity);   // cartes qui apparaissent en fondu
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
      alpha,
      live: alpha > 0.02 && r.width > 0 && r.bottom > 0 && r.top < H + 40,
    };
  }

  /* Épaisseur maximale de chaque bac : ondulée, et arrondie aux extrémités. */
  function shapeCaps(s) {
    const n = s.bins.length;
    s.caps = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const wave = 0.8 + 0.13 * Math.sin(i * 0.13 + s.seed) + 0.07 * Math.sin(i * 0.37 + s.seed * 2);
      const edge = s.el ? Math.sqrt(Math.min(1, (Math.min(i, n - 1 - i) + 0.5) / 9)) : 1;
      s.caps[i] = s.cap * wave * edge;
    }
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
      for (let i = 0; i < n; i++) s.bins[i] = old[Math.floor(i * old.length / n)];
      shapeCaps(s);
    }
    if (!s.ready) {
      s.ready = true;
      /* il neigeait déjà avant l'arrivée du visiteur : les parties encore
         hors de l'écran ont pris un peu d'avance */
      if (s.el && !s.live) for (let i = 0; i < n; i++) s.bins[i] = s.caps[i] * 0.45;
    }
  }

  const baseY = (s, x) => s.y0 + (x - s.left) * s.slope;

  function heightAt(s, x, field = s.bins) {
    const i = Math.floor((x - s.left) / BIN);
    return i < 0 || i >= field.length ? 0 : field[i];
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

  /* Verse une quantité de neige (en px²) sur une largeur donnée. */
  function pour(s, x, half, area) {
    const last = s.bins.length - 1;
    const bin = (v) => Math.max(0, Math.min(last, Math.floor((v - s.left) / BIN)));
    const i0 = bin(x - half), i1 = bin(x + half);
    for (let i = i0; i <= i1; i++) s.bins[i] += area / BIN / (i1 - i0 + 1);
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
  function relax(s, dt) {
    const b = s.bins, n = b.length, MAX = 2.4;
    /* plus d'une passe si l'écran saute des images : un tas s'étale à la
       même vitesse partout */
    for (let pass = Math.max(1, Math.round(dt)); pass > 0; pass--) {
      for (let i = 0; i < n - 1; i++) {
        const d = b[i] - b[i + 1];
        if (d > MAX) { const q = (d - MAX) * 0.33; b[i] -= q; b[i + 1] += q; }
      }
      for (let i = n - 1; i > 0; i--) {
        const d = b[i] - b[i - 1];
        if (d > MAX) { const q = (d - MAX) * 0.33; b[i] -= q; b[i - 1] += q; }
      }
    }
    const sink = Math.min(1, s.settle * dt);
    for (let i = 0; i < n; i++) {
      const over = b[i] - s.caps[i];
      if (over > 0) b[i] = Math.min(170, b[i] - over * sink);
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

  function pileUnder(x, y) {
    for (const s of surfaces) {
      if (!s.live || x < s.left - 8 || x > s.right + 8) continue;
      if (heightAt(s, x) < 2.5) continue;
      const top = topY(s, x);
      /* sur une carte, on ne vise que la neige : le texte reste sélectionnable */
      if (y > top - (s.el ? 14 : 36) && y < baseY(s, x) + (s.el ? 10 : 24)) return s;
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

  function hold(x, y, r) {
    ptr.down = true;
    rolling = { x, y, r, vol: Math.PI * r * r };
    canvas.classList.add("holding");        // la boule tenue passe devant la nav
  }

  addEventListener("pointerdown", (e) => {
    if (!enabled || !FINE || e.button !== 0 || rolling) return;
    if (e.target.closest && e.target.closest("a, button, input, textarea")) return;
    const grabbed = ballUnder(e.clientX, e.clientY);
    if (grabbed) {
      e.preventDefault();
      if (grabbed.base) grabbed.base.above = null;
      balls.splice(balls.indexOf(grabbed), 1);
      hold(grabbed.x, grabbed.y, grabbed.r);
      return;
    }
    if (!pileUnder(e.clientX, e.clientY)) return;
    e.preventDefault();
    hold(e.clientX, e.clientY, 7);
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
      peak: rolling.y,                      // point le plus haut de la chute
      tx: 0, gh: 0,                         // une fois posée : x visé, hauteur du sol
    });
    rolling = null;
    canvas.classList.remove("holding");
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

  /* Première chose que la boule touche en tombant : le sol, ou une autre boule
     si elle arrive par le dessus — ou si on la lâche en la chevauchant un peu,
     tant que son bas reste plus haut que le centre de l'autre.
     y = centre de la boule au contact. */
  const fits = (b, o) => b.r <= o.r * 1.05;   // « plus petite », à un cheveu près
  function supportFor(b, prevY) {
    let y = H - heightAt(ground, b.x) - b.r, on = null;
    for (const o of balls) {
      if (o === b || !o.resting || o.above) continue;
      const ok = fits(b, o), sum = o.r + b.r, dx = Math.abs(o.x - b.x);
      if (ok && depthOf(o) >= 3) continue;    // bonhomme déjà complet
      if (dx > (ok ? Math.max(20, o.r * 1.15) : sum * 0.72)) continue;
      const cy = o.y - Math.sqrt(Math.max(0, sum * sum - dx * dx));
      if (prevY + b.r <= o.y && cy < y) { y = cy; on = o; }
    }
    return { y, on };
  }

  function impact(b, sup) {
    const { on } = sup;
    if (on && !fits(b, on)) {                 // trop lourde : les deux cèdent
      if (on.base) on.base.above = null;
      shatter(on);
      shatter(b);
      sayOnce("heavy");
    } else if (sup.y - b.peak > maxDrop()) {  // tombée de trop haut
      shatter(b);
      if (b.r > 12) sayOnce("high");
    } else if (b.vy > 3.4 && !on) {           // petit rebond
      b.y = b.peak = sup.y;
      b.vy *= -0.25;
      b.vx *= 0.7;
    } else {
      land(b, on);
    }
  }

  function land(b, on) {
    b.resting = true;
    b.vx = b.vy = 0;
    if (on) {
      b.base = on;
      on.above = b;
      if (depthOf(b) >= 3) sayOnce("snowman");
      return;
    }
    b.gh = heightAt(ground, b.x);
    b.tx = b.x;
    /* posée au sol contre une autre boule : elle roule à côté */
    for (let k = 0; k < 4; k++) {
      const o = balls.find((q) => q !== b && q.resting && !q.base &&
        Math.abs(q.tx - b.tx) < (q.r + b.r) * 0.96);
      if (!o) break;
      const gap = o.r + b.r;
      let side = b.tx >= o.tx ? 1 : -1;
      if (o.tx + side * gap < b.r || o.tx + side * gap > W - b.r) side = -side;
      b.tx = o.tx + side * gap;
    }
    if (!said.snowman) sayOnce("stack");
  }

  /* Les boules posées suivent le sol, et celles du dessus suivent leur base. */
  function restack(dt) {
    const k = Math.min(1, 0.28 * dt);
    for (const b of balls) {
      if (!b.resting || b.base) continue;
      b.tx = Math.max(b.r, Math.min(W - b.r, b.tx));
      b.x += (b.tx - b.x) * k;
      /* la couche normale soulève doucement la boule ; un tas qui se forme
         contre elle ne la fait pas monter */
      const h = heightAt(ground, b.x), usual = Math.min(h, heightAt(ground, b.x, ground.caps));
      if (h < b.gh) b.gh = Math.max(h, b.gh - 4 * dt);
      else if (usual > b.gh) b.gh = Math.min(usual, b.gh + 0.06 * dt);
      b.y += (H - b.gh - b.r - b.y) * k;
      for (let low = b, up = b.above; up; low = up, up = up.above) {
        up.x += (low.x - up.x) * k;
        up.y += (low.y - low.r - up.r * 0.84 - up.y) * k;
      }
    }
  }

  /* ---------------- Casse ----------------
     Une boule qui éclate se change en morceaux qui se partagent toute sa
     neige. Chacun la rend au sol là où il retombe : le tas se forme seul. */
  const chunks = [], dust = [];
  const maxDrop = () => Math.max(140, Math.min(240, H * 0.22));

  function shatter(b) {
    balls.splice(balls.indexOf(b), 1);
    for (let left = Math.PI * b.r * b.r; left > 1;) {
      const r = Math.min(b.r * (0.14 + Math.random() * 0.2), Math.sqrt(left / Math.PI));
      const a = Math.random() * 6.2832, d = Math.sqrt(Math.random()) * (b.r - r);
      chunks.push({
        x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d, r,
        vx: Math.cos(a) * (0.5 + Math.random() * 2.3),
        vy: Math.sin(a) * 1.4 - 0.8 - Math.random() * 2.6,
      });
      left -= Math.PI * r * r;
    }
    for (let i = Math.min(40, 10 + b.r); i > 0; i--) {
      const a = Math.random() * 6.2832, v = 0.6 + Math.random() * 3.2;
      dust.push({
        x: b.x + Math.cos(a) * b.r * 0.7, y: b.y + Math.sin(a) * b.r * 0.7,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.8,
        r: 0.8 + Math.random() * 2.2, life: 0.6 + Math.random() * 0.4,
      });
    }
  }

  function moveDebris(dt) {
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      c.vy += 0.5 * dt;
      c.x = Math.max(0, Math.min(W, c.x + c.vx * dt));
      c.y += c.vy * dt;
      if (c.vy > 0 && c.y + c.r * 0.5 >= H - heightAt(ground, c.x)) {
        pour(ground, c.x, Math.max(BIN, c.r), Math.PI * c.r * c.r);
        chunks.splice(i, 1);
      }
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      const d = dust[i];
      d.life -= 0.02 * dt;
      if (d.life <= 0) { dust.splice(i, 1); continue; }
      d.vx *= 1 - 0.05 * dt;
      d.vy += (0.5 - d.vy) * 0.05 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }
  }

  function reset() {
    balls.length = chunks.length = dust.length = 0;
    rolling = null;
    canvas.classList.remove("holding");
    for (const s of surfaces) s.bins.fill(0);
    ctx.clearRect(0, 0, W, H);
  }

  /* ---------------- Rendu ---------------- */
  /* La nav est translucide : la neige qui défile derrière s'estompe pour que
     les liens restent lisibles. */
  function behindNav(s) {
    const nav = surfaces.find((q) => q.el && q.el.matches(".nav"));
    if (!nav || !s.el || s === nav) return 1;
    return 0.25 + 0.75 * Math.max(0, Math.min(1, (s.y0 - nav.bottom) / 26));
  }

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

    /* au sol, le dégradé reste calé sur la couche normale : sinon toute la
       neige changerait de teinte dès qu'un tas se forme */
    const hi = Math.min(bl, br) - (s.el ? max : s.cap) - 4, lo = Math.max(bl, br) + 2;
    const g = ctx.createLinearGradient(0, hi, 0, lo);
    g.addColorStop(0, "rgba(255,255,255,0.97)");
    g.addColorStop(0.5, "rgba(234,245,255,0.93)");
    g.addColorStop(1, "rgba(183,210,243,0.82)");
    ctx.globalAlpha = s.alpha * behindNav(s);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.globalAlpha = 1;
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

  function drawDebris() {
    for (const c of chunks) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, 6.2832);
      ctx.fillStyle = "#cfe0f4";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(c.x - c.r * 0.16, c.y - c.r * 0.2, c.r * 0.76, 0, 6.2832);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }
    for (const d of dust) {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, 6.2832);
      ctx.fillStyle = "rgba(255,255,255," + (d.life * 0.85).toFixed(3) + ")";
      ctx.fill();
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
      grow(s, dt, now);                       // il neige aussi hors de l'écran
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
          if (!isFull(hit, f.x)) addSnow(hit, f.x, 0.5 + f.r * 0.3);
          Object.assign(f, newFlake(false));
        }
      } else if (f.y > H + 30) {
        Object.assign(f, newFlake(false));
      }
    }

    for (const s of surfaces) relax(s, dt);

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
    for (const b of [...balls]) {             // copie : la casse en retire
      if (b.resting) continue;
      const prevY = b.y;
      b.vy += 0.5 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < b.r) { b.x = b.r; b.vx = -b.vx * 0.4; }
      if (b.x > W - b.r) { b.x = W - b.r; b.vx = -b.vx * 0.4; }
      b.peak = Math.min(b.peak, b.y);
      const sup = supportFor(b, prevY);
      if (b.y >= sup.y) impact(b, sup);
    }
    restack(dt);
    moveDebris(dt);

    /* --- dessin --- */
    ctx.clearRect(0, 0, W, H);
    for (const s of surfaces) if (s.el && s.live) drawPile(s);
    drawPile(ground);                         // au premier plan, devant les cartes
    for (const b of balls) drawBall(b);
    for (const b of balls) drawFeatures(b);
    drawDebris();
    if (rolling) drawBall(rolling);
    for (const f of flakes) drawFlake(f);

    if (FINE && heightAt(ground, W / 2) > 10) sayOnce("hint");
  }

  addEventListener("resize", resize);
  resize();
  /* langue, polices, rotation de l'écran… : la rangée du haut peut changer */
  if (window.ResizeObserver) new ResizeObserver(pickPanels).observe(document.body);
  requestAnimationFrame(frame);
})();
