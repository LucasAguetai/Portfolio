/* ============================================================
   PÂQUES — herbe, œufs peints, poussins, lapin & cloche volante
   ------------------------------------------------------------
   · De deux semaines avant Pâques à une semaine après (voir theme.js) ; ce
     que tous les thèmes partagent est dans decor.js
   · L'herbe et les pâquerettes poussent sur les cartes ; elles plient au vent
     et au passage de la souris
   · Des œufs sont cachés dans chaque partie, et une cloche vient en déposer
   · Un œuf s'attrape, se lance et roule. Un clic le fait éclore ; lâché de trop
     haut, il casse. Il en sort un poussin, coiffé d'un bout de sa coquille, qui
     suit la souris
   · Un lapin passe la tête derrière les cartes, et se cache si on l'approche
   ============================================================ */
(() => {
  "use strict";

  let W = 0, H = 0, time = 0;
  const TAU = Math.PI * 2;

  const stage = decor({
    name: "easter",
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.6c3.5 0 6.8 5.4
      6.8 10.4a6.8 7.4 0 0 1-13.6 0c0-5 3.3-10.4 6.8-10.4zM5.3 11.6l2.3 2 2.2-2 2.2 2 2.2-2 2.2 2
      2.3-2"/></svg>`,
    label: {                                // [décor coupé, décor actif]
      fr: ["Remettre le décor de Pâques", "Couper le décor de Pâques"],
      en: ["Turn the Easter theme back on", "Turn the Easter theme off"],
    },
    caps: { ground: 30, nav: 9, card: 24 },
    side: 16,
    resize(w, h) {
      W = w;
      H = h;
      for (const f of flies) f.x = Math.min(f.x, w + 20);
    },
    surface: lay,
    recap: plant,
    place,
    step,
    room: (s) => (s.nav ? 16 : 78),         // pour les oreilles du lapin
    stale,
    paint,
    draw,
    reset,
  });
  const { canvas, ctx, ptr, surfaces, ground, baseY } = stage;
  const { noise, smooth, grain, shade, powder, softPath } = stage;

  /* ---------------- Outils ---------------- */
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const ease = (k, dt) => 1 - Math.pow(1 - k, dt);          // même douceur à 60 et à 120 images/s
  const hash = (a, b) => {                                  // hasard fixe : toujours le même au même endroit
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const pop = (k) => 1 + 2.4 * (clamp(k, 0, 1) - 1) ** 3 + 1.4 * (clamp(k, 0, 1) - 1) ** 2;   // 0 → 1 avec un petit élan
  const mirror = (half) => [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
  function disc(g, x, y, rx, ry = rx, a = 0) {
    g.beginPath();
    g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), a, 0, TAU);
    g.fill();
  }

  /* Dessins préparés une fois pour toutes, à la netteté de l'écran. (ax, ay) :
     le point du dessin qui se posera à l'origine. */
  const images = {};
  function image(name, w, h, ax, ay, paint, zoom = 1.5) {
    const k = Math.min(3, Math.ceil(devicePixelRatio || 1) * zoom), key = name + "@" + k;
    if (images[key]) return images[key];
    const c = images[key] = document.createElement("canvas"), g = c.getContext("2d");
    c.width = Math.ceil(w * k);
    c.height = Math.ceil(h * k);
    Object.assign(c, { w, h, ax, ay });
    g.scale(k, k);
    g.translate(ax, ay);
    g.imageSmoothingQuality = "high";
    paint(g);
    return c;
  }
  const stamp = (g, c) => g.drawImage(c, -c.ax, -c.ay, c.w, c.h);

  /* Ombre à la craie, posée sur ce qui est déjà dessiné. */
  const CHALK = {
    egg: [[62, 40, 92], 0.42], down: [[172, 92, 14], 0.42], fur: [[128, 98, 104], 0.4],
    gold: [[120, 62, 10], 0.5], ribbon: [[92, 20, 60], 0.3], feather: [[112, 128, 170], 0.3],
    petal: [[90, 60, 110], 0.25],
  };
  const powders = {};
  function chalk(name) {
    const [rgb, force] = CHALK[name];
    return powders[name] || (powders[name] = powder(rgb, (u, v) => force * shade(u, v) + grain(u, v), 96));
  }
  function shadeOn(g, name, x, y, w, h) {
    g.save();
    g.globalCompositeOperation = "source-atop";
    g.drawImage(chalk(name), x, y, w, h);
    g.restore();
  }

  /* ---------------- Herbe & pâquerettes ----------------
     Chaque surface porte deux rangs de touffes, entre lesquels les œufs se
     nichent. Une touffe est une image toute faite, inclinée (lean) selon le vent
     et ce qui vient de la bousculer : bend, un ressort tous les STEP px. */
  const STEP = 12;
  const GREENS = [["#123f33", "#2c7a52", "#4c9c62"], ["#1d5a3d", "#46a35c", "#a3d977"]];   // rang du fond, de devant

  function lay(s) {
    Object.assign(s, {
      nav: !!s.el && s.el.matches(".nav"),
      age: 0,                                 // depuis que la carte est à l'écran : l'herbe pousse
      tufts: [[], []], flowers: [],
      bend: new Float32Array(2), push: new Float32Array(2), lean: new Float32Array(2), stir: 0,
      things: [],                             // ce qui est posé dessus
      stocked: false,                         // œufs déjà cachés
    });
  }

  function plant(s) {
    const wide = s.right - s.left, seed = s.seed;
    s.tufts = [1, 0.78].map((k, row) => {
      const h = Math.round(s.cap * k), list = [], bend = s.el ? s.round + h * 0.4 : 0;
      const sow = (from, to, span) => {       // span : demi-largeur du pied d'une touffe, en hauteurs de brin
        const n = Math.round((to - from) / h / span / 1.1);
        for (let i = 0; i < n; i++) {
          const id = list.length, u = from + (i + 0.2 + 0.6 * hash(id, seed + row)) * (to - from) / n;
          list.push({
            u, h, span, row, kind: Math.floor(hash(id, seed + 2 + row) * 8), flip: hash(id, seed + 4 + row) < 0.5 ? -1 : 1,
            size: 0.7 + 0.46 * noise(u * 0.03, seed * 7 + row), wait: hash(id, seed + 6 + row),
          });
        }
      };
      sow(0, bend, 0.35);                     // fines dans les coins, pour en suivre l'arrondi
      sow(bend, wide - bend, s.nav ? 1.8 : 0.8);
      sow(wide - bend, wide, 0.35);
      return list;
    });
    s.flowers = [];
    const gap = s.nav ? 20 : 24, r = s.nav ? 3 : s.el ? 5.8 : 7;
    for (let i = 0; (i + 1) * gap < wide; i++) {
      if (hash(i, seed + 8) > 0.72 * noise(i * 0.3, seed * 5)) continue;            // par petits groupes
      s.flowers.push({
        u: (i + 0.3 + 0.6 * hash(i, seed + 9)) * gap, h: s.cap * (0.66 + 0.42 * hash(i, seed + 10)),
        r: r * (0.88 + 0.26 * hash(i, seed + 11)), view: Math.floor(hash(i, seed + 12) * 3),
        turn: hash(i, seed + 13) - 0.5, wait: 0.55 + 0.45 * hash(i, seed + 14), front: hash(i, seed + 15) < 0.5,
      });
    }
  }

  function tuft({ h, span, row, kind }) {
    const half = h * (span + 0.42);
    return image(`herbe ${h} ${span} ${row} ${kind}`, half * 2, h * 1.2, half, h * 1.15, (g) => {
      const blades = Array.from({ length: Math.round(span * 36) }, () => ({
        x: rand(-span, span) * h, lean: rand(-0.5, 0.5), h: h * rand(0.5, 1), w: h * rand(0.07, 0.115), tip: Math.random(),
      }));
      for (const b of blades.sort((p, q) => q.h - p.h)) {
        const [dark, mid, light] = GREENS[row], fill = g.createLinearGradient(0, 0, 0, -b.h);
        const cx = b.x + b.lean * b.h * 0.12, tx = b.x + b.lean * b.h * 0.62;
        fill.addColorStop(0, dark);
        fill.addColorStop(0.55, mid);
        fill.addColorStop(1, b.tip > 0.35 ? light : mid);
        g.fillStyle = fill;
        g.beginPath();
        g.moveTo(b.x - b.w, h * 0.04);
        g.quadraticCurveTo(cx - b.w * 0.8, -b.h * 0.55, tx, -b.h);
        g.quadraticCurveTo(cx + b.w * 0.8, -b.h * 0.5, b.x + b.w, h * 0.04);
        g.fill();
      }
    }, 1);
  }
  function daisy(view) {                      // vue de plus ou moins haut
    const r = 7, tilt = [0.5, 0.64, 0.82][view];
    return image("pâquerette " + view, r * 2.5, r * 2.5, r * 1.25, r * 1.25, (g) => {
      g.scale(1, tilt);
      for (let i = 0; i < 28; i++) {          // 14 pétales dessous, 14 dessus, au bout rosé
        const under = i < 14, len = r * rand(0.94, 1.08), fill = g.createLinearGradient(0, 0, len, 0);
        fill.addColorStop(0.4, under ? "#e3e3ee" : "#fffdf8");
        fill.addColorStop(1, "#f6c3d3");
        g.save();
        g.rotate(((i + (under ? 0 : 0.5)) / 14) * TAU + rand(-0.06, 0.06));
        g.fillStyle = fill;
        softPath(g, [[r * 0.2, -r * 0.08], [len * 0.7, -r * 0.16], [len, -r * 0.06], [len, r * 0.06], [len * 0.7, r * 0.16], [r * 0.2, r * 0.08]]);
        g.fill();
        g.restore();
      }
      g.fillStyle = "#f3bd3a";
      disc(g, 0, -r * 0.05, r * 0.36);
      g.fillStyle = "#ffdf7a";
      disc(g, -r * 0.08, -r * 0.14, r * 0.2, r * 0.18);
      shadeOn(g, "petal", -r * 1.1, -r * 1.1, r * 2.2, r * 2.2);
    });
  }

  /* Inclinaison de l'herbe : une brise continue, des rafales qui passent, et les
     bousculades. */
  function blow(s) {
    for (let i = 0; i < s.lean.length; i++) {
      const p = i * STEP + s.seed * 400, gust = 0.2 * smooth(noise(p * 0.0045 - time * 0.00052, 3.5) * 2.6 - 1.3);
      s.lean[i] = 0.06 * Math.sin(p * 0.013 + time * 0.0013) + 0.04 * Math.sin(p * 0.037 - time * 0.0023) + gust + s.bend[i];
    }
  }
  function leanAt(s, x) {
    const f = clamp((x - s.left) / STEP, 0, s.lean.length - 1.001), i = Math.floor(f);
    return mix(s.lean[i], s.lean[i + 1], f - i);
  }
  /* Bouscule l'herbe autour de x : elle s'écarte (spread) ou se couche d'un côté (side). */
  function brush(s, x, reach, spread, side = 0) {
    s.shaken = true;
    const n = s.push.length, i0 = Math.floor((x - reach - s.left) / STEP), i1 = Math.ceil((x + reach - s.left) / STEP);
    for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
      const d = (s.left + i * STEP - x) / reach, k = 1 - Math.abs(d);
      if (k > 0) s.push[i] += (Math.sign(d) * spread + side) * k;
    }
  }
  function sway(s, dt) {
    const x = clamp(ptr.x, s.left, s.right), high = Math.abs(ptr.y - baseY(s, x) + s.cap * 0.5);
    if (ptr.inside && high < 44 && Math.abs(x - ptr.x) < 50) {
      const k = 1 - high / 44;
      brush(s, ptr.x, 58, 0.02 * k * dt, clamp(ptr.vx, -30, 30) * 0.0052 * k);
    }
    else if (s.stir === 0 && !s.shaken) return;                  // rien ne l'a touchée
    let stir = 0;
    for (let i = 0; i < s.bend.length; i++) {
      s.push[i] = (s.push[i] - s.bend[i] * 0.05 * dt) * Math.pow(0.9, dt);
      s.bend[i] = clamp(s.bend[i] + s.push[i] * dt, -1.3, 1.3);
      stir = Math.max(stir, Math.abs(s.bend[i]) + Math.abs(s.push[i]) * 4);
    }
    s.stir = stir < 0.003 ? 0 : stir;
    s.shaken = false;
  }

  const rise = (s, wait) => pop((s.age - wait * 70) / 62);      // la pousse, de 0 à 1

  function drawTufts(s, row) {
    const { g } = s, m = g.getTransform(), inner = s.edgeL + s.round, outer = s.edgeR - s.round;
    const laid = row ? s.things.filter((o) => o.heavy).map((o) => [o.x, 17, 0.34]) : [];    // l'herbe se couche devant un œuf
    if (row && rabbit.s === s) laid.push([rabbit.x, 21, 0.36 * rabbit.up]);                 // et devant le lapin
    for (const t of s.tufts[row]) {
      const x = s.left + t.u, end = s.el ? Math.min(t.u, s.right - x) : 99, corner = x < inner || x > outer;
      let up = t.size * rise(s, t.wait) * Math.min(1, 0.4 + end / 26);
      let lean = leanAt(s, x);
      for (const [at, reach, k] of laid) {
        const d = (x - at) / reach;
        if (Math.abs(d) < 1) { up *= 1 - k * (1 - d * d); lean += d * k; }
      }
      if (up < 0.04) continue;
      const k = up / Math.sqrt(1 + lean * lean), wide = t.flip * Math.min(1, up, (end + 3) / t.h / t.span);
      const slope = corner ? (baseY(s, x + 1) - baseY(s, x - 1)) / 2 : s.slope;      // le pied suit l'arête, même dans les coins
      g.setTransform(m.a * wide, m.d * wide * slope, -m.a * lean * k, m.d * k, m.e + m.a * x, m.f + m.d * (baseY(s, x) + 1));
      if (t.dpr !== devicePixelRatio) { t.dpr = devicePixelRatio; t.image = tuft(t); }
      stamp(g, t.image);
    }
    g.setTransform(m);
  }

  /* Efface ce qui dépasserait sous l'arête de la carte. */
  function trim(s) {
    const { g } = s, end = s.edgeR + 20;
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.moveTo(s.edgeL - 20, 9999);
    for (let x = s.edgeL - 20; x <= end; x += x > s.edgeL + s.round && x < s.edgeR - s.round - 2 ? s.edgeR - s.round - x : 1) g.lineTo(x, baseY(s, x) + 1);
    g.lineTo(end, 9999);
    g.fill();
    g.globalCompositeOperation = "source-over";
  }

  function headOf(s, f) {                     // tête d'une pâquerette : place, inclinaison, ouverture
    const x = s.left + f.u, up = rise(s, f.wait), lean = leanAt(s, x) * 0.9, k = (f.h * up) / Math.sqrt(1 + lean * lean);
    return { x: x + lean * k, y: baseY(s, x) - k, foot: x, lean, up };
  }
  function drawFlowers(s, front) {
    const hides = (f) => s.things.some((o) => !o.bit && Math.abs(o.x - s.left - f.u) < 23);   // elle passe derrière les œufs et les poussins
    const { g } = s, list = s.flowers.filter((f) => (f.front && !hides(f)) === front).map((f) => [f, headOf(s, f)]);
    g.strokeStyle = "#5fae62";
    g.lineWidth = s.nav ? 0.8 : 1.3;
    g.beginPath();
    for (const [, h] of list) {
      g.moveTo(h.foot, baseY(s, h.foot));
      g.quadraticCurveTo(h.foot, (baseY(s, h.foot) + h.y) / 2, h.x, h.y);
    }
    g.stroke();
    for (const [f, h] of list) {
      if (h.up < 0.05) continue;
      g.save();
      g.translate(h.x, h.y);
      g.rotate(h.lean * 0.7 + f.turn * 0.7);
      g.scale((f.r / 7) * h.up, (f.r / 7) * h.up);
      stamp(g, daisy(f.view));
      g.restore();
    }
  }

  /* ---------------- Œufs : dessin ----------------
     Une coquille de demi-largeur 1. t : hauteur, de -1 (gros bout, en bas) à 1. */
  const EGG = 12.5, LONG = 1.3;               // demi-largeur en px ; demi-hauteur, en demi-largeurs
  const girth = (t) => 0.985 * Math.sqrt(Math.max(0, 1 - t * t) / (1 + 0.26 * t));
  const SHELL = Array.from({ length: 72 }, (_, i) => {
    const t = Math.cos((i / 72) * TAU);
    return [Math.sign(Math.sin((i / 72) * TAU)) * girth(t), -t * LONG];
  });
  function outline(g, r) {
    g.beginPath();
    SHELL.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x * r, y * r));
    g.closePath();
  }
  /* un point de la coquille (longitude, hauteur), vue d'un peu plus haut qu'elle */
  function onShell(lon, t) {
    const l = clamp(lon, -1.57, 1.57), R = girth(t);
    return [R * Math.sin(l) * (Math.abs(lon) > 1.57 ? 1.08 : 1), -t * LONG + 0.17 * R * Math.cos(l)];
  }

  const COLORS = {
    ciel: "#86c8e8", lilas: "#b5a1ec", rose: "#f19cc0", jaune: "#f6d16b", menthe: "#8fd6aa", corail: "#f28e6e",
    creme: "#f7eddd", blanc: "#fdfbf6", prune: "#7d62c4", bleu: "#4c86c6", vert: "#4aa871", framboise: "#d95f8f",
  };
  const PAINTS = [                            // motif, fond, couleurs
    ["zigzag", "ciel", "blanc", "corail"], ["pois", "rose", "blanc"], ["fleurs", "lilas", "prune", "blanc"],
    ["rayures", "jaune", "blanc", "corail"], ["vagues", "menthe", "blanc", "vert"], ["losanges", "creme", "framboise", "ciel"],
    ["mouchete", "ciel", "bleu"], ["zigzag", "corail", "creme", "prune"], ["fleurs", "creme", "menthe", "blanc"],
    ["vagues", "lilas", "jaune", "prune"], ["rayures", "rose", "creme", "framboise"], ["pois", "menthe", "jaune"],
  ];
  function paintShell(g, r, paint) {
    const [motif, ...names] = PAINTS[paint], [base, a, b] = names.map((n) => COLORS[n]);
    g.save();
    g.scale(r, r);
    outline(g, 1);
    g.clip();
    g.lineJoin = "round";
    g.fillStyle = base;
    g.fillRect(-2, -2, 4, 4);
    const along = (f, back) => {              // suit la coquille d'un bord à l'autre
      for (let i = 0; i <= 72; i++) { const lon = (back ? -1 : 1) * (-1.62 + (i / 72) * 3.24); g.lineTo(...onShell(lon, f(lon))); }
    };
    const band = (t0, t1, color) => { g.beginPath(); along(() => t0); along(() => t1, true); g.closePath(); g.fillStyle = color; g.fill(); };
    const line = (f, width, color) => { g.beginPath(); along(f); g.lineWidth = width; g.strokeStyle = color; g.stroke(); };
    const zig = (n, amp, t, turn = 0) => (lon) => t + amp * (Math.abs(((((lon + turn) / TAU) * n % 1) + 1) % 1 * 2 - 1) * 2 - 1);
    const wave = (n, amp, t, turn = 0) => (lon) => t + amp * Math.sin((lon + turn) * n);
    const ring = (n, t, turn, each) => {      // n motifs répartis autour de la coquille
      for (let i = 0; i < n; i++) {
        const lon = ((i / n) * TAU + turn + Math.PI) % TAU - Math.PI, k = Math.cos(lon);
        if (k > 0.05) each(...onShell(lon, t), k);
      }
    };
    const dots = (n, t, size, color, turn = 0) => ring(n, t, turn, (x, y, k) => { g.fillStyle = color; disc(g, x, y, size * k, size); });
    ({
      zigzag() {
        band(0.3, -0.42, a); line(zig(9, 0.17, -0.06), 0.15, b); line(() => 0.42, 0.06, a); line(() => -0.55, 0.06, a);
        dots(9, 0.62, 0.085, a); dots(9, -0.76, 0.08, a, 0.3);
      },
      pois() { [4, 8, 9, 10, 9, 5].forEach((n, i) => dots(n, 0.82 - i * 0.33, 0.125, a, (i % 2) * 0.35 + 0.1)); },
      vagues() {
        band(0.16, -0.3, a); line(wave(7, 0.09, -0.07), 0.1, b); line(wave(7, 0.09, 0.42), 0.1, a);
        line(wave(7, 0.09, -0.58, 0.4), 0.1, a); dots(5, 0.74, 0.08, b, 0.2);
      },
      rayures() { band(0.66, 0.5, a); band(0.36, -0.02, b); line(() => 0.17, 0.07, a); band(-0.18, -0.3, a); band(-0.5, -0.74, b); },
      fleurs() {
        band(0.32, -0.46, a); line(() => 0.42, 0.055, b); line(() => -0.58, 0.055, b);
        dots(10, 0.6, 0.065, b); dots(10, -0.76, 0.065, b);
        ring(6, -0.07, 0.12, (x, y, k) => {
          g.fillStyle = b;
          for (let p = 0; p < 6; p++) disc(g, x + Math.cos(p * 1.047 + 0.3) * 0.155 * k, y + Math.sin(p * 1.047 + 0.3) * 0.155, 0.105 * k, 0.105);
          g.fillStyle = COLORS.jaune;
          disc(g, x, y, 0.09 * k, 0.09);
        });
      },
      losanges() {
        line(zig(8, 0.26, -0.05), 0.09, a); line(zig(8, 0.26, -0.05, TAU / 16), 0.09, a); dots(16, -0.05, 0.085, b);
        line(() => 0.4, 0.07, b); line(() => -0.5, 0.07, b); dots(7, 0.62, 0.08, a); dots(8, -0.72, 0.08, a);
      },
      mouchete() {
        g.fillStyle = a;
        for (let i = 0; i < 70; i++) {
          const [x, y] = onShell(rand(-1.5, 1.5), rand(-0.95, 0.95)), size = 0.02 + 0.07 * Math.random() ** 2;
          disc(g, x, y, size * 1.3, size, i);
        }
      },
    })[motif]();
    g.restore();
  }
  const eggImage = (paint) => image("œuf " + paint, 28, 36, 14, 18, (g) => paintShell(g, EGG, paint));

  /* ombre et reflet : ils restent en place quand l'œuf tourne */
  const eggLight = () => image("lumière", 36, 36, 18, 18, (g) => {
    g.drawImage(chalk("egg"), -EGG * LONG, -EGG * LONG, EGG * LONG * 2, EGG * LONG * 2);
    const glow = g.createRadialGradient(-5.3, -7.8, 0, -5.3, -7.8, 10.6);
    glow.addColorStop(0, "rgba(255,255,255,0.38)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = glow;
    g.fillRect(-18, -18, 36, 36);
  });

  /* Là où la coquille se fend : une ligne en dents de scie. */
  const CUT = 0.1;
  const tooth = (lon) => CUT + 0.1 * (Math.abs((((lon / TAU) * 11 % 1) + 1) % 1 * 2 - 1) * 2 - 1);
  function crackLine(g, front, reach = 1.57) {
    for (let i = 0; i <= 44; i++) {
      const lon = (-1 + i / 22) * reach, t = tooth(lon), R = girth(t) * 1.01;
      g.lineTo(R * Math.sin(lon) * EGG, (-t * LONG + (front ? 0.17 : -0.17) * R * Math.cos(lon)) * EGG);
    }
  }
  function halfShell(paint, top) {            // le haut sert de chapeau, le bas reste dans l'herbe
    return image(`coquille ${paint} ${top}`, 30, 38, 15, 19, (g) => {
      if (!top) {                             // l'intérieur, qu'on voit derrière le bord
        g.beginPath();
        crackLine(g, false);
        g.lineTo(EGG, -CUT * LONG * EGG + 3);
        g.lineTo(-EGG, -CUT * LONG * EGG + 3);
        g.fillStyle = "#cdbfa8";
        g.fill();
      }
      g.save();
      g.beginPath();
      crackLine(g, true);
      for (const [x, y] of [[40, 0], [40, 40], [-40, 40], [-40, 0]]) g.lineTo(x, top ? -y : y);
      g.clip();
      paintShell(g, EGG, paint);
      g.restore();
      g.save();
      outline(g, EGG);
      g.clip();
      g.beginPath();
      crackLine(g, true);
      g.strokeStyle = "#fffaf0";
      g.lineWidth = 0.95;
      g.lineJoin = "round";
      g.stroke();
      g.restore();
      shadeOn(g, "egg", -EGG * 1.1, -EGG * 1.4, EGG * 2.2, EGG * 2.8);
    });
  }

  function drawEgg(g, e) {
    const turn = e.rot + e.shake, r = EGG;
    g.save();
    g.translate(e.x, e.y);
    g.scale(e.size, e.size);
    g.rotate(turn);
    g.translate(0, -HEART * r);
    stamp(g, eggImage(e.paint));
    outline(g, r);
    g.clip();
    g.rotate(-turn);
    stamp(g, eggLight());
    g.rotate(turn);
    if (e.crack > 0) {
      g.lineJoin = "round";
      for (const [color, width, dy] of [["rgba(255,250,240,0.8)", 1.7, 0.5], ["#4a3550", 0.9, 0]]) {
        g.save();
        g.translate(0, dy);
        g.beginPath();
        crackLine(g, true, 1.57 * e.crack);
        g.strokeStyle = color;
        g.lineWidth = width;
        g.stroke();
        g.restore();
      }
    }
    g.restore();
  }

  /* ---------------- Œufs : mouvement ----------------
     Un œuf roule comme un vrai : son centre de gravité monte et descend selon le
     côté sur lequel il repose, alors il se balance, puis l'herbe l'arrête. */
  const eggs = [], shells = [], bits = [], chicks = [];
  let held = null;                            // œuf ou poussin en main

  const HEART = (() => {                      // centre de gravité, un peu plus bas que le milieu
    let sum = 0, all = 0;
    for (let t = -1; t <= 1; t += 0.01) { const w = girth(t) ** 2; sum += t * w; all += w; }
    return (-sum / all) * LONG;
  })();
  function height(rot) {                      // du centre de gravité au point le plus bas
    const s = Math.sin(rot), c = Math.cos(rot);
    let low = 0;
    for (const [x, y] of SHELL) low = Math.max(low, x * s + (y - HEART) * c);
    return low;
  }
  /* ce qui est posé reste sur sa carte, même si la fenêtre rétrécit */
  const within = (o) => clamp(o.u, 14, o.s.edgeR - o.s.edgeL - 14);
  /* le bas de ce qui est posé : au ras de l'arête sur une carte, dans l'herbe au sol */
  const floorY = (s, x) => baseY(s, x) - (s.el ? 1 : 7);
  const fragile = () => clamp(H * 0.22, 140, 240);                  // hauteur de chute qui casse

  function layEgg(o) {
    const e = {
      paint: Math.floor(Math.random() * PAINTS.length), s: null, u: 0, x: 0, y: 0, vx: 0, vy: 0,
      rot: 0, spin: 0, shake: 0, size: 1, peak: 0, still: false, hatch: 0, crack: 0, busy: true, heavy: true, ...o,
    };
    const others = eggs.map((q) => q.paint);                         // pas deux fois le même tant qu'il en reste
    for (let i = 0; i < 9 && others.includes(e.paint); i++) e.paint = (e.paint + 5) % PAINTS.length;
    eggs.push(e);
    return e;
  }
  /* n'y a-t-il ni texte ni bouton juste au-dessus d'une carte, à cet endroit ? */
  function clear(s, u, half, high) {
    let block = s.el;
    while (block && block.parentElement && !block.parentElement.matches("section")) block = block.parentElement;
    const above = block && block.previousElementSibling;
    if (!above) return true;
    const range = document.createRange(), x = s.edgeL + u, y = baseY(s, x) - stage.at({ clientX: 0, clientY: 0 })[1];
    range.selectNodeContents(above);
    return [...range.getClientRects()].every((r) => r.right < x - half || r.left > x + half || r.bottom < y - high || r.top > y);
  }
  /* place libre sur une surface, loin des bords et de ce qui s'y trouve déjà */
  function spotOn(s, apart = 64) {
    const a = s.el ? 38 : 26, b = s.edgeR - s.edgeL - (s.el ? 38 : 80);
    for (let i = 0; i < 12 && b > a; i++) {
      const u = rand(a, b);
      if ([...eggs, ...shells, rabbit].every((o) => o.s !== s || Math.abs(o.u - u) > apart) && clear(s, u, 20, 34)) return u;
    }
    return null;
  }
  /* les cloches sont déjà passées : des œufs attendent dans l'herbe */
  function stock(s) {
    s.stocked = true;
    if (s.nav || (s.el && s.el.id === "terminal")) return;
    for (let n = s.right - s.left > 620 ? 2 : 1; n > 0; n--) {
      const u = spotOn(s, 120), tilt = Math.random() < 0.6 ? rand(1.2, 1.9) : rand(0.1, 0.9);
      if (u !== null) layEgg({ s, u, rot: tilt * pick([-1, 1]), size: 0, still: true });
    }
  }

  function landing(x, y0, y1) {               // première surface rencontrée entre deux hauteurs
    let hit = null, top = Infinity;
    for (const s of surfaces) {
      const edge = s.el ? s.round * 0.5 : -99;
      if (s.nav || !s.live || s.alpha < 0.9 || x < s.edgeL + edge || x > s.edgeR - edge) continue;
      const y = floorY(s, x);
      if (y < top && y1 >= y && (y0 <= y + 2 || !s.el)) { hit = s; top = y; }
    }
    return hit;
  }

  function fly(e, dt) {
    const y0 = e.y + height(e.rot) * EGG;
    e.vy += 0.5 * dt;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.rot += e.spin * dt;
    if (e.x < EGG || e.x > W - EGG) { e.x = clamp(e.x, EGG, W - EGG); e.vx *= -0.5; }
    e.peak = Math.min(e.peak, e.y);
    const s = landing(e.x, y0, e.y + height(e.rot) * EGG);
    if (!s) return;
    const h = height(e.rot) * EGG, drop = floorY(s, e.x) - h - e.peak;
    e.y = floorY(s, e.x) - h;
    brush(s, e.x, 34, 0.03 * Math.min(6, e.vy));
    if (e.vy > 2.4 && drop <= fragile()) {    // l'herbe amortit : un petit rebond
      e.vy *= -0.28;
      e.vx *= 0.75;
      e.spin = mix(e.spin, e.vx / h, 0.6) + rand(-0.03, 0.03);
      e.peak = e.y;
      return;
    }
    e.s = s;
    e.u = e.x - s.edgeL;
    e.spin = e.vx / h;
    if (drop > fragile()) burst(e);
  }

  function roll(e, dt) {
    const { s } = e, h = height(e.rot), lean = (height(e.rot + 0.12) - height(e.rot - 0.12)) / 0.24;
    const slope = (baseY(s, e.x + 3) - baseY(s, e.x - 3)) / 6;
    const pull = slope * h - lean, mass = 0.54 + h * h + lean * lean, k = (0.5 / EGG / mass) * dt;
    if (Math.abs(e.spin) < 0.006 && Math.abs(pull) < 0.13) { e.still = true; e.spin = 0; return; }
    e.spin += pull * k;
    e.spin -= Math.sign(e.spin) * Math.min(Math.abs(e.spin), 0.07 * k);     // l'herbe freine
    e.spin *= Math.pow(0.965, dt);
    const dx = e.spin * h * EGG * dt;
    e.rot += e.spin * dt;
    e.u += dx;
    if (Math.abs(dx) > 0.3) brush(s, e.x, 26, 0.004 * Math.abs(dx), 0.012 * dx);
    if (!s.el) {
      if (e.u < EGG || e.u > W - EGG) { e.u = clamp(e.u, EGG, W - EGG); e.spin *= -0.5; }
    } else if (e.u < s.round * 0.4 || e.u > s.edgeR - s.edgeL - s.round * 0.4) {
      Object.assign(e, { s: null, vx: e.spin * h * EGG, vy: 0.4, peak: e.y });   // il tombe du bord
    }
  }

  function moveEggs(dt) {
    for (const e of [...eggs]) {
      if (e.s && !surfaces.includes(e.s)) { eggs.splice(eggs.indexOf(e), 1); continue; }   // carte disparue
      e.size += (1 - e.size) * ease(0.1, dt);
      if (e === held) continue;
      e.busy = !e.s || !e.still || e.hatch > 0 || e.size < 0.98;
      if (!e.s) { fly(e, dt); continue; }
      if (e.still) e.u = within(e);
      e.x = e.s.edgeL + e.u;
      if (e.hatch) hatch(e, dt);
      else if (!e.still) roll(e, dt);
      if (e.s) e.y = floorY(e.s, e.s.edgeL + e.u) - height(e.rot) * EGG;
    }
    for (const a of eggs) for (const b of eggs) {                  // deux œufs se poussent
      if (a === b || !a.s || a.s !== b.s || a.u > b.u) continue;
      const over = EGG * 2.2 - (b.u - a.u);
      if (over <= 0) continue;
      a.u -= over / 2;
      b.u += over / 2;
      [a.spin, b.spin] = [Math.min(a.spin, b.spin * 0.7), Math.max(b.spin, a.spin * 0.7)];
      a.still = b.still = false;
    }
  }

  /* ---------------- Éclosion ---------------- */
  function hatch(e, dt) {                     // il se redresse, tremble trois fois et se fend
    e.hatch += dt;
    const t = e.hatch / 66, knock = Math.max(0, Math.sin(t * 9.4));
    e.rot = Math.atan2(Math.sin(e.rot), Math.cos(e.rot)) * (1 - ease(0.13, dt));
    e.shake = Math.sin(e.hatch * 1.3) * 0.15 * knock;
    e.crack = Math.max(e.crack, Math.min(1, t * 1.15) * (knock > 0.5 ? 1 : 0));
    if (knock > 0.8) brush(e.s, e.x, 24, 0.006 * dt);
    if (t >= 1) burst(e);
  }
  function burst(e) {
    eggs.splice(eggs.indexOf(e), 1);
    const rot = Math.atan2(Math.sin(e.rot), Math.cos(e.rot));
    shells.push({ s: e.s, u: e.u, x: e.x, y: 0, paint: e.paint, rot: clamp(rot, -0.45, 0.45), age: 0 });
    for (let i = 0; i < 9; i++) {
      const a = rand(-2.9, -0.25), v = rand(1.2, 3.6);
      bits.push({
        x: e.x + Math.cos(a) * 7, y: e.y + Math.sin(a) * 7, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.6,
        size: rand(1.6, 3.4), rot: rand(0, TAU), spin: rand(-0.3, 0.3), life: rand(1, 1.5),
        color: COLORS[pick(PAINTS[e.paint].slice(1))], s: null, bit: true,
      });
    }
    chicks.push({
      paint: e.paint, s: e.s, u: e.u, x: e.x, y: e.y, vx: 0, vy: -3.4, up: 5,
      age: 0, size: 0.5, yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, run: 0, sit: 0, dip: 0, flap: 0,
      blink: 40, pace: rand(1.9, 2.8), heed: 0, going: false, goal: null, act: "", wait: 60, busy: true,
    });
    brush(e.s, e.x, 34, 0.12);
    const tooMany = chicks.filter((c) => !c.leaving).slice(0, -(W > 700 ? 8 : 5));
    for (const c of tooMany) c.leaving = c.x < W / 2 ? -1 : 1;     // le plus ancien s'en va
  }
  function moveBits(dt) {
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i], y0 = b.y;
      b.life -= 0.006 * dt;
      if (b.life <= 0 || (b.s && !surfaces.includes(b.s))) { bits.splice(i, 1); continue; }
      if (b.s) { b.x = b.s.edgeL + b.u; b.y = floorY(b.s, b.x) - 2; continue; }
      b.vy += 0.3 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      b.s = b.vy > 0 ? landing(b.x, y0, b.y) : null;         // retombé dans l'herbe
      if (b.s) b.u = b.x - b.s.edgeL;
    }
    for (let i = shells.length - 1; i >= 0; i--) {
      const o = shells[i];
      o.age += dt;
      if (o.age > 2100 || !surfaces.includes(o.s)) { shells.splice(i, 1); continue; }   // 35 s
      o.rot += (Math.sin(o.age * 0.16) * 0.3 * Math.exp(-o.age / 40) - o.rot * 0.04) * 0.4 * dt;
      o.x = o.s.edgeL + (o.u = within(o));
      o.y = floorY(o.s, o.x) - EGG * 1.12;
      o.busy = o.age < 90 || o.age > 2020;
    }
  }
  function drawShell(g, o) {
    g.save();
    g.globalAlpha = clamp((2100 - o.age) / 70, 0, 1);
    g.translate(o.x, o.y + EGG);
    g.rotate(o.rot);
    g.translate(0, -EGG);
    stamp(g, halfShell(o.paint, false));
    g.restore();
  }
  function drawBit(g, b) {
    g.save();
    g.globalAlpha = Math.min(1, b.life * 3);
    g.translate(b.x, b.y);
    g.rotate(b.rot);
    g.fillStyle = b.color;
    g.beginPath();
    g.moveTo(-b.size, b.size * 0.6);
    g.lineTo(b.size * 0.2, -b.size);
    g.lineTo(b.size, b.size * 0.7);
    g.fill();
    g.restore();
  }

  /* ---------------- Poussins : dessin ----------------
     Corps et tête sont deux boules ; ailes, yeux et bec glissent dessus quand il
     tourne la tête. Origine : le sol, entre ses pattes. */
  const BODY = 11.5, HEAD = 9.2;
  const DOWN = ["#f8d25a", "#ffe796", "#e9b23c"];                   // duvet : moyen, clair, foncé
  function fluff(name, r) {                   // boule de duvet, avec des petits poils tout autour
    return image(name, r * 2.7, r * 2.7, r * 1.35, r * 1.35, (g) => {
      g.lineCap = "round";
      g.lineWidth = r * 0.045;
      for (let i = 0; i < 420; i++) {
        const a = rand(0, TAU), b = a + rand(-0.25, 0.25), q = r * (1 + 0.13 * Math.random() ** 2);
        g.strokeStyle = DOWN[i % 4 % 3];
        g.beginPath();
        g.moveTo(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
        g.lineTo(Math.cos(b) * q, Math.sin(b) * q);
        g.stroke();
      }
      g.fillStyle = DOWN[0];
      disc(g, 0, 0, r * 0.97);
      const glow = g.createRadialGradient(-r * 0.35, -r * 0.45, 0, -r * 0.35, -r * 0.45, r * 1.1);
      glow.addColorStop(0, "rgba(255,240,178,0.85)");
      glow.addColorStop(1, "rgba(255,240,178,0)");
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = glow;
      g.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
      g.globalAlpha = 0.35;
      g.lineWidth = r * 0.035;
      for (let i = 0; i < 120; i++) {
        const a = rand(0, TAU), d = Math.sqrt(Math.random()) * r * 0.9, x = Math.cos(a) * d, y = Math.sin(a) * d;
        g.strokeStyle = DOWN[1 + (i % 2)];
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x * 1.12 + r * 0.02, y + r * 0.12);
        g.stroke();
      }
      g.globalAlpha = 1;
      shadeOn(g, "down", -r * 1.05, -r * 1.05, r * 2.1, r * 2.1);
    });
  }

  function drawChick(g, c) {
    const r = BODY, R = HEAD, s = Math.sin(c.yaw), co = Math.cos(c.yaw), air = !c.s || c.up > 1;
    const by = -r * 0.5 * (1 - c.sit) - r * 0.86 + Math.sin(time * 0.004 + c.pace * 9) * 0.2, forth = s < 0 ? -1 : 1;
    g.save();
    g.translate(c.x, c.y - Math.abs(Math.sin(c.run)) * 1.7 * c.trot);
    g.scale(c.size, c.size);

    g.strokeStyle = "#e8813a";                // pattes
    g.lineCap = g.lineJoin = "round";
    for (const side of [-1, 1]) {
      const hip = side * r * 0.32 * (0.35 + 0.65 * co), phase = c.run + (side > 0 ? 0 : Math.PI);
      const x = hip * 1.1 + Math.sin(phase) * r * 0.42 * Math.abs(s) * c.trot;
      const y = air ? r * 0.12 : -Math.max(0, Math.cos(phase)) * r * 0.26 * c.trot;
      g.lineWidth = r * 0.13;
      g.beginPath();
      g.moveTo(hip, by + r * 0.7);
      g.lineTo(x, y);
      for (const q of [-0.32, 0, 0.32]) {
        g.moveTo(x, y);
        g.lineTo(x + (s * 0.34 + q * co) * r, y + (air ? 0.28 : q ? 0.03 : 0.1) * r);
      }
      g.stroke();
    }
    if (Math.abs(s) > 0.15) {                 // queue
      g.fillStyle = DOWN[2];
      softPath(g, [[-0.75, -0.1], [-1.45, -0.5], [-1.32, -0.05], [-0.8, 0.35]].map(([x, y]) => [x * s * r, by + y * r]));
      g.fill();
    }
    const wings = [-1, 1].map((side) => ({ side, z: Math.cos(side * 1.25 + c.yaw) }));
    const wing = ({ side, z }) => {
      if (z < -0.35) return;
      const w = r * (0.2 + 0.3 * Math.max(0, z));
      g.save();
      g.translate(Math.sin(side * 1.25 + c.yaw) * r * 0.93, by - r * 0.12);
      g.rotate(-side * (0.18 + c.flap * 1.7) * (1 - 0.4 * Math.abs(s)) + (z > 0.5 ? s * 0.35 : 0));
      g.fillStyle = z > 0.6 ? "#efbf45" : "#f2c64c";
      softPath(g, [[-w, -r * 0.3], [w, -r * 0.3], [w * 1.05, r * 0.2], [w * 0.2, r * 0.62], [-w * 0.9, r * 0.32]]);
      g.fill();
      g.restore();
    };
    g.save();
    g.translate(0, by);
    g.scale(1 + 0.1 * Math.abs(s), 1);
    stamp(g, fluff("corps", r));
    g.restore();
    wings.filter((w) => w.z <= 0.6).forEach(wing);
    wings.filter((w) => w.z > 0.6).forEach(wing);

    /* tête ; dip : il picore */
    const pitch = c.pitch + c.dip * 0.8;
    g.translate(mix(s * r * 0.42, forth * r * 1.02, c.dip), mix(by - r * 1.05 + c.pitch * r * 0.12, -r * 0.62, c.dip));
    stamp(g, fluff("tête", R));
    const on = (lon, lat) => [Math.sin(lon + c.yaw) * Math.cos(lat) * R * 0.95, Math.sin(lat + pitch) * R * 0.95, Math.cos(lon + c.yaw)];
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.95, 0.32);
      g.fillStyle = "rgba(240,128,70,0.34)";
      if (z > 0.1) disc(g, x, y, R * 0.2 * z, R * 0.15);
    }
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.56, -0.06);
      if (z < 0.08) continue;
      if (c.blink < 0 || c.sit > 0.8) {       // il cligne des yeux, ou il dort
        g.strokeStyle = "#2d3139";
        g.lineWidth = R * 0.1;
        g.beginPath();
        g.arc(x, y - R * 0.05, R * 0.13, 0.3, Math.PI - 0.3);
        g.stroke();
        continue;
      }
      g.fillStyle = "#2d3139";
      disc(g, x, y, R * 0.135 * Math.min(1, z + 0.12), R * 0.155);
      g.fillStyle = "rgba(255,255,255,0.9)";
      disc(g, x - R * 0.04, y - R * 0.06, R * 0.045);
    }
    /* bec : un petit cône qui sort de la tête */
    const [x, y] = on(0, 0.2), tx = x + s * R * 0.52, ty = y + (pitch * 0.5 + 0.05) * R, w = R * 0.19, aside = Math.abs(s) > 0.12;
    g.fillStyle = "#f0893c";
    g.beginPath();
    g.moveTo(x - w * 1.15 * co, y);
    g.quadraticCurveTo(x, y - w * 1.25, x + w * 1.15 * co, y);
    g.lineTo(x, y + w);
    if (aside) {
      g.moveTo(x, y - w);
      g.quadraticCurveTo((x + tx) / 2, y - w * 0.8, tx, ty);
      g.quadraticCurveTo((x + tx) / 2, y + w * 0.8, x, y + w * 0.85);
    }
    g.fill();
    g.strokeStyle = "#c9612a";
    g.lineWidth = R * 0.05;
    g.beginPath();
    g.moveTo(x - w * co * (1 - Math.abs(s)), y + w * 0.1);
    g.quadraticCurveTo(x, y + w * 0.3, aside ? tx * 0.92 + x * 0.08 : x + w * co, aside ? ty : y + w * 0.1);
    g.stroke();
    /* chapeau : le haut de sa coquille */
    g.rotate(-s * 0.2 + 0.08 + c.dip * forth * 0.5);
    g.translate(-s * R * 0.1, -R * 0.6 + pitch * R * 0.25);
    g.scale(0.74, 0.74);
    g.translate(0, r * 0.2);
    stamp(g, halfShell(c.paint, true));
    g.restore();
  }

  /* ---------------- Poussins : vie ----------------
     À peine né, il s'ébroue, puis descend dans l'herbe du bas. Là, il suit la
     souris, comme il suivrait sa mère ; quand elle ne bouge plus, il picore, se
     promène et s'endort. */
  let lastMove = -1e9;
  function moveChicks(dt) {
    const awake = ptr.inside && time - lastMove < 6000;
    /* chacun sa place, de part et d'autre de la souris, le plus proche devant */
    const rank = { [-1]: 0, 1: 0 };
    const pack = chicks.filter((c) => c.s === ground && !c.leaving && c !== held);
    for (const c of pack.sort((a, b) => Math.abs(a.u - ptr.x) - Math.abs(b.u - ptr.x))) {
      const spot = (side) => ptr.x + side * (24 + 27 * rank[side]);
      let side = c.u < ptr.x ? -1 : 1;
      if (spot(side) < 16 || spot(side) > W - 16) side = -side;
      c.slot = clamp(spot(side), 16, W - 16);
      rank[side]++;
    }
    for (let i = chicks.length - 1; i >= 0; i--) {
      const c = chicks[i];
      c.age += dt;
      c.size = 0.5 + 0.5 * pop(c.age / 24);
      c.blink -= dt;
      if (c.blink < -7) c.blink = rand(80, 320);
      if (c.s && !surfaces.includes(c.s)) c.s = null;
      if (c === held || !c.s) hover(c, dt);
      else if (c.s.el || c.age < 70) wake(c, dt);
      else roam(c, dt, awake);
      c.yaw += (c.toYaw - c.yaw) * ease(0.17, dt);
      c.pitch += (c.toPitch - c.pitch) * ease(0.17, dt);
      c.trot = clamp(Math.abs(c.vx) / 1.1, 0, 1) * (c.s ? 1 : 0);
      c.busy = !c.s || c.age < 90 || c.up > 0 || c.trot > 0.02 || c.dip > 0.01 || c.blink < 0 || Math.abs(c.toYaw - c.yaw) + Math.abs(c.toPitch - c.pitch) > 0.02;
      if (c.leaving && (c.u < -40 || c.u > W + 40)) chicks.splice(i, 1);
    }
  }
  function lookAt(c, x, y) {
    const dx = x - c.x, dy = y - c.y + 27, near = Math.hypot(dx, dy) + 80;
    c.toYaw = dx / near;
    c.toPitch = 0.75 * dy / near;
  }
  function hop(c, dt) {                       // petits sauts sur place
    if (c.up > 0 || c.vy < 0) {
      c.vy += 0.42 * dt;
      c.up = Math.max(0, c.up - c.vy * dt);
      if (!c.up) c.vy = 0;
    }
    c.flap += ((c.up > 1 ? 0.5 + 0.5 * Math.sin(time * 0.05) : 0) - c.flap) * ease(0.4, dt);
    c.x = c.s.edgeL + c.u;
    c.y = floorY(c.s, c.x) - c.up;
  }
  function hover(c, dt) {                     // en l'air : il bat des ailes et descend doucement
    c.flap = 0.5 + 0.5 * Math.sin(time * 0.05 + c.pace);
    c.sit = c.dip = 0;
    if (c === held) return;
    c.vy = Math.min(c.vy + 0.42 * dt, 3.1);
    c.vx *= Math.pow(0.99, dt);
    c.x = clamp(c.x + c.vx * dt, 14, W - 14);
    c.y += c.vy * dt;
    c.toYaw = clamp(c.vx * 0.5, -1, 1);
    c.toPitch = 0.2;
    if (c.y < floorY(ground, c.x)) return;
    Object.assign(c, { s: ground, u: c.x, up: 0, vx: 0, vy: 0 });
    brush(ground, c.x, 30, 0.08);
  }
  function wake(c, dt) {
    hop(c, dt);
    if (ptr.inside) lookAt(c, ptr.x, ptr.y);
    if (c.age > 18 && c.age < 52) c.toYaw = Math.sin(c.age * 0.62) * 0.75;      // il s'ébroue
    if (!c.s.el || c.age < 84) return;
    Object.assign(c, { s: null, vy: -4.4, vx: rand(0.5, 1.3) * (ptr.inside ? Math.sign(ptr.x - c.x) || 1 : pick([-1, 1])) });
  }
  const PASTIMES = { look: [50, 120], peck: [70, 70], walk: [130, 130], hop: [40, 40], sit: [420, 900] };
  function roam(c, dt, awake) {
    let want = null, sit = 0, dip = 0;
    c.heed += ((awake ? 1 : 0) - c.heed) * ease(awake ? 0.045 : 0.02, dt);
    if (c.leaving) want = c.leaving * 9999;
    else if (awake && c.heed > 0.5) { want = c.slot; c.act = ""; c.wait = rand(20, 120); }
    else if ((c.wait -= dt) <= 0) {
      c.act = pick(["look", "look", "peck", "peck", "walk", "hop", "sit"]);
      c.wait = rand(...PASTIMES[c.act]);
      c.toYaw = rand(-1.1, 1.1);
      c.toPitch = rand(-0.2, 0.15);
      c.goal = clamp(c.u + rand(40, 110) * pick([-1, 1]), 20, W - 20);
      if (c.act === "hop") c.vy = -2.8;
    }
    if (c.act === "walk") want = c.goal;
    if (c.act === "peck") dip = Math.max(0, Math.sin((70 - c.wait) * 0.27));
    if (c.act === "sit") sit = 1;
    c.sit += (sit - c.sit) * ease(0.08, dt);
    c.dip += (dip - c.dip) * ease(0.35, dt);

    const gap = want === null ? 0 : want - c.u;
    if (Math.abs(gap) < 4) c.going = false;
    else if (Math.abs(gap) > 13) c.going = true;
    const speed = c.going ? clamp(gap * 0.08, -c.pace, c.pace) : 0;
    c.vx += (speed - c.vx) * ease(0.14, dt);
    if (!c.going) for (const o of chicks) {   // ils ne restent pas l'un sur l'autre
      if (o !== c && o.s === ground && !o.going && Math.abs(o.u - c.u) < 25) c.u += (c.u < o.u ? -0.35 : 0.35) * dt;
    }
    c.u = c.leaving ? c.u + c.vx * dt : clamp(c.u + c.vx * dt, 14, W - 14);
    c.run += Math.abs(c.vx) * 0.2 * dt;
    if (Math.abs(c.vx) > 0.5) { c.toYaw = Math.sign(c.vx) * 1.2; c.toPitch = 0; brush(ground, c.x, 18, 0.002 * dt, c.vx * 0.004 * dt); }
    else if (awake) lookAt(c, ptr.x, ptr.y);
    hop(c, dt);
  }

  /* ---------------- Lapin ----------------
     Il se cache derrière une carte, au milieu de l'herbe : ses oreilles sortent
     d'abord, puis sa tête. */
  const FUR = 14;                             // rayon de la tête
  const rabbit = {
    hare: true, busy: true, s: null, u: 0, x: 0, y: 0, up: 0, to: 0, calm: true, wait: 330, act: "",
    yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, ears: [0, 0], pull: [0, 0], blink: 90,
  };
  function furry(g, half, len) {              // forme au bord duveteux ; sa moitié droite, de haut en bas
    const R = FUR, p = mirror(half.map(([x, y]) => [x * R, y * R]));
    softPath(g, p);
    g.fill();
    g.beginPath();
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length], n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) * 0.42);
      for (let j = 0; j < n; j++) {           // des mèches en pointe, tout le long du contour
        const t = (j + Math.random()) / n, at = (k) => mix(mix((a[k] + b[k]) / 2, b[k], t), mix(b[k], (b[k] + c[k]) / 2, t), t);
        const way = (k) => mix(b[k] - a[k], c[k] - b[k], t), d = Math.hypot(way(0), way(1)) || 1;
        const tx = way(0) / d, ty = way(1) / d, x = at(0) - ty, y = at(1) + tx, q = 1 + len * R * rand(0.5, 1.5), w = rand(-1, 1.4), o = rand(1, 1.7);
        g.moveTo(x - tx * o, y - ty * o);
        g.lineTo(x + ty * q + tx * w, y - tx * q + ty * w);
        g.lineTo(x + tx * o, y + ty * o);
      }
    }
    g.fill();
  }
  const earImage = () => image("oreille", FUR * 1.1, FUR * 2.5, FUR * 0.55, FUR * 2.35, (g) => {
    g.fillStyle = "#f3eadf";
    furry(g, [[0.06, -2.2], [0.27, -1.8], [0.34, -1.1], [0.24, -0.5], [0.13, 0.12]], 0.05);
    g.fillStyle = "#e9a9a4";
    softPath(g, mirror([[0.05, -0.25], [0.13, -0.7], [0.19, -1.15], [0.14, -1.65], [0.02, -1.95]].map(([x, y]) => [x * FUR, y * FUR])));
    g.fill();
    shadeOn(g, "fur", -FUR * 0.5, -FUR * 2.3, FUR, FUR * 2.4);
  });
  const headImage = () => image("lapin", FUR * 2.4, FUR * 2.4, FUR * 1.2, FUR * 1.2, (g) => {
    g.fillStyle = "#f3eadf";
    furry(g, [[0.24, -0.9], [0.68, -0.74], [0.93, -0.28], [1.05, 0.22], [0.94, 0.66], [0.54, 0.94], [0.18, 0.98]], 0.06);
    shadeOn(g, "fur", -FUR * 1.05, -FUR * 1.05, FUR * 2.1, FUR * 2.1);
  });
  const chestImage = () => image("poitrail", FUR * 2.2, FUR * 2.4, FUR * 1.1, FUR * 0.2, (g) => {
    g.fillStyle = "#e9ddd0";
    furry(g, [[0.2, 0], [0.56, 0.12], [0.76, 0.7], [0.9, 1.5], [0.6, 2]], 0.05);
    g.fillStyle = "#fbf5ec";
    disc(g, 0, FUR * 0.75, FUR * 0.36, FUR * 0.6);
    shadeOn(g, "fur", -FUR, -FUR * 0.1, FUR * 2, FUR * 2.1);
  });
  function drawRabbit(g, b) {
    const R = FUR, s = Math.sin(b.yaw), co = Math.cos(b.yaw);
    g.save();
    g.translate(b.x, b.y + mix(42, -27, b.up));                    // le centre de la tête
    g.save();
    g.translate(-s * R * 0.1, R * 0.62);
    stamp(g, chestImage());
    g.restore();
    [-1, 1].forEach((side, i) => {
      g.save();
      g.translate(side * R * 0.42 * co - s * R * 0.12, -R * 0.68 + b.pitch * R * 0.1);
      g.rotate(side * 0.16 + b.ears[i]);
      g.scale(side * (1 - 0.25 * Math.max(0, side * s)), 1);
      stamp(g, earImage());
      g.restore();
    });
    stamp(g, headImage());
    const on = (lon, lat) => [Math.sin(lon + b.yaw) * R * 0.98, Math.sin(lat + b.pitch) * R * 0.98, Math.cos(lon + b.yaw)];
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.72, 0.36);
      g.fillStyle = "rgba(233,150,150,0.3)";
      disc(g, x, y, R * 0.2 * Math.max(0, z), R * 0.14);
    }
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.2, 0.42);
      g.fillStyle = "#fffaf3";
      disc(g, x, y, R * 0.25 * (0.4 + 0.6 * z), R * 0.21);
    }
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.52, -0.1);
      if (b.blink < 0) {
        g.strokeStyle = "#2d3139";
        g.lineCap = "round";
        g.lineWidth = R * 0.08;
        g.beginPath();
        g.arc(x, y - R * 0.02, R * 0.12, 0.25, Math.PI - 0.25);
        g.stroke();
        continue;
      }
      g.fillStyle = "#2d3139";
      disc(g, x, y, R * 0.115 * Math.max(0.35, z), R * 0.15);
      g.fillStyle = "rgba(255,255,255,0.92)";
      disc(g, x - R * 0.035, y - R * 0.055, R * 0.04);
    }
    const [x, y0] = on(0, 0.25), w = R * 0.115, y = y0 + Math.sin(time * 0.021) * R * 0.018;   // son nez remue
    g.lineCap = "round";
    g.strokeStyle = "#a9797a";
    g.lineWidth = R * 0.05;
    g.beginPath();
    g.moveTo(x, y + w * 0.6);
    g.lineTo(x, y0 + w * 1.7);
    g.moveTo(x - w * 1.2, y0 + w * 1.9);
    g.quadraticCurveTo(x - w * 0.5, y0 + w * 2.8, x, y0 + w * 1.7);
    g.quadraticCurveTo(x + w * 0.5, y0 + w * 2.8, x + w * 1.2, y0 + w * 1.9);
    g.stroke();
    g.fillStyle = "#d9808a";
    softPath(g, [[x - w * 1.25, y - w * 0.7], [x + w * 1.25, y - w * 0.7], [x + w * 0.55, y + w * 0.7], [x - w * 0.55, y + w * 0.7]]);
    g.fill();
    g.strokeStyle = "rgba(255,250,243,0.5)";
    g.lineWidth = R * 0.035;
    g.beginPath();
    for (const side of [-1, 1]) for (const q of [-0.12, 0.02, 0.16]) {
      const x1 = x + side * R * 0.4, y1 = y0 + R * (0.16 + q * 0.6), len = side * R * 0.52 * clamp(1 - side * s * 1.1, 0.35, 1.2);
      g.moveTo(x1, y1);
      g.quadraticCurveTo(x1 + len * 0.55, y1 + R * (q * 0.6 - 0.03), x1 + len, y1 + R * (q * 1.3 + 0.02));
    }
    g.stroke();
    g.restore();
  }

  /* Une place derrière une carte, là où sa tête ne cachera ni texte ni bouton. */
  function hideout() {
    const nav = surfaces.find((s) => s.nav), high = nav ? nav.bottom + 74 : 74;
    const cards = surfaces.filter((s) => s.el && !s.nav && s.live && s.alpha > 0.95 && s.y0 > high && s.y0 < H - 70);
    for (let i = 0; i < 12 && cards.length; i++) {
      const s = pick(cards), u = rand(0.12, 0.88) * (s.edgeR - s.edgeL);
      if (eggs.every((e) => e.s !== s || Math.abs(e.u - u) > 27) && clear(s, u, 24, 74)) return { s, u };
    }
    return null;
  }
  function moveRabbit(dt) {
    const b = rabbit, was = b.up;
    b.wait -= dt;
    if (b.s && (!surfaces.includes(b.s) || !b.s.live)) Object.assign(b, { s: null, up: 0, wait: 90 });
    if (!b.s) {
      if (b.wait > 0) return;
      Object.assign(b, hideout() || { s: null }, { act: "ears", to: 0.56, up: 0, wait: 95, calm: true });
      if (!b.s) return;
    }
    b.x = b.s.edgeL + (b.u = within(b));
    b.y = baseY(b.s, b.x);
    const dx = ptr.x - b.x, dy = ptr.y - b.y + 27, d = Math.hypot(dx, dy);
    if (b.to && ptr.inside && (d < 56 || (d < 150 && Math.hypot(sweep.x, sweep.y) > 16))) {
      Object.assign(b, { to: 0, act: "hide", calm: false });       // on l'a vu !
    } else if (b.wait <= 0) {
      if (b.act === "ears") Object.assign(b, { act: "look", to: 1, wait: rand(420, 900) });
      else if (b.act === "look") Object.assign(b, { act: "hide", to: 0 });
    }
    b.up += (b.to - b.up) * ease(b.calm ? 0.075 : 0.3, dt);
    if (b.act === "hide" && b.up < 0.02) { b.s = null; b.wait = b.calm ? rand(120, 300) : rand(240, 480); return; }

    b.blink -= dt;
    if (b.blink < -7) b.blink = rand(90, 300);
    if (ptr.inside) {
      b.toYaw = 0.75 * dx / (d + 90);
      b.toPitch = 0.5 * dy / (d + 90);
    } else if (Math.random() < 0.012 * dt) {
      b.toYaw = rand(-0.6, 0.6);
      b.toPitch = rand(-0.15, 0.15);
    }
    const turn = (b.toYaw - b.yaw) * ease(0.11, dt);
    b.yaw += turn;
    b.pitch += (b.toPitch - b.pitch) * ease(0.11, dt);
    b.busy = Math.abs(b.to - b.up) + Math.abs(b.toYaw - b.yaw) + Math.abs(b.toPitch - b.pitch) > 0.01 || b.blink < 0;
    for (const i of [0, 1]) {                 // les oreilles suivent avec un temps de retard
      const side = i ? 1 : -1;
      if (Math.random() < 0.004 * dt) b.pull[i] += side * 0.11;
      b.pull[i] = (b.pull[i] - b.ears[i] * 0.07 * dt + side * (b.up - was) * 0.9 - turn * 0.25) * Math.pow(0.86, dt);
      b.ears[i] = clamp(b.ears[i] + b.pull[i] * dt, -0.7, 0.7);
      if (Math.abs(b.pull[i]) > 0.002) b.busy = true;
    }
  }

  /* ---------------- Cloche volante ----------------
     Les cloches reviennent de Rome : elle passe au-dessus de l'herbe et y dépose
     quelques œufs. Origine : le nœud, où elle est suspendue. */
  const BELL = 40;
  const bell = { on: false, x: 0, y: 0, vx: 0, vy: 0, swing: 0, spin: 0, beat: 0, from: -1, route: [], wait: 0, timer: 150 };
  const bellImage = () => image("cloche", BELL * 1.3, BELL * 1.25, BELL * 0.65, BELL * 0.55, (g) => {
    const S = BELL;
    const curve = (pts) => { for (const [a, b, x, y] of pts) g.quadraticCurveTo(a * S, b * S, x * S, y * S); };
    g.fillStyle = "#7a4a1c";
    disc(g, 0, S * 0.47, S * 0.54, S * 0.1);
    g.fillStyle = "#c98a2b";                  // le battant
    disc(g, 0, S * 0.56, S * 0.11);
    g.beginPath();
    g.moveTo(0, -S * 0.5);
    curve([[0.2, -0.5, 0.3, -0.38], [0.36, -0.12, 0.37, 0.05], [0.4, 0.3, 0.55, 0.42], [0.6, 0.47, 0.55, 0.5], [0, 0.62, -0.55, 0.5],
      [-0.6, 0.47, -0.55, 0.42], [-0.4, 0.3, -0.37, 0.05], [-0.36, -0.12, -0.3, -0.38], [-0.2, -0.5, 0, -0.5]]);
    g.fillStyle = "#edbb4b";
    g.fill();
    g.save();
    g.clip();
    for (const [y, w, width, color] of [[-0.24, 0.36, 0.045, "#fbe09a"], [0.31, 0.5, 0.045, "#fbe09a"], [-0.19, 0.37, 0.03, "#c98a2b"], [0.36, 0.52, 0.03, "#c98a2b"]]) {
      g.lineWidth = S * width;
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(-w * S, y * S);
      g.quadraticCurveTo(0, (y + 0.12) * S, w * S, y * S);
      g.stroke();
    }
    const glow = g.createRadialGradient(-S * 0.17, -S * 0.12, 0, -S * 0.17, -S * 0.12, S * 0.42);
    glow.addColorStop(0, "rgba(255,246,210,0.8)");
    glow.addColorStop(1, "rgba(255,246,210,0)");
    g.fillStyle = glow;
    g.fillRect(-S, -S, 2 * S, 2 * S);
    g.restore();
    shadeOn(g, "gold", -S * 0.58, -S * 0.55, S * 1.16, S * 1.16);
  });
  const bowImage = () => image("nœud", BELL * 1.1, BELL * 0.9, BELL * 0.55, BELL * 0.3, (g) => {
    const both = (color, pts) => {
      g.fillStyle = color;
      for (const q of [-1, 1]) { softPath(g, pts.map(([x, y]) => [q * x * BELL, y * BELL])); g.fill(); }
    };
    both("#c95a88", [[0, 0], [0.12, 0.16], [0.17, 0.44], [0.31, 0.4], [0.24, 0.14]]);
    both("#ee86ae", [[0, 0], [0.2, -0.24], [0.44, -0.17], [0.42, 0.12], [0.2, 0.13]]);
    both("#c95a88", [[0.08, -0.01], [0.22, -0.09], [0.31, -0.04], [0.22, 0.04]]);
    g.fillStyle = "#f7a3c4";
    disc(g, 0, 0, BELL * 0.1, BELL * 0.095);
    shadeOn(g, "ribbon", -BELL * 0.5, -BELL * 0.3, BELL, BELL * 0.9);
  });
  const wingImage = () => image("aile", BELL * 1.2, BELL * 1.4, BELL * 0.08, BELL * 0.8, (g) => {   // l'épaule est à l'origine
    const S = BELL;
    const feather = (len, turn, w) => {
      g.save();
      g.rotate(turn);
      softPath(g, [[0, -0.8 * w], [len * 0.6, -1.05 * w], [len, -0.4 * w], [len, 0.45 * w], [len * 0.55, w], [0, 0.8 * w]].map(([x, y]) => [x * S, y * S]));
      g.fill();
      g.restore();
    };
    for (const [len, turn, w, color] of [[0.98, -0.56, 0.13, "#dfe6f1"], [1, -0.28, 0.135, "#e6ecf5"], [0.9, -0.02, 0.13, "#dfe6f1"], [0.72, 0.2, 0.12, "#e6ecf5"],
      [0.5, 0.36, 0.105, "#dfe6f1"], [0.56, -0.5, 0.12, "#f8fafd"], [0.54, -0.16, 0.12, "#f3f6fb"], [0.44, 0.16, 0.11, "#f8fafd"]]) {
      g.fillStyle = color;
      feather(len, turn, w);
    }
    shadeOn(g, "feather", 0, -S * 0.8, S * 1.05, S * 1.3);
  });
  function drawBell(g) {
    const S = BELL, flap = Math.sin(bell.beat);
    g.save();
    g.translate(bell.x, bell.y);
    g.rotate(bell.swing * 0.35);
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side, 1);
      g.translate(S * 0.12, S * 0.1);
      g.rotate(-0.12 - flap * 0.62);
      g.scale(1, 0.92 - Math.abs(flap) * 0.12);
      stamp(g, wingImage());
      g.restore();
    }
    g.rotate(bell.swing * 0.65);
    g.translate(0, S * 0.43);
    stamp(g, bellImage());
    g.translate(0, -S * 0.39);
    stamp(g, bowImage());
    g.restore();
  }

  /* où déposer des œufs : là où il en manque sur ce qui est à l'écran */
  function deliveries() {
    const seen = surfaces.filter((s) => !s.nav && s.live && s.alpha > 0.9 && s.y0 > 190 && s.age > 120);
    const missing = (W > 700 ? 6 : 4) - eggs.filter((e) => seen.includes(e.s)).length, stops = [];
    const bare = seen.filter((s) => s.el && eggs.every((e) => e.s !== s));
    for (let i = 0; i < Math.min(3, missing); i++) {
      const s = bare.shift() || pick(seen), u = s && spotOn(s);
      if (s && u !== null && stops.every((q) => q.s !== s || Math.abs(q.u - u) > 90)) stops.push({ s, u });
    }
    return stops;
  }
  function ring() {
    bell.spin += (bell.swing < 0 ? -1 : 1) * 0.075;
    if (eggs.length < 30) layEgg({ x: bell.x, y: bell.y + BELL, vx: bell.vx * 0.3, vy: 1, rot: rand(-0.3, 0.3), spin: rand(-0.04, 0.04), size: 0.5, peak: bell.y + BELL });
  }
  function moveBell(dt) {
    const b = bell;
    if (!b.on) {
      if ((b.timer -= dt) > 0) return;
      b.route = deliveries();
      b.timer = 240;
      if (!b.route.length) return;
      b.from = pick([-1, 1]);
      b.route.sort((p, q) => b.from * (q.s.edgeL + q.u - p.s.edgeL - p.u));
      Object.assign(b, { on: true, x: b.from < 0 ? -60 : W + 60, y: H * rand(0.16, 0.3), vx: 0, vy: 0, wait: 0, dropped: false });
    }
    while (b.route.length && !(surfaces.includes(b.route[0].s) && b.route[0].s.live)) b.route.shift();
    const stop = b.route[0];
    const tx = stop ? stop.s.edgeL + stop.u : b.from < 0 ? W + 90 : -90;
    const ty = stop ? Math.max(100, floorY(stop.s, tx) - 82) : H * 0.14;
    const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1, v = Math.min(4.6, d * 0.035), was = b.vx;
    b.vx += ((dx / d) * v - b.vx) * ease(0.06, dt);
    b.vy += ((dy / d) * v - b.vy) * ease(0.06, dt);
    b.x += b.vx * dt;
    b.y += (b.vy + Math.sin(b.beat) * 0.35) * dt;
    b.beat += 0.27 * dt;
    b.spin = (b.spin - b.swing * 0.016 * dt + (b.vx - was) * 0.05) * Math.pow(0.975, dt);
    b.swing = clamp(b.swing + b.spin * dt, -0.7, 0.7);
    if (stop && d < 12) {
      b.wait += dt;
      if (b.wait > 14 && !b.dropped) { b.dropped = true; ring(); }
      if (b.wait > 40) { b.route.shift(); b.wait = 0; b.dropped = false; }
    }
    if (!stop && (b.x < -70 || b.x > W + 70)) { b.on = false; b.timer = rand(900, 1500); }
  }

  /* ---------------- Papillons ----------------
     Ils volent d'une pâquerette à l'autre, et s'écartent de la souris. */
  const flies = [], WINGS = [["#5fd4ea", "#a78bfa"], ["#f7a1c6", "#f6d16b"], ["#ffd76e", "#f28e6e"]];
  const flyImage = ([top, low]) => image("papillon " + top, 11, 17.5, 0.4, 8.6, (g) => {   // ailes de droite
    const wing = [[0, 0.05], [0.12, -0.5], [0.52, -0.92], [1, -0.86], [1.04, -0.42], [0.72, 0.02], [0.3, 0.14]].map(([x, y]) => [x * 9, y * 9]);
    g.fillStyle = low;
    softPath(g, [[0, 0.02], [0.42, 0.02], [0.72, 0.3], [0.6, 0.7], [0.3, 0.78], [0.05, 0.34]].map(([x, y]) => [x * 9, y * 9]));
    g.fill();
    g.fillStyle = top;
    softPath(g, wing);
    g.fill();
    g.globalCompositeOperation = "source-atop";
    g.strokeStyle = "rgba(24,20,48,0.72)";
    g.lineWidth = 1.5;
    softPath(g, wing);
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.85)";
    for (const [x, y, r] of [[7.6, -6.5, 0.5], [8.3, -4.9, 0.4], [5.6, 4.7, 0.45]]) disc(g, x, y, r);
    g.fillStyle = "rgba(255,255,255,0.28)";
    disc(g, 3.8, -3.8, 1.8, 1.2, -0.8);
  }, 2);
  function moveFlies(dt) {
    while (flies.length < (W > 700 ? 3 : 2)) {
      const i = flies.length;
      flies.push({ x: pick([-20, W + 20]), y: H * rand(0.2, 0.6), vx: 0, vy: 0, rot: 0, beat: rand(0, TAU), seed: rand(0, 900), colors: WINGS[i], rest: false, s: null, flower: null, goal: null, wait: 0, was: 0 });
    }
    for (const f of flies) {
      const px = f.x - ptr.x, py = f.y - ptr.y, near = ptr.inside ? Math.hypot(px, py) || 1 : 1e9;
      const flower = f.s && surfaces.includes(f.s) && f.s.live && f.s.flowers.includes(f.flower) ? headOf(f.s, f.flower) : null;
      f.wait -= dt;
      if (f.rest) {
        f.beat += 0.045 * dt;
        if (flower && f.wait > 0 && near > 70 && Math.abs(f.s.y0 - f.was) < 1) { f.was = f.s.y0; f.x = flower.x; f.y = flower.y - 3; continue; }
        Object.assign(f, { rest: false, s: null, vy: -2.4, wait: 0 });      // dérangé, il s'envole
      }
      if (f.wait <= 0 || (f.s && !flower)) {
        const spots = surfaces.filter((s) => s.live && !s.nav && s.alpha > 0.9 && s.age > 150 && s.y0 > 90 && s.flowers.length);
        f.s = spots.length && Math.random() < 0.75 ? pick(spots) : null;
        f.flower = f.s && pick(f.s.flowers);
        f.goal = [rand(0.06, 0.94) * W, rand(0.14, 0.8) * H];
        f.wait = rand(200, 460);
        continue;
      }
      const [gx, gy] = flower ? [flower.x, flower.y - 3] : f.goal, dx = gx - f.x, dy = gy - f.y, d = Math.hypot(dx, dy) || 1;
      const pull = 0.1 * Math.min(1, d / 40), stray = 0.34 * Math.min(1, d / 60);      // il volette
      f.vx += ((dx / d) * pull + (noise(time * 0.0021, f.seed) - 0.5) * stray) * dt;
      f.vy += ((dy / d) * pull + (noise(f.seed, time * 0.0021) - 0.5) * stray + Math.sin(f.beat) * 0.06) * dt;
      if (near < 95) { const k = (1 - near / 95) * 0.75 * dt; f.vx += (px / near) * k; f.vy += (py / near) * k; }
      f.vx *= Math.pow(0.95, dt);
      f.vy *= Math.pow(0.95, dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.beat += 0.52 * dt;
      f.rot += (clamp(f.vx * 0.4, -0.8, 0.8) - f.rot) * ease(0.1, dt);
      if (flower && d < 5) Object.assign(f, { rest: true, wait: rand(320, 900), was: f.s.y0, beat: 0 });
    }
  }
  function drawFly(g, f) {
    const open = f.rest ? 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(f.beat)) : 0.14 + 0.86 * Math.abs(Math.cos(f.beat));
    g.save();
    g.translate(f.x, f.y);
    g.rotate(f.rot);
    for (const side of [-1, 1]) {
      g.save();
      g.scale(side * open, 1);
      stamp(g, flyImage(f.colors));
      g.restore();
    }
    g.lineCap = "round";
    g.strokeStyle = "#4a4568";
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(0, -3);
    g.lineTo(0, 3.8);
    g.stroke();
    g.lineWidth = 0.5;
    g.beginPath();
    for (const q of [-1, 1]) { g.moveTo(0, -3); g.quadraticCurveTo(q * 0.7, -6.1, q * 2.3, -7); }
    g.stroke();
    g.restore();
  }

  /* ---------------- Souris & doigt ----------------
     À la souris : attraper un œuf ou un poussin, ou cliquer. Au doigt, seulement
     un appui, pour ne jamais gêner le défilement de la page. */
  let press = null, under = null, hand = "";
  const sweep = { x: 0, y: 0 };               // vitesse de la souris, moyennée sur quelques images
  const CLICKABLE = "a, button, input, textarea";
  const over = (el) => !!(el && el.closest && el.closest(CLICKABLE));

  function thingAt(x, y) {
    if (bell.on && Math.hypot(x - bell.x, y - bell.y - BELL * 0.5) < 32) return bell;
    let best = null, near = 1;
    const aim = (o, dx, dy) => { const d = Math.hypot(dx, dy); if (d < near) { best = o; near = d; } };
    for (const c of chicks) aim(c, (x - c.x) / 16, (y - c.y + 21) / 27);
    for (const e of eggs) if (!e.hatch && e.size > 0.7) aim(e, (x - e.x) / 21, (y - e.y) / 21);
    return best;
  }
  function poke(o) {                          // un clic ou un appui
    if (o === bell) ring();
    else if (chicks.includes(o)) { if (o.s) { o.vy = -4.2; o.act = "hop"; } }
    else if (eggs.includes(o) && o.s) { o.hatch = 1; o.still = true; }
  }

  addEventListener("pointermove", (e) => {
    under = e.target;
    if (press) press.far = Math.max(press.far, Math.hypot(e.clientX - press.x, e.clientY - press.y));
  }, { passive: true });
  addEventListener("pointerdown", (e) => {
    if (!stage.on || e.button !== 0 || held || over(e.target)) return;
    const [x, y] = stage.at(e), o = thingAt(x, y);
    if (!o) return;
    press = { o, x: e.clientX, y: e.clientY, far: 0, at: performance.now() };
    if (e.pointerType === "touch") return;
    e.preventDefault();
    if (o === bell) return;
    press.from = { s: o.s, u: o.u };
    Object.assign(o, { s: null, vx: 0, vy: 0, busy: true });
    ptr.x = x;                                // elle peut n'avoir pas bougé avant
    ptr.y = y;
    held = o;
    canvas.classList.add("holding");          // l'objet tenu passe devant la nav
  });
  function release(e) {
    const p = press, o = held;
    press = held = null;
    canvas.classList.remove("holding");
    if (!p) return;
    const click = e && e.type === "pointerup" && p.far < 6;
    if (click && p.from && p.from.s && surfaces.includes(p.from.s)) Object.assign(o, p.from);     // reposé où il était
    else if (o) {
      const vx = clamp(sweep.x * 0.5, -14, 14), vy = clamp(sweep.y * 0.5, -13, 6);
      Object.assign(o, { vx, vy, peak: o.y, still: false, spin: vx * 0.02 });
    }
    if (click && (p.from || performance.now() - p.at < 500)) poke(p.o);
  }
  for (const end of ["pointerup", "pointercancel", "blur"]) addEventListener(end, release);
  for (const type of ["selectstart", "mousedown"]) addEventListener(type, (e) => { if (held || (press && type === "selectstart")) e.preventDefault(); });

  function carry(dt) {                        // l'objet tenu suit la souris
    for (const k of ["x", "y"]) sweep[k] += (ptr["v" + k] / Math.max(dt, 0.2) - sweep[k]) * ease(0.3, dt);
    if (!held) return;
    const chick = chicks.includes(held), k = ease(0.34, dt);
    held.x += (ptr.x - held.x) * k;
    held.y += (ptr.y + (chick ? 17 : 0) - held.y) * k;
    if (chick) {
      held.vx = 0;
      held.toYaw = clamp(sweep.x * 0.08, -1, 1);
      held.toPitch = -0.1;
    } else {
      const rot = Math.atan2(Math.sin(held.rot), Math.cos(held.rot));
      held.rot = rot + (clamp(sweep.x * 0.03, -0.6, 0.6) - rot) * ease(0.12, dt);
    }
  }
  function cursor() {
    const now = held ? "grabbing" : ptr.inside && !over(under) && thingAt(ptr.x, ptr.y) ? "grab" : "";
    if (now !== hand) document.documentElement.dataset.hand = hand = now;
  }

  /* ---------------- À chaque image ---------------- */
  function place(s, dt) {
    const n = Math.max(2, Math.ceil((s.right - s.left) / STEP) + 1);
    if (n !== s.bend.length) {
      for (const k of ["bend", "push", "lean"]) s[k] = new Float32Array(n);
      plant(s);
    }
    if (s.live && s.alpha > 0.5) s.age += dt;
    if (!s.stocked && s.age > 55) stock(s);
  }

  function step(dt, now) {
    time = now;
    nextBreeze(dt, now);
    if (ptr.inside && (ptr.vx || ptr.vy)) lastMove = now;
    for (const s of surfaces) if (s.live) sway(s, dt);
    carry(dt);
    moveEggs(dt);
    moveChicks(dt);
    moveBits(dt);
    moveBell(dt);
    moveRabbit(dt);
    moveFlies(dt);
    for (const s of surfaces) s.things = [];
    const born = (c) => c.age < 14;           // encore dans sa coquille : elle passe devant lui
    for (const o of [rabbit, ...bits, ...chicks.filter(born), ...shells, ...eggs, ...chicks.filter((c) => !born(c))]) if (o.s) o.s.things.push(o);
    cursor();
  }

  const drawThing = (g, o) => (o.pace ? drawChick : o.heavy ? drawEgg : o.bit ? drawBit : o.hare ? drawRabbit : drawShell)(g, o);
  /* Ce qui bouge est redessiné à chaque image. La brise, elle, se contente de 20
     images par seconde, une seule surface à la fois : moins si l'appareil peine, et
     rien pendant un défilement, qui a besoin de tout le processeur. */
  let breeze = null, pace = 1, scrolled = -1e9;
  addEventListener("scroll", () => { scrolled = performance.now(); }, { passive: true });
  function nextBreeze(dt, now) {
    pace += (dt - pace) * 0.03;               // durée d'une image, en 60es de seconde
    breeze = null;
    if (now - scrolled < 160) return;
    const wait = 46 * Math.max(1, pace / 1.25) ** 2;
    for (const s of surfaces) {
      if (s.live && now - s.at > (s.nav ? 2 : 1) * wait && !(breeze && breeze.at < s.at)) breeze = s;
    }
  }
  function stale(s, now) {
    return s.live && (s === breeze || s.stir > 0 || s.age < 140 || s.things.some((o) => o.busy));
  }
  function paint(s) {
    blow(s);
    drawTufts(s, 0);
    drawFlowers(s, false);
    for (const o of s.things) drawThing(s.g, o);
    drawTufts(s, 1);
    drawFlowers(s, true);
    if (s.el) trim(s);
  }
  /* Le sol a donc son propre calque, sous le grand canvas. */
  const sod = document.createElement("canvas"), SOD = 88;
  sod.id = "decor-ground";
  sod.setAttribute("aria-hidden", "true");
  sod.style.height = SOD + "px";
  canvas.before(sod);
  ground.g = sod.getContext("2d");
  function drawGround(now) {
    const { g } = ground, k = canvas.width / W, h = Math.round(SOD * k);
    if (sod.width !== canvas.width || sod.height !== h) { sod.width = canvas.width; sod.height = h; }
    else if (!stale(ground, now)) return;
    ground.at = now;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, sod.width, h);
    g.setTransform(k, 0, 0, k, 0, h - H * k);
    paint(ground);
  }
  function draw(dt, now) {
    drawGround(now);
    for (const o of [...eggs, ...chicks, ...bits]) if (!o.s && o !== held) drawThing(ctx, o);
    if (bell.on) drawBell(ctx);
    for (const f of flies) drawFly(ctx, f);
    if (held) drawThing(ctx, held);
  }

  function reset() {
    held = press = null;
    eggs.length = shells.length = bits.length = chicks.length = flies.length = 0;
    Object.assign(bell, { on: false, timer: 150 });
    Object.assign(rabbit, { s: null, up: 0, to: 0, wait: 330 });
    document.documentElement.dataset.hand = hand = "";
    for (const s of surfaces) {
      s.age = 0;
      s.stocked = false;
      s.things = [];
      s.bend.fill(0);
      s.push.fill(0);
    }
  }
})();
