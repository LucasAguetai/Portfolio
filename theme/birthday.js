/* ============================================================
   ANNIVERSAIRE — gâteaux, bougies, cadeaux, ballons et chatons
   ------------------------------------------------------------
   · Du 23 août au 6 septembre, autour du 30 (voir theme.js) ; ce que tous les
     thèmes partagent est dans decor.js
   · Un glaçage coule sur chaque carte et tremble comme de la gelée. Ses bougies
     s'éteignent d'un geste vif ou d'un clic, puis se rallument toutes seules
   · Sur la nappe, le grand gâteau porte l'âge fêté cette année. Toutes ses flammes
     soufflées en même temps, c'est la fête
   · Des cadeaux descendent sous des ballons. On peut les attraper, les lancer,
     crever leurs ballons, et les ouvrir d'un clic : un chaton en sort
   · Les chatons suivent la souris, lui sautent dessus, grimpent aux cartes, jouent
     avec la pelote, poussent les cadeaux dans le vide… et retombent sur leurs pattes
   · Un clic dans le vide gonfle un ballon ; plus on appuie longtemps, plus il grossit
   ============================================================ */
(() => {
  "use strict";

  let W = 0, H = 0, time = 0;
  const corner = () => W - (W > 760 ? 58 : 48);            // le bouton occupe le coin du sol, à partir d'ici
  const AGE = new Date().getFullYear() - 2003;             // l'âge fêté cette année

  const stage = decor({
    name: "birthday",
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 20.5v-6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v6M2.5 20.5h19M4.5 16.4c1.3 1.3 2.5 1.3 3.8 0s2.5-1.3 3.7 0 2.5 1.3 3.7 0 2.5-1.3 3.8 0M12 12.5V9M12 6.2c1.2-1 1.1-2.3 0-3.7-1.1 1.4-1.2 2.7 0 3.7z"/></svg>`,
    label: {                                // [décor coupé, décor actif]
      fr: ["Remettre le décor d'anniversaire", "Couper le décor d'anniversaire"],
      en: ["Turn the birthday theme back on", "Turn the birthday theme off"],
    },
    caps: { ground: 0, nav: 20, card: 40 },
    side: 20,
    soil: { high: 166, floor: 13 },
    sky: 2,
    resize,
    surface: blank,
    recap: dress,
    place,
    step,
    room: (s) => (s.nav ? 0 : 88),
    below: (s) => (s.nav ? s.bottom - s.y0 + 44 : 34),      // la guirlande de la nav pend dessous ; les coulures
    crust: (s) => Math.max(0, s.thick * spread(s) - 2.2),      // on s'enfonce un peu dans le glaçage
    stale,
    paint,
    draw,
    reset,
    thingAt,
    grab,
    poke,
    drop,
    tap,
  });
  const { ctx, ptr, surfaces, ground, baseY, floorY, within, landing, clear, covered, tighten, hand, carry, cursor, letGo } = stage;
  const { TAU, rand, pick, clamp, mix, ease, hash, pop, noise, smooth } = stage;
  const { softPath, mirror, disc, furry, image, stamp, shadeOn, glowImage, sparks, spark, moveSparks, drawSparks, union, paintSky } = stage;

  /* Ombres à la craie : couleur et force. */
  const CHALK = { fur: [[70, 28, 60], 0.42], paper: [[60, 20, 80], 0.42], ribbon: [[90, 20, 60], 0.36], rubber: [[60, 20, 90], 0.4], cake: [[60, 20, 70], 0.4], cream: [[80, 40, 80], 0.26] };
  const CANDY = ["#f2627f", "#ffcb57", "#4fc3d9", "#a78bea", "#6fcf9f", "#ffffff"];
  const G = 0.42;                             // pesanteur, par image

  function resize(w, h) {
    W = w;
    H = h;
    bake();
    for (const c of cats) if (c.s === ground && c.x > W) comeBack(c);              // la fenêtre a rétréci, ou le téléphone a tourné
    if (yarn.on && yarn.x > W) unroll(W - 70, H - 60);
  }

  /* ---------------- Courants d'air ----------------
     La souris déplace l'air sur tout son trajet depuis l'image précédente : un geste vif ne
     saute aucune bougie. */
  const gust = { x: 0, y: 0, speed: 0, slow: 0 };        // sa vitesse, en px par 60e de seconde ; la même, lissée
  function feel(dt) {
    const k = ptr.inside ? 1 / Math.max(dt, 0.3) : 0, speed = Math.hypot(ptr.vx, ptr.vy) * k, cap = Math.min(1, 40 / (speed || 1));
    Object.assign(gust, { x: ptr.vx * k * cap, y: ptr.vy * k * cap, speed });
    gust.slow += (speed - gust.slow) * ease(0.2, dt);
    if (speed > 0 && stage.FINE) Object.assign(lure, { x: ptr.x, y: ptr.y, at: time });
  }
  function swept(x, y, reach) {               // de combien elle vient de passer près de ce point, de 0 à 1
    if (gust.speed < 0.3) return 0;
    const { vx, vy } = ptr, k = clamp(((x - ptr.x) * vx + (y - ptr.y) * vy) / (vx * vx + vy * vy), -1, 0);
    return Math.max(0, 1 - Math.hypot(ptr.x + vx * k - x, ptr.y + vy * k - y) / reach);
  }
  const lure = { x: 0, y: 0, at: -1e9, toy: null };        // ce qui attire les chatons : la souris ou, au doigt, le ballon qu'on vient de gonfler
  const later = [];                           // ce qui se passera dans quelques images
  const soon = (wait, act) => later.push({ wait, act });

  /* ---------------- Outils de dessin ---------------- */
  function curve(g, pts) {                    // une ligne lissée
    const end = pts.length - 2;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= end; i++) {
      const [x, y] = pts[i], [X, Y] = pts[i + 1];
      if (i === end) g.quadraticCurveTo(x, y, X, Y); else g.quadraticCurveTo(x, y, (x + X) / 2, (y + Y) / 2);
    }
    g.stroke();
  }
  function band(g, w, y, rise, h) {           // une bande en biais, sur toute la largeur
    g.beginPath();
    g.moveTo(-w, y);
    g.lineTo(w, y - rise);
    g.lineTo(w, y - rise - h);
    g.lineTo(-w, y - h);
    g.fill();
  }
  const dims = {}, dim = (hex) => (dims[hex] ??= "#" + [1, 3, 5].map((i) => Math.round(mix(parseInt(hex.slice(i, i + 2), 16), [42, 30, 54][(i - 1) / 2], 0.2)).toString(16).padStart(2, "0")).join(""));       // la même couleur, à l'ombre

  /* ---------------- Glaçage ----------------
     Il recouvre l'arête de la carte, épouse ses coins et coule un peu dessous. Sa surface
     est une gelée : des points reliés, qui se creusent et font des vagues. Tout est repéré
     depuis le coin de la carte : u vers la droite. */
  const ICING = [                             // pâte, lumière, ombre
    ["#f58fab", "#ffc3d0", "#d9607f"],        // fraise
    ["#fdeedb", "#ffffff", "#dcbfa3"],        // vanille
    ["#7fd3e2", "#c4eff5", "#4aa5bb"],        // menthe glaciale
    ["#b49cf0", "#dccffc", "#8468c9"],        // myrtille
    ["#ffd27a", "#ffebbd", "#dda03f"],        // citron
    ["#8bdcb2", "#c9f3dc", "#55ad83"],        // pistache
    ["#8b5a49", "#b98672", "#633c30"],        // chocolat
  ];
  const STEP = 9;                             // un point tous les 9 px

  function blank(s) {
    Object.assign(s, { age: 0, wide: 0, dressed: 0, thick: 0, tall: 0, flavour: null, wave: [], push: [], drips: [], dots: [], candles: [], rope: [], stir: 0, things: [], bits: [] });
  }
  function spread(s) { return smooth((s.age - 4) / 46); }  // il s'étale au début
  let served = 0;
  function dress(s) {
    if (!s.el) return;
    s.wide = s.edgeR - s.edgeL;
    s.dressed = s.el.offsetWidth;             // sa vraie largeur : celle qu'on voit change un peu quand le terminal penche
    (s.nav ? string : pour)(s);
  }
  function pour(s) {
    const { wide } = s, n = Math.ceil(wide / STEP) + 2, seed = Math.floor(s.seed * 1000), end = s.round * 0.62;
    if (s.flavour === null) s.flavour = served++ % ICING.length;
    s.thick = clamp(s.cap * 0.24, 5, 9);
    s.wave = new Float32Array(n);             // hauteur ajoutée en chaque point, et sa vitesse
    s.push = new Float32Array(n);
    s.drips = [];
    s.candles = [];
    s.dots = [];
    const free = headroom(s);
    for (let u = end, i = 0; u < wide - end - 6; i++) {
      const w = mix(2.7, 4.7, hash(i, seed)), l = hash(i, seed + 1);
      s.drips.push({ u: u + w, w, l: Math.max(w + 1.5, Math.min(mix(9, 21, s.cap / 40) * (i % 2 ? mix(0.62, 1, l) : mix(0.3, 0.55, l)), free(u, u + 2 * w))), dx: 0, spin: 0, more: 0, jerk: 0 });
      u += 2 * w + mix(5, 13, hash(i, seed + 2));
    }
    for (let u = 9, i = 0; u < wide - 9; i++) {              // les vermicelles
      s.dots.push({ u, v: mix(0.2, 0.95, hash(i, seed + 5)), a: hash(i, seed + 6) * 3.14, color: CANDY[Math.floor(hash(i, seed + 7) * CANDY.length)] });
      u += mix(6, 21, hash(i, seed + 8));
    }
    s.tall = Math.min(27, s.cap - 13);
    if (s.tall < 13) return;
    const many = Math.max(1, Math.round((wide - 60) / clamp(wide / 5, 74, 118))), span = (wide - 60) / many;
    for (let i = 0; i < many; i++) s.candles.push(taper(30 + span * (i + 0.5) + (hash(i, seed + 9) - 0.5) * span * 0.35, Math.floor(hash(i, seed + 10) * HATS.length)));
  }
  /* Les coulures s'arrêtent avant ce qui est écrit ou dessiné en haut de la carte. */
  function headroom(s) {
    const box = s.el.getBoundingClientRect(), inside = [...s.el.querySelectorAll("*")].filter((e) => !e.firstElementChild).map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.top - box.top < 40);
    return (a, b) => inside.reduce((l, r) => (r.right - box.left > a - 3 && r.left - box.left < b + 3 ? Math.min(l, r.top - box.top - 7) : l), 99);
  }
  const swell = (s, u) => {                   // la vague, à cet endroit
    const q = clamp(u / STEP, 0, s.wave.length - 1.01), i = Math.floor(q);
    return s.wave.length ? mix(s.wave[i], s.wave[i + 1], q - i) : 0;
  };
  function wobble(s) {                        // un pas de 1/60 s
    const { wave, push } = s, mine = gust.speed > 0.4 && Math.abs(ptr.y - s.y0) < 80 + Math.abs(ptr.vy), last = push.length - 2;
    let stir = s.age < 240 ? 1 : 0;
    for (let i = 1; i < wave.length - 1; i++) {
      const near = mine ? swept(s.edgeL + i * STEP, s.y0 + i * STEP * s.slope - 4, 28) : 0;
      push[i] = (push[i] + (wave[i - 1] + wave[i + 1] - 2 * wave[i]) * 0.2 - wave[i] * 0.045 - near * Math.min(gust.speed, 26) * 0.022) * 0.93;
      stir = Math.max(stir, Math.abs(push[i]) * 4);
    }
    for (let i = 1; i < wave.length - 1; i++) wave[i] = clamp(wave[i] + push[i], -4, 5);
    for (const d of s.drips) {
      const near = mine ? swept(s.edgeL + d.u, s.y0 + d.u * s.slope + d.l * 0.5, 26) : 0;
      d.spin = (d.spin - d.dx * 0.07 + gust.x * 0.003 * near) * 0.93;
      d.dx = clamp(d.dx + d.spin, -0.6, 0.6);
      d.jerk = (d.jerk - d.more * 0.09 - push[Math.min(last, Math.round(d.u / STEP))] * 0.8) * 0.9;
      d.more = clamp(d.more + d.jerk, -3, 6);
      stir = Math.max(stir, Math.abs(d.spin) * 40, Math.abs(d.jerk) * 3);
    }
    s.stir = stir;
  }
  function thump(s, u, force) {               // quelque chose vient de s'y poser
    for (let i = 1; i < s.push.length - 1; i++) s.push[i] -= force * 0.2 * Math.exp(-(((i * STEP - u) / 20) ** 2));
    for (const d of s.drips) if (Math.abs(d.u - u) < 36) d.jerk += force * 0.12;
    for (const c of s.candles) if (Math.abs(c.u - u) < 60) c.spin += rand(-0.02, 0.02) * force;
  }

  /* Le bas d'un glaçage, de droite à gauche : des coulures au bout rond, et des creux en arc
     entre elles. Le crayon est déjà à droite de la dernière. */
  function fringe(g, drips) {
    for (let n = drips.length - 1; n >= 0; n--) {
      const { x, y, w, l, dx = 0 } = drips[n], next = drips[n - 1], r = w * 1.08, low = y + l - r, tip = x + dx;
      g.bezierCurveTo(x + w * 0.8, y + l * 0.45, tip + r, low - l * 0.2, tip + r, low);
      g.arc(tip, low, r, 0, Math.PI);
      g.bezierCurveTo(tip - r, low - l * 0.2, x - w * 0.8, y + l * 0.45, x - w, y);
      if (next) g.quadraticCurveTo((x - w + next.x + next.w) / 2, Math.min(y, next.y) - 3.2, next.x + next.w, next.y);
    }
  }
  function gloss(g, drips) {                  // un reflet mat à gauche de chaque coulure
    g.lineCap = "round";
    for (const { x, y, w, l, dx = 0 } of drips) {
      if (l < w * 2.2) continue;
      g.lineWidth = w * 0.42;
      g.beginPath();
      g.moveTo(x - w * 0.38, y + 1);
      g.quadraticCurveTo(x - w * 0.36, y + l * 0.4, x + dx - w * 0.42, y + l - w * 1.5);
      g.stroke();
    }
  }
  function sprinkle(g, x, y, a, color, k = 1) {
    const c = Math.cos(a) * 1.5 * k, d = Math.sin(a) * 1.5 * k;
    g.strokeStyle = color;
    g.lineWidth = 1.35 * k;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(x - c, y - d);
    g.lineTo(x + c, y + d);
    g.stroke();
  }

  function drawIcing(s) {
    const { g, round: r, slope, wide } = s, [base, light, dark] = ICING[s.flavour], X = s.edgeL, open = spread(s), top = [];
    if (open < 0.02 || !s.drips.length) return;
    const rise = (u) => (s.thick * (0.86 + 0.3 * noise(u * 0.045, s.seed)) + swell(s, u)) * open;
    const corner = (cx, side) => {            // autour du coin, il s'amincit
      for (let i = 0; i <= 8; i++) {
        const k = side > 0 ? i / 8 : 1 - i / 8, a = k * (Math.PI / 2 + 0.16) - 0.16, t = mix(2.2, rise(cx - X), smooth(k)) * Math.min(1, open * 1.4);
        top.push([cx - side * Math.cos(a) * (r + t), s.y0 + (cx - X) * slope + r - Math.sin(a) * (r + t)]);
      }
    };
    corner(X + r, 1);
    for (let u = r + STEP; u < wide - r; u += STEP) top.push([X + u, s.y0 + u * slope - rise(u)]);
    corner(X + wide - r, -1);
    const drips = s.drips.map((d, i) => {     // le sucre coule lentement
      const x = X + d.u, l = (d.l + d.more) * (1 - Math.exp(-Math.max(0, s.age - 26 - (i % 5) * 9) / 40));
      return { x, y: baseY(s, x) + 3.4 * open, w: d.w * Math.min(1, open * 1.2), l: Math.max(d.w * open, l), dx: d.dx * l };
    }), last = drips[drips.length - 1], [ax, ay] = top[0], [bx, by0] = top[top.length - 1];
    g.beginPath();
    g.moveTo(ax, ay);
    for (let i = 1; i < top.length; i++) { const [x, y] = top[i - 1], [p, q] = top[i]; g.quadraticCurveTo(x, y, (x + p) / 2, (y + q) / 2); }
    g.quadraticCurveTo(bx + 0.6, by0 + 5, last.x + last.w, last.y);
    fringe(g, drips);
    g.quadraticCurveTo(ax - 0.6, ay + 5, ax, ay);
    g.closePath();
    g.fillStyle = base;
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = dark;                     // le bas des coulures dans l'ombre
    g.globalAlpha = 0.55;
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(last.x + last.w + 1.2, last.y);
    fringe(g, drips.map((d) => ({ ...d, x: d.x + 0.9, l: d.l + 0.7 })));
    g.stroke();
    g.strokeStyle = light;                    // et le dessus dans la lumière
    g.globalAlpha = 0.9;
    g.lineWidth = 2;
    g.lineCap = "round";
    g.beginPath();
    top.forEach(([x, y], i) => { if (i > 2 && i < top.length - 3 && noise(i * 0.7, s.seed * 3) > 0.32) g.lineTo(x, y + 2.3); else g.moveTo(x, y + 2.3); });
    g.stroke();
    g.globalAlpha = 0.6;
    gloss(g, drips);
    g.restore();
    const shown = (s.age - 40) / 60;
    for (const d of s.dots) if (d.u / wide < shown) { const x = X + d.u, t = rise(d.u); sprinkle(g, x, baseY(s, x) - t + 1.6 + d.v * (t - 1), d.a, d.color); }
  }

  /* ---------------- Bougies ----------------
     Une flamme penche sous le vent, et s'éteint s'il est trop fort. Ce sont des bougies
     magiques : la mèche fume, crépite, et se rallume. */
  const taper = (u, color, more) => ({ candle: true, fixed: true, hand: "tap", u, color, x: -99, y: -99, on: true, lit: 0, lean: 0, spin: 0, out: 0, duck: 0, seed: rand(0, 99), ...more });
  const flames = [];                          // celles qui sont à l'écran
  const wisps = [], FADE = 110;               // la fumée des mèches, et sa durée
  function snuff(c, out = rand(330, 640)) {
    if (!c.on) return;
    Object.assign(c, { on: false, out });
    wisps.push({ c, left: rand(40, 60), next: 0, pts: [] });
  }
  function kindle(c) {
    c.on = true;
    for (let i = 0; i < 6; i++) spark(c.x, c.y - 2, rand(-1.6, 1.6), rand(-2.2, 0.4), rand(8, 20), 1.1);
  }
  function burn(c, x, y, dt) {                // (x, y) : le pied de la flamme
    c.x = x;
    c.y = y;
    flames.push(c);
    const near = swept(x, y - 6, 46);
    if (near) {
      c.spin += gust.x * 0.007 * near * dt;
      if (gust.speed * near > 15) snuff(c);
    }
    c.spin = (c.spin - c.lean * 0.16 * dt) * Math.pow(0.86, dt);
    c.lean = clamp(c.lean + c.spin * dt, -1.4, 1.4);
    c.lit += ((c.on ? 1 : 0) - c.lit) * ease(c.on ? 0.1 : 0.45, dt);
    if (!c.on && (c.out -= dt) <= 0) kindle(c);
  }
  function whiff(x, y, speed) {               // un chaton ou un cadeau lancé souffle aussi
    if (speed > 5) for (const c of flames) if (Math.abs(c.x - x) < 17 && Math.abs(c.y - y) < 22) snuff(c);
  }
  const stick = (s, c) => {                   // où elle est plantée, et sa hauteur
    const x = s.edgeL + c.u;
    return { x, y: baseY(s, x) - s.thick * 0.5 * spread(s) - swell(s, c.u), h: s.tall * pop((s.age - 34 - (c.u / s.wide) * 60) / 34) * (1 - c.duck) };
  };
  function moveCandles(dt) {
    flames.length = 0;
    for (const s of surfaces) {
      if (!s.live) continue;
      for (const c of s.candles) {
        const crushed = s.things.some((o) => o.gift && Math.abs(o.u - c.u) < 23);             // un cadeau posé dessus l'enfonce
        c.duck += ((crushed ? 1 : 0) - c.duck) * ease(0.25, dt);
        const { x, y, h } = stick(s, c);
        if (crushed) Object.assign(c, { on: false, lit: 0, out: 60 });
        else if (s.age > 74 + (c.u / s.wide) * 60) burn(c, x, y - h - 2.4, dt);
      }
    }
  }
  function moveWisps(dt) {
    for (let i = wisps.length - 1; i >= 0; i--) {
      const w = wisps[i], { pts, c } = w;
      if ((w.left -= dt) > 0 && (w.next -= dt) <= 0) { pts.push({ x: c.x, y: c.y, vx: c.lean * 0.4, vy: -0.55, age: 0 }); w.next = 4; }
      for (const p of pts) {
        const near = swept(p.x, p.y, 40);
        p.age += dt;
        p.vx = (p.vx + ((noise(p.y * 0.03 + c.seed, time * 0.0006) - 0.5) * 0.08 + gust.x * 0.012 * near) * dt) * Math.pow(0.95, dt);
        p.vy = (p.vy + (gust.y * 0.012 * near - 0.02) * dt) * Math.pow(0.97, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      while (pts.length && pts[0].age > FADE) pts.shift();
      if (w.left <= 0 && !pts.length) wisps.splice(i, 1);
    }
  }
  function drawWisps(g) {                     // un filet, qui s'élargit et se dissipe ; étiré, il pâlit
    g.lineCap = "butt";
    g.strokeStyle = "#c9cfdf";
    const mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2];
    for (const { pts } of wisps) for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], k = b.age / FADE, [x, y] = mid(a, b), [X, Y] = mid(b, c);
      g.globalAlpha = 0.4 * (1 - k) ** 1.5 * Math.min(1, b.age / 8, 5 / Math.hypot(X - x, Y - y));
      g.lineWidth = 1.2 + 6 * k;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(b.x, b.y, X, Y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  const candleImage = (n, h) => image(`bougie ${n} ${h}`, 9, h + 8, 4.5, h + 5, (g) => {
    const [base, mark] = HATS[n];
    g.strokeStyle = "#4b3a40";
    g.lineWidth = 0.9;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(0, -h + 0.6);
    g.quadraticCurveTo(0.4, -h - 1.4, 0.1, -h - 3.2);
    g.stroke();
    g.save();
    softPath(g, [[-2.6, 1], [-2.6, -h * 0.5], [-2.7, -h + 0.4], [-1.4, -h - 0.5], [1.4, -h - 0.5], [2.7, -h + 0.4], [2.6, -h * 0.5], [2.6, 1]]);
    g.fillStyle = base;
    g.fill();
    g.clip();
    g.fillStyle = mark;
    for (let y = 4; y > -h - 6; y -= 6.4) band(g, 3, y, 3, 2.8);
    g.restore();
    shadeOn(g, CHALK.paper, -3, -h - 1, 6, h + 2);
  }, 2);
  const flameImage = () => image("flamme", 14, 22, 7, 19, (g) => {
    for (const [color, w, h, y] of [["#ff9340", 4, 16.5, 0], ["#ffcf5a", 2.9, 11.6, -0.3], ["#fff6d9", 1.7, 7, -0.6]]) {      // trois gouttes, l'une dans l'autre
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, y - h);
      g.bezierCurveTo(w * 0.25, y - h * 0.7, w, y - h * 0.5, w, y - h * 0.26);
      g.bezierCurveTo(w, y + h * 0.06, -w, y + h * 0.06, -w, y - h * 0.26);
      g.bezierCurveTo(-w, y - h * 0.5, -w * 0.25, y - h * 0.7, 0, y - h);
      g.fill();
    }
  }, 2);
  const WARM = [255, 186, 96];                // la lumière d'une bougie
  function drawFlame(g, c, k = 1) {
    if (c.lit < 0.02) return;
    const n = noise(time * 0.011, c.seed), m = noise(time * 0.023, c.seed + 40), glow = k * 1.12 * (0.5 + 0.5 * c.lit);
    g.save();
    g.translate(c.x, c.y);
    g.save();
    g.globalAlpha = Math.min(1, (0.72 + 0.4 * n) * c.lit);
    g.translate(0, -5 * k);
    g.scale(glow, glow);
    stamp(g, glowImage(WARM));
    g.restore();
    g.transform(1, 0, -(c.lean + (m - 0.5) * 0.24), 1, 0, 0);
    g.scale(k * c.lit * (0.92 + 0.14 * m), k * c.lit * (0.8 + 0.36 * n) * (1 - 0.3 * Math.min(1, Math.abs(c.lean))));
    stamp(g, flameImage());
    g.restore();
  }
  function drawCandles(s) {
    for (const c of s.candles) {
      const { x, y, h } = stick(s, c), k = h / s.tall;
      if (k < 0.03) continue;
      s.g.save();
      s.g.translate(x, y);
      s.g.scale(Math.min(1, k), k);
      stamp(s.g, candleImage(c.color, Math.round(s.tall)));
      s.g.restore();
      drawFlame(s.g, c);
    }
  }

  /* ---------------- Grand gâteau ----------------
     Trois étages posés l'un sur l'autre, qui tremblent un peu. L'âge est en bougies. */
  const cake = { cake: true, fixed: true, hand: "tap", x: 0, y: 0, size: 1, age: 0, digits: [], candles: [], sway: [0, 0, 0], spin: [0, 0, 0], party: 0 };
  const PLATE = 13;                           // hauteur du plat
  const TIERS = [[46, 25, 0, 1], [33.5, 22, 1, 6], [21.5, 19, 2, 1]];           // rayon, hauteur, pâte, glaçage
  const shelf = (n) => -PLATE - TIERS.slice(0, n + 1).reduce((h, t) => h + t[1], 0);       // le dessus d'un étage

  function bake() {
    cake.size = W > 700 ? 1 : 0.7;
    cake.x = clamp((W - 1100) / 4, 66 * cake.size, 120);
    cake.digits = [...String(AGE)].map(Number);
    cake.candles = cake.digits.map((_, i) => taper((i - (cake.digits.length - 1) / 2) * 17, 0, { tier: 2, high: 28 }));
    for (const side of [-1, 1]) cake.candles.push(taper(side * 40, side + 2, { tier: 0, high: 14 }), taper(side * 27.4, side + 1, { tier: 1, high: 14 }));
  }
  const lean = (n) => { let x = 0; for (let i = 0; i <= n; i++) x += cake.sway[i] * (3 + TIERS[i][1] * 0.14); return x; };        // de combien le dessus d'un étage est décalé
  function moveCake(dt) {
    const { sway, spin, size } = cake, near = swept(cake.x, cake.y - 45 * size, 60 * size);
    cake.y = floorY(ground, cake.x);
    cake.age += dt;
    if (cake.age > 60 && cake.age - dt <= 60) spin[2] += 0.05;
    for (let n = 0; n < 3; n++) {
      spin[n] = (spin[n] + (((n ? sway[n - 1] : 0) - sway[n]) * 0.11 + gust.x * 0.0011 * near * (n + 1)) * dt) * Math.pow(0.93, dt);
      sway[n] = clamp(sway[n] + spin[n] * dt, -0.9, 0.9);
    }
    if (cake.age > 92) for (const c of cake.candles) burn(c, cake.x + (c.u + lean(c.tier)) * size, cake.y + (shelf(c.tier) - c.high) * size, dt);
    if (cake.party > 0) cake.party -= dt;
    else if (cake.age > 160 && cake.candles.every((c) => !c.on)) celebrate();
  }
  function blow() {                           // on souffle, de gauche à droite
    for (const c of cake.candles) soon(2 + (c.x - cake.x + 60) * 0.14, () => { snuff(c, 420); c.spin += 0.12; });
    cake.spin[2] += 0.05;
  }

  const DIGITS = [                            // le tracé de chaque chiffre, de 0 à 9
    "M5 .8C8.4 .8 9.3 4 9.3 8S8.4 15.2 5 15.2.7 12 .7 8 1.6.8 5 .8z",
    "M2.6 4.2 6.2 1v14.2",
    "M1.5 4.6C1.5-.4 9-.4 9 4.6 9 8.2 1.5 11 1.4 15.2h8",
    "M1.4 3C3-.2 8.8.2 8.6 4.2 8.4 7 5.6 7.5 4.6 7.5 6 7.5 9.4 8 9.2 11.4 8.9 16 2 16.2.9 12.6",
    "M7 15.2V1L.9 10.6h9",
    "M8.8 1H2.8L2 7.2C4 5.8 9.4 5.7 9.3 10.4 9.2 16 2.6 16.2 1 13",
    "M8 1.2C3 2.2.8 6.6.9 10.4 1 16.6 9.4 16.6 9.3 10.8 9.2 6 2.6 5.8 1.2 9.8",
    "M.9 1h8.5C6.6 5.4 4.6 10 4.2 15.2",
    "M5 7.4C.6 6.2 1.2.8 5 .8s4.4 5.4 0 6.6C-.6 8.8.2 15.2 5 15.2s5.6-6.4 0-7.8z",
    "M9 5.8C7.8 10.2.9 10 .8 5.4.7-.4 9-.6 9.1 5.2 9.2 10 7.2 13.8 3 15",
  ];
  const digitImage = (d, n) => image(`chiffre ${d} ${n}`, 26, 36, 13, 32, (g) => {      // l'origine est son pied
    const path = new Path2D(DIGITS[d]);
    g.strokeStyle = "#4b3a40";
    g.lineWidth = 0.9;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(0, -24);
    g.quadraticCurveTo(0.4, -26, 0.1, -27.6);
    g.stroke();
    g.fillStyle = "#fff6ea";
    g.fillRect(-0.9, -4, 1.8, 6);
    g.save();
    g.scale(1.32, 1.32);
    g.translate(-5, -18);
    for (const [color, width, dash] of [["#fff6ea", 5.2, []], [HATS[n][0], 3, []], [HATS[n][1], 1.05, [0.01, 3.1]]]) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.setLineDash(dash);
      g.stroke(path);
    }
    g.restore();
    shadeOn(g, CHALK.paper, -11, -26, 22, 26);
  }, 2);
  const tierImage = (n) => image("étage " + n, 110, 48, 55, 42, (g) => {          // l'origine est le milieu de sa base
    const [r, h, dough, ice] = TIERS[n], [base, light] = ICING[dough], [fill, shine, dark] = ICING[ice], e = r * 0.12, drips = [];
    g.fillStyle = base;
    g.beginPath();
    g.moveTo(-r, -h);
    g.lineTo(-r + 0.6, -1);
    g.quadraticCurveTo(0, e * 1.7, r - 0.6, -1);
    g.lineTo(r, -h);
    g.fill();
    g.save();
    g.clip();
    if (n === 0) { g.fillStyle = light; g.globalAlpha = 0.5; for (let i = -4; i <= 4; i++) g.fillRect(i * 11 - 2, -h, 4, h + 8); }
    if (n === 1) for (let i = 0; i < 40; i++) sprinkle(g, (hash(i, 3) * 2 - 1) * r, -h * hash(i, 4) + 3, hash(i, 5) * 3.14, CANDY[i % 5], 0.8);
    if (n === 2) { g.fillStyle = "#ffffff"; g.globalAlpha = 0.75; for (let i = 0; i < 9; i++) disc(g, -18 + i * 4.6, -4.4 - (i % 2) * 4, 0.95); }
    g.restore();
    for (let x = -r + 3, i = 0; x < r - 2; i++) {
      const w = mix(2.3, 3.7, hash(i, 20 + n)), q = (x + w) / r;
      drips.push({ x: x + w, y: -h + e * Math.sqrt(Math.max(0, 1 - q * q)) + 1.4, w, l: mix(i % 2 ? 8 : 4.6, i % 2 ? 13 : 7, hash(i, 30 + n)) });
      x += 2 * w + mix(1.6, 4.4, hash(i, 40 + n));
    }
    const last = drips[drips.length - 1];
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(0, -h, r + 1.2, e + 0.8, 0, Math.PI, TAU);
    g.quadraticCurveTo(r + 1.4, -h + 4, last.x + last.w, last.y);
    fringe(g, drips);
    g.quadraticCurveTo(-r - 1.4, -h + 4, -r - 1.2, -h);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = dark;
    g.globalAlpha = 0.45;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(last.x + last.w, last.y);
    fringe(g, drips.map((d) => ({ ...d, x: d.x + 0.7, l: d.l + 0.5 })));
    g.stroke();
    g.globalAlpha = 0.6;
    g.strokeStyle = shine;
    gloss(g, drips);
    g.restore();
    g.fillStyle = shine;
    g.globalAlpha = 0.55;
    disc(g, -r * 0.1, -h - 0.4, r * 0.86, e * 0.66);
    g.globalAlpha = 1;
    shadeOn(g, CHALK.cake, -r - 4, -h - e - 2, 2 * r + 8, h + 2 * e + 6);
    for (let i = 0, m = Math.round(r / 2.7); i <= m; i++) {              // un rang de crème au pied
      const q = i / m * 2 - 1, x = q * r, y = -0.6 + e * 0.8 * Math.sqrt(1 - q * q);
      g.fillStyle = dim("#fff1e2");
      disc(g, x + 0.3, y + 0.4, 2.7, 2.3);
      g.fillStyle = i / m > 0.72 ? "#eadbd6" : "#fff6ea";
      disc(g, x - 0.2, y - 0.2, 2.3, 1.9);
    }
  }, 2);
  const standImage = () => image("plat", 130, 24, 65, 6, (g) => {                // l'origine est le dessus du plat
    g.fillStyle = "#cfc8e2";
    softPath(g, mirror([[5, 3], [6, 8], [13, 12.4], [19, 14.6], [6, 15]]));
    g.fill();
    g.fillStyle = "#f3effa";
    disc(g, 0, 1, 60, 5.2);
    g.fillStyle = "#dcd6ec";
    disc(g, 0, 0, 55, 3.6);
    shadeOn(g, CHALK.cake, -60, -6, 120, 22);
  }, 2);
  function drawCake(g) {
    const { x, y, size, age, sway, digits } = cake, up = pop(age / 26);
    if (up <= 0) return;
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    g.save();
    g.translate(0, -PLATE);
    g.scale(up, up);
    stamp(g, standImage());
    g.restore();
    TIERS.forEach((_, n) => {                 // les étages gonflent l'un après l'autre
      const k = pop((age - 12 - n * 14) / 26);
      if (k <= 0) return;
      g.save();
      g.translate(lean(n - 1) + sway[n] * 3, n ? shelf(n - 1) : -PLATE);
      g.transform(1, 0, -sway[n] * 0.14, 1, 0, 0);
      g.scale(mix(0.75, 1, k), k);
      stamp(g, tierImage(n));
      g.restore();
    });
    cake.candles.forEach((c, i) => {
      const digit = i < digits.length, k = pop((age - 62 - i * 5) / 24) * (digit ? 1 : 0.72);
      if (k <= 0) return;
      g.save();
      g.translate(c.u + lean(c.tier), shelf(c.tier) + 1);
      g.scale(k, k);
      stamp(g, digit ? digitImage(digits[i], i ? 2 : 0) : candleImage(c.color, 16));
      g.restore();
    });
    g.restore();
    for (const c of cake.candles) drawFlame(g, c, 0.86 * size);
  }

  /* ---------------- Guirlande de papier ----------------
     Une chaîne d'anneaux, sous la nav : une vraie corde, qui pèse, se balance et se laisse
     bousculer. */
  function string(s) {
    const k = s.k = W > 700 ? 1 : 0.82, inset = s.round * 0.95, long = s.wide - 2 * inset, n = Math.max(1, Math.round(long / (150 * k)));
    const span = long / n, links = Math.max(4, Math.round(span / 10.6 / k)), sag = 17 * k;
    s.link = (span / links) * (1 + (8 / 3) * (sag / span) ** 2);
    s.rope = [];
    for (let i = 0; i <= n * links; i++) {
      const q = (i % links) / links, u = inset + (i / links) * span, v = s.bottom - s.y0 - 1 + 4 * sag * q * (1 - q);
      s.rope.push({ u, v, pu: u, pv: v, give: i % links ? 1 : 0 });
    }
  }
  function swing(s) {                         // un pas de 1/60 s
    let stir = s.age < 130 ? 1 : 0;
    for (const n of s.rope) {
      const near = !n.give ? 0 : swept(s.edgeL + n.u, s.y0 + n.v, 44), du = (n.u - n.pu) * 0.98 + gust.x * 0.035 * near, dv = (n.v - n.pv) * 0.98 + gust.y * 0.035 * near;
      n.pu = n.u;
      n.pv = n.v;
      if (!n.give) { n.v = s.bottom - s.y0 - 1; continue; }
      n.u += du + 0.004 * Math.sin(time * 0.0011 + n.u * 0.01);
      n.v += dv + 0.09;
      stir = Math.max(stir, Math.abs(du), Math.abs(dv));
    }
    tighten(s.rope, s.link);
    s.stir = stir;
  }

  const RINGS = ["#f2708f", "#ffcb57", "#4fc3d9", "#a78bea", "#6fcf9f"];
  const ringImage = (n, flat) => image(`anneau ${n} ${flat}`, 17, 13, 8.5, 6.5, (g) => {      // un sur deux est vu par la tranche
    const ry = flat ? 1.9 : 4, open = flat ? 0.1 : -0.35;
    g.lineWidth = flat ? 2.2 : 2.7;
    g.strokeStyle = dim(RINGS[n]);
    g.beginPath();
    g.ellipse(0, 0, 6.3, ry, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = RINGS[n];
    g.beginPath();
    g.ellipse(0, flat ? 0.6 : 0.5, 6.3, ry, 0, open, Math.PI - open);
    g.stroke();
  }, 2);
  function drawChain(s) {
    const { g, rope, k } = s;
    for (let i = 1; i < rope.length; i++) {
      const a = rope[i - 1], b = rope[i], up = pop((s.age - 10 - i * 0.6) / 24) * k;
      if (up <= 0) continue;
      g.save();
      g.translate(s.edgeL + (a.u + b.u) / 2, s.y0 + (a.v + b.v) / 2);
      g.rotate(Math.atan2(b.v - a.v, b.u - a.u));
      g.scale(up, up);
      stamp(g, ringImage(i % RINGS.length, i % 2));
      g.restore();
    }
  }

  /* ---------------- Confettis ----------------
     De petits papiers qui tournoient, planent et se posent ; un coup de vent les relève. */
  const bits = [], lids = [];
  function toss(x, y, vx, vy, color = pick(CANDY), size = rand(2.1, 3.5)) {
    if (bits.length > 340) bits.shift();
    bits.push({ x, y, vx, vy, color, size, turn: rand(0, TAU), spin: rand(0.04, 0.14) * pick([-1, 1]), flip: rand(0, TAU), beat: rand(0.12, 0.3), s: null, u: 0, life: rand(560, 1000) });
  }
  function moveBits(dt) {
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i], y0 = b.y;
      if (b.s) {
        if ((b.life -= dt) <= 0 || !surfaces.includes(b.s)) { bits.splice(i, 1); continue; }
        b.x = b.s.edgeL + b.u;
        b.y = floorY(b.s, b.x) - (b.s.el ? 1.4 + swell(b.s, b.u) : 0.4);
        const near = b.s.live && gust.speed > 6 ? swept(b.x, b.y - 3, 36) : 0;
        if (near > 0.08) Object.assign(b, { s: null, vx: gust.x * 0.16 * near + rand(-1, 1), vy: -rand(1.6, 4.6) * (0.4 + near) });
        continue;
      }
      const near = swept(b.x, b.y, 46), flat = Math.abs(Math.cos(b.flip));      // à plat, il plane
      b.vx = (b.vx + (Math.sin(b.flip) * 0.07 + gust.x * 0.05 * near) * dt) * Math.pow(0.955, dt);
      b.vy = (b.vy + (0.13 + gust.y * 0.05 * near) * dt) * Math.pow(b.vy > 0 ? 0.955 - 0.045 * flat : 0.965, dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.flip += b.beat * dt;
      b.turn += b.spin * dt;
      if (b.x < -30 || b.x > W + 30) { bits.splice(i, 1); continue; }
      b.s = b.vy > 0 ? landing(b.x, y0, b.y) : null;
      if (b.s) b.u = b.x - b.s.edgeL;
    }
    for (let i = lids.length - 1; i >= 0; i--) {             // les couvercles qui ont sauté
      const o = lids[i];
      o.vy += 0.3 * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.rot += o.spin * dt;
      if (o.y > H + 50) lids.splice(i, 1);
    }
  }
  function drawBit(g, b) {
    const face = Math.cos(b.flip), w = b.size, h = b.size * (b.s ? 0.34 : 0.62 * Math.max(0.14, Math.abs(face))), a = b.s ? Math.sin(b.turn) * 0.25 : b.turn, c = Math.cos(a), s = Math.sin(a);
    g.globalAlpha = b.s ? Math.min(1, b.life / 90) : 1;
    g.fillStyle = face < 0 ? dim(b.color) : b.color;
    g.beginPath();
    for (const [p, q] of [[-w, -h], [w, -h], [w, h], [-w, h]]) g.lineTo(b.x + p * c - q * s, b.y + p * s + q * c);
    g.fill();
    g.globalAlpha = 1;
  }

  /* ---------------- Ballons ----------------
     Libres, ils montent en se dandinant ; attachés, ils portent un cadeau. */
  const balloons = [], KNOT = 22;             // du centre au nœud
  function inflate(o) {                       // tie : le cadeau qu'il porte ; front : devant la page ; pump : on le gonfle
    const b = { balloon: true, vx: 0, vy: 0, size: rand(0.86, 1.08), full: 0, paint: Math.floor(rand(0, RUBBER.length)), tilt: 0, seed: rand(0, 99), front: false, tie: null, cord: 0, pump: false, busy: true, grip: 0, ...o };
    b.foot = b.y + KNOT * b.size * b.full;
    b.thread = Array.from({ length: 7 }, (_, i) => ({ u: b.x, v: b.foot + i * 3, pu: b.x, pv: b.foot + i * 3, give: i ? 1 : 0 }));
    balloons.push(b);
    return b;
  }
  const breath = (b) => pop(b.full);          // gonflé, de 0 à 1
  const knot = (b, r = KNOT * b.size * breath(b)) => [b.x - Math.sin(b.tilt) * r, b.y + Math.cos(b.tilt) * r];
  function burst(b) {
    balloons.splice(balloons.indexOf(b), 1);
    if (b === hand.held) letGo();
    for (let i = 0; i < 16; i++) toss(b.x + rand(-12, 12) * b.size, b.y + rand(-15, 15) * b.size, rand(-5, 5), rand(-6.5, 2));
    for (let i = 0; i < 5; i++) toss(b.x + rand(-8, 8), b.y + rand(-10, 10), rand(-7, 7), rand(-7, 3), RUBBER[b.paint][0], rand(3, 5));
    scare(b.x, b.y, 180);
  }
  function moveBalloons(dt) {
    for (const b of [...balloons]) {
      if (b.full < 1 || b.pump) {             // il se gonfle depuis son nœud
        if (b.pump) pumping(b, dt); else b.full = Math.min(1, b.full + dt / 24);
        b.y = b.foot - KNOT * b.size * breath(b);
        b.tilt = 0.05 * Math.sin(time * 0.02);
        continue;
      }
      if (b === hand.held) { b.vx = b.vy = 0; b.tilt += (clamp(hand.sweep.x * 0.03, -0.7, 0.7) - b.tilt) * ease(0.15, dt); continue; }
      const near = swept(b.x, b.y, 24 * b.size + 18), lift = b.tie ? 0.36 : 0.042, drag = Math.pow(b.tie ? 0.93 : 0.976, dt);
      b.vx = (b.vx + ((noise(time * 0.00035 + b.seed, b.y * 0.004) - 0.5) * (b.tie ? 0.12 : 0.05) + gust.x * 0.03 * near) * dt) * drag;
      b.vy = (b.vy + (gust.y * 0.03 * near - lift) * dt) * drag;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (!b.tie) {
        b.tilt += (clamp(b.vx * 0.16, -0.5, 0.5) + 0.05 * Math.sin(time * 0.0016 + b.seed) - b.tilt) * ease(0.08, dt);
        if (b.y < -90) balloons.splice(balloons.indexOf(b), 1);
      }
    }
    for (let i = 0; i < balloons.length; i++) for (let j = 0; j < i; j++) {        // ils se poussent
      const a = balloons[i], b = balloons[j], reach = 18 * (a.size * a.full + b.size * b.full), dx = b.x - a.x, dy = (b.y - a.y) * 0.86, d = Math.hypot(dx, dy) || 1;
      if (d > reach || a.front !== b.front || a.pump || b.pump) continue;
      const push = ((reach - d) / d) * 0.12 * dt;
      for (const [o, way] of [[a, -1], [b, 1]]) if (o !== hand.held) { o.x += dx * push * way * 0.5; o.y += dy * push * way * 0.5; o.vx += dx * push * way * 0.2; o.vy += dy * push * way * 0.2; }
    }
  }
  function trail(b) {                         // la ficelle, un pas de 1/60 s
    const { thread } = b;
    [thread[0].u, thread[0].v] = knot(b);
    for (const n of thread) {
      if (!n.give) continue;
      const du = (n.u - n.pu) * 0.95, dv = (n.v - n.pv) * 0.95;
      n.pu = n.u;
      n.pv = n.v;
      n.u += du + 0.02 * Math.sin(time * 0.002 + n.v * 0.05 + b.seed);
      n.v += dv + 0.12;
    }
    tighten(thread, 7 * b.size);
  }
  function drawBalloon(g, b) {
    const k = b.size * breath(b);
    if (k <= 0) return;
    g.strokeStyle = "rgba(235,232,245,0.7)";
    g.lineWidth = 0.9;
    g.lineCap = g.lineJoin = "round";
    if (b.tie) {
      const [x, y] = knot(b), [bx, by0] = bow(b.tie), slack = Math.max(0, b.cord - Math.hypot(bx - x, by0 - y));
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo((x + bx) / 2, (y + by0) / 2 + slack * 0.7, bx, by0);
      g.stroke();
    } else if (!b.pump) curve(g, b.thread.map((n) => [n.u, n.v]));
    g.save();
    g.translate(b.x, b.y);
    g.rotate(b.tilt);
    if (b.pump) g.scale(1 + 0.012 * Math.sin(time * 0.09) * b.size, 1);
    g.scale(k, k);
    stamp(g, balloonImage(b.paint));
    g.restore();
  }

  /* Un appui qui dure dans le vide : le ballon grossit… jusqu'à éclater. */
  function pumping(b, dt) {
    b.full = Math.min(1, b.full + dt / 14);
    b.size = Math.min(1.75, b.size + (0.021 - 0.006 * b.size) * dt);
    if (!hand.void || hand.void.far > 6) release(b);
    else if (b.size >= 1.75) burst(b);
  }
  function release(b) {
    Object.assign(b, { pump: false, full: 1 });
    for (const n of b.thread) Object.assign(n, { u: b.x, v: b.foot, pu: b.x, pv: b.foot });
  }

  const RUBBER = [["#ff7d95", "#ffb7c2"], ["#ffc94f", "#ffe9a8"], ["#52c4da", "#a9e9f3"], ["#a487ee", "#d2c2fb"], ["#6dcf9d", "#b9f0d2"], ["#ff9d68", "#ffd0b0"]];
  const balloonImage = (n) => image("ballon " + n, 44, 54, 22, 25, (g) => {
    const [base, light] = RUBBER[n], fill = g.createRadialGradient(-6, -9, 1, -2, -2, 25);
    for (const [at, color] of [[0, light], [0.55, base], [1, base]]) fill.addColorStop(at, color);
    g.fillStyle = base;
    softPath(g, [[-0.6, 18.4], [0.6, 18.4], [3.2, 23], [0, 22.2], [-3.2, 23]]);
    g.fill();
    g.fillStyle = fill;
    softPath(g, mirror([[4.6, -21.4], [13.6, -18], [18.4, -7.6], [15.8, 5.4], [8.2, 15], [2, 20.2]]));
    g.fill();
    shadeOn(g, CHALK.rubber, -18, -21, 36, 43);
    g.fillStyle = "rgba(255,255,255,0.55)";
    disc(g, -7.4, -11.6, 2.5, 5, 0.5);
    g.strokeStyle = "rgba(255,255,255,0.22)";
    g.lineWidth = 1.5;
    g.lineCap = "round";
    g.beginPath();
    g.ellipse(-0.4, -3.2, 13.8, 16.6, 0, 0.2, 1.15);
    g.stroke();
  }, 2);

  /* ---------------- Cadeaux ----------------
     Une vraie boîte : ses coins rebondissent, frottent et la font tourner. Sous des ballons,
     elle se balance ; chaque ballon crevé la fait tomber plus vite. */
  const gifts = [], BOX = 17;                 // demi-côté
  function pack(o) {
    const free = GIFTS.map((_, n) => n).filter((n) => gifts.every((q) => q.paint !== n)), paint = free.length ? pick(free) : Math.floor(rand(0, GIFTS.length));
    const gift = { gift: true, paint, s: null, u: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, size: 0, still: false, calm: 0,
      open: false, lift: 0, jig: 0, wait: rand(90, 200), sleep: rand(520, 820), left: 0, away: 0, flip: null, guest: null, gone: false, busy: true, grip: 0, ...o };
    gifts.push(gift);
    return gift;
  }
  const discard = (o) => { gifts.splice(gifts.indexOf(o), 1); for (const b of balloons) if (b.tie === o) untie(b); if (o.guest) { o.guest.inside = null; comeBack(o.guest); } };
  const bow = (o) => [o.x + Math.sin(o.rot) * 19 * o.size, o.y - Math.cos(o.rot) * 19 * o.size];
  function untie(b) {
    const [x, y] = knot(b), [bx, by0] = bow(b.tie);
    b.tie = null;
    b.vy = Math.min(b.vy, -1);
    b.thread.forEach((n, i) => { n.u = n.pu = mix(x, bx, i / 6); n.v = n.pv = mix(y, by0, i / 6); });
  }
  function deliver(x) {                       // un cadeau arrive sous ses ballons
    const o = pack({ x, y: -50, size: 1 });
    for (let i = 0; i < 3; i++) inflate({ x: x + (i - 1) * 24, y: -120 - (i % 2) * 16, vy: 1, size: 0.84, full: 1, paint: (o.paint + i * 2) % RUBBER.length, tie: o, cord: 48 + (i % 2) * 16, front: true });
  }

  function sail(o, dt) {                      // il descend, suspendu
    const y0 = o.y;
    o.vx *= Math.pow(0.985, dt);
    o.vy = (o.vy + 0.2 * dt) * Math.pow(0.985, dt);
    o.x = clamp(o.x + o.vx * dt, 20, W - 20);
    o.y += o.vy * dt;
    const s = o.vy > 0 && landing(o.x, y0 + BOX, o.y + BOX);
    if (s) settleOn(o, s, o.vy);
  }
  function tether(o, ties, dt) {              // les ficelles ne s'allongent pas
    let pull = 0;
    for (const b of ties) {
      const [x, y] = knot(b), [bx, by0] = bow(o), dx = x - bx, dy = y - by0, d = Math.hypot(dx, dy) || 1, over = Math.max(0, d - b.cord) / d, k = o === hand.held || o.still ? 0 : b === hand.held ? 1 : 0.12;       // la part du cadeau
      b.x -= dx * over * (1 - k);
      b.y -= dy * over * (1 - k);
      b.vx -= (dx * over * (1 - k)) / Math.max(dt, 0.4);
      b.vy -= (dy * over * (1 - k)) / Math.max(dt, 0.4);
      o.x += dx * over * k;
      o.y += dy * over * k;
      o.vx += (dx * over * k) / Math.max(dt, 0.4);
      o.vy += (dy * over * k) / Math.max(dt, 0.4);
      b.tilt += (clamp(Math.atan2(dx, -dy) * 0.8, -1.2, 1.2) - b.tilt) * ease(0.3, dt);
      pull += Math.atan2(dx, -dy) / ties.length;
    }
    if (o === hand.held || o.still) return;
    o.spin = (o.spin + (pull * 0.7 - o.rot) * 0.03 * dt) * Math.pow(0.94, dt);
    o.rot += o.spin * dt;
  }
  function tumble(o, dt) {                    // elle tombe, roule sur ses coins et s'arrête sur une face
    const corners = () => { const c = Math.cos(o.rot), s = Math.sin(o.rot); return [[-16, BOX], [16, BOX], [17.5, -BOX], [-17.5, -BOX]].map(([x, y]) => [x * c - y * s, x * s + y * c]); };
    const was = corners().map(([, y]) => o.y + y), mass = 190;
    o.vy += G * dt;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    o.rot += o.spin * dt;
    if (o.x < 18 || o.x > W - 18) { o.x = clamp(o.x, 18, W - 18); o.vx *= -0.5; }
    whiff(o.x, o.y, Math.hypot(o.vx, o.vy));
    let touch = 0, on = null;
    corners().forEach(([rx, ry], i) => {
      const s = landing(o.x + rx, was[i], o.y + ry);
      if (!s) return;
      const fall = o.vy + o.spin * rx;
      o.y -= (o.y + ry - floorY(s, o.x + rx)) * 0.6;
      touch++;
      on = s;
      if (fall <= 0) return;
      const hit = ((fall > 1.8 ? 1.32 : 1) * fall) / (1 + (rx * rx) / mass), slip = o.vx - o.spin * ry;
      o.vy -= hit;
      o.spin -= (hit * rx) / mass;
      const rub = clamp(slip / (1 + (ry * ry) / mass), -0.5 * hit, 0.5 * hit);
      o.vx -= rub;
      o.spin += (rub * ry) / mass;
      if (fall > 2.5) thump(s, o.x + rx - s.edgeL, fall);
    });
    if (touch) { o.vx *= Math.pow(0.95, dt); o.spin *= Math.pow(0.965, dt); }
    o.calm = touch && Math.hypot(o.vx, o.vy) < 0.9 && Math.abs(o.spin) < 0.03 && Math.abs(Math.sin(2 * o.rot)) < 0.2 ? o.calm + dt : 0;
    if (o.calm > 6) settleOn(o, on, 0);
  }
  function settleOn(o, s, force) {
    Object.assign(o, { still: true, s, u: o.x - s.edgeL, vx: 0, vy: 0, spin: 0, calm: 0 });
    if (force) thump(s, o.u, force + 2);
    for (const b of balloons) if (b.tie === o) soon(rand(24, 60), () => { if (b.tie === o) untie(b); });
  }
  function rest(o, dt) {
    if ((o.wait -= dt) <= 0 && !o.open) { o.jig = 30; o.wait = rand(130, 330); }      // il y a quelqu'un dedans…
    o.jig = Math.max(0, o.jig - dt);
    const hopping = Math.abs(Math.sin(o.jig * 0.42)) * 3.4 * (o.jig > 0 ? 1 : 0), quarter = Math.round(o.rot / (TAU / 4)) * (TAU / 4);
    if (!o.shoved) o.u = within(o);
    if (o.jig > 0 && o.s === ground && o.u > corner() - 24) o.u -= 0.9 * dt;           // caché derrière le bouton : il en sort par petits bonds
    o.x = o.s.edgeL + o.u;
    if (o.flip) {                             // il se remet à l'endroit d'un bond
      const k = Math.min(1, (o.flip.t += dt / 24));
      o.rot = mix(o.flip.from, o.flip.to, smooth(k));
      o.y = floorY(o.s, o.x) - BOX - Math.sin(Math.PI * k) * 30;
      if (k === 1) { o.flip = null; reveal(o); }
      return;
    }
    o.rot += (quarter + o.s.slope + Math.sin(o.jig * 0.84) * 0.07 * (o.jig > 0 ? 1 : 0) - o.rot) * ease(0.35, dt);
    o.y = floorY(o.s, o.x) - swell(o.s, o.u) - BOX * o.size - hopping;
    if (!o.open && cats.length < litter() && (o.sleep -= dt) <= 0) unwrap(o);           // personne ne l'ouvre : le chaton s'en charge
  }
  function moveGifts(dt) {
    for (const o of [...gifts]) {
      const ties = balloons.filter((b) => b.tie === o);
      o.away = o.s && !o.s.live ? o.away + dt : 0;
      if ((o.s && !surfaces.includes(o.s)) || o.away > 300) { discard(o); continue; }        // resté sur une carte qui n'est plus à l'écran
      o.size += ((o.gone ? 0 : 1) - o.size) * ease(0.15, dt);
      if (o.gone && o.size < 0.03) { discard(o); continue; }
      o.lift += ((o.jig > 0 ? 3.2 : 0) - o.lift) * ease(0.3, dt);
      if (o === hand.held) o.still = false;
      else if (o.still) rest(o, dt);
      else if (ties.length) sail(o, dt);
      else tumble(o, dt);
      if (ties.length) tether(o, ties, dt);
      if (o.open && !o.guest && o !== hand.held && (o.left -= dt) <= 0) o.gone = true;       // la boîte vide disparaît au bout d'un moment
      o.busy = !o.still || o.jig > 0 || o.lift > 0.05 || !!o.flip || !!o.guest || Math.abs(o.size - 1) > 0.01;
    }
  }
  function unwrap(o) {
    if (o.open || o.flip || o.gone) return;
    if (o.still && Math.cos(o.rot) < 0.9) o.flip = { from: o.rot, to: Math.round(o.rot / TAU) * TAU, t: 0 };
    else reveal(o);
  }
  function reveal(o) {                        // le couvercle saute
    const at = (x, y) => [o.x + x * Math.cos(o.rot) - y * Math.sin(o.rot), o.y + x * Math.sin(o.rot) + y * Math.cos(o.rot)], [x, y] = at(0, -12);
    Object.assign(o, { open: true, left: 1500, jig: 0, lift: 0 });
    lids.push({ x, y, vx: rand(1.4, 3) * pick([-1, 1]), vy: -7.5, rot: o.rot, spin: rand(-0.16, 0.16), paint: o.paint });
    for (let i = 0; i < 30; i++) toss(x + rand(-10, 10), y, rand(-3.6, 3.6) + Math.sin(o.rot) * 5, rand(-9, -3) * Math.max(0.3, Math.cos(o.rot)));
    for (const b of balloons) if (b.tie === o) untie(b);
    if (o.s) thump(o.s, o.u, 4);
    if (cats.length < litter()) {
      o.guest = kitten({ hat: o.paint, inside: o, wait: rand(70, 110), x: o.x, y: o.y });
      if (!o.still) hopOut(o.guest);
    } else for (let i = 0; i < 3; i++) soon(i * 7, () => inflate({ x: o.x + (i - 1) * 9, y: o.y - 10, vx: (i - 1) * 0.8, size: 0.8 + i * 0.08, paint: (o.paint + i * 2) % RUBBER.length, front: true }));
  }

  const GIFTS = [                             // papier, motif, ruban
    ["#f2708f", "#fff3e2", "#ffd166"],
    ["#4fc3d9", "#e8fbff", "#f2708f"],
    ["#fff3e2", "#f2708f", "#6fcf9f"],
    ["#a78bea", "#e9e0ff", "#ffd166"],
    ["#6fcf9f", "#e6fff2", "#ff8f6b"],
  ];
  function slab(g, x, y, w, h, r) {           // un rectangle aux coins arrondis
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.fill();
  }
  function wrap(g, n, y, h) {                 // le motif du papier, sur ce qui est déjà peint
    g.save();
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = GIFTS[n][1];
    g.globalAlpha = 0.85;
    if (n % 2 === 0) { for (let i = 0; i < 7; i++) for (let j = 0; j * 5.4 < h; j++) disc(g, i * 6.2 + (j % 2) * 3.1 - 18, y + 2 + j * 5.4, 1.15); }
    else for (let i = -6; i < 8; i++) { g.beginPath(); g.moveTo(i * 7 - 18, y + h); g.lineTo(i * 7 - 18 + h, y); g.lineTo(i * 7 - 15.6 + h, y); g.lineTo(i * 7 - 15.6, y + h); g.fill(); }
    g.restore();
  }
  const boxImage = (n) => image("cadeau " + n, 40, 32, 20, 12, (g) => {        // l'origine est le centre du cadeau fermé
    const [paper, , ribbon] = GIFTS[n];
    g.fillStyle = paper;
    slab(g, -16, -9, 32, 26, 1.4);
    wrap(g, n, -9, 26);
    for (const [color, x, w, h] of [["rgba(50,14,50,0.2)", -16, 32, 2.6], [ribbon, -3.4, 6.8, 26], ["rgba(255,255,255,0.28)", -2.4, 1.3, 26]]) { g.fillStyle = color; g.fillRect(x, -9, w, h); }
    shadeOn(g, CHALK.paper, -17, -12, 34, 30);
  }, 2);
  const ribbonImage = (n) => image("ruban " + n, 30, 22, 15, 20, (g) => {
    g.fillStyle = GIFTS[n][2];
    for (const side of [-1, 1]) {
      softPath(g, [[side * 1.5, -7.4], [side * 6, -8.6], [side * 9.4, -5.6], [side * 7.4, -4.6], [side * 2.6, -5.6]]);
      g.fill();
      softPath(g, [[side * 0.4, -8.2], [side * 3, -14.6], [side * 9.4, -19], [side * 13, -15.4], [side * 10.6, -10], [side * 4, -7.6]]);
      g.fill();
    }
    shadeOn(g, CHALK.ribbon, -13, -20, 26, 16);
    g.fillStyle = "rgba(70,20,40,0.28)";
    for (const side of [-1, 1]) { softPath(g, [[side * 3.4, -10.4], [side * 8.6, -15.4], [side * 10.4, -13.8], [side * 8, -10.8]]); g.fill(); }
    g.fillStyle = GIFTS[n][2];
    disc(g, 0, -9.4, 3.2, 2.9);
    g.fillStyle = "rgba(255,255,255,0.4)";
    disc(g, -0.9, -10.4, 1.2, 0.9);
  }, 2);
  const lidImage = (n) => image("couvercle " + n, 44, 30, 22, 27, (g) => {      // l'origine est le milieu de son bord du bas
    const [paper, , ribbon] = GIFTS[n];
    g.fillStyle = paper;
    slab(g, -18, -8, 36, 8.4, 1.6);
    wrap(g, n, -8, 8.4);
    g.fillStyle = ribbon;
    g.fillRect(-3.4, -8, 6.8, 8.4);
    shadeOn(g, CHALK.paper, -19, -10, 38, 12);
    stamp(g, ribbonImage(n));
  }, 2);

  /* ---------------- Pelote ----------------
     Elle roule, rebondit, et traîne son fil derrière elle. */
  const yarn = { yarn: true, on: false, s: null, u: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, busy: true, grip: 0, away: 0, thread: [] };
  function unroll(x, y) {
    Object.assign(yarn, { on: true, s: null, x, y, vx: 0, vy: 0, rot: 0, thread: Array.from({ length: 15 }, (_, i) => ({ u: x - i * 5, v: y, pu: x - i * 5, pv: y, give: i ? 1 : 0 })) });
  }
  function moveYarn(dt) {
    const o = yarn;
    if (!o.on) return;
    if (o.s && !surfaces.includes(o.s)) o.s = null;
    o.away = o.s && !o.s.live ? o.away + dt : 0;
    if (o.away > 300 || o.y > H + 80) { unroll(-10, H - 40); o.vx = rand(4, 8); }          // perdue de vue : elle revient en roulant
    if (o === hand.held) o.rot += hand.sweep.x * 0.01 * dt;
    else if (o.s) {
      const wide = o.s.edgeR - o.s.edgeL, near = swept(o.x, o.y, 16);
      o.vx = (o.vx + (o.s.slope * 0.3 + gust.x * 0.012 * near) * dt) * Math.pow(o.s.el ? 0.965 : 0.982, dt);
      if (Math.abs(o.vx) < 0.04) o.vx = 0;
      o.u += o.vx * dt;
      if (o.s === ground) for (const [way, over] of [[1, 10 - o.u], [-1, o.u - corner() + 10]]) if (over > 0) o.vx = way * Math.max(way * o.vx, -way * o.vx * 0.6, 0.7);       // elle rebondit au bord de l'écran et sur le bouton
      o.rot += (o.vx / YARN) * dt;
      o.x = o.s.edgeL + o.u;
      o.y = floorY(o.s, clamp(o.x, o.s.edgeL + 1, o.s.edgeR - 1)) - swell(o.s, o.u) - YARN;
      if (o.s.el && (o.u < 2 || o.u > wide - 2)) Object.assign(o, { s: null, vy: 0.4 });     // elle tombe de la carte
      if (o.s === null && Math.abs(o.vx) < 0.5) o.vx = o.u < 9 ? -0.6 : 0.6;
    } else {
      const y0 = o.y;
      o.vy += G * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.rot += (o.vx / YARN) * dt;
      if ((o.x < 10 && o.vx < 0) || (o.x > W - 10 && o.vx > 0)) { o.x = clamp(o.x, 10, W - 10); o.vx *= -0.6; }
      whiff(o.x, o.y, Math.hypot(o.vx, o.vy));
      const s = o.vy > 0 && landing(o.x, y0 + YARN, o.y + YARN);
      if (s) {
        thump(s, o.x - s.edgeL, o.vy * 0.7);
        o.y = floorY(s, o.x) - YARN;
        if (o.vy > 1.8) o.vy *= -0.46; else Object.assign(o, { s, u: o.x - s.edgeL, vy: 0 });
      }
    }
    o.busy = !o.s || Math.abs(o.vx) > 0.03;
  }
  function pullThread() {                     // le fil, un pas de 1/60 s
    const { thread, s } = yarn;
    if (!yarn.on || !yarn.busy) return;
    Object.assign(thread[0], { u: yarn.x - Math.sin(yarn.rot) * YARN * 0.5, v: yarn.y + YARN * 0.8 });
    for (const n of thread) {
      if (!n.give) continue;
      const floor = s && (!s.el || (n.u > s.edgeL && n.u < s.edgeR)) ? floorY(s, n.u) : s ? 1e9 : floorY(ground, n.u), down = n.v >= floor - 1.2;
      const du = (n.u - n.pu) * (down ? 0.35 : 0.97), dv = (n.v - n.pv) * 0.97;
      n.pu = n.u;
      n.pv = n.v;
      n.u += du;
      n.v = Math.min(floor - 0.8, n.v + dv + 0.2);
    }
    tighten(thread, 6);
  }
  function drawYarn(g) {
    g.strokeStyle = "#e85f86";
    g.lineWidth = 1.15;
    g.lineCap = g.lineJoin = "round";
    curve(g, yarn.thread.map((n) => [n.u, n.v]));
    g.save();
    g.translate(yarn.x, yarn.y);
    g.rotate(yarn.rot);
    stamp(g, yarnImage());
    g.restore();
  }

  const YARN = 8.4;                           // son rayon
  const yarnImage = () => image("pelote", 20, 20, 10, 10, (g) => {
    const skein = (a, from, to, bend) => {    // un écheveau : des fils côte à côte, bombés
      g.save();
      g.rotate(a);
      for (let y = from; y <= to; y += 1.7) for (const [color, shift, w] of [["#b93a62", 0.75, 1], ["#ee6f94", 0, 1.35], ["#ffa3ba", -0.35, 0.45]]) {
        g.strokeStyle = color;
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(-9, y + shift);
        g.quadraticCurveTo(0, y + shift + bend, 9, y + shift);
        g.stroke();
      }
      g.restore();
    };
    g.beginPath();
    g.arc(0, 0, YARN, 0, TAU);
    g.clip();
    skein(-0.5, -10, 10, 3);
    skein(0.95, -4.4, 3.4, -4);
    skein(-1.5, 2.6, 9, 3.4);
    shadeOn(g, CHALK.paper, -YARN, -YARN, 2 * YARN, 2 * YARN);
  }, 2);

  /* ---------------- Chatons : dessin ---------------- */
  const R = 10.5;                             // rayon de la tête
  const COATS = [                             // roux, gris, noir et blanc, siamois, tricolore
    { fur: "#eaa765", pale: "#fdeed8", mark: "#c9763d", eye: "#a5cc70", tabby: true },
    { fur: "#99a1b0", pale: "#eff1f5", mark: "#626a7c", eye: "#efbd52", tabby: true },
    { fur: "#4a5062", pale: "#f8f3eb", mark: "#3a3f4f", eye: "#b1d873", tuxedo: true },
    { fur: "#f2e4ce", pale: "#fcf6ec", mark: "#86665a", eye: "#79bdf0", points: true },
    { fur: "#f8f1e6", pale: "#ffffff", mark: "#e6a05c", eye: "#c9cf74", patch: "#57505e" },
  ];
  const HATS = [                              // couleur, motif, pompon : chapeaux, nœuds et bougies
    ["#f2708f", "#fff3e2", "#ffd166"],
    ["#4fc3d9", "#fff3e2", "#f2708f"],
    ["#ffcb57", "#e9617f", "#7fd0c0"],
    ["#a78bea", "#fff3e2", "#ffd166"],
    ["#6fcf9f", "#fff3e2", "#f2708f"],
  ];
  const by = (k, ...p) => p.map(([x, y]) => [x * k, y * k]);
  const SKULL = mirror(by(R, [0.24, -0.86], [0.7, -0.76], [1, -0.26], [1.13, 0.26], [0.95, 0.68], [0.45, 0.9], [0.14, 0.92]));

  const earImage = (c, side) => image(`oreille ${c} ${side}`, R * 1.5, R * 1.5, R * 0.75, R * 1.2, (g) => {
    const { fur, mark, points, patch } = COATS[c];
    g.scale(side, 1);
    g.fillStyle = points || (patch && side > 0) ? mark : patch || fur;
    furry(g, by(R, [-0.46, 0.22], [-0.44, -0.3], [-0.02, -1.02], [0.12, -1.0], [0.44, -0.36], [0.52, 0.22]), 0.35, 0.5);
    g.fillStyle = "#eda3a3";
    softPath(g, by(R, [-0.22, 0.16], [-0.24, -0.24], [0.03, -0.74], [0.12, -0.72], [0.27, -0.26], [0.3, 0.16]));
    g.fill();
    g.scale(side, 1);
    shadeOn(g, CHALK.fur, -R * 0.6, -R * 1.05, R * 1.2, R * 1.3);
  }, 2);
  const headImage = (c) => image("tête " + c, R * 2.8, R * 2.4, R * 1.4, R * 1.2, (g) => {
    g.fillStyle = COATS[c].fur;
    furry(g, SKULL, 0.45, 0.5);
    shadeOn(g, CHALK.fur, -R * 1.15, -R * 0.95, R * 2.3, R * 1.95);
  }, 2);
  const hatImage = (n) => image("chapeau " + n, 16, 24, 8, 20, (g) => {
    const [base, mark, ball] = HATS[n];
    g.save();
    g.beginPath();
    g.moveTo(-5.4, 0);
    g.quadraticCurveTo(0, 2.4, 5.4, 0);
    g.lineTo(0.5, -14.4);
    g.quadraticCurveTo(0, -15.2, -0.5, -14.4);
    g.closePath();
    g.fillStyle = base;
    g.fill();
    g.clip();
    g.fillStyle = mark;
    if (n % 2) for (const [x, y] of [[-2.6, -2.2], [2, -3.6], [-0.9, -7], [1.1, -10.4]]) disc(g, x, y, 1.15);
    else for (let i = 0; i < 4; i++) band(g, 6, 0.6 - i * 4.6, 3, 2);
    g.restore();
    shadeOn(g, CHALK.paper, -6, -16, 12, 18);
    g.fillStyle = ball;
    furry(g, Array.from({ length: 8 }, (_, i) => [Math.cos(i / 8 * TAU) * 2.3, -15.4 + Math.sin(i / 8 * TAU) * 2.3]), 0.5, 0.45);
  }, 2);
  const bowtieImage = (n) => image("nœud " + n, 14, 11, 7, 4.5, (g) => {
    g.fillStyle = HATS[n][0];
    for (const side of [-1, 1]) {
      softPath(g, [[side * 0.4, -0.6], [side * 3, -3.4], [side * 6.2, -3], [side * 6, 1.4], [side * 3, 2]]);
      g.fill();
      softPath(g, [[side * 0.2, 0.4], [side * 2, 1], [side * 3.4, 5], [side * 1, 4.4]]);
      g.fill();
    }
    shadeOn(g, CHALK.paper, -6.5, -4, 13, 9);
    disc(g, 0, 0, 1.7, 1.6);
    g.fillStyle = "rgba(255,255,255,0.35)";
    disc(g, -0.4, -0.5, 0.7, 0.6);
  }, 2);

  /* Tête : une boule où tout glisse quand elle se tourne (yaw) ou se lève (pitch). */
  function drawHead(g, c) {
    const coat = COATS[c.coat], { yaw, pitch } = c, s = Math.sin(yaw);
    const on = (lon, lat) => [Math.sin(lon + yaw) * Math.cos(lat * 0.75) * R * 1.05, Math.sin(lat + pitch) * R * 0.92, Math.cos(lon + yaw)];
    const rim = (lon, lat) => on(clamp(lon + yaw, -1.56, 1.56) - yaw, Math.max(lat + pitch, -1.5) - pitch);       // sans passer derrière
    const hat = () => {
      g.save();
      g.translate(Math.sin(yaw * 0.8) * R * 0.42 - s * R * 0.25, -R * 0.74 + pitch * R * 0.42);
      g.rotate(-0.13 + s * 0.12);
      g.scale(1, 1 - clamp(-pitch, 0, 1) * 0.25);
      stamp(g, hatImage(c.hat));
      g.restore();
    };
    if (pitch < -0.42) hat();
    for (const side of [-1, 1]) {
      const lon = side * 0.68 + yaw * 0.9;
      g.save();
      g.translate(Math.sin(lon) * R * 0.98, -R * (0.56 - 0.1 * Math.abs(s)) + pitch * R * 0.3);
      g.rotate(side * (0.24 + c.flat * 0.85 + c.ears) + s * 0.12);
      g.scale(mix(0.72, 1, Math.max(0, Math.cos(lon))), 1 - 0.3 * c.flat);
      stamp(g, earImage(c.coat, side));
      g.restore();
    }
    stamp(g, headImage(c.coat));

    g.save();
    softPath(g, SKULL);
    g.clip();
    g.lineCap = "round";
    if (coat.tabby) {
      g.strokeStyle = coat.mark;
      g.globalAlpha = 0.8;
      for (const [lon, top, low, w] of [[0, -1.25, -0.62, 0.15], [-0.27, -1.1, -0.56, 0.12], [0.27, -1.1, -0.56, 0.12]]) {
        g.lineWidth = R * w;
        curve(g, [rim(lon, top), rim(lon * 0.9, (top + low) / 2), rim(lon * 0.75, low)]);
      }
      for (const side of [-1, 1]) for (const [a, b] of [[0.02, 0.12], [0.34, 0.36]]) {
        if (Math.cos(side * 0.92 + yaw) < 0.05) continue;
        g.lineWidth = R * 0.11;
        curve(g, [rim(side * 1.45, a), rim(side * 1.15, (a + b) / 2), rim(side * 0.92, b)]);
      }
      g.globalAlpha = 1;
    }
    const blob = (lon, lat, rx, ry, color) => {
      const [x, y, z] = on(lon, lat);
      if (z < 0.02) return;
      g.globalAlpha = 0.95;
      g.fillStyle = color;
      disc(g, x, y, R * rx * Math.min(1, z + 0.2), R * ry);
      g.globalAlpha = 1;
    };
    if (coat.points) {                        // le masque du siamois
      const [x, y, z] = on(0, 0.24), fill = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.86);
      for (const [q, a] of [[0, 0.85], [0.45, 0.68], [0.75, 0.24], [1, 0]]) fill.addColorStop(q, `rgba(134,102,90,${a})`);
      g.save();
      g.translate(x, y);
      g.scale(0.55 + 0.45 * z, 1);
      g.fillStyle = fill;
      disc(g, 0, 0, R * 0.86);
      g.restore();
    }
    if (coat.patch) { blob(-0.62, -0.5, 0.5, 0.52, coat.patch); blob(0.72, -0.42, 0.46, 0.6, coat.mark); }
    g.fillStyle = coat.pale;                  // le museau clair, et une flamme sur le front
    if (coat.tuxedo) { softPath(g, [[-0.05, -0.95], [0.05, -0.95], [0.11, -0.1], [0.3, 0.3], [-0.3, 0.3], [-0.11, -0.1]].map(([a, b]) => on(a, b))); g.fill(); }
    if (!coat.points) {
      const [x, y] = on(0, 0.5);
      disc(g, x + s * R * 0.1, y + R * 0.02, R * (0.5 - 0.1 * Math.abs(s)), R * 0.36);
    }
    g.restore();

    /* yeux */
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.47, -0.03), w = R * 0.215 * Math.min(1, z + 0.14), h = R * 0.25;
      if (z < 0.12) continue;
      if (c.blink < 0 || c.joy > 0.5) {
        g.strokeStyle = "#2b2733";
        g.lineWidth = R * 0.1;
        g.lineCap = "round";
        g.beginPath();
        if (c.joy > 0.5) g.arc(x, y + R * 0.12, w * 0.95, Math.PI + 0.35, -0.35); else g.arc(x, y - R * 0.06, w * 0.95, 0.35, Math.PI - 0.35);
        g.stroke();
        continue;
      }
      g.fillStyle = "#29252f";
      disc(g, x, y, w * 1.17, h * 1.13);
      g.fillStyle = coat.eye;
      disc(g, x, y + h * 0.04, w * 0.98, h * 0.96);
      g.fillStyle = "#1c1a24";
      disc(g, x + s * w * 0.2, y + h * 0.02 + pitch * h * 0.25, w * mix(0.34, 0.8, c.wide), h * mix(0.8, 0.84, c.wide));
      g.fillStyle = "rgba(255,255,255,0.95)";
      disc(g, x - w * 0.3, y - h * 0.36, R * 0.068);
      g.fillStyle = "rgba(255,255,255,0.5)";
      disc(g, x + w * 0.34, y + h * 0.4, R * 0.036);
    }

    /* nez, bouche, moustaches */
    const [nx, ny] = on(0, 0.25), fx = nx + s * R * 0.12, [mx, my] = on(0, 0.43), gx = mx + s * R * 0.12;
    if (c.mew > 0.1) {
      g.fillStyle = "#8a3444";
      disc(g, gx, my + R * 0.13, R * 0.13, R * (0.05 + 0.15 * c.mew));
      g.fillStyle = "#f09aa4";
      disc(g, gx, my + R * (0.15 + 0.1 * c.mew), R * 0.09, R * 0.06 * c.mew);
    }
    g.strokeStyle = coat.points ? "rgba(50,30,30,0.7)" : "rgba(96,56,56,0.75)";
    g.lineWidth = R * 0.065;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(fx, ny + R * 0.06);
    g.lineTo(gx, my);
    g.moveTo(gx - R * 0.2 * (1 - 0.3 * s), my + R * 0.03);
    g.quadraticCurveTo(gx - R * 0.09, my + R * 0.15, gx, my);
    g.quadraticCurveTo(gx + R * 0.09, my + R * 0.15, gx + R * 0.2 * (1 + 0.3 * s), my + R * 0.03);
    g.stroke();
    g.fillStyle = "#ee8f98";
    softPath(g, [[fx - R * 0.13, ny - R * 0.07], [fx + R * 0.13, ny - R * 0.07], [fx + R * 0.05, ny + R * 0.09], [fx - R * 0.05, ny + R * 0.09]]);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.62)";
    g.lineWidth = 0.42;
    g.beginPath();
    for (const side of [-1, 1]) for (const k of [-1, 0, 1]) {
      const [x, y, z] = on(side * 0.42, 0.42 + k * 0.09);
      if (z < 0.1) continue;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + side * R * 0.5, y + k * R * 0.06 - R * 0.06, x + side * R * 0.92 * (0.4 + 0.6 * z), y + k * R * 0.2 + R * 0.02);
    }
    g.stroke();
    if (pitch >= -0.42) hat();
  }

  /* Corps de face. kind : 0 à 3, assis (1 : patte gauche posée, 2 : la droite) ; "couché" ; "tenu". */
  const frontImage = (c, kind) => image(`corps ${c} ${kind}`, 32, 30, 16, 27, (g) => {
    const coat = COATS[c], { fur, pale, mark, tabby, patch, points } = coat, flat = kind === "couché", limbs = points ? mark : fur;
    const seam = (x, y0, y1) => { g.strokeStyle = "rgba(60,30,50,0.2)"; g.lineWidth = 0.5; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); };
    g.fillStyle = fur;
    furry(g, mirror(flat ? [[3, -13.5], [8, -12], [11.6, -7.6], [12.4, -2.6], [9.6, 0.2], [3, 0.6]] : [[2.4, -23], [6, -19.6], [7.6, -12], [10.4, -5.6], [9.4, -0.6], [3, 0]]), 0.6, 0.55);
    g.save();
    g.globalCompositeOperation = "source-atop";
    if (tabby) {
      g.strokeStyle = mark;
      g.lineCap = "round";
      g.globalAlpha = 0.75;
      g.lineWidth = 1.6;
      g.beginPath();
      for (const side of [-1, 1]) for (const [x, y, l] of flat ? [[11.6, -9.6, 4], [13, -6.2, 4.4], [13, -2.9, 4]] : [[9, -14.6, 3.6], [9.6, -11, 3.9], [11, -7.2, 4.4]]) {
        g.moveTo(side * x, y);
        g.quadraticCurveTo(side * (x - l * 0.6), y + 0.2, side * (x - l), y + 1.5);
      }
      g.stroke();
    }
    if (patch) { g.fillStyle = mark; disc(g, 8, flat ? -6 : -8, 5, 6.4, 0.4); g.fillStyle = patch; disc(g, -8.6, flat ? -8 : -14, 4.6, 5.4); }
    g.restore();
    if (flat) for (const side of [-1, 1]) paw(g, coat, side * 3.7, -1.6, side * 0.1);
    else if (kind !== "tenu") {
      for (const side of [-1, 1]) paw(g, coat, side * 7.9, -1.7, side * 0.12);
      [-1, 1].forEach((side, i) => {
        if (!(kind & (i + 1))) return;
        limb(g, [[side * 3.2, -14], [side * 3, -8], [side * 2.9, -2]], 4.9, limbs);
        seam(side * 5.5, -11, -3.4);
        paw(g, coat, side * 3, -1.55);
      });
      if (kind === 3) seam(0, -9, -3.2);
    }
    g.fillStyle = points ? "#fbf3e6" : pale;  // le poitrail
    furry(g, mirror(flat ? [[1.4, -13], [4.2, -11], [3.4, -7], [1.2, -4.6]] : [[1.6, -21], [4.8, -18], [4.6, -13.4], [1.6, -9.4]]), 0.9, 0.6);
    shadeOn(g, CHALK.fur, flat ? -13 : -11, flat ? -14 : -23, flat ? 26 : 22, flat ? 15 : 24);
  }, 2);
  const flankImage = (c, way) => image(`flanc ${c} ${way}`, 36, 24, 18, 12, (g) => {        // de profil, tourné vers la droite
    const { fur, pale, mark, tabby, patch, points } = COATS[c];
    g.fillStyle = fur;
    furry(g, [[-14.4, -0.6], [-12, -6.4], [-4, -7.6], [4, -6.8], [11.6, -6.6], [14.4, -0.8], [11.4, 5.8], [3, 6.2], [-5, 6.6], [-12, 5.8]], 0.55, 0.55);
    g.save();
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = pale;
    g.globalAlpha = points ? 0 : 0.85;
    disc(g, 3, 8, 11, 3.8);
    disc(g, 13, 3, 5, 6);
    g.globalAlpha = 0.75;
    g.strokeStyle = mark;
    g.lineCap = "round";
    if (tabby) for (const [x, l, w] of [[-10.5, 7, 1.8], [-6.4, 8.4, 2], [-2.2, 8.6, 2], [2, 8, 1.9], [6, 6.6, 1.7]]) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, -8.4);
      g.quadraticCurveTo(x + 1.6, -5, x + 0.4, -8.4 + l);
      g.stroke();
    }
    g.globalAlpha = 1;
    if (patch) { g.fillStyle = mark; disc(g, -8, -3.6, 5.6, 5, 0.3); g.fillStyle = patch; disc(g, 3.4, -5, 4.8, 3.8, -0.2); }
    g.restore();
    g.scale(way, 1);                          // la lumière vient toujours de la gauche
    shadeOn(g, CHALK.fur, -15, -8.4, 30, 17);
  }, 2);

  function paw(g, coat, x, y, a = 0) {
    const c = Math.cos(a), s = Math.sin(a);
    g.fillStyle = coat.points ? coat.mark : coat.pale;
    disc(g, x, y, 2.9, 2.15, a);
    g.strokeStyle = coat.points ? "rgba(30,16,16,0.4)" : "rgba(110,70,70,0.42)";
    g.lineWidth = 0.42;
    g.beginPath();
    for (const q of [-0.8, 0.8]) { g.moveTo(x + q * c - 0.2 * s, y + q * s + 0.3 * c); g.lineTo(x + q * c - 1.7 * s, y + q * s + 1.7 * c); }
    g.stroke();
  }
  function limb(g, pts, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineCap = g.lineJoin = "round";
    curve(g, pts);
  }
  function drawTail(g, c, x, y, a, curl, long) {
    const coat = COATS[c.coat], pts = [[x, y]];
    for (let i = 0; i < long; i++) {
      a += curl / long + Math.sin(time * 0.004 + c.seed * 9 - i * 0.55) * 0.05 * (i / long);
      x += Math.sin(a) * 2.8;
      y -= Math.cos(a) * 2.8;
      pts.push([x, y]);
    }
    limb(g, pts, 4.5, coat.patch || coat.points ? coat.mark : coat.fur);
    if (coat.tabby) {
      g.strokeStyle = coat.mark;
      g.lineCap = "butt";
      g.globalAlpha = 0.75;
      g.beginPath();
      for (let i = 1; i < long - 2; i += 2) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; g.moveTo(x0, y0); g.lineTo(mix(x0, x1, 0.62), mix(y0, y1, 0.62)); }
      g.stroke();
      g.globalAlpha = 1;
    }
    if (coat.tabby || coat.tuxedo) limb(g, pts.slice(-3), 4.5, coat.tuxedo ? coat.pale : coat.mark);        // le bout
  }

  /* De face : assis, couché en rond (loaf), tenu par la peau du cou (hang). */
  function drawFront(g, c) {
    const coat = COATS[c.coat], { loaf, hang } = c, breath = 1 + 0.012 * Math.sin(time * 0.003 + c.seed * 9), leg = coat.points ? coat.mark : coat.fur;
    const swing = Math.sin(time * 0.006 + c.seed * 7) * hang, up = c.reach || [], flat = loaf > 0.5;
    if (c.inside) { /* sa queue reste dans la boîte */ }
    else if (hang < 0.5) drawTail(g, c, 7.5 + loaf * 3, -3.4 + loaf * 0.8, mix(1.5, 1.58, loaf), mix(-2.1, -0.7, loaf), 9);
    else drawTail(g, c, 0, 0, Math.PI - 0.5 + swing * 0.2, 2.6, 8);
    if (hang > 0.02) for (const side of [-1, 1]) {        // les pattes arrière pendent
      limb(g, [[side * 5, -5], [side * 6 + swing, 1], [side * 5.6 + swing * 2, 6 * hang]], 5.2, coat.fur);
      paw(g, coat, side * 5.8 + swing * 2.2, 7.4 * hang, side * 0.2);
    }
    g.save();
    if (flat) g.scale(mix(0.9, 1, loaf * 2 - 1) * breath, mix(1.32, 1, loaf * 2 - 1) / breath);
    else g.scale((1 + 0.16 * loaf - 0.06 * hang) * breath, (1 - 0.36 * loaf + 0.12 * hang) / breath);
    stamp(g, frontImage(c.coat, flat ? "couché" : hang > 0.3 ? "tenu" : (up[0] ? 0 : 1) + (up[1] ? 0 : 2)));
    g.restore();
    if (hang > 0.3 && !c.reach) for (const side of [-1, 1]) {        // et celles de devant se replient
      limb(g, [[side * 3.4, -15.5], [side * 5.4, -11], [side * 4.2, -10.4]], 4.7, leg);
      paw(g, coat, side * 4.2, -9.8, side * 0.5);
    }
  }
  function drawReach(g, c, low) {             // une patte levée passe derrière la tête ; plus bas, devant
    const coat = COATS[c.coat], leg = coat.points ? coat.mark : coat.fur;
    [-1, 1].forEach((side, i) => {
      const p = c.reach && c.reach[i];
      if (!p || p[1] > -23 !== low) return;
      const a = Math.atan2(p[1] + 14, p[0] - side * 3);
      limb(g, [[side * 3.6, -14], [side * 6 + p[0] * 0.35, -14 + (p[1] + 14) * 0.45], p], 4.7, leg);
      paw(g, coat, p[0] + Math.cos(a) * 1.2, p[1] + Math.sin(a) * 1.2, a - Math.PI / 2);
    });
  }
  function drawSide(g, c, way) {              // de profil, tourné vers la droite
    const coat = COATS[c.coat], p = c.pose, [hx, hy, sx, sy] = p, leg = coat.points ? coat.mark : coat.fur;
    const hind = (n, far) => {                // patte arrière, le jarret vers l'arrière ; far : celle du fond, dans l'ombre
      const px = p[n], py = p[n + 1], x = hx - 0.6 + far, y = hy + 1.5, bend = Math.min(5, 13 - Math.hypot(px - x, py - y));
      limb(g, [[x, y], [x + (px - x) * 0.3 + 2.6, y + (py - y) * 0.42], [x + (px - x) * 0.7 - Math.max(0, bend) * 0.75, y + (py - y) * 0.76], [px, py - 1.4]], 4.6, far ? dim(leg) : leg);
      paw(g, coat, px + 1, py - 1.7);
    };
    const fore = (n, far) => {
      const px = p[n], py = p[n + 1], x = sx - 0.4 + far, y = sy + 2;
      limb(g, [[x, y], [(x + px) / 2 + 0.6, (y + py) / 2], [px, py - 1.4]], 4.5, far ? dim(leg) : leg);
      paw(g, coat, px + 1, py - 1.7);
    };
    drawTail(g, c, hx - 5.6, hy - 2.6, p[14], p[15], 9);
    hind(10, 1.6);
    fore(6, 1.4);
    const long = Math.hypot(sx - hx, sy - hy);
    g.save();
    g.translate((hx + sx) / 2, (hy + sy) / 2);
    g.rotate(Math.atan2(sy - hy, sx - hx));
    g.scale((long + 14) / 28, clamp(1.2 - (long - 14) * 0.02, 0.8, 1.14));
    stamp(g, flankImage(c.coat, way));
    g.restore();
    hind(8, 0);
    g.fillStyle = coat.fur;                   // la cuisse
    disc(g, hx - 0.4, hy + 1.6, 5.6, 5.9, 0.3);
    fore(4, 0);
  }

  /* Le chaton entier, l'origine au sol entre ses pattes. turn : 0 de profil, 1 de face. En se
     tournant, son corps s'amincit un instant ; sa tête, elle, glisse d'une place à l'autre. */
  function figure(g, c) {
    const thin = 0.42 + 0.58 * Math.abs(2 * c.turn - 1), t = smooth(c.turn), front = c.turn > 0.5;
    const hx = mix(c.face * c.pose[12], Math.sin(c.yaw) * 1.4, t), hy = mix(c.pose[13], mix(mix(-28.6, -19, c.loaf), -27, c.hang) + c.pitch * 1.2, t);
    g.save();
    if (front) {
      g.scale(thin, 1);
      drawFront(g, c);
      drawReach(g, c, false);
    } else {
      const way = c.face < 0 ? -1 : 1;
      g.scale(way * thin * Math.max(0.35, Math.abs(c.face)), 1);
      drawSide(g, c, way);
    }
    g.restore();
    g.save();
    g.translate(hx * mix(0.79, 1, t), hy + 9.2);
    stamp(g, bowtieImage(c.hat));
    g.restore();
    g.save();
    g.translate(hx, hy);
    g.rotate(c.roll - c.rot * 0.8);
    drawHead(g, c);
    g.restore();
    if (front) drawReach(g, c, true);
  }
  const hinge = (c) => (c === hand.held ? c.grip : c.hung ? 43 : c.s || c.cling ? 0 : 14);        // hauteur du point autour duquel il tourne
  function regrip(c, from, to) {              // en changer sans que le corps ne bouge
    c.x -= Math.sin(c.rot) * (from - to);
    c.y -= (1 - Math.cos(c.rot)) * (from - to);
  }
  function drawCat(g, c) {
    const up = hinge(c);
    g.save();
    g.translate(c.x, c.y - up);
    g.rotate(c.rot);
    g.translate(0, up);
    g.scale(c.size, c.size);
    figure(g, c);
    g.restore();
  }
  function drawGift(g, o) {
    const c = o.guest;
    g.save();
    g.translate(o.x, o.y);
    g.rotate(o.rot);
    g.scale(o.size, o.size);
    if (o.open) { g.fillStyle = "#4a2b45"; softPath(g, [[-15.6, -8.6], [-14.6, -12.4], [14.6, -12.4], [15.6, -8.6]]); g.fill(); g.fillRect(-15.4, -11.4, 30.8, 4); }
    if (c) {                                  // il dépasse de la boîte
      g.save();
      g.beginPath();
      g.rect(-40, -80, 80, 71);
      g.rect(-15, -10, 30, 22);
      g.clip();
      g.translate(0, 17 + (1 - c.peek) * 34 - c.peek * 6);
      figure(g, c);
      g.restore();
    }
    stamp(g, boxImage(o.paint));
    if (c && c.peek > 0.8) for (const side of [-1, 1]) paw(g, COATS[c.coat], side * 8.6, -9.4);
    if (!o.open) { g.translate(0, -8.6 - o.lift); g.rotate(o.lift * 0.03 * Math.sin(time * 0.03)); stamp(g, lidImage(o.paint)); }
    g.restore();
  }

  /* Attitudes de profil : hanches, épaules, pattes avant (2), pattes arrière (2), tête ; puis
     l'angle de la queue et sa courbure. */
  const POSE = {
    stand: [-8, -12.6, 6, -13, 5, 0, 8, 0, -9, 0, -6, 0, 12.5, -23, -0.5, 0.9],
    crouch: [-9, -11, 7, -7, 10, 0, 13, 0, -9, 0, -6, 0, 15, -14, -1.2, 1.4],
    rise: [-11, -6, 8, -9, 26, -8, 24, -4, -20, 1, -18, 3, 13, -19, -1.7, 0.7],
    fall: [-8, -13.5, 7, -12, 13, 0, 16, -1.5, -11, 1, -8, 2, 13, -21.5, -0.3, -0.7],
    arch: [-6, -16.5, 5, -16.5, 6, 0, 8.4, 0, -8, 0, -5.4, 0, 11, -25, 0, 0.25],
    lick: [-8, -12.6, 7, -9.5, 6.5, 0, 9.5, 0, -9, 0, -6, 0, 16, -11.5, -0.5, 1.1],
  };
  const gait = (run, long = 4.6, high = 3.4) => {          // au pas : les pattes avancent en diagonale
    const p = (o) => [Math.sin(run + o) * long, -Math.max(0, Math.cos(run + o)) * high], bob = Math.abs(Math.sin(run)) * 0.9;
    const [a, b, c, d] = [p(0), p(Math.PI), p(Math.PI + 0.35), p(0.35)];
    return [-8, -12.4 - bob, 6, -13 - bob * 0.7, 6 + a[0], a[1], 6.8 + b[0], b[1], -8.4 + c[0], c[1], -7.4 + d[0], d[1], 12.5, -23 - bob, -0.5, 0.9];
  };
  const gallop = (run) => {                   // au galop : les pattes avant, puis les pattes arrière
    const p = (o) => [Math.sin(run + o) * 8.5, -Math.max(0, Math.cos(run + o)) * 5], a = p(0), b = p(0.5), c = p(2.6), d = p(3.1), rock = Math.sin(run + 0.6) * 1.8;
    return [-9, -12.6 - rock, 7, -12.6 + rock, 9 + a[0], a[1], 10.5 + b[0], b[1], -8 + c[0], c[1], -6.6 + d[0], d[1], 14.5, -21 + rock * 0.8, -1.25, 0.8];
  };

  /* ---------------- Chatons : vie ----------------
     Quand la souris bouge, ils la suivent, la guettent et lui sautent dessus ; les deux plus
     hardis montent la rejoindre sur les cartes. Au doigt, ils accourent vers le ballon qu'on gonfle.
     Le reste du temps, chacun vit sa vie. */
  const cats = [], litter = () => (W > 700 ? 5 : 3);
  let truce = 0, clung = -1e9;                // répit avant le prochain bond ; dernier chaton accroché
  const focus = { x: 0, y: 0, at: -1e9 };                  // ce qui vient de se passer d'intéressant
  const watch = (x, y) => Object.assign(focus, { x, y, at: time });

  function kitten(o) {
    const free = COATS.map((_, n) => n).filter((n) => cats.every((c) => c.coat !== n));
    const c = { cat: true, coat: free.length ? pick(free) : Math.floor(rand(0, COATS.length)), hat: 0, seed: rand(0, 99), nerve: Math.random(), size: W > 700 ? 1 : 0.9,
      s: null, u: 0, x: 0, y: 0, up: 0, vx: 0, vy: 0, run: 0, way: pick([-1, 1]), face: 1, turn: 1, front: true, pose: [...POSE.stand], rot: 0, roll: 0, yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, toRoll: 0,
      loaf: 0, hang: 0, reach: null, blink: rand(40, 200), wide: 0.6, flat: 0, mew: 0, joy: 0, ears: 0,
      act: "", wait: 0, goal: null, going: false, hurry: false, then: null, heed: 0, tired: rand(90, 240), beat: 0, lost: 0,
      inside: null, peek: 0, into: null, hook: null, cling: null, past: null, hunt: false, hung: 0, toy: null, place: null, slot: 0, busy: true, grip: 27, ...o };
    cats.push(c);
    return c;
  }
  function lookAt(c, x, y) {
    const dx = x - c.x, dy = y - c.y + 28, near = Math.hypot(dx, dy) + 60;
    c.toYaw = (1.3 * dx) / near;
    c.toPitch = (0.8 * dy) / near;
  }
  const reachable = (c, u) => clamp(u, 22, (c.s === ground ? corner() : c.s.edgeR - c.s.edgeL) - 22);

  /* D'où peut-on l'attraper ? La surface la plus proche au-dessous d'elle. */
  function perch() {
    let best = null, least = 240;
    for (const s of surfaces) {
      if (s.nav || !s.live || s.alpha < 0.9 || s.edgeR - s.edgeL < 80) continue;
      const x = clamp(lure.x, s.edgeL + 26, s.edgeR - 26), y = floorY(s, x), up = y - lure.y, far = Math.abs(up - 45) + Math.abs(lure.x - x) * 0.7 + (s.el ? 20 : 0);
      if (up > -60 && y > 110 && (!s.el || y < H - 90) && far < least) { least = far; best = s; }
    }
    return best;
  }

  const lured = () => time - lure.at < (stage.FINE ? 7000 : 4000);
  function moveCats(dt) {
    if (balloons.includes(lure.toy)) Object.assign(lure, { x: lure.toy.x, y: lure.toy.y });
    const awake = lured() && !(hand.held && hand.held.cat), spot = awake ? perch() : null;
    const crew = cats.filter((c) => !c.inside && !c.hung && c !== hand.held).sort((a, b) => b.nerve - a.nerve), ranks = new Map();
    truce -= dt;
    crew.forEach((c, i) => { c.place = i < 2 && spot ? spot : ground; });
    for (const c of crew.sort((a, b) => Math.abs(a.x - lure.x) - Math.abs(b.x - lure.x))) {    // chacun sa place autour d'elle, le plus proche devant
      if (!ranks.has(c.place)) ranks.set(c.place, { [-1]: 0, 1: 0 });
      const rank = ranks.get(c.place), at = (side) => lure.x + side * (25 + 40 * rank[side]);
      let side = c.x < lure.x ? -1 : 1;
      if (at(side) < c.place.edgeL + 20 || at(side) > c.place.edgeR - 20) side = -side;
      c.slot = at(side);
      rank[side]++;
    }
    for (const c of [...cats]) {
      if (c.s && !surfaces.includes(c.s)) c.s = null;
      if (c.inside) peep(c, dt);
      else if (c === hand.held) { c.act = ""; c.front = true; c.reach = null; lookAt(c, c.x + hand.sweep.x * 3, c.y - 40); }
      else if (c.hung) swingFrom(c, dt);
      else if (c.cling) climb(c, dt);
      else if (!c.s) fly(c, dt);
      else live(c, dt, awake);
      settle(c, dt);
    }
  }

  /* Ce qui revient toujours en place, en douceur. */
  function posture(c) {
    const fast = Math.abs(c.vx);
    if (c.cling) return gait(c.run, 5.4, 3.2);
    if (!c.s) { const k = smooth((c.vy + 3) / 6); return POSE.rise.map((v, i) => mix(v, POSE.fall[i], k)); }
    if (c.act === "scared" && c.up > 0) return POSE.arch;
    if (c.act === "land") return POSE.crouch;
    if (c.act === "crouch") { const p = [...POSE.crouch]; p[0] += Math.sin(time * 0.034) * 1.5 * smooth((40 - c.wait) / 20); return p; }     // il se dandine avant de bondir
    if (c.act === "lick" && !c.going) return POSE.lick;
    if (c.act === "shove" && c.beat > 0) { const p = [...POSE.stand]; p[4] = 10 + c.beat * 7; p[5] = -9 - c.beat * 2; return p; }
    return fast > 3 ? gallop(c.run) : fast > 0.12 ? gait(c.run) : POSE.stand;
  }
  function settle(c, dt) {
    const pose = posture(c), k = ease(c.s ? 0.36 : 0.2, dt), held = c === hand.held, tense = c.act === "crouch" || c.hunt || c.hung || held;
    for (let i = 0; i < pose.length; i++) c.pose[i] += (pose[i] - c.pose[i]) * k;
    const to = (key, goal, q) => { c[key] += (goal - c[key]) * ease(q, dt); };
    if (!c.front && !c.inside) c.toYaw = clamp(c.toYaw * c.way, -0.35, 1.25) * c.way;                       // de profil, il ne se retourne pas
    to("yaw", c.toYaw, 0.16);
    to("pitch", clamp(c.toPitch, -0.62, 0.5), 0.16);
    to("roll", c.toRoll, 0.1);
    to("turn", c.front ? 1 : 0, 0.24);
    to("face", c.way, 0.3);
    to("loaf", c.act === "nap" ? 1 : 0, 0.09);
    to("hang", held || c.hung ? 1 : 0, 0.25);
    to("wide", tense || c.act === "scared" ? 1 : c.heed > 0.5 ? 0.8 : 0.5, 0.1);
    to("flat", c.act === "scared" ? 1 : c.act === "crouch" ? 0.45 : c.hunt ? 0.6 : 0, 0.2);
    to("mew", held && Math.sin(time * 0.004 + c.seed) > 0.5 ? 0.8 : (c.act === "lick" || c.act === "taste") && !c.going ? 0.3 + 0.3 * Math.sin(time * 0.012) : 0, 0.25);
    to("joy", c.act === "purr" ? 1 : 0, 0.3);
    if (!held && !c.hung && !c.spin) to("rot", c.cling ? (c.cling.side * Math.PI) / 2 : c.s ? c.s.slope * 0.6 : clamp(Math.atan2(c.vy, Math.abs(c.vx) + 4) * 0.6, -0.8, 0.45) * c.way, c.s ? 0.4 : 0.14);
    c.ears = 0.16 * Math.max(0, noise(time * 0.006, c.seed) - 0.72) * Math.sin(time * 0.05) * 6;
    c.blink -= dt;
    if (c.blink < -7 && !(c.act === "nap" && c.loaf > 0.8)) c.blink = rand(90, 340);
    c.busy = !c.s || c.act !== "nap" || c.loaf < 0.98;
  }

  /* Au sol ou sur une carte. */
  function live(c, dt, awake) {
    const s = c.s, wide = s.edgeR - s.edgeL;
    c.wait -= dt;
    c.tired -= dt;
    c.heed += ((awake ? 1 : 0) - c.heed) * ease(awake ? 0.05 : 0.02, dt);
    if (s.el && (!s.live || s.y0 > H - 24 || s.y0 < 40)) c.lost += dt; else c.lost = 0;
    if (c.lost > 100) {                       // sa carte est sortie de l'écran : il revient par le côté
      comeBack(c);
      return;
    }
    if (c.act === "crouch") {
      if (c.wait <= 0) { const go = c.then; Object.assign(c, { act: "", then: null }); go(); if (!c.s) return; }
    } else if (c.act === "land" || c.act === "purr" || c.act === "scared") {
      if (c.act === "purr") Object.assign(c, { toRoll: 0.2 * Math.sin(time * 0.012), toPitch: -0.16, toYaw: 0 });
      if (c.wait <= 0 && !c.going) c.act = "";
    } else if (awake && c.heed > 0.5 && !["yarn", "shove", "box"].includes(c.act)) follow(c);
    else idle(c, dt);

    const gap = c.goal === null || c.act === "crouch" || c.act === "land" ? 0 : c.goal - c.u;
    if (Math.abs(gap) < 5) c.going = false; else if (Math.abs(gap) > 15) c.going = true;
    const top = c.act === "scared" ? 4.8 : !c.hurry ? 1.15 : Math.abs(gap) > 150 ? 4.4 : 2.3, speed = c.going && c.up < 1 ? clamp(gap * 0.07, -top, top) : 0;
    c.vx += (speed - c.vx) * ease(0.16, dt);
    if (Math.abs(c.vx) > 0.15) c.way = Math.sign(c.vx);
    c.front = !c.going && Math.abs(c.vx) < 0.25 && !["crouch", "land", "lick", "taste", "shove", "scared"].includes(c.act);
    if (!c.going && c.front) for (const o of cats) {        // ils ne s'assoient pas l'un sur l'autre
      if (o !== c && o.s === s && !o.going && Math.abs(o.u - c.u) < 30) c.u += (c.u < o.u || (c.u === o.u && c.seed < o.seed) ? -0.4 : 0.4) * dt;
    }
    const entering = c.u < 18 || c.u > wide - 18;
    c.u += c.vx * dt;
    if (!entering) c.u = clamp(c.u, 18, wide - 18);
    c.run += Math.abs(c.vx) * (Math.abs(c.vx) > 3 ? 0.12 : 0.217) * dt;
    if (c.up > 0 || c.vy < 0) {               // petits sauts sur place
      c.vy += G * dt;
      c.up = Math.max(0, c.up - c.vy * dt);
      if (!c.up) { thump(s, c.u, Math.min(4, c.vy)); c.vy = 0; }
    }
    c.x = s.edgeL + c.u;
    c.y = floorY(s, c.x) - swell(s, c.u) - c.up;
    if (s.thick && Math.abs(c.vx) > 0.6) s.push[clamp(Math.round((c.u + c.way * 8) / STEP), 1, s.push.length - 2)] -= 0.05 * Math.max(0, Math.sin(c.run * 2)) * dt;      // le glaçage plie sous ses pas
  }

  function comeBack(c) {                      // il revient par le côté de l'écran
    const side = pick([-1, 1]);
    Object.assign(c, { s: ground, u: side < 0 ? -34 : W + 34, goal: side < 0 ? rand(40, W * 0.4) : rand(W * 0.6, W - 80), act: "stroll", wait: 260,
      lost: 0, vx: 0, vy: 0, up: 0, rot: 0, spin: 0, then: null, hook: null, into: null, hunt: false, reach: null });
  }

  /* La souris l'intéresse : il la rejoint, la tapote de la patte, ou se tapit pour lui sauter dessus. */
  function follow(c) {
    c.act = "";
    c.hurry = true;
    c.reach = null;
    c.toRoll = 0;
    lookAt(c, lure.x, lure.y);
    if (c.s !== c.place) { travel(c, c.place); return; }
    const dx = lure.x - c.x, up = c.y - lure.y, close = Math.abs(dx) < 42 && up > 20 && up < 92;       // à portée de patte ?
    c.goal = close && !c.going ? null : reachable(c, c.slot - c.s.edgeL);
    if (c.going || gust.slow > 9) return;
    if (close) c.reach = swat(c, dx, -up);
    else c.toRoll = 0.2 * Math.sin(c.seed) * smooth((up - 100) / 60);                        // trop haut : il penche la tête
    if (c.tired <= 0 && truce <= 0 && Math.abs(dx) > 12 && Math.abs(dx) < 150 && up > 34 && up < 180) ready(c, rand(38, 62), Math.sign(dx), () => pounce(c));
  }
  function swat(c, dx, dy) {                  // une patte, puis l'autre
    const beat = Math.sin(time * 0.0085 + c.seed);
    return [-1, 1].map((side) => {
      if (beat * side < -0.3) return null;
      const ox = side * 3.6, d = Math.hypot(dx - ox, dy + 14), k = Math.min(1, 22 / d), y = -14 + (dy + 14) * k + 2.5 * Math.sin(time * 0.02), x = ox + (dx - ox) * k;
      return [y < -20 ? side * Math.max(12, side * x) : x, y];
    });
  }
  function ready(c, wait, way, then) { Object.assign(c, { act: "crouch", wait, way: way || c.way, then, goal: null, going: false, reach: null, toRoll: 0 }); }
  function leap(c, vx, vy) {
    if (c.s) { thump(c.s, c.u, 2.5); c.past = c.s; }
    Object.assign(c, { s: null, vx, vy, up: 0, act: "", then: null, goal: null, going: false, reach: null, front: false, way: Math.sign(vx) || c.way, hook: null, into: null });
  }
  function pounce(c) {
    const up = clamp(c.y - lure.y - 30, 26, 190), vy = -Math.sqrt(2 * G * (up + 6));
    leap(c, clamp(((lure.x - c.x) * G) / -vy, -8, 8), vy);
    c.past = null;
    c.tired = rand(260, 620);
    c.hunt = true;
    truce = rand(60, 130);
  }
  function bound(c, to, x) {                  // un bond qui arrive pile à cet endroit
    if (!surfaces.includes(to)) return;
    const y = floorY(to, x), apex = Math.min(c.y, y) - 26, v = Math.sqrt(2 * G * (c.y - apex));
    leap(c, ((x - c.x) * G) / (v + Math.sqrt(2 * G * (y - apex))), -v);
  }
  /* Changer de surface : d'un bond si c'est à portée ; sinon, en grimpant par le côté de la carte. */
  function travel(c, to) {
    if (to === ground) { ready(c, rand(16, 30), Math.sign(lured() ? lure.x - c.x : 0), () => leap(c, c.way * rand(1.4, 2.6), -4.6)); return; }
    const x = clamp(c.x, to.edgeL + 34, to.edgeR - 34), rise = c.y - floorY(to, x);
    if (rise < 180 && Math.abs(x - c.x) < 300) { ready(c, rand(20, 34), Math.sign(x - c.x) || Math.sign(lure.x - c.x), () => bound(c, to, x)); return; }
    const low = Math.min(to.bottom - 14, H - 80), sides = [-1, 1].filter((q) => (q < 0 ? to.edgeL : W - to.edgeR) > 14).sort((a, b) => a * (c.x - (to.edgeL + to.edgeR) / 2) < b * (c.x - (to.edgeL + to.edgeR) / 2) ? 1 : -1);
    if (c.s !== ground || !sides.length || c.y - low > 320) { c.place = c.s; c.goal = reachable(c, c.slot - c.s.edgeL); return; }
    const side = sides[0], edge = side < 0 ? to.edgeL : to.edgeR, start = clamp(edge + side * 36, 16, W - 16);
    c.goal = start;
    if (Math.abs(c.u - start) > 9 || c.going) return;
    ready(c, rand(18, 32), -side, () => {
      const high = Math.max(46, c.y - low + 26), vy = -Math.sqrt(2 * G * high);
      leap(c, ((edge - c.x) * G) / -vy / 0.8, vy);
      c.hook = { s: to, side };
    });
  }

  /* En l'air. Il retombe toujours sur ses pattes. */
  function fly(c, dt) {
    const y0 = c.y;
    c.vy = Math.min(c.vy + G * dt, 12);
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    if (c.x < 14 || c.x > W - 14) { c.x = clamp(c.x, 14, W - 14); c.vx *= -0.3; }
    if (c.spin) {                             // lancé, il fait la culbute, puis se redresse
      c.rot += c.spin * dt;
      c.spin *= Math.pow(0.97, dt);
      if (Math.abs(c.spin) < 0.1 || c.y > floorY(ground, c.x) - 130) { c.spin = 0; c.rot = Math.atan2(Math.sin(c.rot), Math.cos(c.rot)); }
    }
    c.front = false;
    if (Math.abs(c.vx) > 0.4) c.way = Math.sign(c.vx);
    if (c.y > H + 80 || c.y < -400) { comeBack(c); return; }
    if (c.hunt) lookAt(c, lure.x, lure.y); else { c.toYaw = c.way * 0.9; c.toPitch = c.vy > 0 ? 0.3 : -0.2; }
    whiff(c.x, c.y - 18, Math.hypot(c.vx, c.vy));
    if (c.hunt && ptr.inside && !hand.held && Math.hypot(ptr.x - c.x - c.way * 10, ptr.y - c.y + 30) < 18) {           // attrapée !
      c.hunt = false;
      if (time - clung > 25000) { clung = time; Object.assign(c, { hung: rand(70, 120), front: true, spin: 0 }); return; }
    }
    for (const b of balloons) if (Math.hypot(b.x - c.x, (b.y - c.y + 24) * 0.85) < 18 * b.size + 9 && b.full === 1 && !b.tie && b.front) { burst(b); break; }          // des griffes et un ballon…
    if (c.hook) {
      const { s, side } = c.hook, x = side < 0 ? s.edgeL : s.edgeR, v = c.y - s.y0;
      if (surfaces.includes(s) && (c.x - x) * side < 3 && v > 24 && c.y < s.bottom - 2) { Object.assign(c, { cling: { s, side, v }, hook: null, vx: 0, vy: 0, way: -side, hunt: false }); return; }
    }
    if (c.vy <= 0) return;
    const box = c.into;
    if (box && gifts.includes(box) && !box.guest && box.still && c.y > box.y - 18 && Math.abs(c.x - box.x) < 15) {
      Object.assign(c, { inside: box, into: null, peek: 0.5, wait: rand(520, 1100), vx: 0, vy: 0, act: "" });
      box.guest = c;
      box.jig = 10;
      return;
    }
    const s = landing(c.x, y0, c.y);
    if (!s || s === c.past) return;
    thump(s, c.x - s.edgeL, Math.min(7, c.vy));
    Object.assign(c, { s, u: c.x - s.edgeL, y: floorY(s, c.x), up: 0, vx: c.vx * 0.3, vy: 0, act: "land", wait: 13, hunt: false, hook: null, into: null, past: null, spin: 0 });
  }
  function climb(c, dt) {                     // à la verticale, griffe après griffe
    const { s, side } = c.cling, pull = 0.7 + 2.6 * Math.max(0, Math.sin(c.run * 2));
    if (!surfaces.includes(s) || !s.live) { Object.assign(c, { cling: null, vx: side, vy: 0 }); return; }
    c.cling.v -= pull * dt;
    c.run += 0.17 * dt;
    c.x = (side < 0 ? s.edgeL : s.edgeR) + side * 0.5;
    c.y = s.y0 + (side > 0 ? s.wide * s.slope : 0) + c.cling.v;
    c.front = false;
    c.toYaw = -side * 0.7;
    c.toPitch = -0.5;
    if (c.cling.v < 16) { c.cling = null; regrip(c, 0, 14); leap(c, -side * 2, -5.6); c.past = null; }       // une traction, et il est dessus
  }
  function swingFrom(c, dt) {                 // accroché à la souris, jusqu'à ce qu'il lâche
    c.hung = Math.max(0, c.hung - dt);
    c.x += (ptr.x - c.x) * ease(0.5, dt);
    c.y += (ptr.y + 43 - c.y) * ease(0.5, dt);
    c.rot += (clamp(hand.sweep.x * 0.05, -0.9, 0.9) - c.rot) * ease(0.16, dt);
    c.reach = [[-5, -42], [5, -42]];
    c.toYaw = 0;
    c.toPitch = -0.5;
    if (c.hung && ptr.inside && gust.slow < 17 && !hand.held) return;
    regrip(c, 43, 14);
    Object.assign(c, { hung: 0, reach: null, vx: clamp(hand.sweep.x * 0.3, -6, 6), vy: 0, tired: rand(600, 1100) });
  }

  /* Dans une boîte : seuls sa tête et deux pattes dépassent. */
  function peep(c, dt) {
    const o = c.inside;
    c.peek += (1 - c.peek) * ease(0.14, dt);
    c.x = o.x;
    c.y = o.y + 16;
    c.front = true;
    c.act = "";
    c.reach = null;
    gaze(c, dt);
    c.toPitch = Math.min(c.toPitch, 0);
    if (o !== hand.held && o.still && !o.flip && (c.wait -= dt) <= 0) hopOut(c);
  }
  function leaveBox(c) {
    const o = c.inside;
    Object.assign(o, { guest: null, left: 1500 });
    Object.assign(c, { inside: null, x: o.x, y: o.y + 4 });
  }
  function hopOut(c) {
    const o = c.inside;
    leaveBox(c);
    leap(c, rand(1.5, 2.6) * (lured() ? Math.sign(lure.x - o.x) || 1 : pick([-1, 1])), -6.4);
    c.past = o.s && o.s.el && Math.random() < 0.5 ? o.s : null;      // sur la carte, ou droit au sol
  }
  function gaze(c, dt) {                      // la souris, sinon ce qui se passe, sinon ici et là
    if (lured()) lookAt(c, lure.x, lure.y);
    else if (time - focus.at < 1600) lookAt(c, focus.x, focus.y);
    else if (Math.random() < 0.009 * dt) { c.toYaw = rand(-0.9, 0.9); c.toPitch = rand(-0.35, 0.2); c.toRoll = Math.random() < 0.3 ? rand(-0.22, 0.22) : 0; }
  }
  function cheer(c, wait) { Object.assign(c, { act: "purr", wait, goal: null, going: false, reach: null, then: null, vy: -rand(3, 4.2), up: 0.1 }); }
  function pet(c) {                           // une caresse : il ronronne
    if (c.inside) c.wait = 0; else if (c.s) cheer(c, rand(80, 120));
  }
  function scare(x, y, reach) {               // un ballon éclate : il bondit, le dos rond, et s'enfuit
    watch(x, y);
    for (const c of cats) {
      if (!c.s || c === hand.held || Math.hypot(c.x - x, c.y - 24 - y) > reach) continue;
      const way = Math.sign(c.x - x) || 1;
      Object.assign(c, { act: "scared", wait: rand(36, 60), then: null, reach: null, up: 0.1, vy: -rand(3.2, 4.8), hurry: true, goal: reachable(c, c.u + way * rand(60, 130)) });
    }
  }

  /* ---------------- Chatons : passe-temps ---------------- */
  const PASTIMES = {                          // durée, puis ce qu'il fait à chaque image
    look: [80, 150, gaze],
    stroll: [180, 160, (c, dt) => { gaze(c, dt); if (!c.going && c.wait < 120) c.wait = Math.min(c.wait, 1); }],
    groom: [120, 140, (c) => {                // il se lèche la patte
      const lap = Math.sin(time * 0.011);
      c.reach = [[-3.2, -19 + lap * 1.5], null];
      Object.assign(c, { toYaw: -0.3, toPitch: 0.32 + lap * 0.07, toRoll: -0.2 });
      if (c.blink > 0) c.blink = -1;
    }],
    nap: [560, 900, (c) => { Object.assign(c, { toPitch: 0.24, toYaw: c.toYaw * 0.98 }); if (c.loaf > 0.8) c.blink = -1; }],
    lick: [120, 130, (c, dt) => {             // et goûte au glaçage
      Object.assign(c, { toYaw: c.way * 0.8, toPitch: 0.3 });
      c.s.push[clamp(Math.round((c.u + c.way * 20) / STEP), 1, c.s.push.length - 2)] -= 0.05 * Math.max(0, Math.sin(time * 0.012)) * dt;
    }],
    yarn: [480, 360, (c, dt) => {             // la pelote : il court après, et lui donne des coups de patte
      const gap = yarn.u - c.u, way = Math.sign(gap) || 1;
      if (yarn.s !== c.s && (yarn.s || yarn === hand.held)) { c.wait = 0; return; }
      lookAt(c, yarn.x, yarn.y);
      c.hurry = Math.abs(gap) > 40;
      if (yarn.s) c.goal = reachable(c, yarn.u - way * 17);
      if ((c.beat -= dt) > 0 || !yarn.s || Math.abs(gap) > 25 || c.up > 0) return;
      c.beat = rand(26, 60);
      c.way = way;
      c.vy = -2.2;
      yarn.vx += way * rand(1.8, 4.6);
      if (Math.random() < 0.4) Object.assign(yarn, { s: null, vy: -rand(2.4, 4.6) });
    }],
    shove: [520, 60, (c, dt) => {             // un cadeau au bord d'une carte… c'est plus fort que lui
      const o = c.toy, wide = c.s.edgeR - c.s.edgeL;
      if (!gifts.includes(o) || !o.still || o.s !== c.s || o.guest || o.flip) { c.wait = 0; c.beat = 0; return; }
      const way = o.u > wide / 2 ? 1 : -1, from = o.u - way * 31;
      if (Math.abs(c.u - from) > 9 && !o.shoved) { c.goal = reachable(c, from); lookAt(c, o.x, o.y); return; }
      c.goal = null;
      c.way = way;
      c.beat = Math.max(0, Math.sin(time * 0.0052 + c.seed));
      Object.assign(c, { toYaw: 0, toPitch: 0 });      // … en vous regardant dans les yeux
      o.shoved = true;
      o.u += way * c.beat * 1.05 * dt;
      c.u += way * c.beat * 1.05 * dt;
      const past = way > 0 ? o.u - wide : -o.u;
      if (past < 1) return;
      Object.assign(o, { s: null, still: false, shoved: false, vx: way * 1.5, vy: 0, spin: way * 0.045 });
      Object.assign(c, { act: "look", wait: 130, beat: 0 });
      watch(o.x + way * 20, H);
    }],
    box: [420, 60, (c) => {                   // une boîte vide : il faut absolument entrer dedans
      const o = c.toy;
      if (!gifts.includes(o) || !o.still || o.s !== c.s || o.guest || o.gone) { c.wait = 0; return; }
      const way = Math.sign(o.u - c.u) || 1;
      c.goal = reachable(c, o.u - way * 42);
      lookAt(c, o.x, o.y);
      if (Math.abs(o.u - c.u) < 54 && !c.going) ready(c, rand(20, 34), way, () => { const vy = -6; leap(c, ((o.x - c.x) * G) / 11.2, vy); c.into = o; c.past = null; });
    }],
    taste: [420, 200, (c, dt) => {            // il goûte aussi au grand gâteau, qui tremble
      const side = c.u < cake.x ? -1 : 1, from = cake.x + side * (46 * cake.size + 15);
      Object.assign(c, { toYaw: -side * 0.9, toPitch: 0.05 });
      if (Math.abs(c.u - from) > 7) { c.goal = from; return; }
      Object.assign(c, { goal: null, way: -side });
      cake.spin[0] += 0.0022 * Math.max(0, Math.sin(time * 0.012)) * dt * -side;
    }],
    down: [40, 10, (c) => travel(c, ground)],
  };
  function idle(c, dt) {
    if (c.wait <= 0 || !PASTIMES[c.act]) muse(c);
    PASTIMES[c.act][2](c, dt);
  }
  function muse(c) {
    const s = c.s, near = (o, far) => o.s === s && Math.abs(o.u - c.u) < far, can = ["look", "look", "stroll", "stroll", "groom", "nap"];
    const toys = { shove: s.el && gifts.find((o) => o.still && !o.guest && !o.flip && near(o, 280)), box: gifts.find((o) => o.open && o.still && !o.guest && !o.gone && Math.cos(o.rot) > 0.9 && near(o, 340)) };
    if (s.el) can.push("lick", "lick", "down"); else if (Math.abs(c.u - cake.x) < 420) can.push("taste");
    if (near(yarn, 460)) can.push("yarn", "yarn", "yarn");
    for (const key in toys) if (toys[key]) can.push(key, key, key);
    const act = pick(can), [least, more] = PASTIMES[act];
    Object.assign(c, { act, wait: least + rand(0, more), toy: toys[act] || null, goal: act === "stroll" ? reachable(c, c.u + rand(50, 180) * pick([-1, 1])) : null, hurry: false, reach: null, toRoll: 0, beat: 0 });
  }

  /* ---------------- Nappe ---------------- */
  const CLOTH = 128;                          // le motif se répète
  const clothImage = () => image("nappe", CLOTH, 20, 0, 5, (g) => {
    g.fillStyle = "#f3e6e6";
    g.fillRect(0, 0, CLOTH, 15);
    g.fillStyle = "rgba(233,102,132,0.42)";
    for (let i = 0; i < 16; i += 2) g.fillRect(i * 8, 0, 8, 15);
    g.fillRect(0, 2, CLOTH, 6.5);
    g.fillStyle = "#3c1846";
    for (let i = 0; i < CLOTH; i++) {         // les plis
      g.globalAlpha = 0.26 * clamp(0.5 + 0.5 * Math.sin(i / CLOTH * TAU * 2 + 0.8 * Math.sin(i / CLOTH * TAU)), 0, 1);
      g.fillRect(i, 0, 1.02, 15);
    }
    g.globalAlpha = 1;
    g.fillStyle = "rgba(255,255,255,0.5)";
    g.fillRect(0, 0, CLOTH, 1);
  }, 1);
  function drawCloth(g) {
    const down = (1 - smooth(cake.age / 24)) * 20;
    for (let x = 0; x < W; x += CLOTH) g.drawImage(clothImage(), x, H - 18 + down, CLOTH, 20);
  }

  /* ---------------- La fête ---------------- */
  const visit = { age: 0, next: 70, sent: 0, drift: 600 };
  function direct(dt) {
    const was = visit.age;
    visit.age += dt;
    if (was < 30 && visit.age >= 30) welcome();
    if ((visit.next -= dt) <= 0) {
      if (gifts.filter((o) => !o.open).length < (W > 700 ? 3 : 2)) { deliver(dropZone()); visit.sent++; }
      visit.next = visit.sent < 2 ? rand(500, 700) : rand(1300, 2300);
    }
    if ((visit.drift -= dt) <= 0) {           // de temps en temps, un ballon monte derrière la page
      inflate({ x: rand(0.05, 0.95) * W, y: H + 40, vy: -1.6, size: rand(0.9, 1.3), full: 1 });
      visit.drift = rand(600, 1300);
    }
  }
  function welcome() {                        // un premier chaton arrive en trottant, un cadeau et la pelote sont là
    const near = cake.x + 74 * cake.size, c = kitten({ hat: 0, s: ground, u: -34, way: 1, front: false, act: "stroll", wait: 300 });
    c.goal = near + 26;
    c.turn = 0;
    unroll(clamp(near + W * 0.2, near + 90, W - 40), H - 60);
    pack({ s: ground, u: clamp(W * 0.72, near + 60, W - 70), still: true, sleep: 760 });
  }
  function dropZone() {                       // au-dessus d'une carte visible, sans rien cacher de ce qui est écrit
    let best = W * 0.6, most = -1;
    for (let i = 0; i < 14; i++) {
      const x = rand(0.08, 0.94) * W, s = landing(x, -60, 1e9);
      if (!s || (s === ground ? x < cake.x + 90 * cake.size || x > corner() - 24 : floorY(s, x) < 170 || !clear(s, x - s.edgeL, 24, 60))) continue;
      const apart = Math.min(300, ...gifts.map((o) => Math.abs(o.x - x)), Math.abs(cake.x - x)), score = apart + (s.el && visit.sent % 2 === 0 ? 200 : 0) + rand(0, 60);
      if (score > most) { most = score; best = x; }
    }
    return best;
  }
  function cannon(x, way) {
    for (let i = 0; i < 44; i++) {
      const a = rand(0.08, 0.95) * way, v = rand(11, 33) * Math.min(1.1, H / 900 + 0.2);
      toss(x, H - 14, Math.sin(a) * v, -Math.cos(a) * v);
    }
  }
  function celebrate() {
    cake.party = 900;
    watch(W / 2, H * 0.3);
    for (let n = 0; n < 3; n++) for (const way of [-1, 1]) soon(6 + n * 34 + (way > 0 ? 9 : 0), () => cannon(way > 0 ? 4 : W - 4, way));
    for (let i = W > 700 ? 14 : 8; i > 0; i--) soon(rand(0, 190), () => inflate({ x: rand(0.05, 0.95) * W, y: H + 40, vy: -rand(1.6, 3), size: rand(0.85, 1.4), full: 1 }));
    for (const s of surfaces) if (s.live && s.thick) for (let i = 0; i < 3; i++) soon(rand(0, 70), () => thump(s, rand(0.1, 0.9) * s.wide, 7));
    for (const c of cats) for (let i = 0; i < 3; i++) soon(rand(0, 20) + i * 34, () => { if (c.s && !c.up && c !== hand.held) cheer(c, 60); });
  }

  /* ---------------- Souris & doigt ---------------- */
  function thingAt(x, y) {
    let best = null, near = 1;
    const aim = (o, dx, dy, k = 1) => { const d = Math.hypot(dx, dy); if (d < 1 && d * k < near) { best = o; near = d * k; } };
    for (const c of cats) if (c.inside) aim(c, (x - c.x) / 13, (y - c.y + 34) / 14, 0.5); else aim(c, (x - c.x) / (c.front ? 17 : 24), (y - c.y + 20 * c.size) / 23, 0.5);        // ils passent devant tout le reste
    for (const o of gifts) {
      const dx = x - o.x, dy = y - o.y, c = Math.cos(o.rot), s = Math.sin(o.rot);
      aim(o, (dx * c + dy * s) / 21, (dy * c - dx * s + 5) / 26, 0.8);
    }
    if (yarn.on) aim(yarn, (x - yarn.x) / 14, (y - yarn.y) / 14, 0.7);
    for (const c of flames) aim(c, (x - c.x) / 8, (y - c.y + 1) / 17, 0.95);
    for (const b of balloons) if (b.full > 0.6 && !b.pump && Math.abs(x - b.x) < 40 && (b.front || !covered(x, y))) aim(b, (x - b.x) / (18 * b.size + 3), (y - b.y + 1) / (21 * b.size + 3), 0.9);
    return best || (cake.age > 60 && Math.abs(x - cake.x) < 48 * cake.size && y > cake.y - 80 * cake.size && y < H ? cake : null);
  }
  function grab(o, x, y) {
    o.grip = clamp(o.y - y, -18, 18);         // là où on l'a pris
    if (o.balloon) o.front = true;
    if (!o.cat) return;
    if (o.inside) leaveBox(o);
    Object.assign(o, { grip: 35 * o.size, cling: null, hook: null, into: null, hung: 0, hunt: false, then: null, goal: null, going: false, spin: 0, up: 0, reach: null, act: "" });     // par la peau du cou
  }
  function poke(o) {                          // un clic ou un appui
    if (o.cat) pet(o);
    else if (o.gift) { o.still = !!o.s; unwrap(o); }
    else if (o.balloon) burst(o);
    else if (o.cake) blow();
    else if (o.yarn) Object.assign(o, { s: null, vx: rand(1.4, 3.6) * pick([-1, 1]), vy: -5.4 });
    else if (o.on) snuff(o);
    else kindle(o);
  }
  function drop(o, vx, vy) {
    Object.assign(o, { vx, vy });
    if (o.cat) regrip(o, o.grip, 14);
    if (o.cat) Object.assign(o, { past: null, front: false, spin: Math.hypot(vx, vy) > 7 ? clamp(vx * 0.03, -0.34, 0.34) : 0 });      // lancé, il fait la culbute
    if (o.gift) Object.assign(o, { still: false, spin: vx * 0.012, calm: 0 });
  }
  function tap(x, y) {                        // dans le vide : un ballon se gonfle, et s'envole
    if (balloons.some((b) => b.pump)) return;
    const b = balloons.length < 30 ? inflate({ x, y, front: true }) : null;
    Object.assign(lure, { x, y, at: time, toy: stage.FINE ? null : b });
  }
  let pumped = null;                          // l'appui qui gonfle un ballon
  function hold(dt) {
    carry(dt);
    const { held, sweep, void: press } = hand;
    if (held && held.rot !== undefined && !held.yarn) held.rot += (clamp(sweep.x * 0.045, -1.2, 1.2) - held.rot) * ease(0.13, dt);
    if (press && press !== pumped && performance.now() - press.at > 170 && press.far < 4) {
      pumped = press;
      inflate({ x: ptr.x, y: ptr.y, size: 0.62, pump: true, front: true });
    }
  }

  /* ---------------- À chaque image ---------------- */
  let beats = 0, wait = 0;                    // pas de 1/60 s à faire ; attente entre deux dessins d'une flamme
  function place(s, dt) {
    s.wide = s.edgeR - s.edgeL;
    if (s.el && s.el.offsetWidth !== s.dressed) dress(s);
    if (s.live && s.alpha > 0.5) s.age += dt;
  }
  function step(dt, now) {
    time = now;
    wait = 30 * stage.patience(dt, now);
    feel(dt);
    for (let i = later.length - 1; i >= 0; i--) if ((later[i].wait -= dt) <= 0) later.splice(i, 1)[0].act();
    direct(dt);
    hold(dt);
    moveGifts(dt);
    moveBalloons(dt);
    moveYarn(dt);
    moveCats(dt);
    moveCandles(dt);
    moveCake(dt);
    moveBits(dt);
    moveSparks(dt);
    moveWisps(dt);
    for (beats += dt; beats >= 1; beats--) {
      for (const s of surfaces) if (s.live && s.el) (s.nav ? swing : wobble)(s);
      for (const b of balloons) if (!b.tie && !b.pump) trail(b);
      pullThread();
    }
    for (const s of surfaces) s.things.length = s.bits.length = 0;
    for (const o of [...gifts, yarn, ...cats]) if (o.s && o !== hand.held) o.s.things.push(o);
    for (const b of bits) if (b.s) b.s.bits.push(b);
    cursor();
  }

  const drawThing = (g, o) => (o.cat ? drawCat : o.gift ? drawGift : o.yarn ? drawYarn : drawBalloon)(g, o);
  function stale(s, now) {
    if (!s.live) return false;
    return s.stir > 0.03 || s.things.some((o) => o.busy) || (now - s.at > wait && (!s.el || s.nav || s.bits.length > 0 || s.candles.some((c) => c.lit > 0.02)));
  }
  function paint(s) {
    const { g } = s;
    if (s.nav) { drawChain(s); return; }
    if (s.el) drawCandles(s); else { drawCloth(g); drawCake(g); }
    for (const o of s.things) drawThing(g, o);
    if (s.el) drawIcing(s);                   // devant : on s'enfonce un peu dedans
    for (const b of s.bits) drawBit(g, b);
  }
  function drawSky() {                        // les ballons derrière les cartes : le verre les laisse deviner, et ils ne masquent aucun texte
    const behind = balloons.filter((b) => !b.front);
    let zone = null;
    for (const b of behind) { const r = 40 * b.size, end = b.thread[6]; zone = union(zone, [Math.min(b.x, end.u) - r, b.y - r, Math.max(b.x, end.u) + r, Math.max(b.y, end.v) + r]); }
    paintSky(zone, (g) => { for (const b of behind) drawBalloon(g, b); });
  }
  function draw() {
    drawSky();
    const { held } = hand, front = balloons.filter((b) => b.front && b !== held), flying = [...gifts, yarn, ...cats].filter((o) => !o.s && !o.inside && o.on !== false && o !== held), loose = bits.filter((b) => !b.s);
    for (const b of front) drawBalloon(ctx, b);
    for (const o of flying) drawThing(ctx, o);
    for (const o of lids) { ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rot); stamp(ctx, lidImage(o.paint)); ctx.restore(); }
    for (const b of loose) drawBit(ctx, b);
    drawWisps(ctx);
    drawSparks(ctx);
    if (held) drawThing(ctx, held);
    return !!(held || front.length || flying.length || loose.length || lids.length || wisps.length || sparks.length);
  }
  function reset() {
    for (const list of [cats, gifts, balloons, bits, lids, wisps, flames, later]) list.length = 0;
    for (const s of surfaces) Object.assign(s, { age: 0, things: [], bits: [] });
    Object.assign(visit, { age: 0, next: 70, sent: 0, drift: 600 });
    Object.assign(cake, { age: 0, party: 0 });
    Object.assign(yarn, { on: false, s: null });
    bake();
    pumped = null;
  }
})();
