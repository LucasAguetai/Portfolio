/* ============================================================
   14 JUILLET — feux d'artifice, Patrouille de France, parachutistes
   ------------------------------------------------------------
   · Du 1er au 21 juillet (voir theme.js) ; ce que tous les thèmes partagent est
     dans decor.js
   · Le ciel est derrière la page : bombes, et la patrouille dont les fumées
     tricolores tourbillonnent au passage de la souris
   · Un clic dans le vide tire une fusée vers cet endroit
   · Les fusées dans les bouteilles s'allument d'un clic. On peut aussi les en
     sortir, les lancer, et les allumer là où elles sont tombées
   · Un avion largue des parachutistes, un de plus par clic. Ils se posent, saluent,
     sautent des cartes jusqu'au sol, et défilent au pas derrière la souris. On peut
     les attraper : relâchés d'assez haut, ils rouvrent leur voile
   · En bas, le public suit le ciel des yeux, et chaque bombe l'éclaire de sa
     couleur. Un clic sur quelqu'un lance une ola
   ============================================================ */
(() => {
  "use strict";

  let W = 0, H = 0, time = 0;

  const stage = decor({
    name: "bastille",
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"
      stroke-linecap="round" aria-hidden="true"><path d="M12 9V3M12 15v6M9 12H3M15 12h6M9.9 9.9 6 6M14.1 9.9 18 6M9.9 14.1 6 18M14.1 14.1 18 18"/></svg>`,
    label: {                                // [décor coupé, décor actif]
      fr: ["Remettre le décor du 14 juillet", "Couper le décor du 14 juillet"],
      en: ["Turn the Bastille Day theme back on", "Turn the Bastille Day theme off"],
    },
    caps: { ground: 0, nav: 20, card: 32 },
    side: 20,
    soil: { high: 104, floor: 12 },
    resize,
    surface: hang,
    recap: string,
    place,
    step,
    room: (s) => (s.nav ? 0 : 78),
    below: (s) => (s.nav ? s.bottom - s.y0 + 40 : 36),      // la guirlande de la nav pend dessous ; le halo des lampions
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
  const { ctx, ptr, surfaces, ground, baseY, floorY, within, landing, clear, hand, carry, cursor, letGo } = stage;
  const { TAU, rand, pick, clamp, mix, ease, hash, pop, noise, smooth } = stage;
  const { softPath, mirror, disc, image, stamp, shadeOn } = stage;

  /* Ombres à la craie : couleur et force. */
  const CHALK = { jet: [[8, 14, 52], 0.5], mast: [[70, 50, 30], 0.6], paper: [[120, 30, 10], 0.3],
    tube: [[40, 14, 50], 0.5], glass: [[4, 16, 20], 0.55], skin: [[120, 50, 50], 0.34], cloth: [[18, 26, 40], 0.5], beret: [[70, 0, 24], 0.55],
    sail: [[24, 20, 70], 0.42], steel: [[20, 26, 44], 0.55],
  };

  /* ---------------- Ciel ----------------
     Son canvas est derrière la page, juste devant le fond : les cartes en verre le
     laissent deviner, et il ne masque aucun texte. */
  const sky = document.createElement("canvas"), air = sky.getContext("2d");
  sky.id = "decor-sky";
  sky.setAttribute("aria-hidden", "true");
  sky.style.visibility = "hidden";
  document.body.prepend(sky);
  const back = document.querySelector(".bg");
  if (back) back.after(sky);

  /* On n'efface et ne redessine que la zone utile : recomposer tout l'écran à chaque
     image, avec le flou des cartes, pèse plus que le reste du décor. */
  let zone = null;                            // [gauche, haut, droite, bas] de ce qui est dessiné
  const union = (a, b) => (a && b ? a.map((v, i) => (i < 2 ? Math.min : Math.max)(v, b[i])) : a || b);
  function resize(w, h) {
    W = w;
    H = h;
    const k = Math.min(devicePixelRatio || 1, 1.5);        // dans le ciel, plus fin ne se verrait pas
    sky.width = Math.round(w * k);
    sky.height = Math.round(h * k);
    smoke.fit();
    gather();
  }

  /* ---------------- Fumée ----------------
     Une grille de petites cases, chacune avec sa dose de bleu, de blanc et de rouge.
     À chaque image, une case reçoit la fumée de l'endroit d'où souffle l'air : elle
     s'étire, s'enroule, puis se dissipe. L'air suit la brise, des remous lents et le
     sillage de la souris. On ne calcule que les pavés où il y a de la fumée. */
  const smoke = (() => {
    const TILE = 8, NODE = 4;                 // CELL : case, en px ; pavé, en cases ; un point de mesure de l'air toutes les 4 cases
    const INK = [[72, 118, 238], [244, 246, 250], [240, 78, 84]];
    const small = document.createElement("canvas"), sg = small.getContext("2d");
    let CELL = 4, tw = 0, th = 0, gw = 0, gh = 0, aw = 0, ah = 0, img = null, tick = 0, busy = false, stirred = 0;
    let now, then, live, near, slow, wake, U, V, box = null;             // box : zone où il y a de la fumée, en cases

    function fit() {
      CELL = W > 700 ? 4 : 3;
      tw = Math.ceil(W / CELL / TILE);
      th = Math.ceil(H / CELL / TILE);
      gw = tw * TILE;
      gh = th * TILE;
      aw = gw / NODE + 1;
      ah = gh / NODE + 1;
      now = new Float32Array(gw * gh * 3);
      then = new Float32Array(gw * gh * 3);
      live = new Uint8Array(tw * th);         // pavés où il y a de la fumée
      near = new Uint8Array(tw * th);         // ceux-là et leurs voisins
      slow = new Float32Array(aw * ah);       // les remous et le sillage tournent autour des creux
      wake = new Float32Array(aw * ah);       // et des bosses de ces deux reliefs
      U = new Float32Array(aw * ah);
      V = new Float32Array(aw * ah);
      small.width = gw;
      small.height = gh;
      img = sg.createImageData(gw, gh);
      busy = false;
      box = null;
      tick = stirred = 0;
    }

    /* Une bouffée de couleur c en (x, y). */
    function puff(c, x, y, amount, r = 1.15) {
      const i = x / CELL - 0.5, j = y / CELL - 0.5, i0 = Math.round(i), j0 = Math.round(j);
      if (i0 < 2 || j0 < 2 || i0 > gw - 3 || j0 > gh - 3) return;
      for (let b = j0 - 1; b <= j0 + 1; b++) for (let a = i0 - 1; a <= i0 + 1; a++) {
        now[(b * gw + a) * 3 + c] += amount * Math.exp(-((a - i) ** 2 + (b - j) ** 2) / (r * r));
      }
      live[Math.floor(j0 / TILE) * tw + Math.floor(i0 / TILE)] = 1;
      busy = true;
    }

    /* La souris entraîne l'air, qui revient par les côtés en formant deux tourbillons. */
    function stir(x, y, vx, vy) {
      const R = 46, step = CELL * NODE, reach = R * 2.2;
      for (let j = Math.max(1, Math.floor((y - reach) / step)); j <= Math.min(ah - 2, (y + reach) / step); j++) {
        for (let i = Math.max(1, Math.floor((x - reach) / step)); i <= Math.min(aw - 2, (x + reach) / step); i++) {
          const dx = i * step - x, dy = j * step - y;
          wake[j * aw + i] += 0.2 * (vx * dy - vy * dx) * Math.exp(-(dx * dx + dy * dy) / (R * R));
        }
      }
      stirred = 1;
    }

    function flow(dt) {
      const step = CELL * NODE, t = time * 0.00006;
      for (let j = tick % 4; j < ah; j += 4) {              // les remous sont lents : un quart à chaque image
        for (let i = 0; i < aw; i++) {
          const x = i * step, y = j * step;
          slow[j * aw + i] = 21 * noise(x * 0.013 + t * 3, y * 0.013 - t * 2) + 9 * noise(x * 0.034 - t * 5, y * 0.034 + t * 6);
        }
      }
      if (tick < 4) return;
      for (let n = aw + 1, end = aw * (ah - 1) - 1; n < end; n++) {
        U[n] = 0.14 + (slow[n + aw] - slow[n - aw] + wake[n + aw] - wake[n - aw]) / (2 * step);
        V[n] = -0.05 - (slow[n + 1] - slow[n - 1] + wake[n + 1] - wake[n - 1]) / (2 * step);
      }
      if (!stirred) return;
      const fade = stirred > 0.01 ? Math.pow(0.945, dt) : 0;                                // le sillage retombe
      stirred *= fade;
      for (let n = 0; n < wake.length; n++) wake[n] *= fade;
    }

    function step(dt) {
      if (!busy) return;
      tick++;
      flow(dt);
      near.fill(0);
      for (let q = 0; q < th; q++) for (let p = 0; p < tw; p++) {
        if (!live[q * tw + p]) continue;
        for (let b = Math.max(0, q - 1); b <= Math.min(th - 1, q + 1); b++) {
          for (let a = Math.max(0, p - 1); a <= Math.min(tw - 1, p + 1); a++) near[b * tw + a] = 1;
        }
      }
      const keep = Math.pow(0.9972, dt), loss = 0.0011 * dt, s = dt / CELL, was = box;
      busy = false;
      box = null;
      for (let q = 0; q < th; q++) for (let p = 0; p < tw; p++) {
        const n = q * tw + p;
        if (!near[n]) continue;
        let most = 0;
        for (let j = q * TILE; j < (q + 1) * TILE; j++) {
          const aj = Math.floor(j / NODE), fj = (j % NODE) / NODE;
          for (let i = p * TILE; i < (p + 1) * TILE; i++) {
            const ai = Math.floor(i / NODE), fi = (i % NODE) / NODE, m = aj * aw + ai;
            const a = (1 - fi) * (1 - fj), b = fi * (1 - fj), c = (1 - fi) * fj, d = fi * fj;
            const x = clamp(i - s * (U[m] * a + U[m + 1] * b + U[m + aw] * c + U[m + aw + 1] * d), 0, gw - 1.001);
            const y = clamp(j - s * (V[m] * a + V[m + 1] * b + V[m + aw] * c + V[m + aw + 1] * d), 0, gh - 1.001);
            const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
            const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
            const from = (y0 * gw + x0) * 3, below = from + gw * 3, to = (j * gw + i) * 3;
            for (let k = 0; k < 3; k++) {
              const v = (now[from + k] * w0 + now[from + 3 + k] * w1 + now[below + k] * w2 + now[below + 3 + k] * w3) * keep - loss;
              then[to + k] = v > 0 ? v : 0;
              if (v > most) most = v;
            }
          }
        }
        live[n] = most > 0.012 ? 1 : 0;
        if (live[n]) busy = true;
      }
      [now, then] = [then, now];
      for (let q = 0; q < th; q++) for (let p = 0; p < tw; p++) {                  // rien ne traîne dans la grille suivante
        if (!near[q * tw + p]) continue;
        box = union(box, [p * TILE, q * TILE, (p + 1) * TILE, (q + 1) * TILE]);
        for (let j = q * TILE; j < (q + 1) * TILE; j++) then.fill(0, (j * gw + p * TILE) * 3, (j * gw + (p + 1) * TILE) * 3);
        paint(p, q, live[q * tw + p]);
      }
      const [x0, y0, x1, y1] = union(box, was);
      sg.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0);
    }

    /* Les pixels d'un pavé ; éclairés d'en haut à gauche, pour le volume. */
    function paint(p, q, on) {
      const px = img.data, sum = (o) => now[o] + now[o + 1] + now[o + 2];
      for (let j = q * TILE; j < (q + 1) * TILE; j++) for (let i = p * TILE; i < (p + 1) * TILE; i++) {
        const o = (j * gw + i) * 3, to = (j * gw + i) * 4, all = on ? sum(o) : 0;
        if (all < 0.004) { px[to + 3] = 0; continue; }
        const edge = i < 1 || j < 1 || i > gw - 2 || j > gh - 2;
        const light = edge ? 1 : 1 + clamp((sum(o + (gw + 1) * 3) - sum(o - (gw + 1) * 3)) * 0.24, -0.26, 0.16);
        for (let k = 0; k < 3; k++) px[to + k] = ((now[o] * INK[0][k] + now[o + 1] * INK[1][k] + now[o + 2] * INK[2][k]) / all) * light;
        px[to + 3] = 238 * (1 - Math.exp(-all * 1.25));
      }
    }

    function draw(g) {
      if (!box) return;
      const [x, y, x1, y1] = box, w = x1 - x, h = y1 - y;
      g.imageSmoothingQuality = "high";
      g.drawImage(small, x, y, w, h, x * CELL, y * CELL, w * CELL, h * CELL);
    }
    return { fit, puff, stir, step, draw, get busy() { return busy; }, get zone() { return box && box.map((v) => v * CELL); } };
  })();

  /* ---------------- Patrouille de France ----------------
     Neuf Alphajet en flèche : trois tracent en bleu, trois en blanc, trois en rouge. */
  const JET = 36;                             // longueur, en px
  const patrol = { on: false, s: 0, way: 1, y: 0, jets: [], wait: 0 };
  const ARROW = [[0, 0], [1, -1], [1, 1], [2, -2], [2, 2], [3, -3], [3, 3], [4, -4], [4, 4]];     // rangs derrière le leader, et côté
  const jetImage = () => image("alphajet", JET * 1.1, JET * 0.9, JET * 0.55, JET * 0.45, (g) => {
    const L = JET, shape = (pts) => { g.beginPath(); for (const [x, y] of pts) g.lineTo(x * L, y * L); g.closePath(); };
    const both = (pts) => [...pts, ...pts.slice().reverse().map(([x, y]) => [x, -y])];
    const wing = both([[0.13, 0.05], [-0.1, 0.4], [-0.2, 0.4], [-0.15, 0.05]]), tail = both([[-0.3, 0.03], [-0.42, 0.18], [-0.49, 0.18], [-0.46, 0.03]]);
    for (const part of [wing, tail]) {
      shape(part);
      g.fillStyle = "#4a78e6";
      g.fill();
      g.save();
      g.clip();
      for (const [x, color] of [[-0.05, "#fbfaf6"], [-0.12, "#ee4a50"]]) {        // chevrons blanc et rouge, vers l'arrière
        const d = part === tail ? -0.315 : 0;
        shape(both([[0.13 + x + d, 0], [-0.13 + x + d, 0.45], [-0.6, 0.45], [-0.6, 0]]));
        g.fillStyle = color;
        g.fill();
      }
      g.restore();
    }
    softPath(g, both([[0.52, 0.004], [0.4, 0.03], [0.24, 0.055], [0.1, 0.095], [-0.1, 0.09], [-0.32, 0.05], [-0.5, 0.022]]).map(([x, y]) => [x * L, y * L]));
    g.fillStyle = "#3b66d4";
    g.fill();
    g.fillStyle = "#fbfaf6";
    softPath(g, both([[0.52, 0.004], [0.44, 0.022], [0.38, 0.03], [0.37, 0]]).map(([x, y]) => [x * L, y * L]));
    g.fill();
    g.fillStyle = "#16203f";                  // la verrière, et son reflet
    disc(g, 0.25 * L, 0, 0.1 * L, 0.034 * L);
    g.fillStyle = "rgba(190,220,255,0.75)";
    disc(g, 0.28 * L, -0.012 * L, 0.045 * L, 0.01 * L);
    shadeOn(g, CHALK.jet, -L * 0.55, -L * 0.5, L * 1.1, L);
  });

  function takeOff() {
    const gap = clamp(W / 62, 11, 23), size = gap / 23;
    const nav = surfaces.find((s) => s.nav), top = nav ? nav.bottom : 0;                     // toute la flèche sous la nav
    Object.assign(patrol, { on: true, s: 0, way: pick([-1, 1]), gap, size: Math.max(0.62, size), y: top + gap * 5.2 + H * rand(0.01, 0.05), bend: rand(-1, 1) });
    patrol.jets = ARROW.map(([rank, side]) => ({ rank, side, x: 0, y: 0, a: 0, seen: false, color: side < -1 ? 0 : side > 1 ? 2 : 1 }));
  }
  const route = (s) => {                      // le chemin du leader : presque droit, un peu courbe
    const k = s / (W + 200);
    return [s - 60, patrol.y - 0.025 * H * Math.sin(k * Math.PI) + 0.05 * H * patrol.bend * (k - 0.5)];
  };
  function movePatrol(dt) {
    if (!patrol.on) return;
    const { gap, size, way } = patrol, speed = clamp(W / 190, 3.6, 7.6);
    patrol.s += speed * dt;
    let gone = 0;
    for (const j of patrol.jets) {
      const s = patrol.s - j.rank * gap * 1.08, [x0, y0] = route(s), [x1, y1] = route(s + 4), a = Math.atan2(y1 - y0, x1 - x0);
      const off = j.side * gap + Math.sin(time * 0.0016 + j.side * 2.1) * 0.7;
      const x = x0 - Math.sin(a) * off, y = y0 + Math.cos(a) * off;
      const sx = way > 0 ? x : W - x, was = [j.x, j.y];
      j.x = sx;
      j.y = y;
      j.a = way > 0 ? a : Math.PI - a;
      if (j.seen) {                           // la fumée, sans trou entre deux images
        const n = Math.ceil(Math.hypot(j.x - was[0], j.y - was[1]) / 2.5), bx = Math.cos(j.a) * JET * 0.62 * size, by = Math.sin(j.a) * JET * 0.62 * size;
        for (let i = 1; i <= n; i++) smoke.puff(j.color, mix(was[0], j.x, i / n) - bx, mix(was[1], j.y, i / n) - by, 0.5);
      }
      j.seen = true;
      if (x > W + 70) gone++;
    }
    if (gone === patrol.jets.length) patrol.on = false;
  }
  function drawJet(g, j) {
    g.save();
    g.translate(j.x, j.y);
    g.rotate(j.a);
    g.scale(patrol.size, patrol.size);
    stamp(g, jetImage());
    g.restore();
  }

  /* ---------------- Bombes ----------------
     Une étoile part du centre, l'air la freine et elle retombe. Sa place se calcule
     à partir de son âge : sa traînée, c'est là où elle était un peu avant.
       size, n     rayon, en rayons de bombe ; nombre d'étoiles
       from, to    couleurs, au début et à la fin
       k, g        freinage et pesanteur ; tail : traînée, en images */
  const INK = {
    or: [255, 196, 92], braise: [214, 112, 34], blanc: [255, 244, 222], argent: [214, 228, 255],
    bleu: [70, 122, 255], rouge: [255, 62, 66], vert: [92, 226, 140], violet: [186, 134, 255], rose: [255, 118, 180],
  };
  function ball(n, rough = 0.06) {            // étoiles réparties sur une boule, vue de face
    const turn = rand(0, TAU), tilt = rand(-0.7, 0.7);
    return Array.from({ length: n }, (_, i) => {
      const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * 2.39996 + turn, k = 1 + rand(-rough, rough);
      return [k * (r * Math.cos(a) * Math.cos(tilt) - z * Math.sin(tilt)), k * r * Math.sin(a)];
    });
  }
  function hoop(n) {                          // ou sur un anneau, plus ou moins de profil
    const flat = rand(0.28, 0.6), turn = rand(-0.5, 0.5);
    return Array.from({ length: n }, (_, i) => {
      const x = Math.cos((i / n) * TAU), y = Math.sin((i / n) * TAU) * flat;
      return [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
    });
  }
  const starImage = (c) => image("étoile " + c, 20, 20, 10, 10, (g) => {       // un point presque blanc et son halo
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 10), at = (k, white, alpha) => glow.addColorStop(k, `rgba(${c.map((v) => Math.round(mix(v, 255, white))).join()},${alpha})`);
    at(0, 0.95, 1);
    at(0.12, 0.8, 1);
    at(0.2, 0.3, 0.8);
    at(0.34, 0, 0.3);
    at(0.62, 0, 0.07);
    at(1, 0, 0);
    g.fillStyle = glow;
    g.fillRect(-10, -10, 20, 20);
  }, 1);

  const STAR = { size: 1, k: 0.052, g: 0.013, life: 92, tail: 20, w: 1.8 };
  const KINDS = {
    pivoine: (a, b) => [{ stars: ball(92), from: a, to: a }, { stars: ball(34), size: 0.45, from: b, to: b, life: 82, tail: 10 }],
    cocarde: () => [["rouge", 88, 1.12], ["blanc", 54, 0.74], ["bleu", 30, 0.38]].map(([c, n, size]) => ({ stars: ball(n), size, from: INK[c], to: INK[c], life: 104, tail: 16 })),
    drapeau: () => {
      const all = ball(132);
      return [["bleu", -9, -0.33], ["blanc", -0.33, 0.33], ["rouge", 0.33, 9]].map(([c, x0, x1]) => (
        { stars: all.filter(([x]) => x >= x0 && x < x1), size: 1.1, from: INK[c], to: INK[c], life: 108, tail: 26 }));
    },
    chrysantheme: (a) => [{ stars: ball(86), size: 1.12, from: a, to: INK.or, k: 0.044, g: 0.014, life: 122, tail: 40, w: 1.5 }],
    saule: () => [{ stars: ball(64, 0.13), size: 1.05, from: INK.or, to: INK.braise, k: 0.034, g: 0.019, life: 205, tail: 66, w: 1.35, glitter: 5 }],
    palmier: (a) => [
      { stars: ball(14, 0.12), size: 1.16, from: INK.or, to: INK.braise, k: 0.04, g: 0.021, life: 130, tail: 50, w: 2.6, glitter: 9 },
      { stars: ball(18), size: 0.36, from: a, to: a, life: 78, tail: 8 },
    ],
    anneau: (a, b) => [{ stars: hoop(46), size: 1.22, from: a, to: a, tail: 14, w: 2 }, { stars: ball(50), size: 0.6, from: b, to: b, life: 86, tail: 12 }],
    scintillant: (a) => [
      { stars: ball(96, 0.3), from: INK.blanc, to: INK.argent, k: 0.045, g: 0.015, life: 145, tail: 3, w: 2.2, blink: true },
      { stars: ball(36), size: 0.46, from: a, to: a, life: 78, tail: 10 },
    ],
    croisette: (a) => [{ stars: ball(26, 0.03), from: a, to: a, life: 92, tail: 20, w: 1.8, split: 30 }],
  };
  const GLOW = 2.2;                           // portée de la lueur d'une bombe, en rayons
  const bursts = [];
  let flashed = -1e9;

  function explode(x, y, r, kind = pick(Object.keys(KINDS)), front = false) {
    const [a, b] = pick([["rouge", "blanc"], ["bleu", "blanc"], ["blanc", "rouge"], ["bleu", "rouge"], ["rose", "or"], ["violet", "or"], ["vert", "blanc"], ["or", "bleu"]]).map((c) => INK[c]);
    const shells = KINDS[kind](a, b).map((s) => ({ ...STAR, ...s, ends: s.stars.map(() => rand(0.66, 1)) }));
    const calm = time - flashed < 350;        // jamais plus de trois éclairs par seconde
    if (!calm) flashed = time;
    focus.boom = time;
    watch(x, y);
    bursts.push({ x, y, r, age: 0, shells, front, flash: calm ? 0 : 1, light: shells[0].from, life: Math.max(...shells.map((s) => s.life)) });
  }
  const rgb = (c) => `rgb(${c.map(Math.round).join()})`;

  function drawShell(g, b, s) {
    const t = b.age, u = t / s.life;
    if (u >= 1) return;
    const spent = (q) => 1 - Math.exp(-s.k * Math.max(0, q));
    const spot = (q) => { const e = spent(q), v = Math.max(0, q); return [b.r * s.size * e, b.x + 0.06 * v, b.y + (s.g / s.k) * (v - e / s.k)]; };   // écart au centre, et centre
    const color = s.from.map((v, i) => mix(v, s.to[i], smooth(u * 1.5 - 0.3))), dim = 1 - smooth((u - 0.62) / 0.38);
    const lit = [];
    for (let i = 0; i < s.stars.length; i++) {
      if (u > s.ends[i]) continue;
      const late = s.blink ? t > 24 : u > 0.66;                                    // elles clignotent avant de s'éteindre
      if (late && hash(i, Math.floor(t / 3.4)) > (s.blink ? 0.45 : 0.8)) continue;
      lit.push(i);
    }
    const lines = (from, to, width, alpha) => {
      const [f0, x0, y0] = spot(from), [f1, x1, y1] = spot(to);
      g.beginPath();
      for (const i of lit) {
        const [x, y] = s.stars[i];
        g.moveTo(x0 + x * f0, y0 + y * f0);
        g.lineTo(x1 + x * f1, y1 + y * f1);
      }
      g.lineWidth = width;
      g.globalAlpha = alpha;
      g.stroke();
    };
    const bright = smooth(t / 5);
    const heads = (list, size) => {           // la couleur vire de from à to
      const turn = s.from === s.to ? 0 : smooth(u * 1.5 - 0.3);
      for (const [c, k] of [[s.from, 1 - turn], [s.to, turn]]) {
        if (k * dim < 0.02) continue;
        const star = starImage(c);
        g.globalAlpha = k * dim * bright;
        for (const [x, y] of list) g.drawImage(star, x - size / 2, y - size / 2, size, size);
      }
    };
    g.strokeStyle = rgb(color);
    if (s.split && t > s.split) {             // chaque étoile éclate en quatre
      const q = t - s.split, [f, x0, y0] = spot(s.split), tips = [];
      const arm = (p) => 34 * (1 - Math.exp(-0.055 * Math.max(0, p))), sink = (p) => 0.007 * p * p, from = q - 15;
      g.beginPath();
      for (const i of lit) for (let j = 0; j < 4; j++) {
        const [x, y] = s.stars[i], a = hash(i, 3) * 1.57 + j * 1.5708, cx = x0 + x * f, cy = y0 + y * f, c = Math.cos(a), e = Math.sin(a) * 0.85;
        tips.push([cx + c * arm(q), cy + e * arm(q) + sink(q)]);
        g.moveTo(cx + c * arm(from), cy + e * arm(from) + sink(Math.max(0, from)));
        g.lineTo(...tips[tips.length - 1]);
      }
      g.lineWidth = 1.2;
      g.globalAlpha = 0.6 * dim;
      g.stroke();
      heads(tips, 8);
      return;
    }
    const long = Math.min(t, s.tail * (0.7 + 0.5 * u)), n = s.tail > 24 ? 5 : 3;
    for (let i = 0; i < n; i++) {             // la traînée, de plus en plus vive vers l'étoile
      const k = (i + 1) / n;
      lines(t - long * (1 - i / n), t - long * (1 - k), s.w * (0.4 + 0.6 * k), dim * bright * (0.1 + 0.8 * k * k));
    }
    const [f, x0, y0] = spot(t);
    heads(lit.map((i) => [x0 + s.stars[i][0] * f, y0 + s.stars[i][1] * f]), s.w * mix(8.2, 6, u));
    if (s.glitter) {                          // poussière d'or dans la traînée
      g.beginPath();
      for (const i of lit) for (let j = 0; j < s.glitter; j++) {
        const back = hash(i * 31 + j, Math.floor(t / 2)) * long, [f, x0, y0] = spot(t - back), [x, y] = s.stars[i], wide = 1 + back * 0.1;
        const gx = x0 + x * f + (hash(j, i + t) - 0.5) * wide, gy = y0 + y * f + (hash(i, j + t) - 0.3) * wide;
        g.moveTo(gx, gy);
        g.lineTo(gx + 0.01, gy);
      }
      g.lineWidth = 1.4;
      g.globalAlpha = 0.8 * dim;
      g.strokeStyle = "#ffe4a8";
      g.stroke();
    }
  }
  function drawBurst(g, b) {
    const glow = b.flash * 0.42 * Math.exp(-b.age / 8) + 0.12 * smooth(b.age / 8) * (1 - b.age / b.life), R = b.r * GLOW;
    if (!b.front && glow > 0.012) {           // la lueur dans le ciel
      const fill = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, R), c = b.light.join();
      for (const [at, k] of [[0, 1], [0.3, 0.42], [0.62, 0.1], [1, 0]]) fill.addColorStop(at, `rgba(${c},${glow * k})`);
      g.globalAlpha = 1;
      g.fillStyle = fill;
      g.fillRect(b.x - R, b.y - R, 2 * R, 2 * R);
    }
    for (const s of b.shells) drawShell(g, b, s);
    const k = Math.exp(-b.age / 3.4), q = b.r * (0.5 + 0.06 * b.age);                     // l'éclair
    if (k < 0.03) return;
    g.globalAlpha = k * (b.flash ? 1 : 0.25);
    g.drawImage(starImage(b.light), b.x - q, b.y - q, 2 * q, 2 * q);
  }

  /* La montée : une comète d'étincelles, du bas de l'écran jusqu'au point visé. */
  const shots = [];
  function shoot(x, y, r, kind, front = false) {
    const x0 = clamp(x + rand(-0.13, 0.13) * W, 20, W - 20), y0 = H + 10;
    shots.push({ x0, y0, x, y, r, kind, front, age: 0, T: clamp(24 + (y0 - y) * 0.062, 32, 78), seed: rand(0, 99) });
  }
  const climb = (o, t) => {
    const k = clamp(t / o.T, 0, 1), e = 1 - (1 - k) ** 1.9;
    return [mix(o.x0, o.x, e) + Math.sin(t * 0.5 + o.seed) * 0.8, mix(o.y0, o.y, e)];
  };
  function drawShot(g, o) {
    for (const [from, to, width, alpha, color] of [[15, 8, 1, 0.16, "#ff9d42"], [8, 3.6, 1.5, 0.4, "#ffc46a"], [3.6, 0, 2.2, 0.9, "#ffe7b4"]]) {
      if (from > o.age) continue;
      g.beginPath();
      for (let i = 0; i <= 3; i++) g.lineTo(...climb(o, o.age - mix(from, to, i / 3)));
      g.lineWidth = width;
      g.globalAlpha = alpha;
      g.strokeStyle = color;
      g.stroke();
    }
    g.strokeStyle = "#ffd58a";                // des étincelles s'en détachent
    g.lineWidth = 1.3;
    for (const q of [0, 1, 2]) {
      g.beginPath();
      for (let id = Math.max(0, Math.floor(o.age) - 26); id <= o.age; id++) for (let j = 0; j < 3; j++) {
        const born = id + hash(id, j + o.seed), back = o.age - born, die = 9 + 20 * hash(j + 7, id);
        if (back < 0 || back > die || Math.floor((back / die) * 3) !== q) continue;
        const [x, y] = climb(o, born), sx = x + (hash(id + 3, j) - 0.5) * back * 0.55, sy = y + 0.011 * back * back;
        g.moveTo(sx, sy);
        g.lineTo(sx + 0.01, sy + 1);
      }
      g.globalAlpha = [0.9, 0.5, 0.2][q];
      g.stroke();
    }
    const [x, y] = climb(o, o.age);
    g.globalAlpha = 1;
    g.drawImage(starImage(INK.or), x - 8, y - 8, 16, 16);
  }
  function moveFire(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const o = shots[i];
      if ((o.age += dt) >= o.T) { shots.splice(i, 1); explode(o.x, o.y, o.r, o.kind, o.front); }
      else if (o.age > 8) watch(...climb(o, o.age));
    }
    for (let i = bursts.length - 1; i >= 0; i--) if ((bursts[i].age += dt) > bursts[i].life) bursts.splice(i, 1);
  }

  /* ---------------- Guirlandes ----------------
     Une corde tendue entre de petits mâts au-dessus de chaque carte, et sous la nav.
     C'est une vraie corde : des points reliés, qui pèsent, se balancent et se laissent
     bousculer. Un fanion pend à chaque maillon, un lampion au milieu d'une travée sur
     deux. Tout est repéré depuis le coin de la carte : u vers la droite, v vers le bas. */
  const LINK = 13;                            // longueur d'un maillon

  function hang(s) {
    Object.assign(s, { age: 0, wide: 0, k: 1, masts: [], rope: [], lamps: [], stir: 0, stocked: false, things: [] });
  }
  const rise = (s, i) => pop((s.age - 6 - i * 7) / 42);      // les mâts se dressent l'un après l'autre
  const tall = (s) => (s.nav ? 0 : s.cap - 4);
  const mastTop = (s, m, i) => (s.nav ? s.bottom - s.y0 - 2 : baseY(s, s.edgeL + m) - s.y0 - tall(s) * rise(s, i));

  function string(s) {
    const { nav } = s, wide = s.wide = s.edgeR - s.edgeL, k = s.k = nav ? 0.72 : clamp(s.cap / 32, 0.6, 1);
    s.masts = [];
    s.rope = [];
    s.lamps = [];
    if (!s.el) return;
    const inset = nav ? s.round * 0.95 : Math.max(12, s.round * 0.9), n = Math.max(1, Math.round((wide - 2 * inset) / (nav ? 150 : 104 + 40 * k)));
    const span = (wide - 2 * inset) / n, links = Math.max(3, Math.round(span / LINK / k)), sag = (nav ? 9 : 7) * k;
    s.link = (span / links) * (1 + (8 / 3) * (sag / span) ** 2);
    for (let i = 0; i <= n; i++) {
      const u = inset + i * span, v = mastTop(s, u, i);
      s.masts.push(u);
      s.rope.push({ u, v, pu: u, pv: v, pin: i, lean: 0, push: 0 });
      if (i === n) break;
      const lamp = !nav && n > 1 ? i % 2 === 1 : !nav && links > 5;
      for (let j = 1; j < links; j++) {
        const q = j / links, node = { u: u + q * span, v: v + 4 * sag * q * (1 - q), lean: 0, push: 0 };
        s.rope.push(Object.assign(node, { pu: node.u, pv: node.v }));
        if (lamp && j === Math.floor(links / 2)) {
          node.lamp = { color: pick(["rouge", "blanc", "bleu"]), swing: 0, spin: 0, seed: rand(0, 99) };
          s.lamps.push(node);
        }
      }
    }
    s.lamps.forEach((node, i) => { node.lamp.color = ["rouge", "blanc", "bleu"][(i + Math.floor(s.seed * 9)) % 3]; });
  }

  /* Le vent, par rafales qui passent de gauche à droite. */
  const wind = (x) => smooth(noise(x * 0.0035 - time * 0.0004, 4.5) * 1.9 - 0.45);

  function swing(s) {                         // un pas de 1/60 s
    const { rope, link, k } = s;
    const mu = ptr.x - s.edgeL, mv = ptr.y - s.y0, fast = ptr.inside && Math.hypot(ptr.vx, ptr.vy) > 0.3;
    let stir = 0;
    for (const n of rope) {
      const near = fast ? 1 - Math.hypot(n.u - mu, n.v + 5 - mv) / 48 : 0, w = wind(s.edgeL + n.u);
      if (near > 0) {
        if (n.pin === undefined) { n.pu -= clamp(ptr.vx, -24, 24) * 0.05 * near; n.pv -= clamp(ptr.vy, -24, 24) * 0.05 * near; }
        n.push += clamp(ptr.vx, -26, 26) * 0.013 * near;
        if (n.lamp) n.lamp.spin += clamp(ptr.vx, -26, 26) * 0.006 * near;
      }
      const goal = 0.1 + 0.42 * w + 0.2 * w * Math.sin(time * 0.009 + n.u * 0.11) + (n.pu - n.u) * 0.5;      // le fanion flotte
      n.push = (n.push + (goal - n.lean) * 0.055) * 0.9;
      n.lean = clamp(n.lean + n.push, -1.7, 1.7);
      if (n.lamp) {
        n.lamp.spin = (n.lamp.spin + (0.12 * w - n.lamp.swing) * 0.02 + (n.pu - n.u) * 0.02) * 0.975;
        n.lamp.swing = clamp(n.lamp.swing + n.lamp.spin, -1.1, 1.1);
      }
      const du = (n.u - n.pu) * 0.975, dv = (n.v - n.pv) * 0.975;
      n.pu = n.u;
      n.pv = n.v;
      if (n.pin === undefined) {
        n.u += du + 0.012 * w;
        n.v += dv + (n.lamp ? 0.12 : 0.055) * k + 0.05 * w * Math.sin(time * 0.0043 + n.u * 0.045);
      }
      stir = Math.max(stir, Math.abs(du), Math.abs(dv), Math.abs(n.push) * 6);
    }
    for (let turn = 0; turn < 6; turn++) for (let i = 1; i < rope.length; i++) {   // les maillons gardent leur longueur
      const a = rope[i - 1], b = rope[i], du = b.u - a.u, dv = b.v - a.v, d = Math.hypot(du, dv) || 1, over = (d - link) / d;
      const wa = a.pin !== undefined ? 0 : a.lamp ? 0.35 : 1, wb = b.pin !== undefined ? 0 : b.lamp ? 0.35 : 1, all = wa + wb || 1;
      a.u += du * over * (wa / all);
      a.v += dv * over * (wa / all);
      b.u -= du * over * (wb / all);
      b.v -= dv * over * (wb / all);
    }
    s.stir = stir;
  }

  const mastImage = (h) => image("mât " + h, 10, h + 8, 5, h + 5, (g) => {
    g.fillStyle = "#e9dfcb";
    softPath(g, [[-1.05, -h], [1.05, -h], [1.5, 0.6], [1.7, 1.6], [-1.7, 1.6], [-1.5, 0.6]]);
    g.fill();
    g.fillStyle = "#f0bd4e";
    disc(g, 0, -h - 0.6, 2.5);
    shadeOn(g, CHALK.mast, -3.4, -h - 4, 7, h + 7);
  }, 2);
  const LAMP = 7.6;                           // rayon d'un lampion
  const PAPER = { rouge: ["#c42f33", "#ff6a55"], blanc: ["#e6b878", "#fff3d2"], bleu: ["#2c55c4", "#7fb0ff"] };       // bord, cœur
  const lampImage = (color) => image("lampion " + color, 22, 28, 11, 6, (g) => {        // l'origine est son attache
    const r = LAMP, y = r + 4, fill = g.createRadialGradient(0, y + 0.8, 0, 0, y + 0.8, r * 1.15);
    fill.addColorStop(0, "#fffbe8");
    fill.addColorStop(0.35, PAPER[color][1]);
    fill.addColorStop(1, PAPER[color][0]);
    g.strokeStyle = "#5b4a3a";
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 4);
    g.stroke();
    g.fillStyle = fill;
    disc(g, 0, y, r, r * 0.94);
    g.lineWidth = 0.6;                        // les plis du papier
    g.strokeStyle = "rgba(90,20,10,0.24)";
    for (const q of [-0.62, -0.3, 0, 0.3, 0.62]) {
      const w = r * Math.sqrt(1 - q * q);
      g.beginPath();
      g.moveTo(-w, y + q * r * 0.94);
      g.quadraticCurveTo(0, y + q * r * 0.94 + 1.5, w, y + q * r * 0.94);
      g.stroke();
    }
    shadeOn(g, CHALK.paper, -r, y - r, 2 * r, 2 * r);
    g.fillStyle = "#453a4e";
    for (const q of [-1, 1]) { softPath(g, [[-2.9, y + q * r * 0.86], [2.9, y + q * r * 0.86], [2.5, y + q * r * 1.08], [-2.5, y + q * r * 1.08]]); g.fill(); }
  }, 2);
  const glowImage = (c) => image("lueur " + c, 80, 80, 40, 40, (g) => {
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 40);
    for (const [at, a] of [[0, 0.5], [0.22, 0.3], [0.5, 0.09], [1, 0]]) fill.addColorStop(at, `rgba(${c.join()},${a})`);
    g.fillStyle = fill;
    g.fillRect(-40, -40, 80, 80);
  }, 0.5);
  const LIGHT = { rouge: [255, 110, 80], blanc: [255, 214, 140], bleu: [110, 160, 255] };
  const FLAG = ["#3f6fe6", "#f8f4ea", "#e5474d"];

  function drawGarland(s) {
    const { g, rope, k } = s, X = s.edgeL, Y = s.y0;
    if (!rope.length) return;
    for (const { u, v, lamp } of s.lamps) {   // la lumière des lampions, qui tremble un peu
      const up = smooth((s.age - 60) / 50) * (0.8 + 0.35 * noise(time * 0.004, lamp.seed));
      g.globalAlpha = Math.min(1, up);
      g.save();
      g.translate(X + u + Math.sin(-lamp.swing) * 11 * k, Y + v + 11 * k);
      g.scale(k, k);
      stamp(g, glowImage(LIGHT[lamp.color]));
      g.restore();
    }
    g.globalAlpha = 1;
    if (!s.nav) s.masts.forEach((u, i) => {
      const up = rise(s, i);
      if (up <= 0) return;
      g.save();
      g.translate(X + u, baseY(s, X + u));
      g.scale(k * 0.4 + 0.6, up);
      stamp(g, mastImage(Math.round(tall(s))));
      g.restore();
    });
    const flags = [], h = LINK * k * 1.12;
    for (let i = 1; i < rope.length; i++) {
      const a = rope[i - 1], b = rope[i], open = smooth((s.age - 34 - i * 0.7) / 26);
      if (open < 0.02 || a.lamp || b.lamp) continue;
      const mu = X + (a.u + b.u) / 2, mv = Y + (a.v + b.v) / 2, tu = (b.u - a.u) * 0.43, tv = (b.v - a.v) * 0.43;
      const lean = (a.lean + b.lean) / 2, long = h * open * (1 - 0.16 * Math.abs(Math.sin(lean * 2.4 + i))), bend = Math.sin(time * 0.006 + i * 1.7) * 0.9 * k * (0.4 + Math.abs(lean));
      flags.push({ a: [mu - tu, mv - tv], b: [mu + tu, mv + tv], m: [mu, mv], tip: [mu + Math.sin(lean) * long, mv + Math.cos(lean) * long], bend, color: i % 3 });
    }
    const edge = (p, q, bend) => g.quadraticCurveTo((p[0] + q[0]) / 2 + bend, (p[1] + q[1]) / 2 - bend * 0.3, q[0], q[1]);
    FLAG.forEach((color, c) => {
      g.fillStyle = color;
      g.beginPath();
      for (const f of flags) if (f.color === c) { g.moveTo(...f.a); g.lineTo(...f.b); edge(f.b, f.tip, f.bend); edge(f.tip, f.a, f.bend); }
      g.fill();
    });
    g.fillStyle = "rgba(20,16,60,0.2)";       // le côté droit dans l'ombre
    g.beginPath();
    for (const f of flags) { g.moveTo(...f.m); g.lineTo(...f.b); edge(f.b, f.tip, f.bend); g.quadraticCurveTo((f.tip[0] + f.m[0]) / 2 + f.bend + 1, (f.tip[1] + f.m[1]) / 2, ...f.m); }
    g.fill();
    g.strokeStyle = "#d8ccb4";                // la corde
    g.lineWidth = 1.1 * k + 0.1;
    g.lineJoin = g.lineCap = "round";
    g.beginPath();
    rope.forEach(({ u, v }) => g.lineTo(X + u, Y + v));
    g.stroke();
    for (const { u, v, lamp } of s.lamps) {
      const up = pop((s.age - 46) / 34);
      if (up <= 0) continue;
      g.save();
      g.translate(X + u, Y + v);
      g.rotate(lamp.swing);
      g.scale(k * up, k * up);
      stamp(g, lampImage(lamp.color));
      g.restore();
    }
  }

  /* ---------------- Fusées : dessin ----------------
     Une fusée à baguette, l'origine en son milieu, la pointe en haut. Elle attend dans
     une bouteille de champagne vide. */
  const TIP = 27, TAIL = 27;                  // du milieu à la pointe, et au bout de la baguette
  const SHELLS = [["#3f6fe6", "#fbf7ee", "#e5474d"], ["#fbf7ee", "#e5474d", "#3f6fe6"], ["#e5474d", "#fbf7ee", "#f0bd4e"]];    // tube, motif, pointe
  const rocketImage = (paint) => image("fusée " + paint, 20, 60, 10, 30, (g) => {
    const [tube, mark, tip] = SHELLS[paint], w = 4.4, top = -TIP + 8.5, low = 3;
    g.fillStyle = "#c9a878";                  // la baguette
    g.fillRect(-0.95, -6, 1.9, TAIL + 6);
    g.fillStyle = "#5a4a44";                  // la tuyère
    softPath(g, [[-2.6, low - 1], [2.6, low - 1], [3.2, low + 2.6], [-3.2, low + 2.6]]);
    g.fill();
    g.save();
    g.beginPath();
    g.moveTo(-w, top);
    g.lineTo(w, top);
    g.lineTo(w, low);
    g.quadraticCurveTo(0, low + 1.6, -w, low);
    g.fillStyle = tube;
    g.fill();
    g.clip();
    g.fillStyle = mark;
    if (paint === 0) for (const [x, y, r] of [[-1.9, -13.6, 1.5], [2.2, -9.4, 1.7], [-1.6, -4.6, 1.6], [2.4, 0, 1.3]]) star(g, x, y, r);
    if (paint === 1) for (let i = -1; i < 5; i++) {        // une spirale
      g.beginPath();
      g.moveTo(-w, top + i * 6.4 + 5);
      g.lineTo(w, top + i * 6.4);
      g.lineTo(w, top + i * 6.4 + 3);
      g.lineTo(-w, top + i * 6.4 + 8);
      g.fill();
    }
    if (paint === 2) { g.fillRect(-w, -13, 2 * w, 3); g.fillRect(-w, -4, 2 * w, 3); g.fillStyle = tip; g.fillRect(-w, -9.4, 2 * w, 4); }
    g.restore();
    g.beginPath();                            // la pointe
    g.moveTo(-w - 1, top + 0.6);
    g.quadraticCurveTo(-1.6, top - 5, 0, -TIP);
    g.quadraticCurveTo(1.6, top - 5, w + 1, top + 0.6);
    g.quadraticCurveTo(0, top + 2.2, -w - 1, top + 0.6);
    g.fillStyle = tip;
    g.fill();
    shadeOn(g, CHALK.tube, -w - 1.5, -TIP - 1, 2 * w + 3, TIP + low + 5);
  }, 2);
  function star(g, x, y, r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - TAU / 4, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.fill();
  }
  const NECK = 27;                            // hauteur d'une bouteille
  const bottleImage = () => image("bouteille", 18, 32, 9, 30, (g) => {
    softPath(g, mirror([[1.6, -NECK], [2.5, -NECK + 0.4], [2.5, -NECK + 6], [2.9, -NECK + 9.5], [5.4, -NECK + 13.5], [5.6, -10], [5.6, -1.2], [4, 0.4]]));
    g.fillStyle = "#2f6b4f";
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = "#e9b949";                  // le papier doré du goulot
    g.fillRect(-6, -NECK - 1, 12, 7.4);
    g.fillStyle = "#f6eeda";                  // l'étiquette, avec sa cocarde
    g.fillRect(-6, -11.4, 12, 7.6);
    for (const [r, color] of [[2.7, "#e5474d"], [1.85, "#fbf7ee"], [1, "#3f6fe6"]]) { g.fillStyle = color; disc(g, 0, -7.6, r); }
    g.restore();
    shadeOn(g, CHALK.glass, -6.5, -NECK - 1, 13, NECK + 2);
    g.strokeStyle = "rgba(226,255,238,0.55)";
    g.lineWidth = 0.9;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(-3.6, -13.4);
    g.quadraticCurveTo(-3, -15.4, -1.4, -17.8);
    g.stroke();
  }, 2);

  /* ---------------- Personnages : dessin ----------------
     Parachutistes et public ont la même tête : une boule où les yeux, les joues et la
     bouche glissent quand elle se tourne (yaw) ou se lève (pitch). */
  const HEAD = 7.8;
  const SKIN = ["#f4cba8", "#e6b088", "#c98d62", "#99674a", "#f8d9c0"];
  const headImage = (skin) => image("tête " + skin, HEAD * 2.6, HEAD * 2.4, HEAD * 1.3, HEAD * 1.2, (g) => {
    g.fillStyle = SKIN[skin];
    softPath(g, mirror([[0.3, -1.02], [0.86, -0.72], [1.02, -0.05], [0.9, 0.62], [0.42, 1.02]].map(([x, y]) => [x * HEAD, y * HEAD])));
    g.fill();
    shadeOn(g, CHALK.skin, -HEAD * 1.05, -HEAD * 1.05, HEAD * 2.1, HEAD * 2.1);
  }, 2);
  const HAIR = ["#33272a", "#6b4630", "#c9974f", "#a9a7ab", "#a4502f"];
  const cropImage = (hair) => image("coupe courte " + hair, HEAD * 2.6, HEAD * 1.8, HEAD * 1.3, HEAD * 1.25, (g) => {
    g.fillStyle = HAIR[hair];
    softPath(g, [[-1.05, 0.02], [-1.08, -0.6], [-0.5, -1.12], [0.5, -1.12], [1.08, -0.6], [1.05, 0.02], [0.86, -0.3], [0.5, -0.56], [-0.5, -0.56], [-0.86, -0.3]].map(([x, y]) => [x * HEAD, y * HEAD]));
    g.fill();
    shadeOn(g, CHALK.tube, -HEAD * 1.1, -HEAD * 1.2, HEAD * 2.2, HEAD * 1.6);
  }, 2);
  /* f : yaw, pitch, blink ; ooh : bouche ouverte, de 0 à 1 */
  function drawFace(g, f, skin) {
    const R = HEAD, on = (lon, lat) => [Math.sin(lon + f.yaw) * Math.cos(lat * 0.6) * R * 0.97, Math.sin(lat + f.pitch) * R * 0.96, Math.cos(lon + f.yaw)];
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.86, 0.34);
      g.fillStyle = "rgba(226,92,92,0.26)";
      if (z > 0.05) disc(g, x, y, R * 0.21 * z, R * 0.15);
    }
    g.lineCap = "round";
    for (const side of [-1, 1]) {
      const [x, y, z] = on(side * 0.44, -0.04 - f.ooh * 0.06);
      if (z < 0.05) continue;
      g.strokeStyle = "#2d3139";
      if (f.blink < 0) {
        g.lineWidth = R * 0.1;
        g.beginPath();
        g.arc(x, y - R * 0.04, R * 0.13, 0.25, Math.PI - 0.25);
        g.stroke();
      } else {
        const big = 1 + 0.2 * f.ooh;
        g.fillStyle = "#2d3139";
        disc(g, x, y, R * 0.125 * Math.min(1, z + 0.15) * big, R * 0.165 * big);
        g.fillStyle = "rgba(255,255,255,0.92)";
        disc(g, x - R * 0.035, y - R * 0.06, R * 0.046);
      }
      const [bx, by] = on(side * 0.46, -0.4 - f.ooh * 0.12);                 // sourcils
      g.globalAlpha = 0.55;
      g.lineWidth = R * 0.075;
      g.beginPath();
      g.moveTo(bx - R * 0.14 * z, by + R * 0.02 * side);
      g.quadraticCurveTo(bx, by - R * 0.07, bx + R * 0.14 * z, by - R * 0.02 * side);
      g.stroke();
      g.globalAlpha = 1;
    }
    const [nx, ny] = on(0, 0.17), [mx, my, mz] = on(-0.25 * f.yaw, 0.47);     // la bouche reste dans le visage, de profil
    g.strokeStyle = skin === 3 ? "rgba(60,20,20,0.5)" : "rgba(150,70,60,0.5)";
    g.lineWidth = R * 0.09;
    g.beginPath();                            // le nez
    g.arc(nx + Math.sin(f.yaw) * R * 0.1, ny, R * 0.09, 0.2, Math.PI - 0.2);
    g.stroke();
    if (f.ooh > 0.12) {
      g.fillStyle = "#7c2f38";
      disc(g, mx, my + R * 0.03, R * (0.1 + 0.05 * f.ooh) * mz, R * (0.05 + 0.13 * f.ooh));
    } else {
      g.strokeStyle = "#8d3f42";
      g.lineWidth = R * 0.095;
      g.beginPath();
      g.arc(mx, my - R * 0.13, R * 0.22 * mz, 0.45, Math.PI - 0.45);
      g.stroke();
    }
  }

  /* ---------------- Parachutistes : dessin ----------------
     Origine : le sol, entre les pieds. */
  const camo = (g, x, y, w, h, seed) => {     // taches de camouflage, sur ce qui est déjà peint
    g.save();
    g.globalCompositeOperation = "source-atop";
    for (let i = 0; i < 16; i++) {
      const at = (q) => hash(i, seed + q);
      g.fillStyle = ["#4d6547", "#8d7a55", "#3c4f3e"][i % 3];
      disc(g, x + at(1) * w, y + at(2) * h, 1.3 + 1.7 * at(3), 0.9 + 0.8 * at(4), at(5) * 3);
    }
    g.restore();
  };
  const torsoImage = () => image("treillis", 20, 20, 10, 18, (g) => {
    g.fillStyle = "#75905f";
    softPath(g, mirror([[2.4, -15.6], [6.2, -14.2], [7, -9], [6.6, -1.4], [4.4, 0.6]]));
    g.fill();
    camo(g, -7.5, -15.5, 15, 16, 3);
    g.fillStyle = "#3d4a3a";                  // le harnais et le ceinturon
    for (const q of [-1, 1]) { g.beginPath(); g.moveTo(q * 5, -15); g.lineTo(q * 3.2, -15.4); g.lineTo(q * 2.2, -2); g.lineTo(q * 3.9, -2); g.fill(); }
    g.fillRect(-7, -3.6, 14, 2.3);
    g.fillStyle = "#e9b949";
    g.fillRect(-1.3, -3.7, 2.6, 2.5);
    shadeOn(g, CHALK.cloth, -7.6, -16, 15.2, 17);
  }, 2);
  const beretImage = (badge = true) => image("béret " + badge, 26, 16, 13, 10, (g) => {
    softPath(g, [[-8.4, -0.6], [-10.9, -3.4], [-9, -7], [-2, -8.4], [5.6, -7], [8.3, -3], [7.9, 0.2], [0, 1.1]]);
    g.fillStyle = badge ? "#c9283c" : "#30364a";
    g.fill();
    shadeOn(g, CHALK.beret, -10.5, -8.5, 19, 10);
    g.strokeStyle = "#1d2027";                // le liseré de cuir
    g.lineWidth = 1.2;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(-7.9, -0.3);
    g.quadraticCurveTo(0, 2.2, 7.7, 0.3);
    g.stroke();
    if (!badge) return;
    g.fillStyle = "#f3d27a";                  // l'insigne
    disc(g, 4.4, -2.8, 1.7);
    g.fillStyle = "#b98a35";
    disc(g, 4.4, -2.8, 0.75);
  }, 2);

  function limb(g, pts, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x, y);
    g.stroke();
  }
  function drawPara(g, o) {
    const s = Math.sin(o.yaw), co = Math.cos(o.yaw), { trot, run } = o, air = !o.s, squat = o.squat * 4.5;
    g.save();
    g.translate(o.x, o.y);
    g.rotate(o.tilt);
    g.scale(o.size, o.size);
    if (air && o.sail > 0.01) drawSail(g, o);
    g.lineCap = g.lineJoin = "round";

    /* jambes : au pas, un genou plie pendant que l'autre jambe porte */
    const hipY = -11.5 + squat, wave = air ? Math.sin(time * 0.012 + o.seed) : 0;
    const legs = [-1, 1].map((side) => {
      const p = run + (side > 0 ? 0 : Math.PI), swing = Math.sin(p) * trot, lift = Math.max(0, Math.cos(p)) * trot;
      const hx = side * 2.9 * (0.3 + 0.7 * co), fx = hx * 1.08 + swing * 5.6 * s + (air ? side * wave * 1.6 : 0), fy = -1.7 - lift * 3.4 + (air ? 1.6 + side * wave : 0);
      return { side, hx, fx, fy, kx: (hx + fx) / 2 + (lift * 2.6 + squat * 0.35) * (Math.abs(s) > 0.2 ? Math.sign(s) : side), ky: (hipY + fy) / 2 - lift * 1.2, z: side * s };
    }).sort((a, b) => a.z - b.z);
    for (const l of legs) {
      limb(g, [[l.hx, hipY], [l.kx, l.ky], [l.fx, l.fy - 1]], 4.7, l === legs[0] ? "#5f7650" : "#6f8a5b");
      g.fillStyle = "#23262e";
      disc(g, l.fx + s * 1.5, l.fy + 0.3, 3 + Math.abs(s) * 0.7, 1.9);
      g.fillRect(l.fx - 2.1, l.fy - 3, 4.2, 3);
    }

    /* bras : ils balancent à l'opposé des jambes ; le droit salue */
    const bob = -Math.abs(Math.sin(run)) * 1.1 * trot + squat, sy = -23.4 + bob, up = o.panic;
    const arm = (side) => {
      const x = side * 6.6 * (0.42 + 0.58 * co), swing = -Math.sin(run + (side > 0 ? 0 : Math.PI)) * trot;
      let ex = x + side * 1.6 * co + swing * 2.4 * s, ey = sy + 5.6, hx = x + side * 0.9 * co + swing * 6 * s, hy = sy + 11 - Math.abs(swing) * 1.8;
      const mixTo = (k, a, b, c, d) => { ex = mix(ex, a, k); ey = mix(ey, b, k); hx = mix(hx, c, k); hy = mix(hy, d, k); };
      if (o.sail > 0.4 && air) mixTo(1, side * 11.4, sy - 3.6, side * 10.6, sy - 12.5);               // aux suspentes
      if (up > 0.01) mixTo(up, side * 10.4, sy - 1.8 + side * wave * 2, side * 12.6 + wave, sy - 8 - side * wave * 3);
      if (side < 0 && o.salute > 0.01) mixTo(o.salute, x - 6.4 * Math.max(0.5, co), sy - 2, x * 0.86 + s * 3.4, sy - 9.4);
      limb(g, [[x, sy + 0.6], [ex, ey], [hx, hy]], 4, side * s < 0 ? "#5f7650" : "#6f8a5b");
      g.fillStyle = SKIN[o.skin];
      disc(g, hx, hy, 2.1);
    };
    const [behind, before] = s > 0 ? [-1, 1] : [1, -1], aloft = air && (o.sail > 0.4 || up > 0.3);
    if (Math.abs(s) > 0.25 || aloft) arm(behind);
    if (aloft) arm(before);                   // les bras levés passent derrière la tête
    g.save();
    g.translate(0, hipY + 1.2 + bob - squat);
    g.scale(0.88 + 0.12 * co, 1);
    stamp(g, torsoImage());
    g.restore();
    if (Math.abs(s) <= 0.25 && !aloft) arm(behind);

    /* tête et béret */
    g.save();
    g.translate(s * 1.4, -33.4 + bob + o.pitch * 0.9);
    for (const side of [-1, 1]) {             // oreilles
      const x = Math.sin(side * 1.45 + o.yaw * 0.9) * HEAD, z = Math.cos(side * 1.45 + o.yaw * 0.9);
      g.fillStyle = SKIN[o.skin];
      if (z > -0.45) disc(g, x, 0.8, 1.7, 2.2);
    }
    stamp(g, headImage(o.skin));
    drawFace(g, o, o.skin);
    g.translate(-s * 1.1, o.pitch * (o.pitch < 0 ? 5 : 1.5));
    stamp(g, cropImage(o.hair));
    g.translate(0, -HEAD * 0.52 - o.hat);
    g.rotate(-0.1 - s * 0.1 + o.hat * 0.03);
    stamp(g, beretImage());
    g.restore();
    if (!aloft) arm(before);
    g.restore();
  }

  /* La voile : une coupole de six fuseaux, et ses suspentes. sail : gonflée, de 0 à 1 ;
     une fois au sol, elle s'affaisse sous le vent (drop). */
  const SAIL = 34, LINES = 62;                // demi-largeur ; hauteur du bord au-dessus du sol
  const sailImage = (paint) => image("voile " + paint, SAIL * 2.2, 46, SAIL * 1.1, 36, (g) => {
    const colors = [["#3f6fe6", "#3f6fe6", "#fbf7ee", "#fbf7ee", "#e5474d", "#e5474d"], ["#e5474d", "#fbf7ee", "#e5474d", "#fbf7ee", "#e5474d", "#fbf7ee"], ["#fbf7ee", "#3f6fe6", "#fbf7ee", "#3f6fe6", "#fbf7ee", "#3f6fe6"]][paint];
    const at = (i) => -Math.cos((i / 6) * Math.PI) * SAIL, top = -30;
    g.fillStyle = "#232b52";                  // l'intérieur, qu'on devine sous le bord
    g.beginPath();
    g.ellipse(0, 0.5, SAIL * 0.985, 5.2, 0, 0, TAU);
    g.fill();
    for (let i = 0; i < 6; i++) {             // un fuseau, du sommet jusqu'au bord en feston
      const a = at(i), b = at(i + 1), low = (x) => 5 * Math.sqrt(Math.max(0, 1 - (x / SAIL) ** 2));
      g.beginPath();
      g.moveTo(0, top);
      g.bezierCurveTo(a * 0.55, top, a, top * 0.55, a, low(a));
      g.quadraticCurveTo((a + b) / 2, low((a + b) / 2) - 3.4, b, low(b));
      g.bezierCurveTo(b, top * 0.55, b * 0.55, top, 0, top);
      g.fillStyle = colors[i];
      g.fill();
    }
    g.strokeStyle = "rgba(30,26,80,0.22)";    // les coutures
    g.lineWidth = 0.8;
    g.beginPath();
    for (let i = 1; i < 6; i++) { const a = at(i); g.moveTo(0, top); g.bezierCurveTo(a * 0.55, top, a, top * 0.55, a, 5 * Math.sqrt(Math.max(0, 1 - (a / SAIL) ** 2))); }
    g.stroke();
    shadeOn(g, CHALK.sail, -SAIL, top - 4, SAIL * 2, 42);
  }, 1.5);
  function drawSail(g, o) {
    const k = o.sail, fall = o.drop, y = mix(-LINES, -5, smooth(fall)), sx = (0.34 + 0.66 * k) * (1 + 0.14 * fall), sy = k * (1 - 0.86 * smooth(fall)), dx = fall * o.blown * 34;
    g.save();
    g.globalAlpha *= 1 - smooth((fall - 0.45) / 0.55);
    if (fall < 0.5) {
      g.strokeStyle = `rgba(214,222,240,${0.62 * (1 - fall * 2)})`;
      g.lineWidth = 0.7;
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const x = -Math.cos((i / 6) * Math.PI) * SAIL * sx + dx;
        g.moveTo((i < 3 ? -1 : 1) * 5.4, -24);
        g.quadraticCurveTo(x * 0.55, y * 0.7, x, y + 4 * Math.sin((i / 6) * Math.PI) * sy);
      }
      g.stroke();
    }
    g.translate(dx, y);
    g.scale(sx, Math.max(0.05, sy));
    stamp(g, sailImage(o.paint));
    g.restore();
  }

  /* ---------------- Avion de transport : dessin ----------------
     Vu de côté, le nez à droite. Origine : le milieu du fuselage. */
  const CARGO = 128;                          // longueur
  const cargoImage = () => image("avion de transport", CARGO * 1.1, 66, CARGO * 0.55, 42, (g) => {
    const body = "#93a199", dark = "#6f7d78";
    g.fillStyle = dark;                       // la dérive et l'empennage en T
    g.beginPath();
    g.moveTo(-40, -8);
    g.quadraticCurveTo(-49, -18, -56, -35);
    g.lineTo(-66, -35);
    g.quadraticCurveTo(-61, -18, -60, -6);
    g.fill();
    softPath(g, [[-50, -37.5], [-52, -34.6], [-70, -34.2], [-70, -36.6], [-58, -38.4]]);
    g.fill();
    g.beginPath();                            // le fuselage
    g.moveTo(64, 0.5);
    g.quadraticCurveTo(62, -5.4, 53, -8.2);
    g.quadraticCurveTo(46, -10.4, 34, -10.4);
    g.lineTo(-30, -10.4);
    g.quadraticCurveTo(-52, -10, -63, -7.6);
    g.lineTo(-62, -4.6);
    g.quadraticCurveTo(-46, 0, -34, 7.4);
    g.lineTo(-30, 8.6);
    g.lineTo(44, 8.6);
    g.quadraticCurveTo(61, 8, 64, 0.5);
    g.fillStyle = body;
    g.fill();
    g.fillStyle = "#1b2030";                  // la soute, ouverte
    g.beginPath();
    g.moveTo(-61, -4.2);
    g.quadraticCurveTo(-46, 0, -34, 7.4);
    g.lineTo(-34, 1.4);
    g.quadraticCurveTo(-47, -3.6, -61, -4.2);
    g.fill();
    g.strokeStyle = dark;                     // la rampe
    g.lineWidth = 2;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(-33, 8.2);
    g.lineTo(-48, 10.6);
    g.stroke();
    g.fillStyle = dark;                       // le train rentré
    softPath(g, [[-16, 6], [-10, 11.4], [10, 11.4], [17, 6]]);
    g.fill();
    g.fillStyle = "#22304f";                  // les vitres du poste
    softPath(g, [[50, -7.6], [57.5, -4.2], [56.5, -2.2], [47.5, -3.2]]);
    g.fill();
    g.strokeStyle = body;
    g.lineWidth = 0.8;
    for (const x of [51, 54.2]) { g.beginPath(); g.moveTo(x, -8); g.lineTo(x - 0.8, -2); g.stroke(); }
    g.fillStyle = "#22304f";
    for (const x of [38, 30, -20, -26]) disc(g, x, -3.6, 1.15);
    for (const [r, color] of [[4.6, "#e5474d"], [3.15, "#fbf7ee"], [1.6, "#3f6fe6"]]) { g.fillStyle = color; disc(g, -36.5, -4, r); }        // la cocarde
    shadeOn(g, CHALK.steel, -80, -40, 175, 74);
    const fill = g.createLinearGradient(0, -14, 0, 12);                                  // la lumière vient d'en haut
    fill.addColorStop(0, "rgba(255,255,255,0.28)");
    fill.addColorStop(0.4, "rgba(255,255,255,0)");
    fill.addColorStop(1, "rgba(10,14,34,0.38)");
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = fill;
    g.fillRect(-80, -42, 160, 66);
  });
  const wingImage = () => image("aile d'avion", 60, 26, 30, 14, (g) => {
    g.fillStyle = "#828f89";
    for (const [x, y] of [[17, 0.6], [6, 3]]) {              // les nacelles des moteurs
      softPath(g, [[x + 8, y - 1.6], [x + 9, y + 1], [x + 5, y + 3.2], [x - 9, y + 2.4], [x - 12, y], [x - 6, y - 3]]);
      g.fill();
    }
    g.fillStyle = "#a3b0a8";
    softPath(g, [[13, -4.6], [16, -2.2], [6, 1.4], [-14, 2.6], [-19, 1], [-8, -4.6]]);
    g.fill();
    shadeOn(g, CHALK.steel, -20, -6, 48, 14);
  });
  function drawCargo(g, o) {
    g.save();
    g.translate(o.x, o.y);
    g.scale(o.way * o.scale, o.scale);
    g.rotate(o.tilt);
    stamp(g, cargoImage());
    g.translate(2, -9);
    stamp(g, wingImage());
    for (const [x, y, q] of [[27, 0.2, 0], [16, 2.8, 1.3]]) {                           // les hélices, floues
      g.fillStyle = "rgba(220,230,240,0.22)";
      disc(g, x, y, 2.4, 12.5);
      g.strokeStyle = "rgba(235,240,248,0.7)";
      g.lineWidth = 1.5;
      const h = Math.cos(time * 0.03 + q) * 12;
      g.beginPath();
      g.moveTo(x, y - h);
      g.lineTo(x, y + h);
      g.stroke();
      g.fillStyle = "#4a5557";
      disc(g, x + 0.6, y, 1.9, 1.7);
    }
    if (Math.sin(time * 0.0063) > 0.86) { g.globalAlpha = 0.9; g.drawImage(starImage(INK.rouge), -69, -36, 16, 16); }            // le feu de queue
    g.restore();
  }

  /* ---------------- Étincelles ---------------- */
  const sparks = [];
  function spark(x, y, vx, vy, life, size = 1.5, color = "#ffd68c") {
    if (sparks.length < 260) sparks.push({ x, y, vx, vy, life, max: life, size, color });
  }
  function moveSparks(dt) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      if ((p.life -= dt) <= 0) { sparks.splice(i, 1); continue; }
      p.vy += 0.09 * dt;
      p.vx *= Math.pow(0.95, dt);
      p.vy *= Math.pow(0.95, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  function drawSparks(g) {
    for (const p of sparks) {
      const k = p.life / p.max;
      g.globalAlpha = Math.min(1, k * 1.6);
      g.strokeStyle = k > 0.7 ? "#fff6da" : p.color;
      g.lineWidth = p.size * (0.4 + 0.6 * k);
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 1.6, p.y - p.vy * 1.6 + 0.01);
      g.stroke();
    }
  }

  /* ---------------- Fusées : vie ----------------
     Un clic allume la mèche ; elle part dans la direction où elle pointe. On peut
     aussi la sortir de sa bouteille, la lancer, et l'allumer là où elle est tombée. */
  const bottles = [], rockets = [];
  const reach = () => clamp(Math.min(W, H) * 0.17, 76, 165) * rand(0.85, 1.2);          // rayon d'une bombe
  /* une bombe tirée par le visiteur éclate devant la carte, s'il y en a une */
  const covered = (x, y) => { const el = document.elementFromPoint(x, y - stage.at({ clientX: 0, clientY: 0 })[1]); return !!(el && el.closest(".glass")); };

  function load(b) {
    const paint = [0, 1, 2].find((q) => rockets.every((o) => o.paint !== q)) ?? pick([0, 1, 2]);
    b.load = { bottle: b, paint, s: b.s, u: b.u, x: b.x, y: b.y - 29, rot: b.lean, vx: 0, vy: 0, spin: 0, size: 0, fuse: 0, burn: 0, fuel: 0, still: true, busy: true, calm: 0, seed: rand(0, 99) };
    rockets.push(b.load);
  }
  function unload(o) {                        // elle quitte sa bouteille : une autre viendra
    if (!o.bottle) return;
    Object.assign(o.bottle, { load: null, wait: rand(720, 1100) });
    o.bottle = null;
  }
  function light(o) {
    if (!o.fuse && !o.burn) Object.assign(o, { fuse: 1, idle: 0 });
  }
  const lead = (o, k) => [o.x + Math.sin(o.rot) * k, o.y - Math.cos(o.rot) * k];         // un point de son axe : k > 0 vers la pointe

  function ignite(o) {
    const up = Math.cos(o.rot);
    if (o.bottle) o.bottle.shake = 1;
    unload(o);
    if (o === hand.held) letGo();
    Object.assign(o, { s: null, still: false, fuse: 0, burn: 0.01, vx: 0, vy: 0, fuel: up > 0.6 ? clamp((o.y - rand(0.13, 0.32) * H) / 8.6, 24, 74) : rand(42, 56) });
    const [x, y] = lead(o, -4);
    for (let i = 0; i < 16; i++) spark(x, y, rand(-2.4, 2.4) - Math.sin(o.rot) * 3, rand(-1, 2) + Math.cos(o.rot) * 3, rand(12, 30));
    watch(x, y);
  }
  function soar(o, dt) {
    o.burn += dt;
    const push = 0.66 * smooth(0.3 + o.burn / 10);
    o.vx = (o.vx + Math.sin(o.rot) * push * dt) * Math.pow(0.935, dt);
    o.vy = (o.vy - Math.cos(o.rot) * push * dt + 0.07 * dt) * Math.pow(0.935, dt);
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    const veer = Math.atan2(o.vx, -o.vy) - o.rot, lying = Math.cos(o.rot) < 0.35;
    o.rot += (noise(time * 0.005, o.seed) - 0.5) * (lying ? 0.2 : 0.07) * dt + Math.atan2(Math.sin(veer), Math.cos(veer)) * 0.05 * dt;
    const floor = landing(o.x, o.y - Math.abs(o.vy * dt) - 6, o.y + 5);
    if (floor && o.vy > -1) {                 // elle file au ras du sol
      o.y = Math.min(o.y, floorY(floor, o.x) - 5);
      o.vy = Math.min(o.vy, 0);
      o.rot += (Math.sign(Math.sin(o.rot)) * 1.45 - o.rot) * ease(0.2, dt);
    }
    o.size = 1 - 0.38 * smooth(o.burn / o.fuel) * (lying ? 0 : 1);                       // elle s'éloigne
    const [x, y] = lead(o, -5 * o.size), back = [-Math.sin(o.rot), Math.cos(o.rot)];
    for (let i = 0; i < 2; i++) spark(x, y, back[0] * rand(1, 3) + rand(-0.7, 0.7), back[1] * rand(1, 3) + rand(-0.7, 0.7), rand(10, 26));
    smoke.puff(1, x, y, 0.12 * dt);
    watch(o.x, o.y);
    if (o.burn < o.fuel && o.x > 4 && o.x < W - 4 && o.y > 20) return;
    rockets.splice(rockets.indexOf(o), 1);
    explode(o.x, o.y, reach(), pick(BY_PAINT[o.paint]), covered(o.x, o.y));
  }
  const BY_PAINT = [["drapeau", "cocarde", "anneau"], ["cocarde", "pivoine", "scintillant"], ["saule", "palmier", "chrysantheme"]];

  /* Une tige qui tombe : chacun de ses bouts rebondit, frotte, et la fait tourner. */
  function tumble(o, dt) {
    const ends = () => [lead(o, TIP - 2), lead(o, -TAIL)], was = ends(), mass = 250;
    o.vy += 0.45 * dt;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    o.rot += o.spin * dt;
    if (o.x < 10 || o.x > W - 10) { o.x = clamp(o.x, 10, W - 10); o.vx *= -0.5; }
    let touch = 0, on = null;
    ends().forEach(([x, y], i) => {
      const s = landing(x, was[i][1] - 4.4, y + 4.4);
      if (!s) return;
      const rx = x - o.x, ry = y - o.y, deep = y + 4.4 - floorY(s, x), fall = o.vy + o.spin * rx;
      o.y -= deep * 0.7;
      touch++;
      on = s;
      if (fall <= 0) return;
      const hit = ((fall > 1.6 ? 1.34 : 1) * fall) / (1 + (rx * rx) / mass);
      o.vy -= hit;
      o.spin -= (hit * rx) / mass;
      const slip = o.vx - o.spin * ry, rub = clamp(slip / (1 + (ry * ry) / mass), -0.45 * hit, 0.45 * hit);
      o.vx -= rub;
      o.spin += (rub * ry) / mass;
      if (fall > 3) s.stir = Math.max(s.stir, 1);
    });
    if (touch) { o.vx *= Math.pow(0.96, dt); o.spin *= Math.pow(0.9, dt); }
    o.calm = touch && Math.hypot(o.vx, o.vy) < 0.75 && Math.abs(o.spin) < 0.035 ? o.calm + dt : 0;
    if (o.calm < 7 || Math.abs(Math.sin(o.rot)) < 0.9) {
      if (o.calm > 7) o.spin += 0.02 * (Math.sin(o.rot) < 0 ? -1 : 1) * dt;                // jamais debout en équilibre
      return;
    }
    Object.assign(o, { still: true, s: on, u: o.x - on.edgeL, spin: 0, vx: 0, vy: 0 });
  }

  function moveRockets(dt) {
    for (const b of [...bottles]) {
      if (!surfaces.includes(b.s)) { bottles.splice(bottles.indexOf(b), 1); if (b.load) rockets.splice(rockets.indexOf(b.load), 1); continue; }
      b.size += (1 - b.size) * ease(0.12, dt);
      b.x = b.s.edgeL + (b.u = within(b));
      b.y = floorY(b.s, b.x);
      b.shake *= Math.pow(0.9, dt);
      b.busy = b.shake > 0.02 || b.size < 0.99;
      if (!b.load && b.s.live && (b.wait -= dt) <= 0) load(b);
    }
    for (const o of [...rockets]) {
      if (o.fuse) {
        const [x, y] = lead(o, -5), n = Math.random() < 0.8 * dt ? 2 : 1;
        for (let i = 0; i < n; i++) spark(x, y, rand(-1.7, 1.7), rand(-1.4, 1), rand(7, 17), 1.1);
        if ((o.fuse += dt) > 62) ignite(o);
      }
      if (o.burn) { soar(o, dt); continue; }
      o.size += (1 - o.size) * ease(0.14, dt);
      if (o === hand.held) {
        if (o.bottle && Math.hypot(o.x - o.bottle.x, o.y - o.bottle.y + 29) > 12) unload(o);
        continue;
      }
      if (o.s && !surfaces.includes(o.s)) { rockets.splice(rockets.indexOf(o), 1); continue; }
      const jolt = o.fuse ? Math.sin(o.fuse * 2.1) * 0.012 * (o.fuse / 30) : 0;
      if (o.bottle) {
        const b = o.bottle;
        o.rot += (b.lean + jolt - o.rot) * ease(0.3, dt);
        Object.assign(o, { s: b.s, u: b.u, x: b.x + Math.sin(o.rot) * 15, y: b.y - 14 - Math.cos(o.rot) * 15 });
      } else if (o.still) {
        o.x = o.s.edgeL + (o.u = within(o));
        const slope = (baseY(o.s, o.x + 14) - baseY(o.s, o.x - 14)) / 28, side = Math.sin(o.rot) < 0 ? -1 : 1;
        o.rot += (side * (Math.PI / 2 + 0.035) + slope - o.rot + jolt) * ease(0.2, dt);
        o.y = floorY(o.s, o.x) - 4.6;
        if (o.idle > 2400 && !o.fuse) { rockets.splice(rockets.indexOf(o), 1); continue; }   // oubliée depuis 40 s
        o.idle = (o.idle || 0) + dt;
      } else tumble(o, dt);
      o.busy = o.fuse > 0 || !o.still || o.size < 0.99;
    }
  }
  function drawRocket(g, o) {
    g.save();
    g.translate(o.x, o.y);
    g.rotate(o.rot);
    g.scale(o.size, o.size);
    if (o.idle > 2300) g.globalAlpha = clamp((2400 - o.idle) / 100, 0, 1);
    stamp(g, rocketImage(o.paint));
    g.restore();
    if (o.fuse) {                             // la mèche brûle
      const [x, y] = lead(o, -5), k = 13 + 9 * noise(time * 0.03, o.seed);
      g.drawImage(starImage(INK.or), x - k, y - k, 2 * k, 2 * k);
    }
    if (o.burn) {
      const [x, y] = lead(o, -7 * o.size), k = 17 + 7 * noise(time * 0.04, o.seed);
      g.drawImage(starImage(INK.or), x - k, y - k, 2 * k, 2 * k);
    }
  }
  function drawBottle(g, b) {
    g.save();
    g.translate(b.x, b.y + 0.6);
    g.rotate(Math.sin(time * 0.05) * 0.12 * b.shake);
    g.scale(b.size, b.size);
    stamp(g, bottleImage());
    g.restore();
  }

  /* ---------------- Ce que tout le monde regarde ----------------
     Une fusée qui monte, une bombe qui éclate, la patrouille… sinon, la souris. */
  const focus = { x: 0, y: 0, at: -1e9, boom: -1e9 };
  function watch(x, y) { Object.assign(focus, { x, y, at: time }); }
  let lastMove = -1e9;
  function target(o) {                        // ce que regarde ce personnage-là
    if (time - focus.at < 900) return [focus.x, focus.y];
    if (ptr.inside && time - lastMove < 6000) return [ptr.x, ptr.y];
    if (patrol.on) return [patrol.jets[0].x, patrol.jets[0].y];
    if (cargo.on) return [cargo.x, cargo.y];
    return null;
  }
  function gaze(o, dt, eyeY, wide = 1) {
    o.blink -= dt;
    if (o.blink < -7) o.blink = rand(90, 340);
    const to = target(o);
    if (to) {
      const dx = to[0] - o.x, dy = to[1] - eyeY, near = Math.hypot(dx, dy) + 90;
      o.toYaw = (wide * dx) / near;
      o.toPitch = (dy < 0 ? 0.62 : 0.45) * dy / near;
    } else if (Math.random() < 0.008 * dt) {
      o.toYaw = rand(-0.7, 0.7);
      o.toPitch = rand(-0.2, 0.12);
    }
  }

  /* ---------------- Parachutistes : vie ----------------
     Largués par l'avion, ils se posent, saluent, sautent des cartes jusqu'au sol, et
     là, défilent au pas derrière la souris. On peut les attraper : relâchés assez
     haut, ils rouvrent leur voile. */
  const paras = [];
  const squad = () => (W > 700 ? 7 : 4);      // l'effectif
  let cadence = 0, rankSide = 1;              // le même pas pour tous ; de quel côté de la souris ils se rangent

  function recruit(o) {
    const n = paras.length + Math.floor(rand(0, 3));
    paras.push({
      grip: 26, para: true, s: null, u: 0, x: 0, y: 0, vx: 0, vy: 0, tilt: 0, spin: 0, size: 1, seed: rand(0, 99),
      paint: n % 3, skin: Math.floor(rand(0, SKIN.length)), hair: Math.floor(rand(0, HAIR.length)),
      yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, blink: 60, ooh: 0, run: 0, trot: 0, salute: 0, toSalute: 0, panic: 0, squat: 0,
      sail: 0, drop: 0, blown: 1, hat: 0, toss: 0, up: 0, age: 0, chute: 14, wait: 0, stay: 0, goal: null, heed: 0, act: "", busy: true, ...o,
    });
    const tooMany = paras.filter((p) => !p.leaving && p !== hand.held).slice(0, -squad());
    for (const p of tooMany) p.leaving = p.x < W / 2 ? -1 : 1;                             // le plus ancien s'en va
  }
  const under = (o) => { const s = landing(o.x, o.y, 1e9); return s ? floorY(s, o.x) - o.y : 1e9; };       // hauteur au-dessus de ce qui l'attend

  function fall(o, dt) {                      // en chute, puis sous sa voile
    const y0 = o.y;
    if (o.sail < 0.05 && !(o.chute <= 0 && under(o) > 66)) {
      o.chute -= dt;
      o.vy = Math.min(o.vy + 0.42 * dt, 9.5);
      o.vx *= Math.pow(0.99, dt);
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.tilt += (clamp(o.vx * 0.05, -0.6, 0.6) - o.tilt) * ease(0.1, dt);
      o.panic += (Math.min(1, o.vy / 4) - o.panic) * ease(0.2, dt);
      o.spin = 0;
    } else {
      if (o.drop) o.drop = 0;
      const { sin, cos } = Math, D = LINES + 14;                                          // la voile vole, lui se balance dessous
      let cx = o.x + sin(o.tilt) * D, cy = o.y - cos(o.tilt) * D;
      o.sail += (1 - o.sail) * ease(0.09, dt);
      const steer = o.goal && surfaces.includes(o.goal.s) ? clamp((o.goal.s.edgeL + o.goal.u - o.x) * 0.012, -0.55, 0.55) : 0;
      const was = o.vx, px = cx - ptr.x, py = cy + 34 - ptr.y, near = ptr.inside ? 1 - Math.hypot(px, py) / 92 : 0;
      o.vx += (steer + (wind(cx) - 0.4) * 0.5 - o.vx) * ease(0.028, dt);
      o.vy += (1.12 + 0.2 * hash(o.seed, 1) - o.vy) * ease(0.07 + 0.1 * (1 - o.sail), dt);
      if (near > 0) {                         // le souffle de la souris
        o.vx += clamp(ptr.vx, -26, 26) * 0.024 * near;
        o.vy += clamp(ptr.vy, -26, 26) * 0.012 * near;
      }
      o.vx = clamp(o.vx, -6, 6);
      o.spin = (o.spin - sin(o.tilt) * 0.0075 * dt + (o.vx - was) * 0.018) * Math.pow(0.985, dt);
      o.tilt = clamp(o.tilt + o.spin * dt, -0.75, 0.75);
      cx += o.vx * dt;
      cy += o.vy * dt;
      o.x = cx - sin(o.tilt) * D;
      o.y = cy + cos(o.tilt) * D;
      o.panic += (0 - o.panic) * ease(0.1, dt);
    }
    if (o.x < 12 || o.x > W - 12) { o.x = clamp(o.x, 12, W - 12); o.vx *= -0.4; }
    const s = landing(o.x, y0, o.y);
    if (!s) return;
    const hard = o.vy > 5.5;
    Object.assign(o, { s, u: o.x - s.edgeL, y: floorY(s, o.x), squat: 1, blown: o.vx < 0 ? -1 : 1, vx: 0, vy: 0, spin: 0, trot: 0, wait: 0, goal: null, stay: s.el ? rand(300, 560) : 0, act: "" });
    if (o.sail > 0.05) o.drop = 0.01;
    if (hard) { o.toss = 3.4; o.up = 0.1; o.vy = -3; o.ooh = 1; }                         // sans voile : il rebondit, le béret aussi
    s.stir = Math.max(s.stir, 1);
  }
  function settle(o, dt) {                    // ce qui revient toujours en place
    o.tilt += (0 - o.tilt) * ease(0.25, dt);
    o.panic += (0 - o.panic) * ease(0.2, dt);
    o.squat += (0 - o.squat) * ease(0.09, dt);
    if (o.drop) { o.drop = Math.min(1, o.drop + dt / 62); if (o.drop === 1) o.sail = o.drop = 0; }
    if (o.up > 0 || o.vy < 0) {
      o.vy += 0.42 * dt;
      o.up = Math.max(0, o.up - o.vy * dt);
      if (!o.up) { o.vy = 0; o.squat = Math.max(o.squat, 0.5); }
    }
  }
  function walk(o, way, speed, dt) {
    o.vx += (way * speed - o.vx) * ease(0.16, dt);
    o.u += o.vx * dt;
    if (Math.abs(o.vx) > 0.4) { o.toYaw = Math.sign(o.vx) * 1.22; o.toPitch = 0; }
  }
  function guard(o, dt) {                     // sur une carte : il salue, monte la garde, puis saute
    if (!o.s.live) { o.lost = (o.lost || 0) + dt; return; }
    o.lost = 0;
    o.wait += dt;
    o.toSalute = o.wait > 46 && o.wait < 150 ? 1 : 0;
    gaze(o, dt, o.y - 33);
    if (o.wait > 46 && o.wait < 150 && !ptr.inside) { o.toYaw = 0; o.toPitch = 0; }
    const wide = o.s.edgeR - o.s.edgeL;
    if (o.wait < o.stay) { o.u = within(o); walk(o, 0, 0, dt); return; }
    if (!o.way) o.way = o.u < wide / 2 ? -1 : 1;
    walk(o, o.way, 1.15, dt);
    if (o.u > o.s.round * 0.45 && o.u < wide - o.s.round * 0.45) return;
    Object.assign(o, { s: null, vx: o.way * 1.7, vy: -3.6, up: 0, chute: 17, way: 0, toSalute: 0, goal: null });
  }

  const PASTIMES = { look: [60, 150], walk: [120, 170], salute: [100, 130], sleep: [380, 800] };
  function parade(dt) {
    const awake = ptr.inside && time - lastMove < 6000;
    const rank = paras.filter((o) => o.s === ground && !o.leaving && o !== hand.held);
    if (rank.length) {
      const mean = rank.reduce((sum, o) => sum + o.u, 0) / rank.length, long = 40 + 27 * (rank.length - 1);
      if (Math.abs(mean - ptr.x) > 24) rankSide = mean < ptr.x ? -1 : 1;
      if (ptr.x + rankSide * long < 14 || ptr.x + rankSide * long > W - 14) rankSide = -rankSide;
    }
    rank.sort((a, b) => Math.abs(a.u - ptr.x) - Math.abs(b.u - ptr.x)).forEach((o, i) => { o.slot = clamp(ptr.x + rankSide * (40 + 27 * i), 16, W - 16); });
    let pace = 0;
    for (const o of paras) {
      if (o.s !== ground || o === hand.held) continue;
      let want = null, sit = 0;
      o.wait += dt;
      o.heed += ((awake ? 1 : 0) - o.heed) * ease(awake ? 0.05 : 0.02, dt);
      gaze(o, dt, o.y - 33);
      o.toSalute = 0;
      if (o.leaving) want = o.leaving * 9999;
      else if (o.wait < 110) o.toSalute = o.wait > 26 ? 1 : 0;                              // à peine posé, il salue
      else if (awake && o.heed > 0.5) { want = o.slot; o.act = ""; o.rest = rand(20, 160); }
      else if ((o.rest = (o.rest || 0) - dt) <= 0) {
        o.act = pick(["look", "look", "walk", "salute", "sleep"]);
        o.rest = rand(...PASTIMES[o.act]);
        o.spot = clamp(o.u + rand(50, 130) * pick([-1, 1]), 20, W - 60);
      }
      if (o.act === "walk") want = o.spot;
      if (o.act === "salute") o.toSalute = 1;
      if (o.act === "sleep") { sit = 1; o.blink = -3; o.toPitch = 0.42; o.toYaw = 0.25; }
      o.squat = Math.max(o.squat, 0) + (sit - o.squat) * ease(0.06, dt) * sit;

      const gap = want === null ? 0 : want - o.u;
      if (Math.abs(gap) < 3) o.going = false;
      else if (Math.abs(gap) > 12) o.going = true;
      if (!o.going && awake && want !== null && time - lastMove > 500 && time - lastMove < 2600) o.toSalute = 1;    // arrivé devant elle : salut
      walk(o, 1, o.going ? clamp(gap * 0.09, -2.15, 2.15) : 0, dt);
      if (!o.leaving) o.u = clamp(o.u, 13, W - 13);
      if (!o.going) for (const q of paras) if (q !== o && q.s === ground && !q.going && Math.abs(q.u - o.u) < 23) o.u += (o.u < q.u ? -0.4 : 0.4) * dt;
      pace = Math.max(pace, Math.abs(o.vx));
    }
    cadence += pace * 0.155 * dt;             // au pas : la même jambe, en même temps
  }

  function moveParas(dt) {
    for (const o of [...paras]) {
      o.age += dt;
      o.size = 0.55 + 0.45 * pop(o.age / 26);
      if (o.s && !surfaces.includes(o.s)) Object.assign(o, { s: null, chute: 10, up: 0 });
      if (o === hand.held) {                  // tenu : il gigote, sa voile s'effondre
        o.panic += (1 - o.panic) * ease(0.2, dt);
        o.sail = Math.max(0, o.sail - 0.07 * dt);
        o.drop = 0;
        o.tilt += (clamp(hand.sweep.x * 0.035, -0.7, 0.7) - o.tilt) * ease(0.14, dt);
        Object.assign(o, { toYaw: clamp(hand.sweep.x * 0.05, -0.8, 0.8), toPitch: -0.3, toSalute: 0, trot: 0, up: 0, wait: 0, chute: 12, goal: null, blink: 20, squat: 0 });
      } else if (!o.s) {
        fall(o, dt);
        gaze(o, dt, o.y - 33, 0.8);
        if (o.sail < 0.3) o.toPitch = 0.3;
        o.trot = 0;
      } else {
        settle(o, dt);
        if (o.s.el) guard(o, dt);
      }
      const scared = o === hand.held || (!o.s && o.sail < 0.4), amazed = time - focus.boom < 900;
      o.ooh += ((scared ? 0.9 : amazed ? 0.7 : 0) - o.ooh) * ease(0.12, dt);
      if (o.hat > 0 || o.toss > 0) { o.toss -= 0.3 * dt; o.hat = Math.max(0, o.hat + o.toss * dt); if (!o.hat) o.toss = 0; }
    }
    parade(dt);
    for (const o of [...paras]) {
      if (o.s) {
        o.trot += (clamp(Math.abs(o.vx) / 1.2, 0, 1) - o.trot) * ease(0.3, dt);
        o.run = o.s === ground ? cadence : (o.run || 0) + Math.abs(o.vx) * 0.17 * dt;
        o.x = o.s.edgeL + o.u;
        o.y = floorY(o.s, o.x) - o.up;
      }
      o.yaw += (o.toYaw - o.yaw) * ease(0.16, dt);
      o.pitch += (o.toPitch - o.pitch) * ease(0.16, dt);
      o.salute += (o.toSalute - o.salute) * ease(0.2, dt);
      o.busy = !o.s || Math.abs(o.vx) > 0.06 || o.up > 0 || o.drop > 0 || o.squat > 0.02 || o.hat > 0 || Math.abs(o.toSalute - o.salute) > 0.02 || Math.abs(o.toYaw - o.yaw) > 0.03;
      if (o.lost > 240 || (o.leaving && (o.x < -30 || o.x > W + 30))) paras.splice(paras.indexOf(o), 1);       // resté sur une carte hors de l'écran, ou parti
    }
  }

  /* ---------------- Avion de transport : vol ---------------- */
  const cargo = { fixed: true, hand: "tap", on: false, x: 0, y: 0, way: 1, scale: 1, tilt: 0, jumps: [], timer: 420 };
  function landingSpots(n) {                  // où ils se poseront : une carte, le sol, une carte…
    const cards = surfaces.filter((s) => s.el && !s.nav && s.live && s.alpha > 0.9 && s.y0 > cargo.y + 150 && s.y0 < H - 90), spots = [];
    for (let i = 0; i < n; i++) {
      const s = i % 2 === 0 && cards.length ? cards.splice(Math.floor(rand(0, cards.length)), 1)[0] : ground, u = rand(0.16, 0.84) * (s.edgeR - s.edgeL);
      if (s === ground || clear(s, u, 16, 46)) spots.push({ s, u });
    }
    return spots.sort((a, b) => cargo.way * (a.s.edgeL + a.u - b.s.edgeL - b.u));
  }
  function jump(goal) {
    const o = cargo;
    recruit({ x: o.x - o.way * 47 * o.scale, y: o.y + 34 * o.scale, vx: o.way * 1.1, vy: 0.6, chute: 5, goal });
  }
  function moveCargo(dt) {
    const o = cargo;
    if (!o.on) {
      if ((o.timer -= dt) > 0) return;
      const nav = surfaces.find((s) => s.nav), free = squad() - paras.filter((p) => !p.leaving).length;
      Object.assign(o, { on: true, way: pick([-1, 1]), scale: clamp(W / 1250, 0.6, 1), y: (nav ? nav.bottom : 0) + clamp(H * 0.075, 54, 84), vx: 0 });
      o.x = o.way > 0 ? -90 : W + 90;
      o.base = o.y;
      o.jumps = landingSpots(clamp(free, 1, W > 700 ? 4 : 2));                             // au complet, un seul : la relève
    }
    o.x += o.way * clamp(W / 420, 1.9, 3.2) * dt;
    o.y = o.base + Math.sin(time * 0.0011) * 5;
    o.tilt = Math.cos(time * 0.0011) * 0.025;
    const door = o.x - o.way * 47 * o.scale;
    while (o.jumps.length && o.way * (door - clamp(o.jumps[0].s.edgeL + o.jumps[0].u, 60, W - 60)) > 0) {
      if (paras.some((p) => p.age < 24)) break;                                            // un par un
      jump(o.jumps.shift());
    }
    if (o.x < -100 || o.x > W + 100) Object.assign(o, { on: false, timer: rand(1500, 2400) });
  }

  /* ---------------- Public ----------------
     En bas de l'écran, la foule regarde le ciel. Elle est dans la nuit : chaque bombe
     l'éclaire de sa couleur. Un clic sur quelqu'un lance une ola. */
  const crowd = [], CROWD = rand(0, 500);
  const TOPS = ["#3f6fe6", "#f4efe4", "#e5474d", "#e9b949", "#4a9c8c", "#7d6bd6", "#ee8f6a", "#5b6a86"];
  const LOOKS = [                             // coiffure derrière, devant ; haut ; ce qu'il a en main
    { front: "béret", top: "marin" }, { back: "couettes", front: "frange", prop: "drapeau", kid: true }, { front: "casque", top: "#30364a" },
    { front: "canotier", prop: "drapeau" }, { back: "long", front: "frange" }, { front: "court", rider: true }, { front: "phrygien", prop: "drapeau", back: "long" },
    { back: "boucles", front: "bandeau" }, { back: "chignon", front: "frange", hair: 3 }, { front: "casquette", prop: "cierge", kid: true }, { front: "court", prop: "drapeau" },
    { back: "long", front: "canotier" }, { front: "court", top: "marin" }, { back: "boucles", front: "boucles", prop: "cierge", kid: true }, { front: "béret" }, { back: "couettes", front: "frange", top: "marin", kid: true },
  ];
  let aisle = [0, 0];                         // le public s'écarte autour de l'indicateur « défiler » du site
  function gather() {
    const k = W > 700 ? 1 : 0.8, hint = document.querySelector(".scroll-hint"), { left, right, width } = hint ? hint.getBoundingClientRect() : {};
    aisle = width ? [left - 17, right + 17] : [0, 0];
    crowd.length = 0;
    for (let i = 0, x = 8; x < W + 12; i++) {
      if (x > aisle[0] && x < aisle[1]) x = aisle[1];
      const h = (q) => hash(i * 1.37 + 3, CROWD + q), look = LOOKS[(i * 7 + Math.floor(CROWD)) % LOOKS.length], size = k * (look.kid ? 0.84 : 0.96 + 0.1 * h(1));
      crowd.push({
        fixed: true, hand: "tap", person: true, look, x: x + 4 * h(2), rise: k * (look.kid ? 4 + 5 * h(3) : 10 + 11 * h(3)), k: size, side: h(4) < 0.5 ? -1 : 1,
        skin: Math.floor(h(5) * SKIN.length), hair: look.hair ?? Math.floor(h(6) * HAIR.length), top: look.top || TOPS[Math.floor(h(7) * TOPS.length)],
        yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, blink: 60 + 200 * h(8), ooh: 0, up: 0, vy: 0, cheer: 0, wait: 0, seed: 99 * h(9), y: 0,
        rider: look.rider ? { skin: Math.floor(h(5) * SKIN.length), hair: Math.floor(h(10) * HAIR.length), blink: 90 } : null,
      });
      x += k * (27 + 8 * h(11));
    }
  }
  function ola(from) {
    for (const p of crowd) p.wait = 1 + Math.abs(p.x - from.x) / 7;
  }
  function moveCrowd(dt) {
    const floor = H - 11;
    for (const p of crowd) {
      p.y = floor - p.rise * 1.15 - 8 * p.k;
      gaze(p, dt, p.y - 9);
      p.yaw += (p.toYaw - p.yaw) * ease(0.1, dt);
      p.pitch += (p.toPitch - p.pitch) * ease(0.1, dt);
      const since = time - focus.boom - p.seed * 4;
      p.ooh += ((since > 0 && since < 950 ? 1 : 0) - p.ooh) * ease(0.16, dt);
      if (p.wait > 0 && (p.wait -= dt) <= 0) { p.vy = -3.1; p.cheer = 1; }
      if (p.vy || p.up > 0) {
        p.vy += 0.34 * dt;
        p.up = Math.max(0, p.up - p.vy * dt);
        if (!p.up) p.vy = 0;
      }
      p.cheer = Math.max(0, p.cheer - dt / 58);
    }
  }

  const bustImage = (top) => image("buste " + top, 28, 52, 14, 4, (g) => {               // l'origine est la base du cou
    softPath(g, mirror([[2.6, -2.6], [4, 0.6], [9.6, 3.2], [11.4, 9], [11.6, 24], [11.6, 48]]));
    g.fillStyle = top === "marin" ? "#f4efe4" : top;
    g.fill();
    if (top === "marin") {
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = "#2f4f9e";
      for (let y = 3; y < 48; y += 3.6) g.fillRect(-13, y, 26, 1.7);
      g.globalCompositeOperation = "source-over";
    }
    shadeOn(g, CHALK.cloth, -13, -4, 26, 38);
  }, 2);
  const hairImage = (style, hair) => image(`coiffure ${style} ${hair}`, 40, 44, 20, 22, (g) => {       // l'origine est le centre de la tête
    const R = HEAD, blob = (color, pts) => { g.fillStyle = color; softPath(g, pts.map(([x, y]) => [x * R, y * R])); g.fill(); }, tint = HAIR[hair];
    const dome = [[-1.08, 0], [-1.12, -0.62], [-0.52, -1.2], [0.52, -1.2], [1.12, -0.62], [1.08, 0]];
    ({
      long() { blob(tint, mirror([[0.5, -1.14], [1.2, -0.6], [1.26, 0.5], [1.16, 1.5], [0.7, 1.7]])); },
      couettes() { for (const q of [-1, 1]) { blob(tint, [[0.9, -0.5], [1.5, -0.7], [1.9, -0.1], [1.7, 0.8], [1.3, 0.7], [1.25, 0]].map(([x, y]) => [q * x, y])); g.fillStyle = "#e5474d"; disc(g, q * 1.12 * R, -0.42 * R, 1.5); } },
      chignon() { g.fillStyle = tint; disc(g, 0, -1.28 * R, 4.2, 3.8); },
      boucles() { g.fillStyle = tint; for (let i = 0; i < 26; i++) { const a = rand(-0.2, Math.PI + 0.2), q = rand(0.8, 1.22) * R; disc(g, Math.cos(a) * q * 1.08, -Math.sin(a) * q * 1.05 + 0.6, rand(2.4, 3.6)); } },
      frange() { blob(tint, [...dome, [0.94, -0.16], [0.6, -0.42], [0.1, -0.5], [-0.35, -0.4], [-0.94, -0.12]]); },
      bandeau() { ["#3f6fe6", "#fbf7ee", "#e5474d"].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, -0.1 * R + i * 1.35 - 2.9, R * 1.01, R * 0.42, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke(); }); },
      casquette() {
        blob("#3f6fe6", [[-1.04, -0.3], [-1.08, -0.8], [-0.5, -1.3], [0.5, -1.3], [1.08, -0.8], [1.04, -0.3], [0, -0.16]]);
        blob("#2c51b8", [[-0.98, -0.42], [0.98, -0.42], [1.2, -0.12], [0, 0.02], [-1.2, -0.12]]);
        g.fillStyle = "#fbf7ee"; disc(g, 0, -0.84 * R, 2);
      },
      canotier() {
        blob("#d9bb78", [[-1.75, -0.44], [0, -0.74], [1.75, -0.44], [1.5, -0.24], [0, -0.14], [-1.5, -0.24]]);
        blob("#e9cf92", [[-0.96, -0.5], [-0.92, -1.36], [-0.6, -1.5], [0.6, -1.5], [0.92, -1.36], [0.96, -0.5], [0, -0.36]]);
        [["#3f6fe6", -0.86], ["#fbf7ee", -0.72], ["#e5474d", -0.58]].forEach(([c, y]) => { g.strokeStyle = c; g.lineWidth = 1.15; g.beginPath(); g.moveTo(-0.95 * R, y * R); g.quadraticCurveTo(0, (y + 0.15) * R, 0.95 * R, y * R); g.stroke(); });
      },
      casque() {
        blob("#c9d2de", [[-1.16, -0.02], [-1.22, -0.7], [-0.6, -1.36], [0.6, -1.36], [1.22, -0.7], [1.16, -0.02], [0.8, -0.34], [0, -0.42], [-0.8, -0.34]]);
        blob("#eef3f8", [[-0.8, -0.8], [-0.4, -1.2], [-0.1, -1.22], [-0.4, -0.86], [-0.66, -0.5]]);
        blob("#e9b949", [[-0.34, -0.98], [0, -1.08], [0.34, -0.98], [0.28, -0.6], [0, -0.44], [-0.28, -0.6]]);
      },
      phrygien() {
        blob("#d5323f", [[-1.12, -0.16], [-1.16, -0.8], [-0.7, -1.5], [0, -1.86], [0.72, -1.72], [1.02, -1.24], [0.62, -1.06], [1.02, -0.66], [1.1, -0.16], [0, -0.36]]);
        [["#3f6fe6", 2.6], ["#fbf7ee", 1.75], ["#e5474d", 0.95]].forEach(([c, r]) => { g.fillStyle = c; disc(g, -0.62 * R, -0.6 * R, r); });
      },
    })[style]();
    shadeOn(g, CHALK.tube, -R * 1.7, -R * 1.9, R * 3.4, R * 3.4);
  }, 2);
  function drawHat(g, style, hair) {
    if (style === "court") { stamp(g, cropImage(hair)); return; }
    if (style === "béret") { stamp(g, cropImage(hair)); g.save(); g.translate(0, -HEAD * 0.52); g.rotate(-0.1); stamp(g, beretImage(false)); g.restore(); return; }
    if (style === "canotier" || style === "casquette") stamp(g, cropImage(hair));
    stamp(g, hairImage(style, hair));
  }
  function drawHead(g, p, f) {                // l'origine est le centre de la tête
    const s = Math.sin(f.yaw);
    g.fillStyle = SKIN[p.skin];
    for (const side of [-1, 1]) disc(g, Math.sin(side * 1.45 + f.yaw * 0.9) * HEAD, 0.8, 1.7, 2.2);
    stamp(g, headImage(p.skin));
    drawFace(g, f, p.skin);
    g.translate(-s * 0.9, f.pitch * (f.pitch < 0 ? 4 : 1.5));
  }
  function drawFlag(g, seed) {                // un petit drapeau qu'on agite
    g.strokeStyle = "#d8ccb4";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, 3);
    g.lineTo(0, -16);
    g.stroke();
    FLAG.forEach((color, i) => {
      const y = (x) => Math.sin(time * 0.009 + seed - x * 0.42) * 0.09 * x, a = i * 4.2, b = a + 4.3;
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(a, -16 + y(a));
      g.lineTo(b, -16 + y(b));
      g.lineTo(b, -7.4 + y(b));
      g.lineTo(a, -7.4 + y(a));
      g.fill();
    });
  }
  function drawSparkler(g, seed) {            // un cierge magique
    g.strokeStyle = "#8f97a8";
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(0, 2);
    g.lineTo(0, -11);
    g.stroke();
    g.strokeStyle = "#ffe6a6";
    g.lineWidth = 0.7;
    g.beginPath();
    for (let i = 0; i < 11; i++) {
      const a = hash(i, Math.floor(time / 55) + seed) * TAU, r = 3 + 5.5 * hash(i + 20, Math.floor(time / 55) + seed);
      g.moveTo(Math.cos(a) * r * 0.45, -11 + Math.sin(a) * r * 0.45);
      g.lineTo(Math.cos(a) * r, -11 + Math.sin(a) * r);
    }
    g.stroke();
    g.drawImage(starImage(INK.or), -8, -19, 16, 16);
  }
  function drawPerson(g, p) {
    const { look, k, side } = p, sleeve = p.top === "marin" ? "#f4efe4" : p.top, sway = Math.sin(time * 0.0016 + p.seed) * 0.5;
    g.save();
    g.translate(p.x + sway, p.y - p.up);
    g.scale(k, k);
    g.lineCap = g.lineJoin = "round";
    const hx = Math.sin(p.yaw) * 1.3, hy = -8.6 + p.pitch * 0.7;
    if (look.back) { g.save(); g.translate(hx, hy); stamp(g, hairImage(look.back, p.hair)); g.restore(); }
    if (p.rider) {                            // un enfant sur les épaules
      g.save();
      g.translate(hx * 1.4, hy - 13.5);
      limb(g, [[-3.4, 8], [-7, 13]], 3.6, TOPS[3]);
      limb(g, [[3.4, 8], [7, 13]], 3.6, TOPS[3]);
      g.scale(0.78, 0.78);
      stamp(g, bustImage(TOPS[2]));
      for (const q of [-1, 1]) if (p.cheer > 0.05) limb(g, [[q * 8, 4], [q * 12, -4 - 9 * Math.min(1, p.cheer * 2)]], 3.8, TOPS[2]);
      g.translate(hx, -8.6);
      const f = { yaw: p.yaw * 1.1, pitch: p.pitch, blink: p.blink, ooh: p.ooh };
      drawHead(g, p.rider, f);
      stamp(g, cropImage(p.rider.hair));
      g.restore();
    }
    stamp(g, bustImage(p.top));
    const lift = smooth(p.cheer * 2.2), wave = Math.sin(time * 0.012 + p.seed);
    for (const q of [-1, 1]) {                // bras levés : pour une ola, ou avec un drapeau
      const busy = look.prop && q === side, k1 = Math.max(lift, busy ? 0.62 + 0.05 * wave : 0);
      if (k1 < 0.03) continue;
      const x = q * (13.4 + wave * lift), y = mix(12, -13, k1);
      limb(g, [[q * 9, 6], [q * 13.6, mix(12, 1, k1)], [x, y]], 4.6, sleeve);
      if (busy) { g.save(); g.translate(x, y); g.rotate(q * 0.12 + wave * 0.1); (look.prop === "drapeau" ? drawFlag : drawSparkler)(g, p.seed); g.restore(); }
      g.fillStyle = SKIN[p.skin];
      disc(g, x, y, 2.3);
    }
    g.translate(hx, hy);
    drawHead(g, p, p);
    drawHat(g, look.front, p.hair);
    if (p.rider) { g.fillStyle = SKIN[p.rider.skin]; for (const q of [-1, 1]) disc(g, q * 5.4, -6.4, 1.9); }        // ses mains dans les cheveux
    g.restore();
  }

  /* Deux rangs de pavés. */
  const PAVE = 252;
  const paveImage = () => image("pavés", PAVE, 18, 0, 15, (g) => {
    g.fillStyle = "#171c2c";
    g.fillRect(0, -11.4, PAVE, 16);
    for (const [y, h, shift] of [[-13, 7.2, 0], [-5, 7.4, 7]]) for (let i = -1; i < 18; i++) {
      const id = ((i + 18) % 18) + shift * 5, x = i * 14 + shift + 1.2 * hash(id, 2), w = 12.7;
      g.fillStyle = ["#4a5470", "#414a64", "#545f7c", "#475068"][Math.floor(hash(id, 1) * 4)];
      softPath(g, [[x, y + 1.4], [x + 2, y], [x + w - 2, y + 0.3 * hash(id, 4)], [x + w, y + 1.4], [x + w, y + h - 1.2], [x + w - 1.6, y + h], [x + 1.6, y + h], [x, y + h - 1.2]]);
      g.fill();
    }
    g.globalCompositeOperation = "source-atop";
    for (let i = 0; i < 900; i++) { g.fillStyle = i % 2 ? "rgba(255,255,255,0.07)" : "rgba(8,10,26,0.16)"; g.fillRect(rand(0, PAVE), rand(-14, 3), rand(0.6, 2), 0.7); }
  }, 1);

  function drawStreet(g) {
    const top = H - 104, lights = [];
    let force = 0;
    for (const b of bursts) {                 // chaque bombe éclaire surtout ceux qui sont dessous
      const k = smooth(b.age / 3) * Math.exp(-b.age / 34) * (b.flash ? 1 : 0.25);
      if (k < 0.02) continue;
      const fill = g.createRadialGradient(b.x, H - 40, 0, b.x, H - 40, W * 0.3 + 260), c = b.light.join();
      fill.addColorStop(0, `rgba(${c},${0.5 * k})`);
      fill.addColorStop(0.45, `rgba(${c},${0.26 * k})`);
      fill.addColorStop(1, `rgba(${c},${0.07 * k})`);
      lights.push(fill);
      force += k;
    }
    const over = (fill) => { g.fillStyle = fill; g.fillRect(0, top, W, 104); };
    for (const p of crowd) drawPerson(g, p);
    g.globalCompositeOperation = "source-atop";
    over(`rgba(8,11,28,${0.56 - 0.42 * Math.min(1, force)})`);
    g.globalCompositeOperation = "source-over";
    for (let x = 0; x < W; x += PAVE) { g.save(); g.translate(x, H); stamp(g, paveImage()); g.restore(); }
    g.globalCompositeOperation = "source-atop";
    lights.forEach(over);
    g.globalCompositeOperation = "destination-over";                                     // la nuit derrière eux, pour ne pas lire la page entre les têtes
    const night = g.createLinearGradient(0, top, 0, H);
    for (const [at, a] of [[0, 0], [0.3, 0.14], [0.62, 0.72], [1, 0.95]]) night.addColorStop(at, `rgba(6,8,16,${a})`);
    over(night);
    g.globalCompositeOperation = "source-over";
  }

  /* ---------------- Le spectacle ---------------- */
  const show = { next: 45, salvo: 0, count: 0, pass: 170, last: 0 };
  function openSky(r) {                       // un coin de ciel dégagé : ni carte, ni texte
    const [, oy] = stage.at({ clientX: 0, clientY: 0 });
    const walls = [...document.querySelectorAll("main .glass, main h1, main h2, main p, main .btn")].map((el) => el.getBoundingClientRect()).filter((q) => q.bottom > 0 && q.top < H);
    let best = null, most = -1e9;
    for (let i = 0; i < 16; i++) {
      const x = rand(0.07, 0.93) * W, y = rand(0.14, 0.6) * H;
      let hidden = 0;
      for (const q of walls) hidden += Math.max(0, Math.min(q.right, x + r) - Math.max(q.left, x - r)) * Math.max(0, Math.min(q.bottom + oy, y + r) - Math.max(q.top + oy, y - r));
      const score = rand(0, 0.7) - hidden / (r * r) - (Math.abs(x - show.last) < W * 0.2 ? 0.6 : 0);
      if (score > most) { most = score; best = [x, y]; }
    }
    show.last = best[0];
    return best;
  }
  function direct(dt) {
    if (!patrol.on && (show.pass -= dt) <= 0) { takeOff(); show.pass = rand(2100, 3300); }
    if ((show.next -= dt) > 0) return;
    const r = reach();
    shoot(...openSky(r), r, show.count === 0 ? "cocarde" : undefined);
    show.count++;
    if (show.salvo > 0) show.salvo--;
    else if (show.count % 6 === 0) show.salvo = 3;                                         // de temps en temps, une salve
    show.next = show.salvo ? rand(18, 34) : show.count < 6 ? rand(80, 150) : rand(170, 340);      // puis plus calme, pour laisser lire
  }

  /* des bouteilles attendent sur les cartes et sur le pavé */
  function spotOn(s, apart) {
    const a = s.el ? 34 : 26, b = s.edgeR - s.edgeL - (s.el ? 34 : 86);
    for (let i = 0; i < 14 && b > a; i++) {
      const u = rand(a, b);
      if (bottles.every((o) => o.s !== s || Math.abs(o.u - u) > apart) && s.masts.every((m) => Math.abs(m - u) > 11) && (s.el || u < aisle[0] || u > aisle[1]) && clear(s, u, 14, 58)) return u;
    }
    return null;
  }
  function stock(s) {
    s.stocked = true;
    if (s.nav) return;
    const wide = s.right - s.left;
    for (let n = s.el ? (wide > 620 ? 2 : 1) : W > 700 ? 3 : 2; n > 0; n--) {
      const u = spotOn(s, Math.min(200, wide / 4));
      if (u === null) continue;
      const b = { flask: true, s, u, x: 0, y: 0, lean: rand(0.05, 0.13) * pick([-1, 1]), size: 0, shake: 0, wait: 12, load: null, busy: true };
      bottles.push(b);
    }
  }

  /* ---------------- Souris & doigt ---------------- */
  function thingAt(x, y) {
    if (cargo.on && Math.abs(x - cargo.x) < 62 * cargo.scale && Math.abs(y - cargo.y + 6) < 26 * cargo.scale) return cargo;
    let best = null, near = 1;
    const aim = (o, dx, dy, k = 1) => { const d = Math.hypot(dx, dy); if (d < 1 && d * k < near) { best = o; near = d * k; } };
    for (const o of paras) aim(o, (x - o.x) / 15, (y - o.y + 22) / 27, 0.5);              // ils passent devant les bouteilles
    for (const o of rockets) {
      if (o.burn || o.size < 0.7) continue;
      const dx = x - o.x, dy = y - o.y, c = Math.cos(o.rot), s = Math.sin(o.rot);
      aim(o, (dx * c + dy * s) / 13, (dx * s - dy * c) / (TIP + 6));
      if (o.bottle) aim(o, (x - o.bottle.x) / 13, (y - o.bottle.y + 14) / 18);
    }
    return best || crowd.find((p) => Math.abs(x - p.x) < 13 * p.k && y > p.y - 20 * p.k && y < H) || null;
  }
  function grab(o, x, y) {
    if (!o.para) o.grip = clamp(o.y - y, -18, 18);          // là où on l'a prise
  }
  function poke(o) {                          // un clic ou un appui
    if (o === cargo) jump({ s: ground, u: clamp(o.x + rand(-160, 160), 60, W - 90) });
    else if (o.person) ola(o);
    else if (o.para) {
      if (o.s) Object.assign(o, { vy: -3.8, up: 0.1, wait: 27, act: "" });
    } else light(o);
  }
  function drop(o, vx, vy) {
    if (o.para) { Object.assign(o, { vx, vy, chute: 12 }); return; }
    const b = Math.hypot(vx, vy) < 3 && bottles.find((q) => !q.load && Math.abs(q.x - o.x) < 26 && Math.abs(q.y - 29 - o.y) < 40);
    if (b) { b.load = o; Object.assign(o, { bottle: b, still: true, s: b.s }); return; }                    // remise dans une bouteille vide
    unload(o);
    Object.assign(o, { vx, vy, still: false, spin: vx * 0.012, calm: 0, idle: 0 });
  }
  function tap(x, y) {                        // dans le vide : une fusée part éclater là
    if (shots.length + bursts.length < 9) shoot(x, y, reach(), undefined, covered(x, y));
  }
  function hold(dt) {
    carry(dt);
    const { held, sweep } = hand;
    if (held && !held.para) held.rot += (clamp(sweep.x * 0.045, -1.3, 1.3) - held.rot) * ease(0.13, dt);
  }

  /* ---------------- À chaque image ---------------- */
  let beats = 0, wait = 0;                    // pas de 1/60 s à faire ; attente entre deux dessins d'une guirlande
  function place(s, dt) {
    if (s.el && Math.abs(s.edgeR - s.edgeL - s.wide) > 0.5) string(s);
    if (s.live && s.alpha > 0.5) s.age += dt;
    for (const n of s.rope) if (n.pin !== undefined) n.v = mastTop(s, n.u, n.pin);
    if (!s.stocked && s.age > 50) stock(s);
  }
  function step(dt, now) {
    time = now;
    wait = 30 * stage.patience(dt, now);
    if (ptr.inside && (ptr.vx || ptr.vy)) lastMove = now;
    beats += dt;
    for (; beats >= 1; beats--) for (const s of surfaces) if (s.live && s.rope.length) swing(s);
    direct(dt);
    hold(dt);
    movePatrol(dt);
    if (smoke.busy) {
      if (ptr.inside && (ptr.vx || ptr.vy)) smoke.stir(ptr.x, ptr.y, clamp(ptr.vx, -40, 40) / Math.max(dt, 0.3), clamp(ptr.vy, -40, 40) / Math.max(dt, 0.3));
      smoke.step(dt);
    }
    moveFire(dt);
    moveCargo(dt);
    moveRockets(dt);
    moveParas(dt);
    moveSparks(dt);
    moveCrowd(dt);
    for (const s of surfaces) s.things = [];
    for (const o of [...rockets.filter((q) => q.bottle), ...bottles, ...rockets.filter((q) => !q.bottle), ...paras]) if (o.s && o !== hand.held) o.s.things.push(o);
    cursor();
  }

  const drawThing = (g, o) => (o.para ? drawPara : o.flask ? drawBottle : drawRocket)(g, o);
  function stale(s, now) {
    return s.live && (s.stir > 0.4 || now - s.at > wait || s.things.some((o) => o.busy));
  }
  function paint(s) {
    if (s.el) drawGarland(s);
    else drawStreet(s.g);
    for (const o of s.things) drawThing(s.g, o);
  }

  function drawSky() {
    const g = air, k = sky.width / W, was = zone, around = (x, y, r) => { zone = union(zone, [x - r, y - r, x + r, y + r]); };
    zone = smoke.zone;
    for (const b of bursts) if (!b.front) around(b.x, b.y, Math.max(b.r * GLOW, b.r * 1.35 + 110));
    for (const o of shots) if (!o.front) for (const back of [0, 30]) around(...climb(o, o.age - back), 28);
    if (patrol.on) for (const j of patrol.jets) around(j.x, j.y, JET * 0.6);
    const all = union(zone, was);
    if (!zone !== !was) sky.style.visibility = zone ? "" : "hidden";                      // vide, il coûterait quand même
    if (!all) return;
    const [x0, y0, x1, y1] = all.map((v, i) => (i < 2 ? Math.max(0, Math.floor(v * k)) : Math.ceil(v * k)));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(x0, y0, x1 - x0, y1 - y0);
    g.setTransform(k, 0, 0, k, 0, 0);
    smoke.draw(g);
    if (patrol.on) for (const j of patrol.jets) drawJet(g, j);
    fire(g, false);
  }
  function fire(g, front) {                   // la lumière s'ajoute à ce qu'il y a derrière
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    for (const b of bursts) if (b.front === front) drawBurst(g, b);
    for (const o of shots) if (o.front === front) drawShot(g, o);
    g.restore();
  }
  function draw() {
    const { held } = hand, flying = [...rockets, ...paras].filter((o) => !o.s && o !== held);
    const landed = paras.filter((o) => o.s && o.sail > 0.01);
    drawSky();
    if (cargo.on) drawCargo(ctx, cargo);
    for (const o of flying) drawThing(ctx, o);
    for (const o of landed) {                 // la voile de ceux qui viennent de se poser : trop haute pour le canvas de la carte
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.rotate(o.tilt);
      drawSail(ctx, o);
      ctx.restore();
    }
    if (held) drawThing(ctx, held);
    ctx.lineCap = "round";
    drawSparks(ctx);
    ctx.globalAlpha = 1;
    fire(ctx, true);
    return !!(cargo.on || held || flying.length || landed.length || sparks.length || [...bursts, ...shots].some((o) => o.front));
  }

  function reset() {
    bursts.length = shots.length = sparks.length = bottles.length = rockets.length = paras.length = 0;
    patrol.on = cargo.on = false;
    cargo.timer = 420;
    Object.assign(show, { next: 45, salvo: 0, count: 0, pass: 170 });
    for (const s of surfaces) Object.assign(s, { age: 0, stocked: false, things: [] });
    smoke.fit();
    air.setTransform(1, 0, 0, 1, 0, 0);
    air.clearRect(0, 0, sky.width, sky.height);
    sky.style.visibility = "hidden";
    zone = null;
  }
})();
