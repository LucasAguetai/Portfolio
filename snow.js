/* ============================================================
   NEIGE D'HIVER — flocons, accumulation & bonhomme de neige
   ------------------------------------------------------------
   · Active du 1er décembre au 14 janvier ; la page /theme permet de choisir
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

  /* ---------------- Activation ----------------
     Rien dans l'adresse : c'est la date qui décide. ?snow=1 force la neige,
     ?snow=0 la coupe, ?theme=0 coupe tous les thèmes. Un autre thème choisi
     (?sonNom=1) la remplace, même en décembre. */
  const qs = new URLSearchParams(location.search);
  if (qs.get("theme") === "0" || qs.get("snow") === "0") return;
  const chosen = [...qs.keys()].filter((name) => qs.get(name) === "1");
  const today = new Date();                 // date de l'appareil du visiteur
  const season = today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() <= 14);
  if (chosen.length ? !chosen.includes("snow") : !season) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const STORE = "snow-off";
  const FINE = matchMedia("(pointer: fine)").matches;

  /* libellé du bouton ❄ : [neige coupée, neige active] */
  const LABEL = {
    fr: ["Remettre la neige", "Couper la neige"],
    en: ["Turn the snow back on", "Turn the snow off"],
  };

  /* ---------------- DOM ---------------- */
  const canvas = document.createElement("canvas");
  canvas.id = "snow-canvas";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  /* La neige des cartes vit dans la page, sur un petit canvas par carte, et
     défile avec elle. Dessinée sur le grand canvas, elle courait après les
     cartes : un téléphone fait défiler la page sans attendre le JavaScript. */
  const [pageLayer, navLayer] = ["", " fixed"].map((kind) => {
    const el = document.createElement("div");
    el.className = "snow-layer" + kind;
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
    return { el, x: 0, y: 0 };
  });

  const btn = document.createElement("button");
  btn.id = "snow-toggle";
  btn.type = "button";
  btn.textContent = "❄";
  document.body.appendChild(btn);

  let enabled = localStorage.getItem(STORE) !== "1";
  function syncBtn() {
    btn.classList.toggle("off", !enabled);
    btn.title = LABEL[document.documentElement.lang === "en" ? "en" : "fr"][enabled ? 1 : 0];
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

  /* ---------------- Dimensions ----------------
     On lit la taille affichée du canvas, pas celle de la fenêtre : innerWidth
     compte aussi la barre de défilement, et toute la neige serait décalée.
     Vérifié à chaque image, car la barre peut apparaître et la page changer
     d'écran ou de zoom sans qu'aucun événement ne prévienne.

     Sur mobile, le canvas est aussi haut que l'écran barre d'adresse repliée et
     calé en bas : il dépasse en haut de OY px quand la barre est dépliée. Tout
     est repéré depuis le haut du canvas, donc rien ne saute quand elle bouge. */
  let W = 0, H = 0, OY = 0;
  function fit() {
    const { width, height, top } = canvas.getBoundingClientRect();
    OY = -top;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (!w || !h) return;
    if (width === W && height === H && canvas.width === w && canvas.height === h) return;
    const widthChanged = W !== width;
    W = width;
    H = height;
    canvas.width = w;
    canvas.height = h;
    ctx.setTransform(w / W, 0, 0, h / H, 0, 0);
    if (widthChanged) buildFlakes();
    pickPanels();
  }

  /* ---------------- Surfaces d'accumulation ----------------
     Chaque surface est un champ de hauteurs : des « bacs » d'environ BIN px
     qui mémorisent l'épaisseur de neige au-dessus d'une ligne d'appui.
     La ligne suit l'arête de la carte : inclinée pour le terminal, et courbe
     dans les coins arrondis. */
  const BIN = 5;
  const FIXED = [
    { sel: "#terminal", cap: 26 },
    { sel: ".nav",      cap: 13 },
  ];

  /* cap    : épaisseur où la couche se stabilise
     settle : vitesse à laquelle ce qui dépasse cap se tasse (au sol, un tas
              de neige doit tenir quelques minutes) */
  function makeSurface(el, cap, rate, settle) {
    const cv = el && document.createElement("canvas");
    const layer = el && (el.matches(".nav") ? navLayer : pageLayer);
    if (el) layer.el.appendChild(cv);
    return {
      el, cap, rate, settle,
      cv, layer, g: el ? cv.getContext("2d") : ctx,
      px: 0, py: 0, tilt: 0, at: -Infinity,            // petit canvas : place, date du dessin
      shown: new Float32Array(1),                      // … et neige qu'il montre
      fade: "", veil: 0, was: 0,                       // opacité ; voile derrière la nav
      bins: new Float32Array(1), caps: new Float32Array(1), seed: Math.random() * 6.2832,
      heap: new Float32Array(1),                       // tas versé par-dessus (au sol)
      edgeL: 0, edgeR: 0, y0: 0, slope: 0, round: 0,   // arête et rayon des coins
      left: 0, right: 0, bw: BIN,                      // zone enneigée, largeur d'un bac
      bottom: 0, alpha: 1, live: false, ready: false,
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
      if (!wanted.has(surfaces[i].el)) surfaces.splice(i, 1)[0].cv.remove();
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
    let edgeL = r.left, edgeR = r.right, y0 = r.top + OY, slope = 0;

    const tr = cs.transform;
    if (tr && tr !== "none" && w && h && typeof DOMMatrix === "function") {
      try {
        const m = new DOMMatrix(tr);
        const [ox, oy] = cs.transformOrigin.split(" ").map(parseFloat);
        const [a, b, c, d] = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => {
          const q = m.transformPoint(new DOMPoint(x - ox, y - oy, 0, 1));
          return { x: q.x / (q.w || 1), y: q.y / (q.w || 1) };
        });
        /* les quatre coins projetés sont recalés sur la boîte affichée : exact
           même en perspective, où son centre n'est pas celui de la carte */
        const dx = r.left - Math.min(a.x, b.x, c.x, d.x);
        const dy = r.top + OY - Math.min(a.y, b.y, c.y, d.y);
        if (isFinite(dx) && isFinite(dy) && Math.abs(b.x - a.x) > 1) {
          slope = (b.y - a.y) / (b.x - a.x);
          edgeL = dx + Math.min(a.x, b.x);
          edgeR = dx + Math.max(a.x, b.x);
          y0 = dy + (a.x <= b.x ? a.y : b.y);
        }
      } catch (_) { /* transform exotique : on garde la boîte englobante */ }
    }
    /* La neige suit l'arrondi du coin, et s'arrête là où la pente devient trop
       raide pour la retenir. */
    const round = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, h / 2, w / 2);
    return {
      edgeL, edgeR, y0, slope, round,
      left: edgeL + round * 0.2,
      right: edgeR - round * 0.2,
      bottom: r.bottom + OY,
      alpha,
      live: alpha > 0.02 && r.width > 0 && r.bottom > 0 && r.top + OY < H + 40,
    };
  }

  /* Épaisseur maximale de chaque bac : ondulée, et arrondie aux extrémités. */
  function shapeCaps(s) {
    const n = s.bins.length;
    s.caps = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const wave = 0.8 + 0.13 * Math.sin(i * 0.13 + s.seed) + 0.07 * Math.sin(i * 0.37 + s.seed * 2);
      const edge = s.el ? Math.pow(Math.min(1, (Math.min(i, n - 1 - i) + 0.5) / 10), 0.7) : 1;
      s.caps[i] = s.cap * wave * edge;
    }
  }

  function updateGeometry(s) {
    if (!s.el) {
      s.edgeL = s.left = 0; s.edgeR = s.right = W; s.y0 = s.bottom = H + 1; s.live = true;
    } else {
      Object.assign(s, topEdge(s.el));
    }
    const n = Math.max(1, Math.ceil((s.right - s.left) / BIN));
    s.bw = Math.max(0.1, (s.right - s.left) / n);
    if (s.bins.length !== n) {
      for (const field of ["bins", "heap"]) {
        const old = s[field];
        s[field] = new Float32Array(n);
        for (let i = 0; i < n; i++) s[field][i] = old[Math.floor(i * old.length / n)];
      }
      s.shown = new Float32Array(n);
      s.at = -Infinity;
      shapeCaps(s);
    }
    if (!s.ready) {
      s.ready = true;
      /* il neigeait déjà avant l'arrivée du visiteur : les parties encore
         hors de l'écran ont pris un peu d'avance */
      if (s.el && !s.live) for (let i = 0; i < n; i++) s.bins[i] = s.caps[i] * 0.45;
    }
  }

  function baseY(s, x) {
    const d = s.round - Math.min(x - s.edgeL, s.edgeR - x);   // > 0 dans un coin
    const drop = d > 0 ? s.round - Math.sqrt(Math.max(0, s.round * s.round - d * d)) : 0;
    return s.y0 + (x - s.edgeL) * s.slope + drop;
  }
  const binAt = (s, x) => Math.floor((x - s.left) / s.bw);

  /* épaisseur de la couche seule, puis avec les tas ; 0 hors de la surface */
  const layerAt = (s, x) => s.bins[binAt(s, x)] || 0;
  function heightAt(s, x) {
    const i = binAt(s, x);
    return s.bins[i] + s.heap[i] || 0;
  }
  function isFull(s, x) {
    const i = binAt(s, x);
    return i >= 0 && i < s.bins.length && s.bins[i] >= s.caps[i] - 0.05;
  }
  const topY = (s, x) => baseY(s, x) - heightAt(s, x);

  function addSnow(s, x, amount) {
    const i = binAt(s, x);
    if (i < 0 || i >= s.bins.length) return;
    s.bins[i] += amount * 0.6;
    if (i > 0) s.bins[i - 1] += amount * 0.2;
    if (i < s.bins.length - 1) s.bins[i + 1] += amount * 0.2;
  }

  /* Verse un tas au sol : une quantité de neige (en px²), en cloche. */
  function pour(x, half, area) {
    const { heap, bw } = ground, last = heap.length - 1;
    const bin = (v) => Math.max(0, Math.min(last, binAt(ground, v)));
    const i0 = bin(x - half), i1 = bin(x + half);
    const bell = (i) => 1.02 + Math.cos(Math.PI * Math.min(1, Math.abs((i + 0.5) * bw - x) / half));
    let sum = 0;
    for (let i = i0; i <= i1; i++) sum += bell(i);
    for (let i = i0; i <= i1; i++) heap[i] += (area / bw) * bell(i) / sum;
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

  /* Les tas s'éboulent là où c'est trop raide, selon une pente irrégulière (avec
     la même partout, ce serait une pyramide), et s'affaissent, d'autant plus vite
     qu'ils sont hauts : le sommet s'arrondit, le pied s'étale. */
  function slump(dt) {
    const { bins: b, heap: h, seed, settle } = ground, n = h.length;
    if (!h.some(Boolean)) return;
    const move = new Float32Array(n);         // neige qui passe du bac i au suivant
    const passes = Math.max(1, Math.round(dt)), k = dt / passes;
    for (let pass = 0; pass < passes; pass++) {
      for (let i = 0; i < n - 1; i++) {
        move[i] = 0;
        if (!h[i] && !h[i + 1]) continue;
        const d = b[i] + h[i] - b[i + 1] - h[i + 1];
        const steep = 2 + 0.8 * Math.sin(i * 0.31 + seed * 3) + 0.5 * Math.sin(i * 0.83 + seed * 5);
        const slide = Math.sign(d) * Math.max(0, Math.abs(d) - steep) * 0.3;
        const sag = (h[i] - h[i + 1]) * (0.02 + (h[i] + h[i + 1]) * 0.0004);
        move[i] = Math.max(-h[i + 1] / 2, Math.min(h[i] / 2, (slide + sag) * k));
      }
      for (let i = 0; i < n - 1; i++) { h[i] -= move[i]; h[i + 1] += move[i]; }
    }
    for (let i = 0; i < n; i++) {
      h[i] = h[i] < 0.02 ? 0 : Math.min(130, h[i] * (1 - settle * dt));
    }
  }

  /* ---------------- Flocons ---------------- */
  const flakes = [];
  function buildFlakes() {                  // on garde ceux qui tombent déjà
    const target = Math.round(Math.min(330, (W * H) / 6400));
    while (flakes.length < target) flakes.push(newFlake(true));
    flakes.length = target;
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
    ptr.x = e.clientX; ptr.y = e.clientY + OY;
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

  const makeBall = (x, y, r) => ({
    x, y, r, vx: 0, vy: 0,
    resting: false, base: null, above: null,
    peak: y,                                // point le plus haut de la chute
    tx: x, gh: 0, seat: 0,                  // posée : x visé, hauteur du sol, enfoncement
    seed: Math.random() * 6.2832, rot: 0,   // forme et grain, qui tournent en roulant
    look: { x: 0, y: 0 },                   // direction du regard
  });

  function hold(b) {
    ptr.down = true;
    b.vol = Math.PI * b.r * b.r;
    rolling = b;
    canvas.classList.add("holding");        // la boule tenue passe devant la nav
  }

  addEventListener("pointerdown", (e) => {
    if (!enabled || !FINE || e.button !== 0 || rolling) return;
    if (e.target.closest && e.target.closest("a, button, input, textarea")) return;
    const x = e.clientX, y = e.clientY + OY, grabbed = ballUnder(x, y);
    if (!grabbed && !pileUnder(x, y)) return;
    e.preventDefault();
    if (grabbed) {
      if (grabbed.base) grabbed.base.above = null;
      balls.splice(balls.indexOf(grabbed), 1);
    }
    hold(grabbed || makeBall(x, y, 7));
  });

  /* pas de sélection de texte pendant qu'on roule une boule */
  addEventListener("selectstart", (e) => { if (rolling) e.preventDefault(); });
  addEventListener("mousedown", (e) => { if (rolling) e.preventDefault(); });

  function release() {
    ptr.down = false;
    if (!rolling) return;
    const b = rolling;
    rolling = null;
    canvas.classList.remove("holding");
    b.vx = Math.max(-13, Math.min(13, ptr.vx * 0.4));
    b.vy = Math.min(6, ptr.vy * 0.3);
    b.peak = b.y;
    b.resting = false;
    b.base = null;
    b.seat = 0;
    balls.push(b);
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
      const i0 = Math.max(0, binAt(s, ball.x - ball.r));
      const i1 = Math.min(s.bins.length - 1, binAt(s, ball.x + ball.r) + 1);
      for (let i = i0; i <= i1; i++) {
        const top = Math.min(s.heap[i], bite), take = Math.min(s.bins[i], bite - top);
        s.heap[i] -= top;
        s.bins[i] -= take;
        ball.vol += (top + take) * s.bw * 0.6;
      }
    }
    for (let i = chunks.length - 1; i >= 0; i--) {     // et les mottes sur son passage
      const c = chunks[i];
      if (!c.set || Math.hypot(c.x - ball.x, c.y - ball.y) > ball.r + c.r * 0.5) continue;
      ball.vol += Math.PI * c.r * c.r * 0.6;
      chunks.splice(i, 1);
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
    } else if (sup.y - b.peak > maxDrop()) {  // tombée de trop haut
      shatter(b);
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
  }

  /* Les boules posées suivent le sol, et celles du dessus suivent leur base.
     Elles s'enfoncent un peu, dans la neige comme l'une dans l'autre. */
  function restack(dt) {
    const k = Math.min(1, 0.28 * dt);
    for (const b of balls) {
      if (!b.resting || b.base) continue;
      b.tx = Math.max(b.r, Math.min(W - b.r, b.tx));
      const step = (b.tx - b.x) * k;
      b.x += step;
      b.rot += step / b.r;
      /* la couche normale soulève doucement la boule ; un tas qui se forme
         contre elle ne la fait pas monter */
      const h = heightAt(ground, b.x), usual = layerAt(ground, b.x);
      if (h < b.gh) b.gh = Math.max(h, b.gh - 4 * dt);
      else if (usual > b.gh) b.gh = Math.min(usual, b.gh + 0.06 * dt);
      b.seat += (1 - b.seat) * Math.min(1, 0.12 * dt);
      b.y += (H - b.gh - b.r * (1 - 0.16 * b.seat) - b.y) * k;
      let top = b;
      for (; top.above; top = top.above) {
        const up = top.above;
        up.x += (top.x - up.x) * k;
        up.y += (top.y - top.r - up.r * 0.6 - up.y) * k;
      }
      if (top !== b) aim(top, dt);
    }
  }

  /* Le bonhomme suit la souris du regard. Sans souris, il regarde de côté. */
  function aim(b, dt) {
    let x = -0.24, y = 0.02;
    if (ptr.inside) {
      const dx = ptr.x - b.x, dy = ptr.y - b.y, near = Math.hypot(dx, dy) + 90;
      x = 0.6 * dx / near;
      y = 0.42 * dy / near;
    }
    const ease = 1 - Math.exp(-0.11 * dt);
    b.look.x += (x - b.look.x) * ease;
    b.look.y += (y - b.look.y) * ease;
  }

  /* ---------------- Casse ----------------
     Une boule qui éclate s'effondre en mottes qui se partagent sa neige. Au sol,
     chacune s'effrite : sa poudre forme le tas, et son cœur reste posé dessus,
     puis fond en une minute ou deux. */
  const chunks = [], dust = [];
  const maxDrop = () => Math.max(140, Math.min(240, H * 0.22));

  function shatter(b) {
    balls.splice(balls.indexOf(b), 1);
    for (let left = Math.PI * b.r * b.r; left > 1;) {
      const r = Math.min(Math.max(4, b.r * (0.1 + 0.3 * Math.random() ** 2)), Math.sqrt(left / Math.PI));
      const a = Math.random() * 6.2832, d = Math.sqrt(Math.random()) * (1 - r / b.r * 0.7);
      const u = Math.cos(a) * d, v = Math.sin(a) * d;          // place dans la boule
      const splash = Math.max(0, v);                           // le bas gicle, le haut s'affaisse
      chunks.push({
        x: b.x + u * b.r, y: b.y + v * b.r, r,
        vx: b.vx * 0.3 + u * (4 + splash * 4) + (Math.random() - 0.5) * 3.4,
        vy: -splash * (1.5 + Math.random() * 3) - Math.random() * 0.8,
        core: r < 5 ? 0 : r * (0.4 + Math.random() * 0.35),    // ce qui reste après l'effritement
        set: 0, up: Math.random(),                             // enfoncement (0 = en l'air), hauteur sur le tas
        rot: Math.random() - 0.5, spin: (Math.random() - 0.5) * 0.05,
        kind: Math.floor(Math.random() * 6),
      });
      left -= Math.PI * r * r;
    }
    for (let i = Math.min(40, 10 + b.r); i > 0; i--) {
      const a = Math.random() * 6.2832, d = b.r * Math.random(), v = 3.6 * Math.random() ** 2;
      dust.push({
        x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 0.6,
        r: 0.8 + Math.random() * 2.2, life: 0.6 + Math.random() * 0.4,
      });
    }
  }

  function moveDebris(dt) {
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      c.x = Math.max(0, Math.min(W, c.x + c.vx * dt));
      const top = frontAt(c.x), low = Math.min(top, layerAt(ground, c.x));
      if (!c.set) {
        c.vy += 0.5 * dt;
        c.y += c.vy * dt;
        c.rot += c.spin * dt;
        if (c.vy <= 0 || c.y < H - top - c.r * 0.35) continue;
        c.vx *= 0.6;
      }
      /* posée : elle glisse encore un peu en s'effritant, puis fond lentement,
         et suit le tas qui monte ou s'affaisse sous elle */
      c.set = Math.min(1, c.set + 0.1 * dt);
      c.vx *= Math.max(0, 1 - 0.07 * dt);
      c.y += (H - low - (top - low) * c.up + c.r * 0.1 - c.y) * Math.min(1, 0.2 * dt);
      const r = c.r - (c.r > c.core * 1.02 ? (c.r - c.core) * 0.09 : 0.0012) * dt;
      const gone = r < 2;
      /* la moitié seulement : un vrai tas s'étale aussi en profondeur */
      pour(c.x, 20 + c.r * 1.8, Math.PI * 0.5 * (c.r * c.r - (gone ? 0 : r * r)));
      c.r = r;
      if (gone) chunks.splice(i, 1);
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
    for (const s of surfaces) { s.bins.fill(0); s.heap.fill(0); }
    ctx.clearRect(0, 0, W, H);
  }

  /* ---------------- Rendu ----------------
     Une neige mate, ombrée à la craie du côté droit. */
  const WHITE = "#f0f4f9";

  const TINTS = [[247, 249, 252], [230, 237, 246], [185, 202, 224]];   // de la surface au fond
  function snowFill(g, hi, lo) {
    const fill = g.createLinearGradient(0, hi, 0, lo);
    TINTS.forEach((rgb, i) => fill.addColorStop(i / 2, `rgb(${rgb})`));
    return fill;
  }
  /* Neige du sol. Son dégradé suit l'épaisseur moyenne de la couche ; dans un tas,
     il remonte avec lui, un peu plus sur le flanc droit, qui est dans l'ombre. Ce
     relief est préparé en tout petit, un pixel par bac, puis étiré sur le sol. */
  const relief = document.createElement("canvas"), TALL = 200;   // hauteur couverte, en px
  let tint = null, hilly = false;
  function mixGround() {
    const { bins, heap: h } = ground, n = h.length;
    const hi = H - (bins.reduce((sum, v) => sum + v, 0) / n) * 1.2 - 3;
    tint = snowFill(ctx, hi, H + 3);
    hilly = h.some((v) => v > 1);
    if (!hilly) return;
    const rows = TALL / 5, g = relief.getContext("2d"), img = g.createImageData(n, rows);
    const at = (i) => h[Math.max(0, Math.min(n - 1, i))];
    img.data.fill(255);                       // opaque partout : aucun bord à lisser
    for (let i = 0; i < n; i++) {
      const lean = Math.max(-0.35, Math.min(0.5, (at(i - 9) - at(i + 9)) / 60));
      const top = hi - h[i] * (0.6 + lean);
      for (let j = 0; j < rows; j++) {
        const t = 2 * Math.max(0, Math.min(0.999, (H - TALL + j * 5 + 2.5 - top) / (H + 3 - top)));
        const k = Math.floor(t), px = (j * n + i) * 4;
        for (let c = 0; c < 3; c++) img.data[px + c] = TINTS[k][c] + (TINTS[k + 1][c] - TINTS[k][c]) * (t - k);
      }
    }
    relief.width = n;
    relief.height = rows;
    g.putImageData(img, 0, 0);
  }
  function fillGround() {                     // remplit le tracé courant
    ctx.fillStyle = tint;
    ctx.fill();
    if (!hilly) return;
    ctx.save();
    ctx.clip();
    ctx.drawImage(relief, 0, H - TALL, W, TALL);
    ctx.restore();
  }

  /* La nav est translucide : la neige arrêtée derrière s'estompe pour que les
     liens restent lisibles. Pas en plein défilement : sur un téléphone, elle
     ressortirait pâle de la barre, le temps que le JavaScript la rattrape. */
  function behindNav(s, dt) {
    const nav = surfaces.find((q) => q.el && q.el.matches(".nav"));
    let goal = 0;
    if (nav && s !== nav && Math.abs(s.y0 - s.was) < 3 * dt) {
      const away = Math.max(s.y0 - nav.bottom, nav.y0 - s.y0);
      goal = 1 - Math.max(0, Math.min(1, away / 26));
    }
    s.was = s.y0;
    s.veil += (goal - s.veil) * Math.min(1, 0.2 * dt);
    return 1 - 0.75 * s.veil;
  }

  function drawPile(s) {
    const { g } = s, b = s.bins.map((v, i) => v + s.heap[i]), n = b.length;
    let max = 0;
    for (let i = 0; i < n; i++) if (b[i] > max) max = b[i];
    if (max < 0.4) return;

    /* contour du haut, de gauche à droite ; sur une carte, la neige s'affine
       jusqu'à rien aux deux bouts */
    const pts = [{ x: s.left, y: baseY(s, s.left) - (s.el ? 0 : b[0]) }];
    for (let i = 0; i < n; i++) {
      const x = s.left + (i + 0.5) * s.bw;
      pts.push({ x, y: baseY(s, x) - b[i] });
    }
    pts.push({ x: s.right, y: baseY(s, s.right) - (s.el ? 0 : b[n - 1]) });
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i <= n; i++) {
      const p = pts[i], q = pts[i + 1];
      g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    g.lineTo(pts[n + 1].x, pts[n + 1].y);

    /* base, de droite à gauche : elle épouse les coins arrondis de la carte */
    const under = (x) => g.lineTo(x, baseY(s, x) + 1.2);
    for (let x = s.right; x > s.edgeR - s.round; x -= 2) under(x);
    under(s.edgeR - s.round);
    for (let x = s.edgeL + s.round; x > s.left; x -= 2) under(x);
    under(s.left);
    g.closePath();

    if (s.el) {
      const a = baseY(s, s.edgeL + s.round), z = baseY(s, s.edgeR - s.round);
      g.fillStyle = snowFill(g, Math.min(a, z) - max - 3, Math.max(a, z) + 4);
      g.fill();
    } else {
      fillGround();
    }
  }

  /* Pose le petit canvas sur l'arête de sa carte. Il n'est redessiné que si sa
     neige, sa forme ou sa place dans la page a changé : pendant un défilement,
     il n'y a rien à faire. Et toutes les 3 s au cas où, car un téléphone peut
     vider les canvas d'une page laissée en arrière-plan. */
  function paintPanel(s, now, dt) {
    const { cv, g, layer, bins, shown } = s, dpr = Math.min(devicePixelRatio || 1, 3);
    const wide = s.edgeR - s.edgeL, tilt = s.slope * wide;
    const top = Math.min(s.y0, s.y0 + tilt), room = s.cap + 10;   // place pour la neige
    const x = s.edgeL - layer.x, y = top - layer.y;
    const w = Math.ceil((wide + 9) * dpr);
    const h = Math.ceil((room + Math.abs(tilt) + s.round * 0.4 + 5) * dpr);

    const fade = (s.alpha * behindNav(s, dt)).toFixed(2);
    if (s.fade !== fade) cv.style.opacity = s.fade = fade;

    const resized = Math.abs(cv.width - w) > 1 || Math.abs(cv.height - h) > 1;
    const shift = Math.max(Math.abs(x - s.px), Math.abs(y - s.py), Math.abs(tilt - s.tilt));
    let stale = resized || shift * dpr > 0.2 || now - s.at > 3000;
    const slack = s.live ? 0.25 : 1;          // hors de l'écran, on est moins pressé
    for (let i = 0; !stale && i < bins.length; i++) stale = Math.abs(bins[i] - shown[i]) > slack;
    if (!stale) return;

    s.px = x; s.py = y; s.tilt = tilt; s.at = now;
    shown.set(bins);
    if (resized) {
      cv.width = w;
      cv.height = h;
      cv.style.width = w / dpr + "px";
      cv.style.height = h / dpr + "px";
    }
    /* calé sur les pixels de l'écran, le canvas reste net ; la fraction de pixel
       restante est rendue par le dessin */
    const ox = Math.floor((x - 4) * dpr) / dpr, oy = Math.floor((y - room) * dpr) / dpr;
    cv.style.transform = `translate(${ox}px, ${oy}px)`;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr, 0, 0, dpr, (x - ox - s.edgeL) * dpr, (y - oy - top) * dpr);
    drawPile(s);
  }

  /* Grain et ombre des boules : deux petites images, fabriquées à la première
     boule puis réutilisées. */
  const RAND = Array.from({ length: 1024 }, Math.random);
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const at = (a, b) => RAND[(a * 57 + b * 131) & 1023];
    const mix = (a, b, k) => a + (b - a) * k * k * (3 - 2 * k);
    return mix(mix(at(xi, yi), at(xi + 1, yi), fx), mix(at(xi, yi + 1), at(xi + 1, yi + 1), fx), fy);
  }
  const smooth = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  function sprite(alpha) {
    const N = 224, c = document.createElement("canvas");
    c.width = c.height = N;
    const g = c.getContext("2d"), img = g.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const u = ((i % N) / N) * 2 - 1, v = (Math.floor(i / N) / N) * 2 - 1;
      img.data.set([112, 128, 158, 255 * alpha(u, v)], i * 4);
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  /* Contour fermé et lissé, qui passe entre les points donnés. */
  function softPath(g, p) {
    const mid = (i) => [0, 1].map((k) => (p[i % p.length][k] + p[(i + 1) % p.length][k]) / 2);
    g.beginPath();
    g.moveTo(...mid(0));
    for (let i = 1; i <= p.length; i++) g.quadraticCurveTo(...p[i % p.length], ...mid(i));
    g.closePath();
  }
  /* Motte : un éclat aux arêtes émoussées. Une fois posée, son pied se perd dans
     la neige du tas. Préparée en grand et en petit, pour des bords nets. */
  function lump({ shade, grain }) {
    const p = [];
    for (let i = 0; i < 8; i++) {
      const a = (i + Math.random() * 0.8) * 0.785, d = 0.33 + Math.random() * 0.17;
      p.push([Math.cos(a) * d, Math.sin(a) * d]);
    }
    const draw = (size, sunk) => {
      const c = document.createElement("canvas"), g = c.getContext("2d");
      c.width = c.height = size;
      g.scale(size, size);
      g.translate(0.5, 0.5);
      g.imageSmoothingQuality = "high";
      softPath(g, p);
      g.fillStyle = "#f5f8fc";
      g.fill();
      g.clip();
      g.rotate(0.6);                          // ombre en bas à droite, plus marquée
      for (const image of [shade, shade, grain]) g.drawImage(image, -0.5, -0.5, 1, 1);
      g.rotate(-0.6);
      if (sunk) {
        const fade = g.createLinearGradient(0, 0.1, 0, 0.4);
        fade.addColorStop(0, "rgba(0,0,0,0)");
        fade.addColorStop(1, "#000");
        g.globalCompositeOperation = "destination-out";
        g.fillStyle = fade;
        g.fillRect(-1, -1, 2, 2);
      }
      return c;
    };
    return [96, 32].map((size) => [draw(size, false), draw(size, true)]);
  }
  let art = null;
  function chalk() {
    if (art) return art;
    art = {
      grain: sprite((u, v) => 0.075 * noise(u * 9, v * 9) * noise(u * 52, v * 52)),
      shade: sprite((u, v) => {
        const rough = noise(u * 14, v * 14) * 0.5 + noise(u * 58, v * 58) * 0.5 - 0.5;
        return 0.27 * smooth((u * 0.92 + v * 0.3 + rough * 0.42 - 0.3) / 0.75);
      }),
    };
    art.lumps = Array.from({ length: 6 }, () => lump(art));
    return art;
  }

  /* Rayon du contour dans une direction : irrégulier, comme modelé à la main. */
  function rim(b, a) {
    const k = a - b.rot;
    return b.r * (1.005 + 0.026 * Math.sin(2 * k + b.seed) +
      0.018 * Math.sin(3 * k + b.seed * 2.3) + 0.008 * Math.sin(5 * k + b.seed * 4.1));
  }

  function ballPath(b) {
    const N = 36, p = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 6.2832, r = rim(b, a);
      p.push([b.x + Math.cos(a) * r, b.y + Math.sin(a) * r]);
    }
    softPath(ctx, p);
    if (b.above) neckPath(b, b.above);
  }

  /* Entre deux boules empilées, la neige comble le creux du cou : de chaque
     côté, un arc tangent aux deux contours. Il se forme à mesure que la boule
     du dessus s'enfonce. */
  function neckPath(low, up) {
    const d = Math.hypot(up.x - low.x, up.y - low.y) || 1;
    const axis = Math.atan2(up.y - low.y, up.x - low.x);
    const f = up.r * 0.45 * Math.max(0, Math.min(1, (low.r + up.r - d) / (up.r * 0.4)));
    const side = (sign) => {
      let r1 = low.r, r2 = up.r, x, y, t, u;
      for (let pass = 0; pass < 5; pass++) {  // affine avec les rayons réels
        const a1 = r1 + f, a2 = r2 + f;
        t = axis + sign * Math.acos(Math.max(-1, Math.min(1, (a1 * a1 - a2 * a2 + d * d) / (2 * d * a1))));
        x = low.x + Math.cos(t) * a1;
        y = low.y + Math.sin(t) * a1;
        u = Math.atan2(y - up.y, x - up.x);
        r1 = rim(low, t) * 0.99;            // un rien en dedans : pas de bavure
        r2 = rim(up, u) * 0.99;
      }
      return { x, y, t: t + Math.PI, u: u + Math.PI };
    };
    const L = side(-1), R = side(1);
    ctx.moveTo(L.x + Math.cos(L.t) * f, L.y + Math.sin(L.t) * f);
    ctx.arc(L.x, L.y, f, L.t, L.u, true);
    ctx.arc(R.x, R.y, f, R.u, R.t, true);
    ctx.closePath();
  }

  function drawBall(b) {
    const { x, y, r, above } = b, { grain, shade } = chalk(), R = r * 1.06;
    ctx.save();
    ballPath(b);
    ctx.fillStyle = WHITE;
    ctx.fill();
    ctx.clip();
    ctx.drawImage(shade, x - R, y - R, R * 2, R * 2);
    if (above) {                              // ombre de la boule du dessus
      const cx = above.x + above.r * 0.06, cy = above.y + above.r * 0.15;
      const g = ctx.createRadialGradient(cx, cy, above.r * 0.75, cx, cy, above.r * 1.12);
      g.addColorStop(0, "rgba(112,128,158,0.42)");
      g.addColorStop(1, "rgba(112,128,158,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - R, y - R, R * 2, R * 2);
    }
    ctx.translate(x, y);
    ctx.rotate(b.rot);
    ctx.drawImage(grain, -R, -R, R * 2, R * 2);
    ctx.restore();
  }

  /* Bras en brindilles. */
  function drawArms(b) {
    ctx.strokeStyle = "#735d4d";
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      const at = (u, v) => [b.x + side * u * b.r, b.y + v * b.r];
      ctx.lineWidth = Math.max(1.4, b.r * 0.075);
      ctx.beginPath();
      ctx.moveTo(...at(0.76, -0.1));
      ctx.quadraticCurveTo(...at(1.02, -0.2), ...at(1.2, -0.42));
      ctx.stroke();
      ctx.lineWidth = Math.max(1.1, b.r * 0.058);
      ctx.beginPath();
      ctx.moveTo(...at(1.09, -0.28));
      ctx.lineTo(...at(1.36, side > 0 ? -0.42 : -0.38));
      ctx.moveTo(...at(1.2, -0.42));
      ctx.lineTo(...at(1.3, -0.6));
      ctx.moveTo(...at(1.16, -0.36));
      ctx.lineTo(...at(1.12, side > 0 ? -0.58 : -0.62));
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  }

  /* Écharpe nouée au cou, là où les deux boules se croisent. */
  function drawScarf(low, head) {
    const r = head.r, d = Math.max(1, low.y - head.y), half = r * 0.86;
    const x = (low.x + head.x) / 2;
    const y = low.y - (low.r * low.r - r * r + d * d) / (2 * d) + r * 0.08;
    const t = r * 0.17, sag = r * 0.13;       // demi-épaisseur, courbure
    ctx.lineJoin = "round";
    ctx.lineWidth = r * 0.09;

    ctx.fillStyle = ctx.strokeStyle = "#c4593c";              // pan qui retombe
    ctx.beginPath();
    ctx.moveTo(x + half * 0.16, y);
    ctx.lineTo(x + half * 0.16 + r * 0.46, y);
    ctx.lineTo(x + half * 0.3 + r * 0.46, y + r * 1.02);
    ctx.lineTo(x + half * 0.3 + r * 0.02, y + r * 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ctx.strokeStyle = "#df7550";              // tour de cou
    ctx.beginPath();
    ctx.moveTo(x - half, y - t - sag * 0.4);
    ctx.quadraticCurveTo(x, y - t + sag * 1.6, x + half, y - t - sag * 0.4);
    ctx.lineTo(x + half * 1.02, y + t - sag * 0.4);
    ctx.quadraticCurveTo(x, y + t + sag * 1.8, x - half * 1.02, y + t - sag * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.lineJoin = "miter";
  }

  /* Visage plaqué sur une sphère : yeux et carotte glissent avec le regard. */
  function drawFace(b) {
    const { x, y, r, look } = b;
    const on = (lon, lat) => [x + Math.sin(lon + look.x) * r * 0.98, y + Math.sin(lat + look.y) * r * 0.98];
    ctx.fillStyle = "#2d3139";
    for (const side of [-0.33, 0.33]) {
      const [ex, ey] = on(side, -0.22);
      ctx.beginPath();
      ctx.ellipse(ex, ey, r * 0.1 * Math.cos(side + look.x), r * 0.105, 0, 0, 6.2832);
      ctx.fill();
    }
    const turn = Math.hypot(look.x, look.y) || 1e-6, k = Math.min(1, turn / 0.2);
    const ux = (look.x / turn) * k, uy = (look.y / turn) * k;
    const [cx, cy] = on(0, 0.13);
    const nx = cx - ux * r * 0.1, ny = cy - uy * r * 0.04;    // base de la carotte
    const tx = nx + ux * r * 0.52, ty = ny + uy * r * 0.32;   // sa pointe
    const a = Math.atan2(ty - ny, tx - nx), w = r * 0.115;
    ctx.fillStyle = "#e27a4e";
    ctx.beginPath();
    ctx.arc(nx, ny, w, 0, 6.2832);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(nx + Math.sin(a) * w, ny - Math.cos(a) * w);
    ctx.arc(tx, ty, w * 0.42, a - 1.5708, a + 1.5708);
    ctx.lineTo(nx - Math.sin(a) * w, ny + Math.cos(a) * w);
    ctx.closePath();
    ctx.fill();
  }

  /* La boule est posée dans la neige : une petite butte passe devant son pied,
     et monte si un tas s'est formé autour. Hauteur de cette butte en x : */
  function seatAt(b, x) {
    const { bins, heap, bw } = ground, last = bins.length - 1;
    const at = (j) => { j = Math.max(0, Math.min(last, j)); return bins[j] + heap[j]; };
    const f = x / bw - 0.5, j = Math.floor(f), u = Math.abs(x - b.x) / (b.r * 1.5);
    const over = at(j) + (at(j + 1) - at(j)) * (f - j) - b.gh;   // sol, lissé entre les bacs
    const front = over > 0 ? Math.min(over, b.r * 0.5) * (0.45 + 0.55 * smooth(u / 0.8)) : over;
    return b.gh + front + b.r * 0.2 * b.seat * (1 - smooth((u - 0.4) / 0.6));
  }
  function drawSeat(b) {
    const w = b.r * 1.5;
    ctx.beginPath();
    ctx.moveTo(b.x - w, H + 2);
    for (let i = -18; i <= 18; i++) ctx.lineTo(b.x + (i / 18) * w, H + 1 - seatAt(b, b.x + (i / 18) * w));
    ctx.lineTo(b.x + w, H + 2);
    ctx.closePath();
    fillGround();
  }
  /* Hauteur de neige visible au sol : devant une boule posée, c'est sa butte. */
  function frontAt(x) {
    let y = heightAt(ground, x);
    for (const b of balls) {
      if (b.resting && !b.base && Math.abs(x - b.x) < b.r * 1.5) y = Math.min(y, seatAt(b, x));
    }
    return y;
  }

  /* Boule posée seule, ou pile : à deux ou trois, c'est un bonhomme. */
  function drawStack(base) {
    const stack = [];
    for (let b = base; b; b = b.above) { stack.push(b); drawBall(b); }
    const n = stack.length;
    if (n > 1) {
      drawArms(stack[n - 2]);
      if (n > 2) drawScarf(stack[n - 2], stack[n - 1]);
      drawFace(stack[n - 1]);
    }
    drawSeat(base);
  }

  function drawDebris() {
    for (const c of chunks.sort((a, b) => a.y - b.y)) {      // les plus basses devant
      const size = c.r * 2.3, small = size * canvas.width / W < 48;
      const [whole, sunk] = chalk().lumps[c.kind][+small];
      const alpha = Math.min(1, (c.r - 1.8) / 1.4);           // fondue, elle s'efface
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.globalAlpha = alpha;
      if (c.set > 0) ctx.drawImage(sunk, -size / 2, -size / 2, size, size);
      ctx.globalAlpha = alpha * (1 - c.set);
      if (c.set < 1) ctx.drawImage(whole, -size / 2, -size / 2, size, size);
      ctx.restore();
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
    fit();

    const dt = Math.min(2.6, (now - last) / 16.667);
    last = now;

    ptr.vx = ptr.x - ptr.px;
    ptr.vy = ptr.y - ptr.py;
    ptr.px = ptr.x;
    ptr.py = ptr.y;

    windPhase += 0.0016 * dt;
    const wind = Math.sin(windPhase) * 0.75 + Math.sin(windPhase * 2.3) * 0.3;

    for (const layer of [pageLayer, navLayer]) {
      const r = layer.el.getBoundingClientRect();
      layer.x = r.left;
      layer.y = r.top + OY;
    }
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
    slump(dt);

    /* --- boule en cours de roulage --- */
    if (rolling && ptr.down) {
      const nx = rolling.x + (ptr.x - rolling.x) * 0.3 * dt;
      const ny = rolling.y + (ptr.y - rolling.y) * 0.3 * dt;
      const moved = Math.hypot(nx - rolling.x, ny - rolling.y);
      rolling.rot += (nx - rolling.x) / rolling.r;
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
      b.rot += (b.vx * dt) / b.r;
      if (b.x < b.r) { b.x = b.r; b.vx = -b.vx * 0.4; }
      if (b.x > W - b.r) { b.x = W - b.r; b.vx = -b.vx * 0.4; }
      b.peak = Math.min(b.peak, b.y);
      const sup = supportFor(b, prevY);
      if (b.y >= sup.y) impact(b, sup);
    }
    restack(dt);
    moveDebris(dt);

    /* --- dessin --- */
    for (const s of surfaces) if (s.el) paintPanel(s, now, dt);
    ctx.clearRect(0, 0, W, H);
    mixGround();
    drawPile(ground);
    for (const b of balls) if (b.resting && !b.base) drawStack(b);
    for (const b of balls) if (!b.resting) drawBall(b);
    drawDebris();
    if (rolling) drawBall(rolling);
    for (const f of flakes) drawFlake(f);
  }

  /* langue, polices, rotation de l'écran… : la rangée du haut peut changer */
  if (window.ResizeObserver) new ResizeObserver(pickPanels).observe(document.body);
  requestAnimationFrame(frame);
})();
