/* ============================================================
   HALLOWEEN — citrouilles, fantômes, squelette et chauves-souris
   ------------------------------------------------------------
   · Du 15 octobre au 4 novembre (voir theme.js) ; ce que tous les thèmes
     partagent est dans decor.js
   · La grosse citrouille se sculpte à la souris : un trait qui se referme, et le
     morceau tombe. Un clic, et le couteau suit tout seul le visage tracé au feutre.
     Finie, elle lance la fête ; un clic sur sa queue, et elle montre un côté neuf
   · Les petites s'allument, roulent, et éclatent si elles tombent de trop haut
   · Le squelette se défait en tas d'os et se reconstruit. Il court après son crâne
   · Les fantômes se cachent les yeux, font bouh, et courent après leur drap
   · Les chauves-souris dorment sous la barre, l'araignée pend à son fil, ses toiles
     collent à la souris ; une sorcière passe devant la lune et livre des citrouilles
   · Des feuilles mortes couvrent les cartes : la souris les souffle, le vent aussi
   · Un clic dans le vide lance des bonbons ; un appui long, une fontaine. Tout le
     monde en veut
   ============================================================ */
(() => {
  "use strict";

  let W = 0, H = 0, time = 0;
  const corner = () => W - (W > 760 ? 58 : 48);            // le bouton occupe le coin du sol, à partir d'ici

  const stage = decor({
    name: "halloween",
    icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.6c-5.6-1.6-9.4 1.9-9.4 6.9
      0 4.6 3.4 7.4 6 7.4 1.4 0 2-.5 3.4-.5s2 .5 3.4.5c2.6 0 6-2.8 6-7.4 0-5-3.8-8.5-9.4-6.9zM12 6.6c-.2-1.7.4-3
      1.9-3.9M7.2 12.6l1.7-2.2 1.7 2.2zM13.4 12.6l1.7-2.2 1.7 2.2zM7.4 15.8c2.8 2.4 6.4 2.4 9.2 0"/></svg>`,
    label: {                                // [décor coupé, décor actif]
      fr: ["Remettre le décor d'Halloween", "Couper le décor d'Halloween"],
      en: ["Turn the Halloween theme back on", "Turn the Halloween theme off"],
    },
    caps: { ground: 0, nav: 0, card: 40 },
    side: 20,
    soil: { high: 190, floor: 12 },
    sky: 2,
    resize,
    surface: blank,
    recap: dress,
    place,
    step,
    room: (s) => (s.nav ? 0 : 78),
    below: (s) => (s.nav ? s.bottom - s.y0 + 40 : 84),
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
  const { gust, feel, swept, soon, tick } = stage;
  const { TAU, rand, pick, clamp, mix, ease, hash, pop, noise, smooth } = stage;
  const { grain, powder, softPath, curve, mirror, disc, furry, image, stamp, chalk, shadeOn, glowImage, sparks, spark, moveSparks, drawSparks, union, paintSky } = stage;

  /* Ombres à la craie : couleur et force. */
  const CHALK = {
    leaf: [[70, 12, 50], 0.4], sheet: [[92, 78, 178], 0.4], bone: [[78, 52, 120], 0.42], bat: [[22, 8, 52], 0.5],
    stone: [[34, 22, 74], 0.5], sweet: [[70, 14, 70], 0.38], moon: [[70, 60, 130], 0.4],
    rind: [[128, 48, 22], 0.26], white: [[120, 100, 110], 0.2],
  };
  const G = 0.42;                             // pesanteur, par image

  /* ---------------- Rafales ----------------
     De temps en temps, un coup de vent traverse l'écran et emporte des feuilles. */
  const gale = { x: 0, way: 1, force: 0, next: 420 };    // où est son front, vers où elle va
  function blow(dt) {
    if (gale.force) {
      gale.x += gale.way * 9 * dt;
      if (gale.x < -500 || gale.x > W + 500) Object.assign(gale, { force: 0, next: rand(560, 1300) });
    } else if ((gale.next -= dt) <= 0) squall(rand(0.6, 1), pick([-1, 1]));
  }
  function squall(force, way) { Object.assign(gale, { force, way, x: way > 0 ? -260 : W + 260 }); }
  const breeze = (x) => gale.force * gale.way * Math.exp(-(((x - gale.x) / 190) ** 2));                 // la rafale, à cet endroit : de -1 à 1
  const lure = { x: 0, y: 0, at: -1e9 };      // ce que tout le monde regarde : la souris ou, au doigt, le dernier appui
  const lured = () => time - lure.at < (stage.FINE ? 7000 : 4000);
  const focus = { x: 0, y: 0, at: -1e9 };     // sinon, ce qui vient de se passer d'intéressant
  const watch = (x, y) => Object.assign(focus, { x, y, at: time });

  /* Le regard : o.yaw et o.pitch, vers la souris, ce qui se passe, ou ici et là. */
  function gaze(o, dt, x = o.x, y = o.y, speed = 0.16) {
    const at = lured() ? lure : time - focus.at < 1600 ? focus : null;
    if (at) {
      const dx = at.x - x, dy = at.y - y, near = Math.hypot(dx, dy) + 60;
      o.toYaw = (1.2 * dx) / near;
      o.toPitch = (0.9 * dy) / near;
    } else if (Math.random() < 0.009 * dt) { o.toYaw = rand(-0.9, 0.9); o.toPitch = rand(-0.4, 0.4); }
    turnTo(o, dt, speed);
    if ((o.blink -= dt) < -7) o.blink = Math.random() < 0.18 ? 9 : rand(110, 330);        // parfois deux fois de suite
  }
  function turnTo(o, dt, speed = 0.16) { for (const [now, goal] of [["yaw", "toYaw"], ["pitch", "toPitch"]]) o[now] += ((o[goal] || 0) - o[now]) * ease(speed, dt); }

  /* ---------------- Outils de dessin ---------------- */
  function poly(g, pts, shut = true) {        // un contour aux coins vifs
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x, y);
    if (shut) g.closePath();
  }
  const tint = (hex, to, k) => "#" + [1, 3, 5].map((i) => Math.round(mix(parseInt(hex.slice(i, i + 2), 16), to[(i - 1) / 2], k)).toString(16).padStart(2, "0")).join("");
  /* Feuilles d'érable, de chêne et de hêtre. L'origine est leur milieu. */
  const LEAVES = [                            // forme, limbe, nervures
    [0, "#ec7a2c", "#b94a1b"], [0, "#d6462b", "#8f2420"], [0, "#f3b03e", "#c4761f"], [1, "#c9843a", "#8a5222"], [1, "#e0632c", "#a03a1c"],
    [2, "#f2a434", "#c26a1c"], [2, "#b93a33", "#7c1f26"], [2, "#d99a45", "#96602a"], [1, "#a85a34", "#6f3520"],
  ];
  const HALF = [
    [[0, -9.4], [1.5, -5.7], [3.9, -7], [3.5, -4], [8.2, -4.7], [6.9, -1.9], [8.9, 0.1], [4.7, 1.6], [5, 3.6], [0.7, 3]],
    [[0, -9.2], [2.4, -8.6], [2.3, -6.3], [4.6, -5.6], [3.2, -3.1], [5.7, -1.8], [3.7, 0.4], [4.9, 2.7], [2.2, 3.7], [0.5, 5.6]],
    [[0, -9], [2.3, -6.4], [3.9, -2.6], [3.8, 0.8], [2.2, 3.8], [0.4, 5.4]],
  ];
  const VEINS = [
    [[3, 0, 6.6, -4], [2.4, 1.4, 6.6, 0], [-1, -3.4, 2.8, -5.8]],
    [[3.4, 0.4, 3.6, 1.8], [0.6, -1.6, 4, -2], [-2.4, -4.4, 3.4, -5.4]],
    [[3, 1, 3, 0.4], [0.4, -1.8, 3.2, -2.4], [-2.4, -4.4, 2.6, -5]],
  ];
  const leafImage = (n, back) => image(`feuille ${n} ${back}`, 20, 22, 10, 11, (g) => {
    const [shape, blade, vein] = LEAVES[n], half = HALF[shape], all = mirror(half);
    g.lineCap = g.lineJoin = "round";
    g.strokeStyle = vein;
    g.lineWidth = 1.1;
    g.beginPath();                            // la queue
    g.moveTo(0, 2);
    g.quadraticCurveTo(0.4, 6.4, 2.2, 9.6);
    g.stroke();
    g.fillStyle = g.strokeStyle = back ? tint(blade, [42, 30, 54], 0.3) : blade;
    if (shape) softPath(g, all); else poly(g, all);
    g.lineWidth = 0.9;
    g.stroke();
    g.fill();
    g.strokeStyle = vein;
    g.globalAlpha = 0.75;
    g.lineWidth = 0.75;
    g.beginPath();
    g.moveTo(0, 5);
    g.lineTo(0, -7);
    for (const [y, , x, Y] of VEINS[shape]) for (const side of [-1, 1]) { g.moveTo(0, y); g.lineTo(side * x, Y); }
    g.stroke();
    g.globalAlpha = 1;
    shadeOn(g, CHALK.leaf, -9, -10, 18, 17);
  }, 2);

  /* ---------------- Feuilles mortes ----------------
     Elles se posent en tas sur les cartes et au sol. Un geste vif les soulève, une rafale les
     emporte et en ramène d'autres ; en l'air, elles se balancent et planent. */
  const leaves = [];                          // celles qui volent ; les autres sont dans s.pile
  const LIE = 2.3;                            // épaisseur d'une feuille posée
  const crowd = () => (W > 760 ? 150 : 60);   // en l'air, au plus

  function blank(s) {
    Object.assign(s, { age: 0, wide: 0, dressed: -1, pile: [], want: 0, stir: 0, things: [], web: null });
  }
  /* Combien de feuilles à cet endroit ? Le vent fait des congères. */
  const drift = (s, u) => 0.24 + 0.95 * noise(u * 0.013 + s.seed * 9, 3) ** 1.5 + 0.55 * Math.exp(-u / 46) * hash(s.seed, 1) + 0.55 * Math.exp((u - s.wide) / 46) * hash(s.seed, 2);
  function dress(s) {
    s.wide = s.edgeR - s.edgeL;
    s.dressed = s.el.offsetWidth;
    s.pile = [];
    s.want = s.nav || s.cap < 14 ? 0 : Math.round(clamp(s.cap / 34, 0.4, 1) * s.wide / 5.6);
    for (let n = 0; n < s.want; n++) {
      let u = 0;
      for (let turn = 0; turn < 8; turn++) { u = rand(6, s.wide - 6); if (Math.random() < drift(s, u)) break; }
      s.pile.push(leaf({ u, late: rand(0, 70) }));
    }
    heap(s);
    for (const l of s.pile) l.h = l.top;
    spin(s);
  }
  const leaf = (o) => ({
    kind: Math.floor(rand(0, LEAVES.length)), back: Math.random() < 0.3, size: rand(0.78, 1.12), x: 0, y: 0, vx: 0, vy: 0,
    turn: rand(0, TAU), spin: rand(-0.05, 0.05), flip: rand(0, TAU), beat: rand(0.05, 0.11),
    u: 0, h: 0, top: 0, lay: rand(-0.42, 0.42), wob: 0, late: -99, ...o,
  });
  function heap(s) {                          // chaque feuille repose sur celles d'avant
    const bins = new Float32Array(Math.ceil(s.wide / 6) + 4);
    for (const l of s.pile) {
      const i = clamp(Math.round(l.u / 6) + 1, 1, bins.length - 2);
      l.top = Math.min(s.el ? 17 : 7, Math.max(bins[i - 1] * 0.8, bins[i], bins[i + 1] * 0.8));
      bins[i] = l.top + LIE;
    }
  }
  function crustAt(s, u) {                    // l'épaisseur du tas, à cet endroit
    let h = 0;
    for (const l of s.pile) if (Math.abs(l.u - u) < 9 && l.late < s.age) h = Math.max(h, l.top + LIE);
    return h;
  }

  function lift(s, l, vx, vy) {               // elle s'envole
    s.pile.splice(s.pile.indexOf(l), 1);
    s.messy = true;
    if (leaves.length >= crowd()) return;
    const x = s.edgeL + l.u;
    Object.assign(l, { x, y: floorY(s, x) - l.h - 2, vx, vy, turn: l.lay, spin: rand(-0.09, 0.09), late: -99 });
    leaves.push(l);
  }
  function kick(x, force = 1) {               // un pas, une chute : quelques feuilles du sol sautent
    for (let i = Math.round(force * 2 + rand(0, 1)); i > 0 && leaves.length < crowd(); i--) {
      leaves.push(leaf({ x: x + rand(-12, 12), y: H - rand(8, 16), vx: rand(-1.2, 1.2) * force, vy: -rand(0.8, 2.2) * force }));
    }
  }
  function moveLeaves(dt) {
    const strong = gust.speed > 4.5;
    for (const s of surfaces) {
      if (!s.live || s.nav) continue;
      const near = strong && ptr.y > s.y0 - 60 - Math.abs(ptr.vy) && ptr.y < s.y0 + 40 + Math.abs(ptr.vy), blow = gale.force && s.alpha > 0.9;
      let stir = s.age < 130 ? 1 : 0;
      for (let i = s.pile.length - 1; i >= 0; i--) {
        const l = s.pile[i], x = s.edgeL + l.u;
        if (Math.abs(l.h - l.top) > 0.1) { l.h += (l.top - l.h) * ease(0.18, dt); stir = 1; }
        if (l.late > s.age) continue;
        if (near) {
          const k = swept(x, floorY(s, x) - l.h, 34);
          if (k > 0.1 && Math.random() < k * gust.speed * 0.05 * dt) { lift(s, l, gust.x * 0.2 * k + rand(-0.8, 0.8), gust.y * 0.1 - rand(1.2, 4) * (0.4 + k)); continue; }
          if (k > 0.05) l.wob = clamp(l.wob + gust.x * 0.02 * k, -0.7, 0.7);
        }
        if (blow) {
          const b = breeze(x);
          if (Math.abs(b) > 0.25) {
            l.wob = clamp(l.wob + b * 0.06 * Math.sin(time * 0.03 + l.u) * dt, -0.7, 0.7);
            if (Math.random() < Math.abs(b) * 0.0045 * dt && s.pile.length > s.want * 0.6) { lift(s, l, b * rand(2, 4.5), -rand(1, 3.4)); continue; }
          }
        }
        if (l.wob) { l.wob *= Math.pow(0.9, dt); if (Math.abs(l.wob) < 0.01) l.wob = 0; else stir = 1; }
      }
      if (s.messy) { s.messy = false; heap(s); stir = 1; }
      if (s.pile.length < s.want * 0.8 && s.age > 200 && Math.random() < 0.02 * dt && leaves.length < crowd() * 0.6) {
        leaves.push(leaf({ x: s.edgeL + rand(0, s.wide), y: -16 }));           // une carte dégarnie en reçoit d'autres
      }
      s.stir = stir;
    }
    if (strong && ptr.y > H - 46) for (let i = 0; i < 2; i++) {                // celles du sol
      if (Math.random() < 0.05 * gust.speed * dt && leaves.length < crowd()) {
        leaves.push(leaf({ x: ptr.x - ptr.vx * Math.random() + rand(-14, 14), y: H - rand(6, 18), vx: gust.x * 0.22 + rand(-1, 1), vy: -rand(1.5, 5) }));
      }
    }
    if (gale.force && Math.random() < 0.2 * gale.force * dt && leaves.length < crowd() * 0.8) {
      const x = gale.x + rand(-140, 140);
      if (x > -40 && x < W + 40) leaves.push(leaf({ x, y: Math.random() < 0.5 ? H - 10 : rand(-0.05, 0.6) * H, vx: gale.way * rand(2, 5), vy: rand(-3, 0) }));
    }
    if (Math.random() < (W > 760 ? 0.012 : 0.006) * dt && leaves.length < crowd() * 0.5) {
      leaves.push(leaf({ x: rand(0, W), y: -16, vx: rand(-0.6, 0.6) }));       // il en tombe toujours quelques-unes
    }

    for (let i = leaves.length - 1; i >= 0; i--) {
      const l = leaves[i], y0 = l.y, near = swept(l.x, l.y, 52), flat = Math.abs(Math.cos(l.flip)), b = gale.force ? breeze(l.x) : 0;
      l.vx = (l.vx + (Math.sin(l.flip) * 0.085 + gust.x * 0.03 * near + b * 0.17) * dt) * Math.pow(0.966, dt);
      l.vy = (l.vy + (0.1 + gust.y * 0.03 * near - Math.abs(b) * 0.06) * dt) * Math.pow(l.vy > 0 ? 0.962 - 0.04 * flat : 0.966, dt);
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.flip += (l.beat + Math.abs(l.vx) * 0.006) * dt;
      l.turn += (l.spin + l.vx * 0.006) * dt;
      if (l.x < -60 || l.x > W + 60 || l.y > H + 30) { leaves.splice(i, 1); continue; }
      const s = l.vy > 0 ? landing(l.x, y0, l.y) : null;
      if (!s) continue;
      leaves.splice(i, 1);
      Object.assign(l, { u: l.x - s.edgeL, lay: clamp(Math.atan2(Math.sin(l.turn), Math.cos(l.turn)), -0.5, 0.5), wob: 0.2 * Math.sign(l.vx), h: 0, life: 900 });
      if (!s.el) { s.pile.push(l); if (s.pile.length > 46) s.pile.shift(); }
      else if (s.want) { s.pile.push(l); if (s.pile.length > s.want * 1.25) s.pile.splice(Math.floor(rand(0, 6)), 1); }
      s.messy = true;
      l.h = Math.max(0, crustAt(s, l.u) - LIE);
    }
  }

  function drawLeaf(g, l, x, y, lying) {
    const c = Math.cos(l.flip), k = l.size, back = lying ? l.back : c < 0;
    g.save();
    g.translate(x, y);
    if (lying) { g.rotate(l.lay + l.wob); g.scale(k, k * 0.56); g.rotate(l.turn); } else { g.rotate(l.turn); g.scale(k, k * Math.max(0.2, Math.abs(c))); }
    stamp(g, leafImage(l.kind, back));
    g.restore();
  }
  function drawPile(s, front) {               // une partie passe devant ce qui est posé : il s'enfonce dans les feuilles
    const { g } = s;
    for (const l of s.pile) {
      if ((l.back && l.top < 6) !== front) continue;
      const k = clamp((s.age - l.late) / 46, 0, 1);
      if (k <= 0) continue;
      const x = s.edgeL + l.u, y = floorY(s, x) - l.h - 1.5 + (s.el ? 0 : 3);
      if (k < 1) {                            // elle arrive en se balançant
        g.globalAlpha = Math.min(1, k * 2);
        drawLeaf(g, { ...l, flip: l.flip + (1 - k) * 3.2, turn: l.turn + (1 - k) * 2 }, x + Math.sin((1 - k) * 5) * 13, y - (1 - k) * 58, false);
        g.globalAlpha = 1;
      } else drawLeaf(g, l, x, y, true);
    }
  }

  /* Le tapis du sol : une bande qui se répète, une rangée derrière et une devant ce qui s'y trouve. */
  const LITTER = 460;
  const litterImage = (front) => image("tapis " + front, LITTER, 46, 0, 30, (g) => {
    for (let n = front ? 60 : 210, i = 0; i < n; i++) {
      const d = i / n, x = rand(0, LITTER), y = front ? mix(3, 13, d) : mix(-14, 12, d) + 5 * (noise((i * 7.7) % 40, 2) - 0.5), k = rand(0.92, 1.3);
      const kind = Math.floor(rand(0, LEAVES.length)), a = rand(-0.4, 0.4), turn = rand(0, TAU), back = Math.random() < 0.35;
      for (const X of [x, x - LITTER, x + LITTER]) {
        if (X < -16 || X > LITTER + 16) continue;
        g.save();
        g.translate(X, y);
        g.rotate(a);
        g.scale(k, k * 0.6);
        g.rotate(turn);
        stamp(g, leafImage(kind, back));
        g.restore();
      }
      if (!front && i % 42 === 41) {          // plus sombre au fond
        g.save();
        g.globalCompositeOperation = "source-atop";
        g.fillStyle = "rgba(24,10,38,0.2)";
        g.fillRect(0, -30, LITTER, 46);
        g.restore();
      }
    }
  }, 1);
  function drawLitter(g, front) {
    const up = smooth((ground.age - 4) / 40), y = floorY(ground, 0) + (1 - up) * 34;
    for (let x = front ? -150 : 0; x < W; x += LITTER) { g.save(); g.translate(x, y + (front ? 2 : 0)); stamp(g, litterImage(front)); g.restore(); }
  }

  /* ---------------- Toiles ----------------
     Une toile dans un coin du haut de chaque carte, là où rien n'est écrit. Elle colle à la
     souris, s'étire, vibre quand elle lâche, et se déchire si on tire trop ; elle se retisse
     ensuite, rayon par rayon. Tout est repéré depuis le coin : a le long du haut, b vers le bas. */
  const SPOKES = 5, RINGS = [0.26, 0.44, 0.62, 0.8, 0.97];
  function cornerRoom(s, side) {              // la place libre dans ce coin
    const box = s.el.getBoundingClientRect();
    let most = 82;
    for (const e of s.el.querySelectorAll("*")) {
      if (e.firstElementChild || e.matches("img, canvas, svg, path, circle")) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.height) most = Math.min(most, Math.hypot(side < 0 ? r.left - box.left : box.right - r.right, r.top - box.top) / 0.9 - 5);
    }
    return Math.min(most, box.width * 0.4, box.height * 0.5);
  }
  function spin(s) {
    s.web = null;
    if (s.nav || s.cap < 14) return;
    const rooms = [cornerRoom(s, -1), cornerRoom(s, 1)], size = Math.max(...rooms), even = Math.abs(rooms[0] - rooms[1]) < 6;
    const side = (even ? hash(s.seed, 4) < 0.5 : rooms[0] > rooms[1]) ? -1 : 1;
    if (size < 40) return;
    const nodes = [], c = s.round * 0.29;
    for (let j = 0; j < SPOKES; j++) {
      const t = (j / (SPOKES - 1)) * TAU / 4, far = size * [1, 0.88, 0.84, 0.9, 1][j] * (0.94 + 0.12 * hash(s.seed, 20 + j));
      for (let i = 0; i < RINGS.length; i++) {
        const q = RINGS[i] * far + (i ? 3 * (hash(s.seed, 30 + i * 7 + j) - 0.5) : 0), edge = j === 0 ? "b" : j === SPOKES - 1 ? "a" : "";
        const n = { a: c + Math.cos(t) * q, b: c + Math.sin(t) * q, x: 0, y: 0, vx: 0, vy: 0, held: false, torn: 0, edge: !!edge };
        if (edge) n[edge] = arcIn(s.round, edge === "b" ? n.a : n.b) + 0.6;
        nodes.push(n);
      }
    }
    s.web = { side, size, nodes, c, stir: 0, ripped: -1e9, born: rand(20, 80), dew: [0, 1, 2, 3].map(() => Math.floor(rand(5, 20))) };
  }
  const arcIn = (r, d) => (d >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)));             // le bord arrondi de la carte, à cette distance du coin
  function webAt(s, a, b) {                   // du coin à l'écran
    const x = s.web.side < 0 ? s.edgeL + a : s.edgeR - a;
    return [x, s.y0 + (x - s.edgeL) * s.slope + b];
  }
  function moveWeb(s) {                       // un pas de 1/60 s
    const { web } = s, { nodes, side } = web, n = RINGS.length, [ox, oy] = webAt(s, 0, 0), px = (ptr.x - ox) * -side, py = ptr.y - oy;
    const close = ptr.inside && px > -20 && py > -20 && px < web.size + 30 && py < web.size + 30, w = gale.force ? breeze(ox) : 0;
    let stir = 0;
    for (const [m, p] of nodes.entries()) {   // d'abord toutes les forces…
      if (p.edge) continue;
      if (p.torn > 0) { p.torn = Math.max(0, p.torn - 0.0016); stir = 1; if (p.torn > 0.12) continue; }
      const i = m % n, j = Math.floor(m / n), d = close ? Math.hypot(px - p.a - p.x, py - p.b - p.y) : 99;
      if (!close) p.held = false; else if (d < 9 && gust.speed < 24) p.held = true;
      if (p.held && Math.hypot(p.x, p.y) > 19) {              // trop tirée : elle lâche, ou elle casse
        p.held = false;
        if (gust.speed > 7 && time - web.ripped > 60) { p.torn = 1; web.ripped = time; }
        p.vx = -p.x * 0.3;
        p.vy = -p.y * 0.3;
      } else if (p.held) { p.vx = (px - p.a - p.x) * 0.5; p.vy = (py - p.b - p.y) * 0.5; }           // collée à la souris
      else {
        let ax = -p.x * 0.1 - side * w * 0.2 * Math.random(), ay = -p.y * 0.1 + 0.1 * w * Math.random();
        for (const q of [i ? m - 1 : -1, i < n - 1 ? m + 1 : -1, j ? m - n : -1, j < SPOKES - 1 ? m + n : -1]) {
          if (q >= 0) { ax += (nodes[q].x - p.x) * 0.12; ay += (nodes[q].y - p.y) * 0.12; }
        }
        if (d < 26 && gust.speed >= 7) { ax += gust.x * -side * 0.05; ay += gust.y * 0.05; }
        p.vx = (p.vx + ax) * 0.93;
        p.vy = (p.vy + ay) * 0.93;
      }
    }
    for (const p of nodes) {                  // … puis tout bouge d'un coup
      if (p.edge) continue;
      p.x = clamp(p.x + p.vx, -24, 24);
      p.y = clamp(p.y + p.vy, -24, 24);
      stir = Math.max(stir, Math.abs(p.vx) * 6, Math.abs(p.vy) * 6);
    }
    web.stir = stir;
  }
  function drawWeb(s) {
    const { g, web } = s, { nodes, side } = web, n = RINGS.length, grow = clamp((s.age - web.born) / 130, 0, 1);
    if (grow <= 0) return;
    const [ox, oy] = webAt(s, 0, 0), at = (p) => [ox - side * (p.a + p.x), oy + p.b + p.y - side * (p.a + p.x) * s.slope];
    g.save();
    g.lineCap = "round";
    g.strokeStyle = "#e4defc";
    const [cx, cy] = at({ a: web.c, b: web.c, x: 0, y: 0 });
    for (let j = 0; j < SPOKES; j++) {        // les rayons
      g.globalAlpha = 0.62;
      g.lineWidth = 0.95;
      g.beginPath();
      g.moveTo(cx, cy);
      for (let i = 0; i < n; i++) { const p = nodes[j * n + i]; if (p.torn > 0.1 || (i + 1) / n > grow * 2) break; g.lineTo(...at(p)); }
      g.stroke();
    }
    g.lineWidth = 0.75;
    for (let i = 0; i < n; i++) {             // le fil, qui pend un peu vers le coin
      const k = clamp(grow * 2.4 - 1 - i * 0.18, 0, 1);
      if (k <= 0) break;
      g.globalAlpha = 0.55 * k;
      g.beginPath();
      for (let j = 0; j < SPOKES - 1; j++) {
        const p = nodes[j * n + i], q = nodes[(j + 1) * n + i];
        if (p.torn > 0.1 || q.torn > 0.1) continue;
        const [x0, y0] = at(p), [x1, y1] = at(q), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        g.moveTo(x0, y0);
        g.quadraticCurveTo(mix(mx, cx, 0.24), mix(my, cy, 0.24), x1, y1);
      }
      g.stroke();
    }
    g.fillStyle = "#ffffff";                  // la rosée
    g.globalAlpha = 0.85 * smooth(grow * 3 - 2);
    for (const i of web.dew) if (nodes[i].torn <= 0) disc(g, ...at(nodes[i]), 0.95);
    g.restore();
  }
  /* ---------------- Citrouilles : dessin ----------------
     Un seul volume, mat et rebondi : les sillons ne se voient qu'en haut, entre un dôme et ses
     lobes. Le bord est velouté, le dessous brunit, la peau est tachée. R et V : demi-largeur et
     demi-hauteur ; les mesures sont en fractions des deux. turn : de combien elle a tourné. */
  const SKINS = [                             // peau, bord velouté, ombre, taches, moucheture
    ["#f2760f", "#ff9f63", "#a94c25", "#ffd070", "#984424"],
    ["#d9552a", "#fb9066", "#8a2f20", "#ffb861", "#7a2a1e"],
    ["#efe2c6", "#fffaf0", "#a58c7c", "#ffdf9c", "#b39a86"],
  ];
  const MID = 0.08, QUARTERS = [0, 1, 2, 3].map((k) => (k * TAU) / 4);           // le ventre est un peu plus bas que le milieu
  const girth = (y) => { const v = (y - MID) / 0.92; return Math.sqrt(Math.max(0, 1 - Math.abs(v) ** (v < 0 ? 2.7 : 2.4))); };       // son rayon à cette hauteur
  function contour(turn) {                    // ses bords : des rayons, tout autour de son ventre
    const n = 144, out = [], lobes = QUARTERS.map((a) => {
      const s = Math.sin(a + turn), k = s * s;            // vu de face, un dôme ; de profil, un lobe étroit
      return { x: 0.64 * s, w: Math.min(0.6, 0.99 - 0.64 * Math.abs(s)), y: mix(-0.42, 0, k), b: mix(0.56, 1, k) };
    });
    const inside = (x, y) => girth(y) > Math.abs(x) || (y < MID && lobes.some((l) => ((x - l.x) / l.w) ** 2 + ((y - l.y) / l.b) ** 2 < 1));
    for (let i = 0; i < n; i++) {
      const c = Math.cos((i / n) * TAU), s = Math.sin((i / n) * TAU);
      let a = 0.5, b = 1.5;
      for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (inside(c * m, MID + s * m)) a = m; else b = m; }
      out.push(a);
    }
    return out.map((r, i) => 0.6 * r + 0.2 * (out[(i + 1) % n] + out[(i + n - 1) % n]));
  }
  /* La lumière sur sa peau, point par point ; size : la taille d'un point. */
  function velvet(R, V, skin, out, turn, size) {
    const c = document.createElement("canvas"), w = (c.width = Math.ceil((2.12 * R) / size)), h = (c.height = Math.ceil((2.2 * V) / size)), n = out.length;
    const g = c.getContext("2d"), img = g.createImageData(w, h), [A, B, D] = skin.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    const folds = QUARTERS.map((a) => a + turn + TAU / 8).filter((a) => Math.cos(a) > 0.05).map((a) => [Math.sin(a), Math.min(1, Math.cos(a) * 2)]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = ((i + 0.5) * size) / R - 1.06, y = ((j + 0.5) * size) / V - 1.1, a = (Math.atan2(y - MID, x) / TAU + 1) * n, i0 = Math.floor(a);
      const edge = Math.hypot(x, y - MID) / mix(out[i0 % n], out[(i0 + 1) % n], a - i0), under = smooth((y - 0.4) / 0.62) * (1 - 0.35 * x * x);
      if (edge > 1.06) continue;
      let soft = smooth((edge - 0.46) / 0.6) * mix(0.4, 1, smooth((Math.abs(x) - 0.2) / 0.6)) * (1 - under * 0.8) * (1 - 0.1 * x), dark = under * 0.85;
      const t = (y + 0.86) / 0.46;
      if (t < 1) for (const [s, front] of folds) {        // un pli part de chaque creux et s'efface vite : net côté dôme, ombré côté lobe
        const d = (x - mix(0.6, 0.9, clamp(t, -0.2, 1)) * s) * (s < 0 ? -1 : 1), k = (1 - Math.max(0, t)) ** 1.15 * front;
        dark = Math.max(dark, 0.95 * k * Math.exp(d > 0 ? -d / 0.12 : d / 0.02));
        if (d < 0) soft = mix(soft, 1, 0.5 * k * Math.exp(d / 0.06));
      }
      for (let q = 0; q < 3; q++) img.data[(j * w + i) * 4 + q] = mix(mix(A[q], B[q], soft), D[q], dark);
      img.data[(j * w + i) * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  const SPOTS = [                             // longitude, rayon, hauteur, demi-longueur, demi-largeur, sens
    [-0.36, 0.6, -0.83, 0.1, 0.048, 0.1], [0.1, 0.6, -0.8, 0.048, 0.036, 0], [0.42, 0.45, -0.91, 0.07, 0.03, 0.25],
    [-1.02, 0.95, -0.84, 0.15, 0.042, -0.72], [-1.2, 1, -0.56, 0.04, 0.026, -1], [-1.3, 1, -0.45, 0.03, 0.02, -1],
    [0.94, 0.93, -0.86, 0.14, 0.05, 0.7], [1.12, 0.97, -0.62, 0.05, 0.034, 1], [1.24, 1, -0.5, 0.04, 0.026, 1.1], [1.1, 1, -0.47, 0.028, 0.022, 0],
    [-0.8, 0.9, 0.62, 0.06, 0.02, 0.45], [0.72, 0.9, 0.66, 0.1, 0.022, -0.35],
  ];
  function gourd(g, R, V, skin, k, turn, size) {          // k : taille de la queue
    const out = contour(turn), c = velvet(R, V, skin, out, turn, size);
    softPath(g, out.map((r, i) => [Math.cos((i / out.length) * TAU) * r * R, (MID + Math.sin((i / out.length) * TAU) * r) * V]));
    g.fillStyle = skin[1];
    g.fill();
    g.save();
    g.globalCompositeOperation = "source-atop";
    g.drawImage(c, -1.06 * R, -1.1 * V, c.width * size, c.height * size);
    shadeOn(g, skin === SKINS[2] ? CHALK.white : CHALK.rind, -1.06 * R, -1.1 * V, 2.12 * R, 2.2 * V);
    const mark = (a, r, y, rx, ry, tilt = 0) => {         // une tache, qui suit l'arrondi
      const face = Math.cos(a + turn);
      if (face < 0.04) return;
      g.save();
      g.translate(R * r * Math.sin(a + turn), V * y);
      g.scale(mix(face, 1, 0.45), 1);
      disc(g, 0, 0, R * rx, R * ry, tilt);
      g.restore();
    };
    for (const back of [0, TAU / 2]) {        // les deux faces se ressemblent : elle s'arrête après un demi-tour
      g.fillStyle = skin[4];
      g.globalAlpha = 0.55;
      for (let i = 0; i < 26; i++) {
        const big = i % 2, y = mix(0.84, 0.97, big) - 0.05 * hash(i, 5);
        mark(back - 1.5 + i * 0.125 + 0.1 * hash(i, 3), girth(y), y, mix(0.03, 0.11, big) + 0.05 * hash(i, 7), mix(0.02, 0.055, big) + 0.03 * hash(i, 9));
      }
      for (let i = 0; i < 9; i++) {
        const y = 0.24 + 0.56 * hash(i, 13);
        mark(back + (i % 2 ? 1 : -1) * (1.05 + 0.35 * hash(i, 11)), girth(y), y, 0.026 + 0.026 * hash(i, 15), 0.02 + 0.02 * hash(i, 17));
      }
      g.fillStyle = skin[3];
      g.globalAlpha = 0.86;
      for (const [a, ...rest] of SPOTS) mark(back + a, ...rest);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "destination-over";
    stalk(g, V, k);
    g.restore();
  }
  function stalk(g, V, k) {                   // courte et trapue ; derrière le reste, donc peinte de l'avant vers l'arrière
    g.translate(0, -V * 0.93);
    g.scale(k, k);
    g.rotate(0.07);
    g.fillStyle = "#8fd49a";
    disc(g, 0.2, -4.5, 3, 0.95);
    g.fillStyle = "#4fae68";
    disc(g, 0.2, -4.4, 3.9, 1.5);
    g.fillStyle = "#2f8049";
    softPath(g, [[1.4, 2], [1.7, -4], [4.1, -4.4], [4.5, 2]]);
    g.fill();
    g.fillStyle = "#3f9a58";
    softPath(g, [[-4.6, 2.4], [-4, -4], [-3.4, -4.8], [3.8, -4.8], [4.3, -4], [4.8, 2.4]]);
    g.fill();
  }

  /* Les visages, en fractions de R et de V. eyes : [x, y, taille de la pupille]. */
  function grin(g, { w, y, sag, tall, up = [], low = [], tooth = 0.12 }, open) {       // une bouche, avec ses dents
    const top = (x) => y + sag * (1 - (x / w) ** 2), deep = (x) => tall * open * Math.max(0, 1 - (x / w) ** 2) ** 0.62, N = 26;
    const cut = (list, x) => (list.some((t) => Math.abs(t - x) < tooth) ? 0.42 : 0);
    g.beginPath();
    for (let i = 0; i <= N; i++) { const x = mix(-w, w, i / N); g.lineTo(x, top(x) + cut(up, x) * deep(x)); }
    for (let i = N; i >= 0; i--) { const x = mix(-w, w, i / N); g.lineTo(x, top(x) + (1 - cut(low, x)) * deep(x)); }
    g.closePath();
  }
  const pair = (draw) => (g) => { g.beginPath(); for (const side of [-1, 1]) draw(g, side); };
  const FACES = [
    { eyes: [[-0.33, -0.17, 0.085], [0.33, -0.17, 0.085]], nose: 1, mouth: { w: 0.66, y: 0.16, sag: 0.2, tall: 0.46, up: [-0.22, 0.24], low: [0.02] },       // le classique
      look: pair((g, s) => { g.moveTo(s * 0.55, -0.02); g.lineTo(s * 0.35, -0.48); g.lineTo(s * 0.12, -0.02); g.closePath(); }) },
    { eyes: [[-0.34, -0.17, 0.11], [0.34, -0.17, 0.11]], mouth: { w: 0.24, y: 0.17, sag: 0.04, tall: 0.44 },          // le surpris
      look: pair((g, s) => { g.moveTo(s * 0.34 + 0.18, -0.17); g.ellipse(s * 0.34, -0.17, 0.18, 0.24, 0, 0, TAU); }) },
    { eyes: [[-0.34, -0.11, 0.08], [0.34, -0.11, 0.08]], nose: 1, mouth: { w: 0.6, y: 0.12, sag: 0.3, tall: 0.4, up: [-0.32, -0.1, 0.12, 0.34], low: [-0.2, 0.22], tooth: 0.055 },       // le malin
      look: pair((g, s) => { g.moveTo(s * 0.62, -0.42); g.quadraticCurveTo(s * 0.62, 0.06, s * 0.36, 0.06); g.quadraticCurveTo(s * 0.12, 0.06, s * 0.1, -0.16); g.closePath(); }) },
    { eyes: [], mouth: { w: 0.5, y: 0.1, sag: 0.16, tall: 0.62, up: [0], tooth: 0.11 },                             // le rieur
      look: pair((g, s) => { g.moveTo(s * 0.56, -0.06); g.quadraticCurveTo(s * 0.34, -0.6, s * 0.12, -0.06); g.quadraticCurveTo(s * 0.34, -0.32, s * 0.56, -0.06); g.closePath(); }) },
    { eyes: [[0, -0.2, 0.15]], mouth: { w: 0.62, y: 0.2, sag: 0.12, tall: 0.42, up: [-0.36, 0, 0.36], low: [-0.18, 0.18], tooth: 0.09 },       // le cyclope
      look: (g) => { g.beginPath(); g.ellipse(0, -0.2, 0.3, 0.3, 0, 0, TAU); } },
  ];
  const nose = (g) => poly(g, [[0, -0.02], [0.1, 0.14], [-0.1, 0.14]]);
  function carve(g, lit, path) {              // une découpe : on voit l'épaisseur de la chair, puis la lumière
    g.fillStyle = g.strokeStyle = lit ? "#c9531a" : "#7a2d14";
    g.lineJoin = "round";
    g.lineWidth = 0.05;
    path(g);
    g.stroke();
    g.fill();
    g.save();
    g.clip();
    g.translate(0.05, 0.07);
    path(g);
    if (lit) {
      const fill = g.createRadialGradient(0, 0.3, 0, 0, 0.3, 1);
      for (const [at, color] of [[0, "#fff3b4"], [0.34, "#ffd558"], [0.75, "#ffa031"], [1, "#f47a1c"]]) fill.addColorStop(at, color);
      g.fillStyle = fill;
    } else g.fillStyle = "#431a17";
    g.fill();
    g.restore();
  }
  const GR = 17, GV = 13.6;                   // une petite citrouille
  const gourdImage = (skin) => image("citrouille " + skin, 40, 44, 20, 26, (g) => gourd(g, GR, GV, SKINS[skin], 0.8, 0, 0.6), 2);
  const faceImage = (n, open, lit) => image(`visage ${n} ${open} ${lit}`, 36, 32, 18, 16, (g) => {
    const f = FACES[n];
    g.scale(GR, GV);
    carve(g, lit, f.look);
    if (f.nose) carve(g, lit, nose);
    carve(g, lit, (h) => grin(h, f.mouth, [0.5, 0.78, 1.12][open]));
  }, 2);

  /* ---------------- Petites citrouilles ----------------
     Elles roulent, passent par-dessus leur tige et finissent toujours debout. Un clic allume ou
     éteint la bougie. Lâchées de trop haut, elles éclatent ; il y avait des bonbons dedans. */
  const gourds = [], crumbs = [];             // les citrouilles ; les débris : écorce et pépins
  const LOW = 0.14, FLAT = GV / GR;           // de combien le poids est sous le milieu ; elles sont plus larges que hautes
  function under(rot) {                       // du centre de gravité au sol ; à l'envers, la tige les fait basculer
    const c = Math.cos(rot);
    return c > 0 ? Math.hypot(Math.sin(rot), FLAT * c) - LOW * c : 1 - LOW * c + 0.12 * c ** 6;
  }
  const fragile = () => clamp(H * 0.24, 150, 250);                  // hauteur de chute qui casse

  function sprout(o) {
    const q = {
      gourd: true, skin: Math.random() < 0.62 ? 0 : pick([1, 1, 2]), face: 0, on: false, lit: 0, laugh: 0, s: null, u: 0, x: 0, y: 0, vx: 0, vy: 0,
      rot: 0, spin: 0, size: 0, peak: 0, still: false, busy: true, yaw: 0, pitch: 0, blink: rand(30, 260), near: 0, away: 0, ...o,
    };
    const used = gourds.map((g) => g.face);
    q.face = o.face ?? (pick(FACES.map((_, i) => i).filter((i) => !used.includes(i))) ?? Math.floor(rand(0, FACES.length)));
    q.full = o.full || rand(0.86, 1.12);
    gourds.push(q);
    return q;
  }
  const taken = (s, u, apart) => gourds.some((o) => o.s === s && Math.abs(o.u - u) < apart) || (s === ground && u < big.home + big.R + 40);
  function spotOn(s, apart = 70) {            // une place libre, loin des bords et de ce qui est écrit
    const a = s.el ? 40 : big.home + big.R + 44, b = s.el ? s.edgeR - s.edgeL - 40 : corner() - 40;
    for (let i = 0; i < 14 && b > a; i++) { const u = rand(a, b); if (!taken(s, u, apart) && clear(s, u, 20, 40)) return u; }
    return null;
  }
  function stock(s) {
    s.stocked = true;
    if (s.nav || (s.el && s.cap < 14)) return;
    const wide = s.right - s.left;
    for (let n = s.el ? (wide > 640 ? 2 : 1) : W > 1100 ? 3 : W > 760 ? 2 : 1; n > 0; n--) {
      const u = spotOn(s, 120), on = Math.random() < 0.5;
      if (u !== null) sprout({ s, u, still: true, on: false, full: s.el ? rand(0.8, 1) : rand(1, 1.3), wait: on ? rand(50, 170) : 0 });
    }
  }
  function light(o, on) {
    o.on = on;
    if (on) { o.laugh = 52; for (let i = 0; i < 6; i++) spark(o.x + rand(-6, 6), o.y - 4, rand(-1, 1), rand(-2.4, -0.6), rand(14, 26), 1.3); }
    else puff(o.x, o.y - 12 * o.size);
  }
  function moveGourds(dt) {
    for (const o of [...gourds]) {
      o.away = o.s && !o.s.live ? o.away + dt : 0;
      if (o.s && !surfaces.includes(o.s)) { gourds.splice(gourds.indexOf(o), 1); continue; }           // sa carte a disparu
      o.size += (o.full - o.size) * ease(0.09, dt);
      if (o.wait > 0 && (o.wait -= dt) <= 0) light(o, true);
      o.near = Math.max(0, o.near - dt);
      if (lured() && Math.hypot(lure.x - o.x, lure.y - o.y) < 100) o.near = 60;       // éteinte, elle entrouvre les yeux quand on approche
      const goal = o.on ? 1 : o.near ? 0.3 : 0;
      o.lit += (goal - o.lit) * ease(o.on ? 0.12 : 0.07, dt);
      o.laugh = Math.max(0, o.laugh - dt);
      gaze(o, dt);
      if (o === hand.held) { o.still = false; continue; }
      if (!o.s) { flyGourd(o, dt); continue; }
      if (o.still) o.u = within(o); else rollGourd(o, dt);
      if (!o.s) continue;
      o.x = o.s.edgeL + o.u;
      o.y = floorY(o.s, o.x) - under(o.rot) * GR * o.size + 1;
      const looks = o.lit > 0.05 && (Math.abs(o.toYaw - o.yaw) > 0.02 || Math.abs(o.toPitch - o.pitch) > 0.02 || o.blink < 0);
      o.busy = !o.still || o.laugh > 0 || Math.abs(o.size - o.full) > 0.01 || Math.abs(o.lit - goal) > 0.02 || looks;
    }
    for (const a of gourds) for (const b of gourds) {              // deux citrouilles se poussent
      if (a === b || !a.s || a.s !== b.s || a.u > b.u) continue;
      const over = GR * (a.size + b.size) - (b.u - a.u);
      if (over < 0.2) continue;
      a.u -= over / 2;
      b.u += over / 2;
      const { spin: p } = a, { spin: q } = b, hit = p - q > 0.03;              // un choc, ou un simple appui
      [a.spin, b.spin] = hit ? [Math.min(p, q * 0.7), Math.max(q, p * 0.7)] : [Math.min(p, p * 0.84), Math.max(q, q * 0.84)];
      a.still = b.still = false;
    }
    for (let i = crumbs.length - 1; i >= 0; i--) {
      const c = crumbs[i];
      if ((c.life -= dt) <= 0 || (c.s && !surfaces.includes(c.s))) { crumbs.splice(i, 1); continue; }
      if (c.s) { c.x = c.s.edgeL + c.u; c.y = floorY(c.s, c.x) - 1; c.busy = c.life < 40; continue; }
      const y0 = c.y;
      c.vy += G * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
      const s = c.vy > 0 ? landing(c.x, y0, c.y) : null;
      if (!s) { if (c.y > H + 40 || c.x < -40 || c.x > W + 40) crumbs.splice(i, 1); continue; }
      if (c.vy > 2.4) { c.vy *= -0.32; c.vx *= 0.6; c.spin *= 0.6; c.y = floorY(s, c.x) - 1; continue; }
      Object.assign(c, { s, u: c.x - s.edgeL, rot: c.seed === undefined ? Math.round(c.rot / Math.PI) * Math.PI + rand(-0.2, 0.2) : c.rot, busy: true });
    }
  }
  function flyGourd(o, dt) {
    const R = GR * o.size, y0 = o.y + under(o.rot) * R;
    o.busy = true;
    o.vy = Math.min(o.vy + G * dt, 17);
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    o.rot += o.spin * dt;
    if (o.x < R || o.x > W - R) { o.x = clamp(o.x, R, W - R); o.vx *= -0.5; }
    o.peak = Math.min(o.peak, o.y);
    const s = o.vy > 0 ? landing(o.x, y0, o.y + under(o.rot) * R) : null;
    if (!s) return;
    const h = under(o.rot) * R, drop = floorY(s, o.x) - h - o.peak;
    o.y = floorY(s, o.x) - h;
    jostle(s, o.x, Math.min(9, o.vy));
    if (drop > fragile() && !o.soft) { smash(o, s); return; }
    if (o.vy > 2.4) { Object.assign(o, { vy: o.vy * -0.26, vx: o.vx * 0.72, spin: mix(o.spin, o.vx / h, 0.6) + rand(-0.04, 0.04), peak: o.y }); return; }
    Object.assign(o, { s, u: o.x - s.edgeL, spin: o.vx / h + rand(-0.05, 0.05), still: false, soft: false });
  }
  function rollGourd(o, dt) {
    const { s } = o, R = GR * o.size, h = under(o.rot), lean = (under(o.rot + 0.1) - under(o.rot - 0.1)) / 0.2;
    const slope = (baseY(s, o.x + 3) - baseY(s, o.x - 3)) / 6, pull = slope * h - lean, mass = 0.5 + h * h + lean * lean, k = (0.42 / R / mass) * dt;
    if (!s.el) {                              // entre la grosse citrouille et le bord de l'écran
      const u = clamp(o.u, big.home + big.R + R * 0.8, W - R);
      if (u !== o.u) { o.u = u; o.spin *= -0.5; }
    }
    if (Math.abs(o.spin) < 0.005 && Math.abs(pull) < 0.05 && Math.cos(o.rot) > 0.8) { o.still = true; o.spin = 0; return; }
    o.spin += pull * k;
    o.spin -= Math.sign(o.spin) * Math.min(Math.abs(o.spin), 0.03 * k);
    o.spin *= Math.pow(0.982, dt);
    const dx = o.spin * h * R * dt;
    o.rot += o.spin * dt;
    o.u += dx;
    if (Math.abs(dx) > 1.2 && Math.random() < 0.2 * dt) jostle(s, o.x, 1);
    if (s.el && (o.u < s.round * 0.4 || o.u > s.edgeR - s.edgeL - s.round * 0.4)) Object.assign(o, { s: null, vx: o.spin * h * R, vy: 0.4, peak: o.y, x: s.edgeL + o.u });       // elle tombe du bord
  }
  function jostle(s, x, force) {              // quelque chose vient de se poser dans les feuilles
    if (s === ground) { kick(x, force * 0.24); return; }
    for (const l of [...s.pile]) {
      const d = s.edgeL + l.u - x;
      if (Math.abs(d) < 26 && Math.random() < force * 0.05) lift(s, l, Math.sign(d) * rand(0.4, 1.6), -rand(0.5, 0.5 + force * 0.3));
    }
  }
  function smash(o, s) {                      // elle éclate
    gourds.splice(gourds.indexOf(o), 1);
    for (let i = 0; i < 7; i++) {
      const a = rand(-2.9, -0.25), v = rand(2, 5.4);
      crumbs.push({
        rind: i % 3, skin: o.skin, x: o.x + Math.cos(a) * 8, y: o.y + 4, vx: Math.cos(a) * v + o.vx * 0.3, vy: Math.sin(a) * v,
        rot: rand(0, TAU), spin: rand(-0.3, 0.3), size: o.size * rand(0.8, 1.1), s: null, u: 0, life: rand(420, 620),
      });
    }
    for (let i = 0; i < 12; i++) seed(o.x, o.y, rand(-3, 3) + o.vx * 0.3, rand(-6, -1));
    for (let i = 0; i < 3; i++) candy(o.x + rand(-6, 6), o.y - 6, rand(-2.2, 2.2), rand(-6.4, -3.6));
    if (o.lit > 0.4) puff(o.x, o.y - 10);
    jostle(s, o.x, 9);
    watch(o.x, o.y);
    startle(o.x, o.y, 190);
  }
  function seed(x, y, vx, vy) {
    if (crumbs.length >= 120) return;
    crumbs.push({ seed: Math.random(), x, y, vx, vy, rot: rand(0, TAU), spin: rand(-0.3, 0.3), size: rand(0.8, 1.1), s: null, u: 0, life: rand(300, 460) });
  }

  const rindImage = (n, skin) => image(`écorce ${n} ${skin}`, 28, 20, 14, 12, (g) => {        // un éclat aux bords ronds : la chair, puis la peau
    const [peel, light, , spot] = SKINS[skin], wide = [1, 0.8, 0.6][n];
    const arc = (r, a, b) => Array.from({ length: 9 }, (_, i) => { const t = mix(a, b, i / 8) * wide; return [Math.sin(t) * r, 12 - Math.cos(t) * r * 1.1]; });
    const slab = (color, r, q, a, b) => {
      g.fillStyle = g.strokeStyle = color;
      poly(g, [...arc(r, a, b), ...arc(q, b * 0.92, a * 0.92)]);
      g.fill();
      g.stroke();
    };
    g.lineJoin = g.lineCap = "round";
    g.lineWidth = 2.4;
    slab("#f7a544", 15.6, 12.2, -0.64, 0.6);
    slab("#ffd079", 15.6, 13, -0.64, 0.6);
    slab(peel, 16.9, 15.4, -0.66, 0.62);
    g.strokeStyle = light;
    g.lineWidth = 1.5;
    poly(g, arc(17.3, -0.62, 0.06), false);
    g.stroke();
    g.fillStyle = spot;
    disc(g, Math.sin(0.34 * wide) * 17, 12 - Math.cos(0.34 * wide) * 18.7, 1.7 * wide, 0.9, 0.34 * wide);
  }, 2);
  const seedImage = () => image("pépin", 6, 8, 3, 4, (g) => {
    g.fillStyle = "#fbe9c0";
    softPath(g, mirror([[0, -3.6], [1.2, -1.2], [1.9, 1.4], [1, 3], [0, 3.2]]));
    g.fill();
    g.strokeStyle = "#d9b87e";
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(0, -1.6);
    g.lineTo(0, 1.6);
    g.stroke();
  }, 2);
  function drawCrumb(g, c) {
    g.save();
    g.translate(c.x, c.y - (c.rind === undefined ? 0 : 3));
    g.globalAlpha = Math.min(1, c.life / 40);
    g.rotate(c.rot);
    g.scale(c.size, c.size * (c.s && c.rind === undefined ? 0.7 : 1));
    stamp(g, c.rind === undefined ? seedImage() : rindImage(c.rind, c.skin));
    g.restore();
  }
  const cackle = (k) => (k > 0 ? Math.abs(Math.sin(k * 0.34)) * Math.min(1, k / 12) : 0);              // le rythme d'un rire
  function drawGourd(g, o) {
    const ha = cackle(o.laugh), f = FACES[o.face], open = o.laugh > 0 ? (ha > 0.45 ? 2 : 0) : 1, beat = 0.9 + 0.14 * noise(time * 0.007, o.face * 9);
    if (o.lit > 0.5) {                        // sa lumière, sur ce qui l'entoure
      const k = 2.1 * o.size;
      g.save();
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = 0.5 * o.lit * beat;
      g.translate(o.x, o.y);
      g.scale(k, k);
      stamp(g, glowImage([255, 128, 32]));
      g.restore();
    }
    g.save();
    g.translate(o.x, o.y - ha * 3);
    g.rotate(o.rot);
    g.scale(o.size * (1 + 0.04 * ha), o.size * (1 - 0.05 * ha));
    g.translate(0, -LOW * GR);
    stamp(g, gourdImage(o.skin));
    if (o.lit < 0.98) stamp(g, faceImage(o.face, open, false));
    if (o.lit > 0.02) {
      g.globalAlpha = Math.min(1, o.lit * beat * 1.06);
      stamp(g, faceImage(o.face, open, true));
      g.globalAlpha = Math.min(1, o.lit * 2.4);
      g.fillStyle = "#4a180f";
      const c = Math.cos(-o.rot), s = Math.sin(-o.rot), dx = Math.sin(o.yaw) * 1.5, dy = Math.sin(o.pitch) * 1.5, shut = o.blink < 0 ? Math.max(0.12, Math.abs(o.blink + 3.5) / 3.5) : 1;
      for (const [x, y, r] of f.eyes) disc(g, (x + 0.02) * GR + dx * c - dy * s, (y + 0.03) * GV + dx * s + dy * c, r * GR, r * GR * shut * (1 - 0.4 * ha));
    }
    g.restore();
  }
  /* ---------------- Grande citrouille ----------------
     On la sculpte à la souris. Le couteau ouvre une fente ; dès qu'un trait se referme, le
     morceau tombe et la lumière sort. Un visage est tracé au feutre : un clic, et le couteau
     le suit tout seul. Un trou assez rond devient un œil. Un clic sur la queue, et elle montre
     un côté neuf. Tout est repéré depuis son milieu. */
  const big = {
    big: true, hand: "none", x: 0, y: 0, s: null, u: 0, R: 0, V: 0, side: null, past: null, spin: 1, laugh: 0, jolt: 0, glow: 0, light: 0,
    age: 0, idle: 0, auto: null, rest: null, knife: null, stroke: null, stir: 1, yaw: 0, pitch: 0, blink: 90,
  };
  const stemOf = { stem: true, fixed: true, hand: "tap" };
  const chunks = [];                          // les morceaux tombés
  const SLIT = 1.3;                           // demi-largeur du trait

  /* Suit un dessin sans le peindre, pour en garder les contours : des listes de points. */
  function tracer(draw, X, Y) {
    const loops = [];
    let last = [0, 0];
    const to = (x, y) => { loops[loops.length - 1].push([x * X, y * Y]); last = [x, y]; };
    draw({
      beginPath() {}, closePath() {},
      moveTo(x, y) { loops.push([]); to(x, y); },
      lineTo(x, y) { if (!loops.length) loops.push([]); to(x, y); },
      quadraticCurveTo(a, b, x, y) {
        const [p, q] = last;
        for (let i = 1; i <= 9; i++) { const t = i / 9; to(mix(mix(p, a, t), mix(a, x, t), t), mix(mix(q, b, t), mix(b, y, t), t)); }
      },
      ellipse(x, y, rx, ry) {
        if (!loops.length) loops.push([]);
        for (let i = loops[loops.length - 1].length ? 1 : 0; i <= 26; i++) to(x + Math.cos((i / 26) * TAU) * rx, y + Math.sin((i / 26) * TAU) * ry);
      },
    });
    return loops.filter((l) => l.length > 2);
  }
  function outline(face) {                    // les morceaux à découper : yeux, nez, bouche
    const { R, V } = big, f = FACES[face], parts = [];
    for (const loop of tracer(f.look, R, V)) parts.push({ loop, eye: f.eyes.length > 0 });
    if (f.nose) for (const loop of tracer(nose, R, V)) parts.push({ loop });
    for (const loop of tracer((g) => grin(g, f.mouth, 0.92), R, V)) parts.push({ loop });
    for (const p of parts) for (const [axis, i] of [["x", 0], ["y", 1]]) p[axis] = p.loop.reduce((s, q) => s + q[i], 0) / p.loop.length;
    return parts;
  }
  const flank = (x, y, k = 0.86) => Math.abs(x / big.R) ** 2.4 + Math.abs(y / big.V / (y < 0 ? 0.88 : 0.95)) ** 2.4 < k;       // là où l'on peut couper : pas tout au bord

  function newSide(face) {
    const { R, V } = big, z = Math.min(3, Math.ceil(devicePixelRatio || 1) * 1.5), w = 2 * R + 1, h = 2 * V + 1;
    const sheet = (k = z) => Object.assign(document.createElement("canvas"), { width: Math.ceil(w * k), height: Math.ceil(h * k) });
    const side = {
      face, w, h, z, parts: outline(face), eyes: [], holes: 0, done: false, pen: 1, fresh: false,
      cut: sheet(), inner: sheet(), flesh: sheet(), view: sheet(), haze: sheet(0.2), grid: new Uint8Array(w * h),
    };
    for (let i = 0; i < w * h; i++) if (!flank((i % w) - R, Math.floor(i / w) - V)) side.grid[i] = 2;          // 0 : la chair ; 1 : coupé ; 2 : dehors
    const g = side.cut.getContext("2d");
    g.scale(z, z);
    g.translate(R, V);
    g.lineCap = g.lineJoin = "round";
    g.lineWidth = 2 * SLIT;
    return side;
  }
  function grow(first) {                      // elle prend sa taille, selon l'écran
    const R = W > 760 ? 62 : 44;
    big.home = R + (W > 760 ? 24 : 8);
    if (big.R === R && !first) return;
    Object.assign(big, { R, V: Math.round(R * 0.79), side: null, past: null, spin: 1, auto: null, stroke: null, knife: null });
    big.side = newSide(Math.floor(hash(new Date().getDate(), 3) * 3));
  }

  function slice(x0, y0, x1, y1) {            // un trait de couteau
    const { side, R, V } = big, { w, h, grid } = side, g = side.cut.getContext("2d"), dx = x1 - x0, dy = y1 - y0, far = dx * dx + dy * dy || 1;
    const steps = Math.ceil(Math.sqrt(far) / 1.5);
    g.beginPath();
    for (let i = 0; i <= steps; i++) {        // on n'entame pas le bord
      const x = x0 + (dx * i) / steps, y = y0 + (dy * i) / steps;
      if (flank(x, y, 0.8)) { g.moveTo(x, y); g.lineTo(x0 + (dx * Math.min(steps, i + 1)) / steps, y0 + (dy * Math.min(steps, i + 1)) / steps + 0.01); }
    }
    g.stroke();
    const [left, top] = [Math.min(x0, x1) + R, Math.min(y0, y1) + V].map((q) => Math.max(0, Math.floor(q - 2)));
    for (let j = top; j <= Math.min(h - 1, Math.max(y0, y1) + V + 2); j++) for (let i = left; i <= Math.min(w - 1, Math.max(x0, x1) + R + 2); i++) {
      const x = i - R - x0, y = j - V - y0, t = clamp((x * dx + y * dy) / far, 0, 1);
      if (Math.hypot(x - dx * t, y - dy * t) < SLIT && grid[j * w + i] === 0) grid[j * w + i] = 1;
    }
    loosen();
    side.fresh = false;
  }
  /* Ce qui n'est plus relié au bord tombe. */
  function loosen() {
    const { side } = big, { w, grid } = side, seen = new Uint8Array(grid.length);
    const flood = (from, ok) => {
      const stack = [from], found = [];
      seen[from] = 1;
      while (stack.length) {
        const i = stack.pop(), x = i % w;
        found.push(i);
        for (const n of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (n >= 0 && n < grid.length && !seen[n] && ok(grid[n])) { seen[n] = 1; stack.push(n); }
      }
      return found;
    };
    flood(0, (v) => v !== 1);
    for (let i = 0; i < grid.length; i++) if (!seen[i] && grid[i] === 0) fallOut(flood(i, (v) => v === 0));
  }
  function rimOf(cells, w) {                  // le contour d'un morceau, lissé
    const inside = new Set(cells), next = new Map(), W1 = w + 1;
    const edge = (a, b) => { if (next.has(a)) next.get(a).push(b); else next.set(a, [b]); };
    for (const i of cells) {
      const c = Math.floor(i / w) * W1 + (i % w);
      if (!inside.has(i - w)) edge(c, c + 1);
      if (!inside.has(i + 1)) edge(c + 1, c + 1 + W1);
      if (!inside.has(i + w)) edge(c + 1 + W1, c + W1);
      if (!inside.has(i - 1)) edge(c + W1, c);
    }
    let best = [];
    for (const start of [...next.keys()]) {
      const loop = [];
      for (let at = start; next.has(at) && next.get(at).length; ) { loop.push(at); at = next.get(at).pop(); }
      if (loop.length > best.length) best = loop;
    }
    const n = best.length, pts = best.map((c) => [(c % W1) - 0.5 - big.R, Math.floor(c / W1) - 0.5 - big.V]), rim = [], reach = Math.min(3, Math.floor(n / 8));
    for (let i = 0; i < n; i += 3) {
      let x = 0, y = 0;
      for (let j = -reach; j <= reach; j++) { const p = pts[(i + j + n) % n]; x += p[0]; y += p[1]; }
      rim.push([x / (2 * reach + 1), y / (2 * reach + 1)]);
    }
    return rim;
  }
  function fallOut(cells) {
    const { side, R, V } = big, { w, grid } = side, g = side.cut.getContext("2d");
    for (const i of cells) grid[i] = 1;
    g.beginPath();                            // entre deux traits trop proches, pas de miettes qui flottent
    for (let i = w; i < grid.length - w; i++) if (grid[i] === 1 && grid[i - 1] === 1 && grid[i + 1] === 1 && grid[i - w] === 1 && grid[i + w] === 1) {
      const x = (i % w) - R, y = Math.floor(i / w) - V;
      if (flank(x, y, 0.8)) g.rect(x - 0.6, y - 0.6, 1.2, 1.2);
    }
    g.fill();
    const rim = rimOf(cells, w);
    if (rim.length < 3) return;
    softPath(g, rim);
    g.fill();
    g.stroke();
    side.holes++;
    if (cells.length < 14) return;
    const cx = cells.reduce((s, i) => s + (i % w), 0) / cells.length - R, cy = cells.reduce((s, i) => s + Math.floor(i / w), 0) / cells.length - V;
    const wide = Math.max(...rim.map(([x, y]) => Math.hypot(x - cx, y - cy)));
    let r = 0, ex = cx, ey = cy;              // le plus grand cercle qui y tient
    for (let n = 0; n < cells.length; n += 2) {
      const x = (cells[n] % w) - R, y = Math.floor(cells[n] / w) - V, d = Math.min(...rim.map(([a, b]) => Math.hypot(a - x, b - y)));
      if (d > r) { r = d; ex = x; ey = y; }
    }
    const apart = (p) => Math.hypot(p.x - cx, p.y - cy), near = side.parts.filter((p) => apart(p) < 0.18 * R).sort((a, b) => apart(a) - apart(b))[0];
    if (near ? near.eye : r > 0.06 * R && cells.length / (Math.PI * wide * wide) > 0.26) side.eyes.push({ x: ex, y: ey, r: r + SLIT * 0.6, dx: 0, dy: 0, age: 0 });
    if (near) side.parts.splice(side.parts.indexOf(near), 1); else side.pen = Math.min(side.pen, 0.99);          // le visiteur a sa propre idée : le feutre s'efface
    const turn = rand(0.02, 0.06) * (cx < 0 ? -1 : 1);
    const edge = rim.map(([x, y]) => [x - cx, y - cy]);
    chunks.push({
      rim: edge, ox: cx, oy: cy, x: big.x + cx, y: big.y + cy, rot: 0, spin: turn, life: 420, lie: false, tip: 0, fall: 0,
      heft: 0.5 * edge.reduce((s, [x, y]) => s + x * x + y * y, 0) / edge.length,             // ce qu'il faut pour le faire tourner
      vx: (cx < 0 ? -1 : 1) * rand(0.3, 0.9) + cx * 0.03 + (big.x < 100 ? 0.8 : 0), vy: -1.6,
    });
    for (let i = Math.min(7, 2 + Math.floor(cells.length / 90)); i > 0; i--) {
      seed(big.x + cx + rand(-0.5, 0.5) * wide, big.y + cy, rand(-1.2, 1.2), rand(-1.6, 0));
    }
    big.stir = 1;
    big.jolt = 1;
    watch(big.x + cx, big.y + cy);
    if (!side.done && (side.parts.length === 0 || side.holes >= 5)) { side.done = true; soon(46, () => celebrate()); }
  }

  /* Un morceau touche le sol par son point le plus bas : cela le fait tourner, puis il bascule et s'allonge dans les feuilles. */
  const tilt = (c) => Math.cos((c.tip * TAU) / 4) + 0.34 * Math.sin((c.tip * TAU) / 4);                         // sa hauteur, vue d'ici
  function tumble(c, dt) {
    c.vy += G * dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.rot += c.spin * dt;
    const sin = Math.sin(c.rot), cos = Math.cos(c.rot), flat = tilt(c);
    let low = -1e9, side = 0;
    for (const [x, y] of c.rim) { const d = x * sin + y * cos; if (d > low) { low = d; side = x * cos - y * sin; } }
    const deep = c.y + low * flat - floorY(ground, c.x) - 2;
    if (deep < 0) return;
    c.y -= deep;
    const speed = c.vy + c.spin * side * flat;
    if (speed > 0) {
      const push = ((speed > 1.6 ? 1.3 : 1) * speed) / (1 + (side * side) / c.heft);
      c.vy -= push;
      c.spin -= (push * side) / c.heft;
    }
    c.vx -= c.vx * ease(0.12, dt);
    c.spin -= c.spin * ease(0.08, dt);
    c.lie = c.tip === 1 && Math.abs(c.vx) + Math.abs(c.vy) < 0.4;
    c.fall += (0.003 + 0.012 * c.tip) * dt;
    c.tip = Math.min(1, c.tip + c.fall * dt);
  }

  /* Ce qu'on voit par les trous : la tranche de la chair, puis la lumière. */
  function compose() {
    const { side, R, V } = big, { cut, inner, flesh, view, haze, z } = side, n = (c) => { const g = c.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); return g; };
    if (!side.fresh) {
      side.fresh = true;
      let g = n(inner);
      g.globalCompositeOperation = "copy";
      g.drawImage(cut, 0, 0);
      g.globalCompositeOperation = "destination-in";
      g.drawImage(cut, cut.width * 0.045, cut.height * 0.075, cut.width * 0.91, cut.height * 0.91);          // la paroi est épaisse : on voit le dedans plus près du milieu
      g = n(flesh);
      g.globalCompositeOperation = "copy";
      g.drawImage(cut, 0, 0);
      g.globalCompositeOperation = "source-in";
      const fill = g.createLinearGradient(0, 0, 0, cut.height);
      for (const [at, color] of [[0, "#e0702a"], [0.5, "#ffb04e"], [1, "#e8792c"]]) fill.addColorStop(at, color);
      g.fillStyle = fill;
      g.fillRect(0, 0, cut.width, cut.height);
      g = n(haze);
      g.globalCompositeOperation = "copy";
      g.imageSmoothingQuality = "high";
      g.drawImage(cut, 0, 0, haze.width, haze.height);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = "#ff9a35";
      g.fillRect(0, 0, haze.width, haze.height);
    }
    const g = n(view), beat = 0.5 + 0.5 * noise(time * 0.006, 1), k = big.glow * (0.86 + 0.2 * beat) + 0.5 * Math.abs(Math.sin(big.laugh * 0.35)) * (big.laugh > 0 ? 1 : 0);
    g.globalCompositeOperation = "copy";
    g.drawImage(inner, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.setTransform(z, 0, 0, z, R * z, V * z);
    g.fillStyle = "#3b1614";
    g.fillRect(-R, -V, 2 * R + 1, 2 * V + 1);
    g.globalCompositeOperation = "source-atop";
    const fill = g.createRadialGradient(0, V * 0.42, 0, 0, V * 0.3, R * (0.95 + 0.12 * beat));
    for (const [at, color] of [[0, "#fffbe0"], [0.22, "#ffe98c"], [0.55, "#ffbe45"], [1, "#ef7a1e"]]) fill.addColorStop(at, color);
    g.globalAlpha = Math.min(1, k);
    g.fillStyle = fill;
    g.fillRect(-R, -V, 2 * R + 1, 2 * V + 1);
    if (k > 0.05) {                           // la flamme, si le trou est assez grand pour la voir
      const lean = (noise(time * 0.004, 5) - 0.5) * 5;
      g.fillStyle = "#ffa93a";
      softPath(g, [[-6, V * 0.52], [-4.6, V * 0.3], [lean, V * 0.02 - 4 * beat], [4.6, V * 0.3], [6, V * 0.52], [0, V * 0.66]]);
      g.fill();
      g.fillStyle = "#fff6cf";
      softPath(g, [[-3.6, V * 0.52], [-2.8, V * 0.38], [lean * 0.5, V * 0.18], [2.8, V * 0.38], [3.6, V * 0.52], [0, V * 0.62]]);
      g.fill();
    }
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "destination-over";
    g.drawImage(flesh, 0, 0);
    big.light = k;
  }

  /* Le couteau, sur un tracé ou dans la main. */
  function carveNext() {
    const { side } = big, p = side.parts[0];
    if (!p || big.spin < 1) return false;
    big.auto = { p, i: 0 };
    return true;
  }
  function moveLantern(dt) {
    const { side, R, V } = big, held = hand.held === big;
    big.s = held ? null : ground;
    big.x = big.u = big.home;                 // on la sculpte, on ne la déplace pas
    big.y = floorY(ground, big.x) - V + 3;
    big.age += dt;
    big.idle += dt;
    big.laugh = Math.max(0, big.laugh - dt);
    big.jolt = Math.max(0, big.jolt - 0.09 * dt);
    big.glow += ((side.holes || big.stroke ? 1 : 0) - big.glow) * ease(0.05, dt);
    if (side.pen < 1) side.pen = Math.max(0, side.pen - 0.02 * dt);
    if (big.spin < 1) { big.spin = Math.min(1, big.spin + dt / 52); if (big.spin === 1) big.past = null; }
    gaze(big, dt, big.x, big.y - V * 0.2, 0.2);
    for (const e of side.eyes) e.age += dt;

    if (held) {                               // la main guide le couteau
      const x = ptr.x - big.x, y = ptr.y - big.y, s = big.stroke;
      if (s && Math.hypot(x - s.x, y - s.y) > 0.8) {
        slice(s.x, s.y, x, y);
        s.long += Math.hypot(x - s.x, y - s.y);
        Object.assign(s, { x, y });
        big.idle = 0;
      }
    } else if (big.auto) {                    // il suit le feutre
      const a = big.auto, { loop } = a.p, n = loop.length, k = big.knife || (big.knife = { x: loop[0][0] + 24, y: loop[0][1] - 26, in: 0 });
      let go = (a.i ? R * 0.045 : R * 0.075) * dt;
      while (go > 0 && a.i <= n) {
        const [x, y] = loop[a.i % n], dx = x - k.x, dy = y - k.y, d = Math.hypot(dx, dy);
        const q = d > go ? go / d : 1, x1 = k.x + dx * q, y1 = k.y + dy * q;
        if (a.i) slice(k.x, k.y, x1, y1);
        Object.assign(k, { x: x1, y: y1 });
        go -= d;
        if (q === 1) a.i++;
      }
      if (a.i > n) {
        const i = side.parts.indexOf(a.p);
        if (i >= 0) side.parts.splice(i, 1);  // déjà découpé en partie : ce qui reste du tracé ne sert plus
        big.auto = null;
        soon(12, () => { if (!big.auto && hand.held !== big) carveNext(); });
      }
      big.idle = 0;
    }
    if (big.knife) big.knife.in += ((big.auto && big.auto.i ? 1 : 0) - big.knife.in) * ease(0.3, dt);
    if (!big.auto && big.knife && big.idle > 26) big.knife = null;
    if (big.age > 620 && big.idle > 620 && !side.holes && side.parts.length && !big.auto) carveNext();           // personne ne s'en charge : elle s'y met toute seule
    big.stir = Math.max(0, big.stir - 0.02 * dt);
    big.busy = held || !!big.auto || big.stir > 0 || big.spin < 1 || big.laugh > 0 || big.jolt > 0 || big.age < 60;

    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      if (!c.lie) tumble(c, dt); else if ((c.life -= dt) <= 0) chunks.splice(i, 1);
    }
  }
  function grabLantern(x, y) {
    const [x0, y0] = [x - big.x, y - big.y];
    Object.assign(big, { rest: big.auto && [big.auto, big.knife], auto: null, knife: null, idle: 0, stroke: { x: x0, y: y0, x0, y0, long: 0 } });
  }
  function dropLantern() {                    // fin du trait : s'il se referme presque, il se referme
    const s = big.stroke;
    big.stroke = null;
    if (s && s.long > 0.5 * big.R && Math.hypot(s.x - s.x0, s.y - s.y0) < Math.max(12, s.long * 0.24)) slice(s.x, s.y, s.x0, s.y0);
  }
  function pokeLantern() {
    big.stroke = null;
    big.idle = 0;
    if (big.rest) [big.auto, big.knife] = big.rest;             // elle était en train de se sculpter : elle reprend
    else if (!carveNext()) celebrate();
  }
  function turnLantern() {                    // un côté neuf
    if (big.spin < 1) return;
    Object.assign(big, { past: big.side, side: newSide((big.side.face + 1) % FACES.length), spin: 0, glow: 0, idle: 0, age: Math.min(big.age, 300) });
    Object.assign(big, { auto: null, stroke: null, knife: null });
  }

  /* ---------------- Grande citrouille : dessin ---------------- */
  const shellImage = () => image("grande " + big.R, big.R * 2.3, big.V * 2 + big.R * 0.7, big.R * 1.15, big.V + big.R * 0.6, (g) => gourd(g, big.R, big.V, SKINS[0], big.R / 24, 0, big.R / 45), 1.5);
  const lathe = document.createElement("canvas");
  function turningImage(turn) {               // pendant qu'elle tourne, redessinée à chaque image, en moins fin
    const { R, V } = big, k = Math.min(2, Math.ceil(devicePixelRatio || 1)), w = R * 2.3, h = V * 2 + R * 0.7, g = lathe.getContext("2d");
    Object.assign(lathe, { width: Math.ceil(w * k), height: Math.ceil(h * k), w, h, ax: R * 1.15, ay: V + R * 0.6 });
    g.setTransform(k, 0, 0, k, lathe.ax * k, lathe.ay * k);
    gourd(g, R, V, SKINS[0], R / 24, turn, R / 25);
    return lathe;
  }
  function drawView(g, side, phase) {         // les trous, sur la peau ; phase : de combien la citrouille a tourné
    const { R, V } = big, { w, h, view } = side;
    if (!phase) { g.drawImage(view, -R, -V, w, h); return; }
    const n = 44, r = R * mix(1, 0.93, Math.min(1, Math.abs(Math.sin(phase)) * 2));
    for (let i = 0; i < n; i++) {             // par bandes, le long de l'arrondi
      const a = -1.5 + (3 * i) / n, b = -1.5 + (3 * (i + 1)) / n, x0 = Math.sin(a) * R, x1 = Math.sin(b) * R;
      if (b + phase > 1.5 || a + phase < -1.5) continue;
      const X0 = Math.sin(a + phase) * r, X1 = Math.sin(b + phase) * r;
      if (X1 - X0 <= 0.2) continue;
      g.drawImage(view, (x0 + R) * side.z, 0, Math.max(0.5, (x1 - x0) * side.z), view.height, X0, -V, X1 - X0 + 0.4, h);
    }
  }
  function drawPen(g, side, phase) {
    if (!side.parts.length || side.pen <= 0) return;
    const { R } = big, bend = (x) => (phase ? Math.sin(Math.asin(clamp(x / R, -1, 1)) + phase) * R * 0.95 : x);
    g.strokeStyle = "#5a2014";
    g.lineWidth = 1.5;
    g.lineJoin = g.lineCap = "round";
    g.globalAlpha = 0.62 * side.pen * (phase ? Math.max(0, Math.cos(phase)) : 1);
    g.setLineDash([5, 3.4]);
    g.beginPath();
    for (const { loop } of side.parts) {
      loop.forEach(([x, y], i) => { if (i) g.lineTo(bend(x), y); else g.moveTo(bend(x), y); });
      g.closePath();
    }
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
  }
  function drawLantern(g) {
    const { side, past, R, V } = big, up = pop((big.age - 14) / 34), turn = big.spin < 1 ? Math.PI * smooth(big.spin) : 0, laugh = cackle(big.laugh);
    if (up <= 0) return;
    if (side.holes || !side.fresh) compose();
    g.save();
    g.translate(big.x, big.y + V);
    g.scale(up * (1 + 0.035 * laugh + 0.03 * big.jolt), up * (1 - 0.06 * laugh - 0.05 * big.jolt));
    g.translate(0, -V);
    if (turn) stamp(g, turningImage(turn));
    else stamp(g, shellImage());
    if (past) drawView(g, past, turn);
    drawPen(g, side, turn ? turn - Math.PI : 0);
    if (side.holes || !side.fresh || big.glow > 0.02) {
      drawView(g, side, turn ? turn - Math.PI : 0);
      if (!turn) {
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.34 * Math.min(1.4, big.light);
        g.drawImage(side.haze, -R - 5, -V - 5, side.w + 10, side.h + 10);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
      }
    }
    if (!turn) for (const e of side.eyes) {   // les pupilles
      const p = e.r * 0.56 * pop(e.age / 20), reach = e.r - p * 0.8, shut = big.blink < 0 ? Math.abs(big.blink + 3.5) / 3.5 : 1;
      g.fillStyle = "#43160f";
      disc(g, e.x * 0.97 + Math.sin(big.yaw) * reach, e.y + Math.sin(big.pitch) * reach + 0.6 - laugh * 1.5, p, p * Math.max(0.12, shut) * (1 - 0.35 * laugh));
    }
    g.restore();
  }
  function drawChunk(g, c) {
    const s = shellImage(), k = Math.min(1, c.life / 40);
    g.save();
    g.globalAlpha = k;
    g.fillStyle = "#ffb75c";
    for (const skin of [false, true]) {       // l'épaisseur de la chair, puis la peau
      g.save();
      g.translate(c.x + (skin ? 0 : 1.4 * (c.tip - 1)), c.y + (1 - k) * 8 + (skin ? 0 : mix(1.6, 3, c.tip)));
      g.scale(1, tilt(c));
      g.rotate(c.rot);
      softPath(g, c.rim);
      if (!skin) { g.fill(); g.restore(); }
    }
    g.clip();
    g.translate(-c.ox, -c.oy);
    stamp(g, s);
    g.restore();
    g.restore();
  }
  const knifeImage = () => image("couteau", 30, 58, 6, 4, (g) => {               // l'origine est la pointe ; le manche est en bas à droite
    g.rotate(-0.42);
    g.fillStyle = "#8c94ad";
    softPath(g, [[-0.6, -1], [0.4, -1], [3, 6], [5.4, 14], [6, 25], [-1.6, 25], [-1.6, 12]]);
    g.fill();
    g.fillStyle = "#dfe4f2";
    softPath(g, [[-0.4, 0], [0.6, 1], [2.6, 8], [3.6, 15], [3.8, 25], [-1.4, 25], [-1.4, 12]]);
    g.fill();
    g.fillStyle = "#4c3325";
    softPath(g, [[-2.4, 24], [6.6, 24], [6.8, 30], [6, 42], [4, 45], [0, 45], [-2, 42], [-2.6, 30]]);
    g.fill();
    g.fillStyle = "#8a5b3c";
    softPath(g, [[-1.8, 25], [4.4, 25], [4.6, 31], [3.8, 41], [0.4, 43.4], [-1.4, 40]]);
    g.fill();
    g.fillStyle = "#f3d9a4";
    for (const y of [30, 37]) disc(g, 1.6, y, 1, 1);
  }, 2);
  function drawKnife(g) {                     // dans la main du visiteur, ou tout seul
    const mine = hand.held === big, k = big.knife, over = ptr.inside && !hand.held && shownHand() === "none";
    if (!mine && !over && !k) return false;
    const [x, y] = mine || over ? [ptr.x, ptr.y] : [big.x + k.x, big.y + k.y], deep = mine ? 1 : k && !over ? k.in : 0;
    g.save();
    g.translate(x, y);
    g.rotate((mine ? clamp(hand.sweep.x * 0.03, -0.3, 0.3) : 0) + 0.06 * Math.sin(time * 0.045) * deep);
    g.beginPath();                            // la pointe est dans la chair
    g.rect(-40, deep * (3 + 1.6 * Math.sin(time * 0.06)), 90, 80);
    g.clip();
    g.translate(0, -deep * 4);
    stamp(g, knifeImage());
    g.restore();
    return true;
  }
  const shownHand = () => document.documentElement.dataset.hand;
  /* ---------------- Chauves-souris : dessin ----------------
     Dessinées la tête en haut ; pendues, on les retourne. L'origine est le milieu du corps. */
  const NIGHT = { fur: "#5f4c8a", pale: "#8a75b8", skin: "#7a64ab", bone: "#45366b", ear: "#d495bd", ink: "#241536" };
  const batBody = () => image("chauve-souris", 22, 34, 11, 21, (g) => {
    g.fillStyle = NIGHT.bone;
    for (const side of [-1, 1]) for (const d of [-0.9, 0.9]) disc(g, side * 2.2 + d, 8.9, 0.75, 1.7);       // les pattes
    for (const side of [-1, 1]) {             // les oreilles
      g.fillStyle = NIGHT.fur;
      softPath(g, [[side * 0.9, -9], [side * 2.2, -13.4], [side * 6, -19.4], [side * 7.4, -17.4], [side * 6.8, -11], [side * 4.8, -6.6]]);
      g.fill();
      g.fillStyle = NIGHT.ear;
      softPath(g, [[side * 2.6, -10], [side * 3.4, -13], [side * 5.8, -17], [side * 6.2, -15], [side * 5.6, -11], [side * 4.4, -9]]);
      g.fill();
    }
    g.fillStyle = NIGHT.fur;
    furry(g, mirror([[0, -4], [3.6, -3], [4.9, 1.4], [3.9, 6], [1.6, 8.6], [0, 8.8]]), 0.8, 0.5);
    furry(g, mirror([[0, -12.4], [4, -11.6], [6.3, -7.6], [5.4, -3.8], [2.6, -1.6], [0, -1.2]]), 0.8, 0.5);
    g.fillStyle = NIGHT.pale;
    g.globalAlpha = 0.75;
    furry(g, mirror([[0, -0.4], [2.2, 0.2], [2.9, 3.2], [1.8, 6], [0, 6.8]]), 0.6, 0.45);
    g.globalAlpha = 1;
    shadeOn(g, CHALK.bat, -8, -14, 16, 24);
  }, 2);
  function batWing(g, side, f, fold) {        // f : de -1, l'aile en haut, à 1, en bas ; fold : repliée, de 0 à 1
    const at = ([x, y], a, l) => [x + side * Math.cos(a) * l, y + Math.sin(a) * l], S = [side * 3.2, -1.4], tuck = 1 - 0.22 * Math.max(0, -f);
    const E = at(S, mix(-0.6 + 0.75 * f, 1.35, fold), mix(8.4 * tuck, 5.4, fold)), Q = at(E, mix(-0.3 + 0.95 * f, 1.95, fold), mix(10.6 * tuck, 3.4, fold));
    const b = mix(0.18 + 1.05 * f, 1.86, fold), A = [side * mix(2, 1, fold), mix(6.4, 7, fold)];
    const tips = [[0, 13], [0.62, 12], [1.2, 10]].map(([a, l], i) => at(Q, b + a * (1 - fold * 0.72), mix(l * tuck, 7.6 - i * 1.7, fold)));
    const dip = (p, q, k) => [mix((p[0] + q[0]) / 2, Q[0], k), mix((p[1] + q[1]) / 2, Q[1], k)];
    g.fillStyle = NIGHT.skin;
    g.beginPath();
    g.moveTo(...S);
    g.quadraticCurveTo(...E, ...Q);
    g.quadraticCurveTo(...at(Q, b - 0.22 * (1 - fold), 6), ...tips[0]);
    g.quadraticCurveTo(...dip(tips[0], tips[1], 0.34), ...tips[1]);
    g.quadraticCurveTo(...dip(tips[1], tips[2], 0.34), ...tips[2]);
    g.quadraticCurveTo(...dip(tips[2], A, 0.34), ...A);
    g.closePath();
    g.fill();
    g.strokeStyle = NIGHT.bone;
    g.lineCap = g.lineJoin = "round";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(...S);
    g.quadraticCurveTo(...E, ...Q);
    g.stroke();
    g.lineWidth = 0.8;
    g.beginPath();
    for (const t of tips) { g.moveTo(...Q); g.lineTo(...t); }
    g.stroke();
  }
  const cloakImage = () => image("ailes repliées", 20, 20, 10, 6, (g) => {       // elles l'enveloppent comme une cape
    for (const side of [1, -1]) {
      g.fillStyle = side > 0 ? tint(NIGHT.skin, [36, 21, 54], 0.24) : NIGHT.skin;
      const half = [[2.2, -4.2], [5.8, -3.4], [7.4, 0.4], [6, 5.6], [2.8, 10.6], [0, 11.6], [-2.4, 9], [-1.8, 3], [-0.4, -1.8]].map(([x, y]) => [side * x, y]);
      softPath(g, half);
      g.fill();
      g.save();
      g.clip();
      g.strokeStyle = NIGHT.bone;
      g.lineCap = "round";
      const bones = [[1.5, [[5.6, -4], [7.2, 0.6], [5.6, 6], [2.4, 11.4]]], [0.75, [[5.4, -3.4], [4.4, 3], [0.8, 11]]], [0.75, [[5, -3.6], [2, 2.6], [-1.2, 9.4]]]];
      for (const [w, pts] of bones) { g.lineWidth = w; curve(g, pts.map(([x, y]) => [side * x, y])); }
      g.strokeStyle = NIGHT.pale;
      g.lineWidth = 0.7;
      curve(g, [[1.6, -3.8], [-0.4, -1.4], [-1.9, 3], [-2.3, 8.8]].map(([x, y]) => [side * x, y]));
      g.restore();
    }
    shadeOn(g, CHALK.bat, -8, -5, 16, 18);
  }, 2);
  function batFace(g, { yaw = 0, pitch = 0, blink = 0, awe = 0 }) {
    const x = 1.7 * Math.sin(yaw), y = 1.3 * Math.sin(pitch);
    for (const side of [-1, 1]) {
      const ex = side * 2.7 + x, ey = -7.6 + y;
      if (blink < 0 || blink > 90) {          // elle dort
        g.strokeStyle = NIGHT.ink;
        g.lineWidth = 0.85;
        g.lineCap = "round";
        g.beginPath();
        g.arc(ex, ey - 0.6, 1.5, 0.35, Math.PI - 0.35);
        g.stroke();
        continue;
      }
      g.fillStyle = "#fff7f0";
      disc(g, ex, ey, 2 + 0.35 * awe, 2.3 + 0.5 * awe);
      g.fillStyle = NIGHT.ink;
      disc(g, ex + 0.6 * Math.sin(yaw), ey + 0.65 * Math.sin(pitch), 1.45 - 0.45 * awe, 1.7 - 0.45 * awe);
      g.fillStyle = "#ffffff";
      disc(g, ex + 0.6 * Math.sin(yaw) - 0.5, ey + 0.65 * Math.sin(pitch) - 0.6, 0.5);
    }
    g.fillStyle = NIGHT.ink;
    disc(g, x * 1.25, -5 + y * 1.1, 0.75, 0.5);
    if (awe > 0.3) disc(g, x * 1.2, -3.3 + y, 1, 0.5 + 0.8 * awe);
    g.fillStyle = "#ffffff";
    for (const side of [-1, 1]) { poly(g, [[side * 0.9 - 0.5 + x * 1.2, -3.9 + y], [side * 0.9 + 0.5 + x * 1.2, -3.9 + y], [side * 0.9 + x * 1.2, -2.5 + y]]); g.fill(); }
  }
  function drawBat(g, b) {
    g.save();
    g.translate(b.x, b.y);
    g.rotate(b.rot);
    g.scale(b.size, b.size);
    if (b.fold < 0.5) for (const side of [-1, 1]) batWing(g, side, b.flap, b.fold);
    stamp(g, batBody());
    batFace(g, b);
    if (b.fold >= 0.5) { g.scale(mix(1.5, 1, b.fold * 2 - 1), 1); stamp(g, cloakImage()); }
    g.restore();
  }

  /* ---------------- Chauves-souris : vie ----------------
     Elles dorment sous la barre du haut. Approche-toi : elles ouvrent un œil. D'un geste vif ou
     d'un clic, elles s'envolent, tournent autour de la souris, puis reviennent se pendre. */
  const bats = [];
  const roost = () => surfaces.find((s) => s.nav);
  function roostBats() {
    const s = roost();
    if (!s || bats.length) return;
    const x = (s.edgeL + s.edgeR) / 2, wide = W > 760, slots = wide ? [0.07, 0.105, 0.14, 0.64, 0.86, 0.9] : [0.14, 0.24, 0.84];
    for (const [i, slot] of slots.entries()) bats.push({
      bat: true, i, slot: slot + rand(-0.006, 0.006), size: wide ? rand(0.86, 1.04) : rand(0.74, 0.86), x, y: -40, vx: 0, vy: 0, rot: 0, sway: 0, shown: 9,
      flap: 0, beat: rand(0, TAU), fold: 0, awake: 0, left: 1, wait: 20 + i * 14, mode: "back", yaw: 0, pitch: 0, blink: rand(20, 200), awe: 0, turn: rand(0, TAU), prey: null,
    });
  }
  function wakeBat(b, long = rand(420, 900)) {
    if (b.mode === "fly") { b.left = Math.max(b.left, long); return; }
    if (b.mode === "sleep") { b.vx = rand(-1, 1); b.vy = 1.6; b.awe = 1; }
    Object.assign(b, { mode: "fly", left: long, wait: 0 });
  }
  function moveBats(dt) {
    const s = roost();
    if (!s) { bats.length = 0; return; }
    if (visit.age > 24) roostBats();
    const wide = s.edgeR - s.edgeL, flock = bats.filter((b) => b.mode === "fly");
    for (const b of bats) {
      const hx = s.edgeL + b.slot * wide, hy = s.bottom + 9 * b.size;
      if (b.mode === "sleep") {               // pendue
        const near = lured() && ptr.inside ? Math.hypot(ptr.x - b.x, ptr.y - b.y) : 999, w = gale.force ? breeze(b.x) : 0;
        b.awake = near < 130 ? 90 : Math.max(0, b.awake - dt);
        if (b.awake > 0) {                    // elle ouvre les yeux
          if (b.blink < -7) b.blink = 60;
          gaze(b, dt);
        } else { b.blink = -20; b.toYaw = b.toPitch = 0; turnTo(b, dt, 0.06); }
        b.sway += (0.5 * w + 0.05 * Math.sin(time * 0.0013 + b.i * 2) + clamp(gust.x * 0.02 * swept(b.x, b.y, 60), -0.5, 0.5) - b.sway) * ease(0.07, dt);
        b.rot += (Math.PI + b.sway - b.rot) * ease(0.3, dt);
        b.x = hx - Math.sin(b.sway) * 9 * b.size;
        b.y = s.bottom + Math.cos(b.sway) * 9 * b.size + 0.5;
        b.fold += (1 - b.fold) * ease(0.18, dt);
        b.awe *= Math.pow(0.95, dt);
        if (near < 46 && gust.speed > 5) {    // elle réveille ses voisines
          wakeBat(b);
          for (const q of bats) if (Math.abs(q.slot - b.slot) < 0.12) soon(rand(4, 22), () => wakeBat(q));
        } else if (Math.abs(w) > 0.75 && Math.random() < 0.006 * dt) wakeBat(b, rand(200, 420));
        continue;
      }
      if (b === hand.held) {                  // prise : elle bat des ailes de toutes ses forces
        b.beat += 0.75 * dt;
        b.flap = Math.sin(b.beat);
        b.fold += (0 - b.fold) * ease(0.3, dt);
        b.rot += (clamp(hand.sweep.x * 0.05, -0.8, 0.8) - b.rot) * ease(0.2, dt);
        Object.assign(b, { awe: 1, mode: "fly", left: Math.max(b.left, 300) });
        gaze(b, dt);
        continue;
      }
      if (b.wait > 0) { b.wait -= dt; continue; }
      let tx, ty;
      b.left -= dt;
      b.turn += (0.018 + 0.004 * (b.i % 3)) * dt;
      if (b.mode === "fly" && b.left <= 0 && !party.on) b.mode = "back";
      if (b.mode === "back") {                // elle rentre
        tx = hx;
        ty = hy + clamp(Math.abs(b.x - hx) * 0.5, 4, 70);
        if (Math.abs(b.x - hx) < 9 && Math.abs(b.y - hy) < 14 && !s.away) {
          Object.assign(b, { mode: "sleep", awake: 100, vx: 0, vy: 0, sway: clamp(b.vx * 0.12, -0.6, 0.6) });
          continue;
        }
      } else {
        const around = { x: W * (0.5 + 0.36 * Math.sin(b.turn * 0.31 + b.i)), y: H * 0.3 }, r = 70 + 26 * (b.i % 3);
        const c = party.on ? { x: W / 2 + Math.sin(time * 0.0007) * W * 0.3, y: H * 0.36 } : lured() ? lure : around;
        if (!b.prey && b.left > 60 && Math.random() < 0.01 * dt) b.prey = nearest(b, 420, (q) => !q.s || q.life < 1900);
        if (b.prey && sweets.includes(b.prey)) {
          b.prey.prey = b;
          tx = b.prey.x;
          ty = b.prey.y - 6;
          if (Math.hypot(b.prey.x - b.x, b.prey.y - b.y) < 15) { gobble(b, b.prey); b.prey = null; b.vy -= 3; }
        } else {
          b.prey = null;
          tx = c.x + Math.cos(b.turn * 1.9 + b.i * 1.05) * r * 1.35;
          ty = c.y + Math.sin(b.turn * 2.6 + b.i * 1.6) * r * 0.7 - 24;
        }
      }
      let ax = clamp((tx - b.x) * 0.006, -0.34, 0.34), ay = clamp((ty - b.y) * 0.007, -0.34, 0.34);
      for (const q of flock) {                // elles ne se cognent pas
        const dx = b.x - q.x, dy = b.y - q.y, d = Math.hypot(dx, dy);
        if (d < 44 && d > 0.1) { ax += (dx / d) * 0.12; ay += (dy / d) * 0.12; }
      }
      ax += (gale.force ? breeze(b.x) : 0) * 0.25;
      const calm = Math.pow(0.945, dt);
      b.vx = (b.vx + ax * dt) * calm;
      b.vy = (b.vy + (ay + 0.05 * Math.sin(b.beat)) * dt) * calm;
      b.x += b.vx * dt;
      b.y = Math.max(16, b.y + b.vy * dt);
      b.beat += (0.36 + clamp(-b.vy * 0.05, -0.1, 0.22)) * dt;
      b.flap = Math.sin(b.beat);
      b.fold += (0 - b.fold) * ease(0.2, dt);
      b.awe *= Math.pow(0.97, dt);
      const lean = clamp(b.vx * 0.1, -0.7, 0.7);
      b.rot = Math.atan2(Math.sin(b.rot), Math.cos(b.rot));
      b.rot += (lean - b.rot) * ease(0.14, dt);
      gaze(b, dt);
    }
  }
  /* ---------------- Araignée : dessin ---------------- */
  const spiderBody = () => image("araignée", 28, 28, 14, 14, (g) => {
    g.fillStyle = "#574479";
    furry(g, Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * TAU) * 9.4, Math.sin((i / 12) * TAU) * 9]), 1, 0.42);
    g.save();
    g.globalCompositeOperation = "source-atop";
    g.strokeStyle = "#ff9d45";
    g.lineCap = "round";
    for (const [y, w, l] of [[-7.6, 1.5, 2.6], [-5.2, 1.3, 1.7]]) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(-l, y + 0.7);
      g.quadraticCurveTo(0, y - 0.6, l, y + 0.7);
      g.stroke();
    }
    g.restore();
    shadeOn(g, CHALK.bat, -11, -11, 22, 22);
  }, 2);
  function drawSpider(g, o) {                 // legs : [genou, pied] de chaque patte, depuis le milieu du corps
    g.save();
    g.translate(o.x, o.y);
    g.rotate(o.rot);
    g.scale(o.size, o.size);
    g.lineCap = g.lineJoin = "round";
    o.legs.forEach(([hip, knee, foot]) => {
      for (const [color, w, from] of [["#3d2f5c", 2.1, 0], ["#8f79c2", 1.5, 0.55]]) {
        g.strokeStyle = color;
        g.lineWidth = w;
        g.beginPath();
        if (from) g.moveTo(mix(knee[0], foot[0], 0.12), mix(knee[1], foot[1], 0.12));
        else { g.moveTo(...hip); g.lineTo(...knee); }
        g.lineTo(...foot);
        g.stroke();
      }
    });
    stamp(g, spiderBody());
    const x = 2.4 * Math.sin(o.yaw), y = 2 * Math.sin(o.pitch), shut = o.blink < 0;
    for (const side of [-1, 1]) for (const [ex, ey, r, p] of [[3.05, -0.4, 3, 1.55], [6, -3.8, 1.35, 0.75]]) {
      const X = side * ex + x, Y = ey + y, px = X + (r - p) * 0.85 * Math.sin(o.yaw), py = Y + (r - p) * 0.85 * Math.sin(o.pitch);
      if (shut) {
        g.strokeStyle = NIGHT.ink;
        g.lineWidth = 0.9;
        g.beginPath();
        g.arc(X, Y - r * 0.3, r * 0.7, 0.3, Math.PI - 0.3);
        g.stroke();
        continue;
      }
      g.fillStyle = "#fffaf2";
      disc(g, X, Y, r, r * 1.08);
      g.fillStyle = NIGHT.ink;
      disc(g, px, py, p);
      g.fillStyle = "#ffffff";
      disc(g, px - p * 0.35, py - p * 0.4, p * 0.36);
    }
    g.fillStyle = "rgba(255,130,150,0.4)";
    for (const side of [-1, 1]) disc(g, side * 6.2 + x, 3 + y, 1.6, 1);
    g.strokeStyle = NIGHT.ink;
    g.lineWidth = 0.9;
    g.beginPath();
    g.arc(x * 1.1, 2.9 + y, 2, 0.35, Math.PI - 0.35);
    g.stroke();
    g.fillStyle = "#ffffff";
    for (const side of [-1, 1]) { poly(g, [[side * 1.1 - 0.5 + x * 1.1, 4.5 + y], [side * 1.1 + 0.5 + x * 1.1, 4.5 + y], [side * 1.1 + x * 1.1, 6 + y]]); g.fill(); }
    g.restore();
  }

  /* ---------------- Araignée : vie ----------------
     Au bout de son fil, sous la barre. Elle descend voir ce qui se passe, remonte quand un geste
     lui fait peur. On peut la tirer : le fil s'étire, et finit par casser. */
  const spider = {
    spider: true, on: false, mode: "hang", x: 0, y: -40, vx: 0, vy: 0, rot: 0, size: 1, slot: 0.76, s: null, u: 0, way: 1, left: 0, yaw: 0, pitch: 0, blink: 90,
    rope: [], thread: 0, anchor: null, len: 0, goal: 90, wait: 160, run: 0, fear: 0, joy: 0, legs: [],
  };
  const longest = () => (W > 760 ? clamp(H * 0.2, 90, 170) : 78);
  function hangSpider() {
    const s = roost();
    if (!s) return;
    const x = s.edgeL + spider.slot * (s.edgeR - s.edgeL), y = s.bottom;
    const rope = Array.from({ length: 8 }, (_, i) => ({ u: x, v: y, pu: x, pv: y, give: i ? 1 : 0 }));
    Object.assign(spider, { on: true, mode: "hang", len: 4, goal: longest() * 0.7, wait: 200, rot: 0, s: null, x, y, vx: 0, vy: 0, rope });
  }
  function moveSpider(dt) {
    const o = spider, s = roost(), held = o === hand.held;
    if (!s) { o.on = false; return; }
    if (!o.on) {                              // elle redescend un peu plus loin
      if ((o.wait -= dt) > 0) return;
      o.slot = W > 760 ? pick([0.3, 0.52, 0.76]) + rand(-0.04, 0.04) : rand(0.52, 0.66);
      hangSpider();
      return;
    }
    o.size = W > 760 ? 1 : 0.84;
    gaze(o, dt);
    o.fear = Math.max(0, o.fear - dt);
    o.joy = Math.max(0, o.joy - dt);
    if (o.mode === "hang") {
      const ax = s.edgeL + o.slot * (s.edgeR - s.edgeL), ay = s.bottom - 1, near = ptr.inside && !held ? Math.hypot(ptr.x - o.x, ptr.y - o.y) : 999;
      if (near < 60 && gust.speed > 7 && !o.fear) { o.fear = 230; o.goal = 12; }
      if (!o.fear && (o.wait -= dt) <= 0) { o.goal = longest() * rand(0.35, 1); o.wait = rand(200, 560); }
      const speed = o.goal < o.len ? (o.fear ? 3.4 : 0.8) : 1.1, d = clamp(o.goal - o.len, -speed, speed) * dt;
      if (!held) { o.len = Math.max(6, o.len + d); o.run += Math.abs(d) * 0.16; }
      o.anchor = [ax, ay];
      if (held) {
        const far = Math.hypot(o.x - ax, o.y - ay);
        o.len = Math.max(o.len, Math.min(far, longest() * 1.5));
        if (far > longest() * 1.75) snapThread();             // elle a trop tiré
      }
    } else if (o.mode === "fall") {
      if (held) return;
      const y0 = o.y + 8;
      o.vy = Math.min(o.vy + G * 0.5 * dt, 7);
      o.vx *= Math.pow(0.98, dt);
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.rot += (clamp(o.vx * 0.05, -0.5, 0.5) - o.rot) * ease(0.1, dt);
      const q = o.vy > 0 ? landing(o.x, y0, o.y + 8) : null;
      if (q) Object.assign(o, { mode: "walk", s: q, u: o.x - q.edgeL, way: o.x < W / 2 ? -1 : 1, left: 40, rot: 0, vx: 0, vy: 0 });
      if (o.y > H + 60) Object.assign(o, { on: false, wait: 200 });
    } else {                                  // elle détale, sort de l'écran, et reviendra par en haut
      if (!surfaces.includes(o.s)) { o.mode = "fall"; o.s = null; return; }
      if ((o.left -= dt) < 0) { o.u += o.way * 2.3 * dt; o.run += 0.34 * dt; }
      o.x = o.s.edgeL + o.u;
      o.y = floorY(o.s, clamp(o.x, 1, W - 1)) - 9 * o.size + Math.abs(Math.sin(o.run * 2)) * 1.2;
      if (o.s.el && (o.u < o.s.round * 0.4 || o.u > o.s.edgeR - o.s.edgeL - o.s.round * 0.4)) Object.assign(o, { mode: "fall", s: null, vx: o.way * 1.6, vy: -1.6 });
      if (o.x < -30 || o.x > W + 30) Object.assign(o, { on: false, s: null, wait: rand(200, 420) });
    }
  }
  function snapThread() {
    const o = spider;
    for (const n of o.rope) { n.give = 1; }
    Object.assign(o, { mode: "fall", thread: 1, vx: 0, vy: 0 });
    watch(o.x, o.y);
  }
  function dangle() {                         // le fil, un pas de 1/60 s
    const o = spider, { rope } = o;
    if (!o.on || !rope.length) return;
    const last = rope[rope.length - 1], cut = o.mode !== "hang", link = Math.max(1, o.len / (rope.length - 1));
    if (cut) {
      if (!(o.thread = Math.max(0, o.thread - 0.02))) { rope.length = 0; return; }
    } else [rope[0].u, rope[0].v] = o.anchor || [o.x, o.y];
    for (const n of rope) {
      const du = (n.u - n.pu) * (n === last ? 0.992 : 0.97), dv = (n.v - n.pv) * 0.985, near = swept(n.u, n.v, 30), w = gale.force ? breeze(n.u) : 0;
      n.pu = n.u;
      n.pv = n.v;
      if (!n.give) continue;
      n.u += du + (gust.x * 0.02 * near + w * 0.09) + 0.004 * Math.sin(time * 0.001);
      n.v += dv + (n === last ? 0.3 : 0.1);
    }
    if (o === hand.held && !cut) { last.u = o.x; last.v = o.y - 9 * o.size; last.give = 0; }
    tighten(rope, link);
    last.give = 1;
    if (cut || o === hand.held) return;
    const [a, b] = [rope[rope.length - 3], last];
    o.vx = last.u - o.x;
    o.x = last.u;
    o.y = last.v + 9 * o.size;
    o.rot += (clamp(Math.atan2(a.u - b.u, b.v - a.v) * 0.9, -1, 1) - o.rot) * 0.3;
  }
  function spiderLegs(o) {
    const list = [], hang = o.mode === "hang", walk = o.mode === "walk";
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const a = -0.55 + i * 0.5, t = o.run * 2 + i * 1.6 + (side > 0 ? 0.8 : 0), hip = [side * 6 * Math.cos(a), 6 * Math.sin(a)];
      const idle = Math.sin(time * 0.002 + i * 1.3 + side) * 0.9;
      if (hang && i === 0) {                  // deux pattes tiennent le fil
        const up = 4 * Math.sin(o.run * 3 + side * 1.57);
        list.push([hip, [side * 9, -13 + up * 0.4], [side * 0.8, -17 + up]]);
        continue;
      }
      const step = walk && o.left < 0 ? [Math.cos(t) * 3 * side, -Math.max(0, Math.sin(t)) * 3.4] : [0, 0], wave = o.joy && i === 1 ? -9 - 3 * Math.sin(time * 0.03) : 0;
      const flail = o === hand.held || o.mode === "fall" ? 3.2 * Math.sin(time * 0.035 + i * 2 + side) : 0;
      const foot = [side * (17 - i * 0.7) + step[0] + (hang ? idle : 0), (walk ? 8.4 : i * 5.2) + step[1] + idle * (walk ? 0 : 1) + wave * 1.6 + flail];
      list.push([hip, [side * (13 + i * 0.4), -8 + i * 4 + idle * 0.5 + wave * 0.6 + flail], foot]);
    }
    return list;
  }
  function drawSpiderAll(g, o) {
    if (o.rope.length && (o.mode === "hang" || o.thread)) {
      g.strokeStyle = "#dcd4f8";
      g.globalAlpha = o.mode === "hang" ? 0.72 : 0.72 * o.thread;
      g.lineWidth = 0.95;
      curve(g, o.rope.map((n) => [n.u, n.v]));
      g.globalAlpha = 1;
    }
    o.legs = spiderLegs(o);
    drawSpider(g, o);
  }
  /* ---------------- Fantômes : dessin ----------------
     Un drap : COLS colonnes de ROWS points. La première rangée épouse la tête. */
  const COLS = 8, ROWS = 6, HEAD = 15;
  const lon = (i) => (i / (COLS - 1) - 0.5) * Math.PI;
  const drape = (i, r) => (r ? [HEAD * (1 + 0.045 * r) * Math.sin(lon(i)), r * 6.4 - 1 + 3.4 * Math.cos(lon(i)) * (r / (ROWS - 1)) ** 2] : [HEAD * Math.sin(lon(i)), -HEAD * 1.03 * Math.cos(lon(i))]);
  function sheetPath(g, at) {                 // at(colonne, rangée) : un point du drap
    const pts = [];
    for (let i = 0; i < COLS; i++) pts.push(at(i, 0));
    for (let r = 1; r < ROWS - 1; r++) pts.push(at(COLS - 1, r));
    g.beginPath();
    g.moveTo(...pts[0]);
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(...pts[i], ...mid(pts[i], pts[i + 1]));
    const hem = Array.from({ length: COLS }, (_, i) => at(COLS - 1 - i, ROWS - 1));
    g.quadraticCurveTo(...pts[pts.length - 1], ...hem[0]);
    for (let i = 0; i < COLS - 1; i++) {      // l'ourlet ondule : un pan sur deux est plus bas
      const a = hem[i], b = hem[i + 1], [x, y] = mid(a, b), nx = a[1] - b[1], ny = b[0] - a[0], d = Math.hypot(nx, ny) || 1, dip = i % 2 ? -1.5 : 3.6;
      g.quadraticCurveTo(x - (nx / d) * dip, y - (ny / d) * dip, ...b);
    }
    const left = [];
    for (let r = ROWS - 2; r > 0; r--) left.push(at(0, r));
    left.push(pts[0]);
    for (let i = 0; i < left.length - 1; i++) g.quadraticCurveTo(...left[i], ...(i === left.length - 2 ? left[i + 1] : mid(left[i], left[i + 1])));
    g.closePath();
  }
  function drawSheet(g, at, box) {
    const [x0, y0, x1, y1] = box, fill = g.createLinearGradient(0, y0, 0, y1);
    for (const [k, color] of [[0, "#fdfcff"], [0.45, "#eceafc"], [1, "#c3bcee"]]) fill.addColorStop(k, color);
    g.save();
    sheetPath(g, at);
    g.fillStyle = fill;
    g.fill();
    g.clip();
    g.drawImage(chalk(CHALK.sheet), x0, y0, x1 - x0, y1 - y0);
    g.lineCap = "round";
    for (let i = 1; i < COLS - 1; i++) {      // les plis, de plus en plus creux vers le bas
      const p = Array.from({ length: ROWS - 1 }, (_, r) => at(i, r + 1));
      for (const [color, dx, w, a] of [["#8f86cf", 0, 1.7, 0.34], ["#ffffff", -1.5, 1.2, 0.5]]) {
        if (i % 2 === 0 && dx) continue;
        g.strokeStyle = color;
        g.globalAlpha = a * (i % 2 ? 1 : 0.5);
        g.lineWidth = w;
        curve(g, p.slice(i % 2 ? 1 : 2).map(([x, y]) => [x + dx, y]));
      }
    }
    g.restore();
  }
  function sleeve(g, side, [x, y], front) {   // un bras sous le drap, jusqu'à la main
    const sx = side * 12.5, sy = 10, dx = x - sx, dy = y - sy, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const shape = (k) => [
      [sx - uy * 5 - ux * 3, sy + ux * 5 - uy * 3], [sx + dx * 0.5 - uy * 4.4 * k, sy + dy * 0.5 + ux * 4.4 * k], [x - uy * 5 * k, y + ux * 5 * k],
      [x + ux * 6 * k - uy * 2.6, y + uy * 6 * k + ux * 2.6], [x + ux * 6 * k + uy * 2.6, y + uy * 6 * k - ux * 2.6],
      [x + uy * 5 * k, y - ux * 5 * k], [sx + dx * 0.5 + uy * 4.4 * k, sy + dy * 0.5 - ux * 4.4 * k], [sx + uy * 5 - ux * 3, sy - ux * 5 - uy * 3],
    ];
    if (front) { g.save(); g.translate(0.3, 1); g.fillStyle = "rgba(120,106,190,0.55)"; softPath(g, shape(1.06)); g.fill(); g.restore(); }
    g.fillStyle = front ? "#f7f5ff" : "#dedaf6";
    softPath(g, shape(1));
    g.fill();
  }
  /* Le visage. bare : sans son drap, on ne voit plus que lui. */
  function ghostFace(g, { yaw = 0, pitch = 0, blink = 9, joy = 0, awe = 0, blush = 0.5, bare = 0 }) {
    const nod = pitch * (pitch < 0 ? 0.6 : 0.85), ink = "#2b1e4a";             // les yeux restent dans la tête
    const at = (l, t) => [HEAD * 0.92 * Math.sin(l + yaw), HEAD * 0.95 * Math.sin(t + nod), Math.cos(l + yaw)];
    for (const side of [-1, 1]) {
      const [x, y, k] = at(side * 0.39, 0.02), rx = 2.5 * k, ry = 3.9;
      if (bare) { g.fillStyle = "#f8f6ff"; disc(g, x, y, 3.6 * k, 5); }
      if (blink < 0 || joy > 0.5) {
        g.strokeStyle = ink;
        g.lineWidth = 1.5;
        g.lineCap = "round";
        g.beginPath();
        if (joy > 0.5) g.arc(x, y + 1.4, 2.7, Math.PI + 0.35, TAU - 0.35); else g.arc(x, y - 1, 2.7, 0.35, Math.PI - 0.35);
        g.stroke();
        continue;
      }
      g.fillStyle = ink;
      const small = bare ? 0.72 : 1;
      disc(g, x + (bare ? 1.1 * Math.sin(yaw) : 0), y + (bare ? 1.2 * Math.sin(pitch) : 0), rx * (1 + 0.16 * awe) * small, ry * (1 + 0.2 * awe) * small);
      g.fillStyle = "#ffffff";
      disc(g, x - 0.8 + 0.8 * Math.sin(yaw), y - 1.5 + 0.8 * Math.sin(pitch), 0.95 * k, 1.15);
      g.globalAlpha = 0.5;
      disc(g, x + 0.8, y + 1.5, 0.5 * k, 0.6);
      g.globalAlpha = 1;
    }
    if (blush > 0.02) {
      g.fillStyle = `rgba(255,120,160,${0.42 * blush})`;
      for (const side of [-1, 1]) {
        const [x, y, k] = at(side * 0.72, 0.34);
        disc(g, x, y, 2.9 * Math.max(0.2, k), 1.8);
      }
    }
    const [x, y, k] = at(0, 0.44), pale = bare ? "#f8f6ff" : ink;
    g.lineCap = "round";
    if (awe > 0.15) {                         // un grand O
      g.fillStyle = pale;
      disc(g, x, y + 0.8 * awe, (1.4 + 1.6 * awe) * k, 1.2 + 3 * awe);
      if (bare) { g.fillStyle = ink; disc(g, x, y + 0.8 * awe, (0.5 + 1.5 * awe) * k, 0.3 + 2.8 * awe); }
    } else if (joy > 0.3) {                   // il rit
      g.fillStyle = pale;
      g.beginPath();
      g.moveTo(x - 3.2 * k, y - 1);
      g.quadraticCurveTo(x, y - 0.2, x + 3.2 * k, y - 1);
      g.quadraticCurveTo(x + 2.4, y + 3.6, x, y + 3.6);
      g.quadraticCurveTo(x - 2.4, y + 3.6, x - 3.2 * k, y - 1);
      g.fill();
      g.fillStyle = "#f58aa8";
      disc(g, x, y + 2.4, 1.5, 0.9);
    } else {
      g.strokeStyle = pale;
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(x, y - 1.4, 2.1 * k, 0.4, Math.PI - 0.4);
      g.stroke();
    }
  }

  /* ---------------- Fantômes : vie ----------------
     Timides : ils flottent derrière la page et se cachent les yeux quand on approche. Mais si la
     souris ne bouge plus, l'un d'eux arrive sur la pointe du drap, et… bouh ! Le drap est un vrai
     tissu : tiré trop vite, il reste dans la main, et deux yeux tout nus lui courent après. */
  const ghosts = [];
  const HANDS = { rest: [17.5, 14], hide: [5.4, 0.6], up: [19, -5], out: [20, 6], hold: [7, 11] };
  function haunt(o) {
    const g = {
      ghost: true, x: 0, y: 0, vx: 0, vy: 0, size: W > 760 ? 1.06 : 0.9, swell: 1, rot: 0, seed: rand(0, 99), mode: "roam", left: 0, tx: 0, ty: 0, wait: 0,
      front: false, alpha: 0, hands: [[-17.5, 14], [17.5, 14]], pose: "rest", yaw: 0, pitch: 0, blink: rand(40, 200), joy: 0, awe: 0, blush: 0.5,
      calm: rand(500, 900), prey: null, sheet: null, cloth: [], ...o,
    };
    for (let n = 0; n < ROWS * COLS; n++) {
      const [x, y] = restAt(g, n % COLS, Math.floor(n / COLS));
      g.cloth.push({ x, y, px: x, py: y });
    }
    ghosts.push(g);
    return g;
  }
  function restAt(o, i, r) {                  // la forme que le drap cherche à prendre
    const { sheet } = o, [x, y] = drape(i, r);
    if (sheet && sheet === hand.held) {       // pendu à la main, par le milieu
      const q = r / (ROWS - 1);
      return [sheet.x + (i / (COLS - 1) - 0.5) * (4 + 34 * q ** 0.8) * o.size, sheet.y + (3 + 42 * q + 9 * q * Math.abs(Math.sin(i * 0.9 + 0.5))) * o.size];
    }
    if (sheet) return [sheet.x + x * mix(1.05, 1.45, sheet.flat) * o.size, sheet.y + mix(y, HEM - (HEM - y) * 0.26, sheet.flat) * o.size];             // il tombe, puis s'affaisse en tas
    const k = o.size * o.swell, c = Math.cos(o.rot), s = Math.sin(o.rot);
    return [o.x + (x * c - y * s) * k, o.y + (x * s + y * c) * k];
  }
  const HEM = 33;                             // l'ourlet, sous le centre de la tête
  function ripple(o) {                        // le drap, un pas de 1/60 s
    const loose = !!o.sheet, tight = loose && o.sheet !== hand.held && o.sheet.flat > 0.5 ? 2 : 1;
    for (const [n, p] of o.cloth.entries()) {
      const r = Math.floor(n / COLS), i = n % COLS, [X, Y] = restAt(o, i, r);
      if (!r && (!loose || o.sheet === hand.held)) { p.px = p.x = X; p.py = p.y = Y; continue; }
      const near = swept(p.x, p.y, 34), w = gale.force ? breeze(p.x) : 0, vx = (p.x - p.px) * 0.88, vy = (p.y - p.py) * 0.88, k = mix(0.34, 0.09, r / (ROWS - 1)) * tight;
      const wave = 0.0275 * r * Math.sin(time * 0.0042 + r * 0.9 + i * 0.7 + o.seed) / tight;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + (near * gust.x * 0.02 + w * 0.12) * (o.front ? 1 : 0.5) + wave;
      p.y += vy + 0.02;
      p.x += (X - p.x) * k;
      p.y += (Y - p.y) * k;
    }
    if (loose) o.sheet.mid = o.cloth.reduce((q, p) => [q[0] + p.x / o.cloth.length, q[1] + p.y / o.cloth.length], [0, 0]);
  }
  function floatSheet(o, dt) {                // lâché, il descend en se balançant
    const { sheet } = o, y0 = sheet.y + HEM * o.size;
    if (sheet === hand.held) { Object.assign(sheet, { flat: 0, s: null, vy: 0 }); return; }
    if (sheet.s && !surfaces.includes(sheet.s)) sheet.s = null;
    if (!sheet.s) {
      sheet.vy = Math.min(sheet.vy + 0.1 * dt, 2.3);
      sheet.x = clamp(sheet.x + (sheet.vx *= Math.pow(0.94, dt)) * dt + Math.sin(sheet.age * 0.06) * 0.9 * dt, 24, W - 24);
      sheet.y += sheet.vy * dt;
      const s = sheet.vy > 0 ? landing(sheet.x, y0, sheet.y + HEM * o.size) : null;
      if (s) Object.assign(sheet, { s, u: sheet.x - s.edgeL });
    } else {
      sheet.x = sheet.s.edgeL + sheet.u;
      sheet.y = floorY(sheet.s, clamp(sheet.x, 1, W - 1)) - (HEM - 2) * o.size;
      sheet.flat += (1 - sheet.flat) * ease(0.1, dt);
    }
  }
  function slip(o) {                          // le drap reste dans la main
    o.sheet = { cloth: true, owner: o, x: o.x, y: o.y - HEAD * o.size, vx: 0, vy: 0, s: null, u: 0, flat: 0, grip: -4, mid: [o.x, o.y], age: 0 };
    hand.held = o.sheet;
    Object.assign(o, { mode: "bare", awe: 1.2, blush: 1, vx: 0, vy: 0, rot: 0, left: 0, swell: 1 });
    watch(o.x, o.y);
  }
  function moveGhosts(dt) {
    for (const o of ghosts) {
      const near = lured() && ptr.inside ? Math.hypot(ptr.x - o.x, ptr.y - o.y) : 999, still = ptr.inside && stage.FINE ? time - lure.at : 0;
      const go = (x, y, pull, top) => {       // il y flotte, d'autant plus vite que c'est loin
        const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy) || 1, f = Math.min(top, d * pull);
        o.vx += ((dx / d) * f - o.vx) * ease(0.05, dt);
        o.vy += ((dy / d) * f - o.vy) * ease(0.05, dt);
        return d;
      };
      o.left -= dt;
      o.calm -= dt;
      o.joy = Math.max(0, o.joy - 0.02 * dt);
      o.awe += ((o.mode === "boo" || o.mode === "held" ? 1 : 0) - o.awe) * ease(0.07, dt);
      o.pose = "rest";
      let front = o.mode !== "roam" && o.mode !== "shy" && o.mode !== "sneak", glow = 1;
      if (o === hand.held) {
        o.mode = "held";
        o.pose = "out";
        o.calm = 900;
        if (Math.hypot(hand.sweep.x, hand.sweep.y) > 13) slip(o);
      } else if (o.mode === "bare") {         // tout nu : il récupère son drap
        const { sheet } = o, [x, y] = sheet.mid;
        sheet.age += dt;
        floatSheet(o, dt);
        if (sheet.age > 26) {
          const held = sheet === hand.held, d = go(x, held ? y + 6 : y - 10, 0.09, held ? 4.6 : 6.5);
          lookTo(o, x, y);
          if (!held && d < 15) {              // il se rhabille
            Object.assign(o, { sheet: null, mode: "giggle", left: 70, joy: 1, vy: -2.4, blush: 1 });
            for (const p of o.cloth) { p.px = p.x; p.py = p.y; }
          }
        } else { o.vx *= 0.8; o.vy *= 0.8; }
      } else if (party.on) {
        const n = ghosts.indexOf(o), a = time * 0.0011 + n * Math.PI;
        o.mode = "dance";
        go(W / 2 + Math.cos(a) * Math.min(W * 0.41, 640), H * 0.47 + Math.sin(a) * H * 0.27 - 14 * Math.abs(Math.sin(time * 0.0058)), 0.04, 5);         // une ronde autour de la page
        o.pose = Math.sin(time * 0.0058) > 0 ? "up" : "out";
        o.joy = 1;
      } else if (o.mode === "dance" || o.mode === "held") Object.assign(o, { mode: "giggle", left: 60 });
      else if (o.mode === "giggle") {
        o.joy = 1;
        o.vx *= Math.pow(0.95, dt);
        o.vy = Math.sin(time * 0.02) * 0.9;
        if (o.left <= 0) Object.assign(o, { mode: "roam", wait: 0, calm: rand(1300, 2400) });
      } else if (o.mode === "boo") {
        o.pose = "up";
        o.vx *= Math.pow(0.8, dt);
        o.vy *= Math.pow(0.8, dt);
        if (o.left <= 0) Object.assign(o, { mode: "giggle", left: 80 });
      } else if (o.mode === "sneak") {
        const d = go(ptr.x + (o.x < ptr.x ? -52 : 52), ptr.y + 6, 0.03, 1.5);
        o.pose = "hold";
        glow = 1.5;
        if (still < 200) Object.assign(o, { mode: "shy", left: 130, calm: rand(500, 1100) });          // pris sur le fait
        else if (d < 26) { Object.assign(o, { mode: "boo", left: 54, awe: 1 }); watch(o.x, o.y); flutter(o.x, o.y); }
      } else if (o.mode === "shy") {
        o.pose = "hide";
        o.blush = 1;
        if (near < 210) {                     // il s'écarte à reculons
          const a = Math.atan2(o.y - ptr.y, o.x - ptr.x);
          go(o.x + Math.cos(a) * 100, o.y + Math.sin(a) * 60, 0.03, 1.7);
          o.left = Math.max(o.left, 50);
        } else { o.vx *= Math.pow(0.95, dt); o.vy *= Math.pow(0.95, dt); }
        if (o.left <= 0) o.mode = "roam";
      } else {                                // il flotte, ici et là
        if (o.prey && !sweets.includes(o.prey)) o.prey = null;
        if (!o.prey && Math.random() < 0.006 * dt) o.prey = nearest(o, 560, (c) => c.s);
        if (o.prey) {
          o.prey.prey = o;
          front = Math.hypot(o.prey.x - o.x, o.prey.y - o.y) < 90;
          if (go(o.prey.x, o.prey.y - 24, 0.05, 3) < 16) {
            gobble(o, o.prey);
            Object.assign(o, { prey: null, mode: "giggle", left: 60 });
          }
        } else {
          if ((o.wait -= dt) <= 0) {          // le plus souvent près des bords, où il n'y a rien à lire
            const x = Math.random() < 0.6 ? pick([rand(0.03, 0.12), rand(0.88, 0.97)]) : rand(0.1, 0.9);
            Object.assign(o, { wait: rand(260, 620), tx: x * W, ty: rand(0.2, 0.74) * H });
          }
          go(o.tx, o.ty + 12 * Math.sin(time * 0.0013 + o.seed), 0.012, 1.15);
          if (near < 150 && gust.speed > 0.5) Object.assign(o, { mode: "shy", left: 110 });
          else if (still > 4200 && still < 40000 && o.calm < 0 && !hand.held && !ghosts.some((q) => q.mode === "sneak" || q.mode === "boo")) o.mode = "sneak";
        }
      }
      if (o !== hand.held) {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.x = clamp(o.x, -10, W + 10);
        o.y = clamp(o.y, 60, H - 40);
      }
      o.front = front;
      o.alpha += ((o.mode === "bare" ? 1 : front ? 0.97 : o.mode === "shy" ? 0.36 : 0.5 * Math.min(1.2, glow)) - o.alpha) * ease(0.06, dt);
      o.swell += ((o.mode === "boo" ? 1.32 : 1) - o.swell) * ease(0.22, dt);
      o.blush += (0.5 - o.blush) * ease(0.01, dt);
      const lean = o === hand.held ? clamp(hand.sweep.x * 0.03, -0.5, 0.5) : clamp(o.vx * 0.09, -0.32, 0.32) + (o.mode === "dance" ? 0.2 * Math.sin(time * 0.0058) : 0);
      o.rot += (lean - o.rot) * ease(0.1, dt);
      if (o.mode !== "bare") {
        if (o.prey) lookTo(o, o.prey.x, o.prey.y);
        else if (o.mode === "shy") { o.toYaw = o.x < ptr.x ? -0.5 : 0.5; o.toPitch = 0.2; } else { gaze(o, dt); continue; }
      }
      turnTo(o, dt);
      if ((o.blink -= dt) < -7) o.blink = rand(90, 300);
    }
    for (const o of ghosts) for (const [n, side] of [[0, -1], [1, 1]]) {                  // les bras
      const [x, y] = HANDS[o.pose], h = o.hands[n], up = o.mode === "dance" ? 7 * Math.sin(time * 0.0116 + n * Math.PI) : 0;
      h[0] += (side * x - h[0]) * ease(0.16, dt);
      h[1] += (y + up - h[1]) * ease(0.16, dt);
    }
  }
  function lookTo(o, x, y, from = o) {
    const dx = x - from.x, dy = y - from.y, near = Math.hypot(dx, dy) + 40;
    o.toYaw = (1.2 * dx) / near;
    o.toPitch = (0.9 * dy) / near;
  }
  function flutter(x, y) {                    // bouh ! les feuilles et les chauves-souris s'envolent
    for (const l of leaves) {
      const dx = l.x - x, dy = l.y - y, d = Math.hypot(dx, dy) || 1, force = 4 * Math.max(0, 1 - d / 160);
      l.vx += (dx / d) * force;
      l.vy += (dy / d) * force;
    }
    startle(x, y, 320);
  }
  const veil = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });     // translucide, il est dessiné d'abord à part : ses bras ne se voient pas à travers lui
  function drawGhost(g, o) {
    const at = (i, r) => { const p = o.cloth[r * COLS + i]; return [p.x, p.y]; }, k = o.size * o.swell, fade = Math.min(1, o.alpha);
    if (fade < 0.02) return;
    const xs = o.cloth.map((p) => p.x), ys = o.cloth.map((p) => p.y), box = [Math.min(...xs) - 3, Math.min(...ys) - 3, Math.max(...xs) + 3, Math.max(...ys) + 5];
    if (fade > 0.95 || o.sheet) { shape(g, o, at, box, k); return; }
    const q = Math.min(2, Math.ceil(devicePixelRatio || 1)), arm = k * (10 + Math.max(...o.hands.map((h) => Math.hypot(...h))));
    const x = Math.floor(Math.min(box[0], o.x - arm)), y = Math.floor(Math.min(box[1], o.y - arm));      // au plus près : c'est ce qui coûte
    const w = Math.ceil(Math.max(box[2], o.x + arm)) - x, h = Math.ceil(Math.max(box[3], o.y + arm)) - y;
    const v = veil.getContext("2d");
    if (veil.width < w * q || veil.height < h * q) { veil.width = Math.max(veil.width, (w + 12) * q); veil.height = Math.max(veil.height, (h + 12) * q); }
    v.setTransform(1, 0, 0, 1, 0, 0);
    v.clearRect(0, 0, veil.width, veil.height);
    v.setTransform(q, 0, 0, q, -x * q, -y * q);
    shape(v, o, at, box, k);
    g.globalAlpha = fade;
    g.drawImage(veil, 0, 0, w * q, h * q, x, y, w, h);
    g.globalAlpha = 1;
  }
  function shape(g, o, at, box, k) {
    const local = (paint) => { g.save(); g.translate(o.x, o.y); g.rotate(o.rot); g.scale(k, k); paint(); g.restore(); };
    const arms = (front) => o.hands.forEach((h, n) => { if (Math.abs(h[0]) < 10 === front) sleeve(g, n ? 1 : -1, h, front); });
    if (!o.sheet) local(() => arms(false));
    drawSheet(g, at, box);
    local(() => {
      ghostFace(g, { ...o, bare: o.sheet ? 1 : 0, awe: o.sheet ? Math.max(o.awe, 0.5) : o.awe });
      if (!o.sheet) arms(true);
    });
  }
  /* ---------------- Squelette : dessin ----------------
     Un pantin vu de face. Chaque os est une image dont l'origine est le milieu, dressée. */
  const BONE = { pale: "#f8f0e0", shade: "#cbbab3", dark: "#36244d" };
  const LONG = { arm: 8.6, fore: 8.4, thigh: 10.4, shin: 10 };          // longueurs, d'une articulation à l'autre
  const longBone = (kind) => image("os " + kind, 14, 24, 7, 10, (g) => {
    const h = LONG[kind] / 2, thick = kind === "arm" || kind === "fore" ? 2.1 : 2.5;
    const shape = (color, grow) => {
      g.strokeStyle = g.fillStyle = color;
      g.lineCap = "round";
      g.lineWidth = thick + grow;
      g.beginPath();
      g.moveTo(0, -h);
      g.lineTo(0, h);
      g.stroke();
      for (const y of [-h, h]) for (const side of [-1, 1]) disc(g, side * 0.95, y + (y < 0 ? 0.2 : -0.2), 1.5 + grow / 2);
      if (kind === "fore") {                  // la main
        disc(g, 0, h + 1.9, 1.9 + grow / 2, 1.7 + grow / 2);
        g.lineWidth = 1.05 + grow;
        g.beginPath();
        for (const a of [-0.62, -0.05, 0.5]) { g.moveTo(Math.sin(a) * 1.4, h + 2.4); g.lineTo(Math.sin(a) * 4.6, h + 2 + Math.cos(a) * 3.8); }
        g.moveTo(1.4, h + 1.4);
        g.lineTo(3.6, h + 2.2);
        g.stroke();
      }
      if (kind === "shin") disc(g, 1.9, h + 1.1, 4.2 + grow / 2, 1.7 + grow / 2);       // le pied
    };
    shape(BONE.shade, 0.9);
    g.save();
    g.translate(-0.25, -0.2);
    shape(BONE.pale, 0);
    g.restore();
  }, 2);
  const ribImage = () => image("côtes", 24, 24, 12, 12, (g) => {
    g.fillStyle = "rgba(54,36,77,0.72)";      // le dedans
    softPath(g, mirror([[0, -7], [5, -6.6], [7.2, -2.4], [6.2, 3.4], [2.6, 5], [0, 4]]));
    g.fill();
    g.lineCap = "round";
    for (const [color, grow] of [[BONE.shade, 0.9], [BONE.pale, 0]]) {
      g.strokeStyle = g.fillStyle = color;
      g.lineWidth = 1.7 + grow;
      g.beginPath();
      for (const side of [-1, 1]) {
        g.moveTo(side * 1, -6.6);             // la clavicule
        g.quadraticCurveTo(side * 4, -8, side * 7.4, -6.8);
        for (const [y, w, drop] of [[-4.2, 6.9, 2], [-1.4, 7.2, 2.4], [1.4, 6.3, 2.5]]) {
          g.moveTo(side * 0.8, y);
          g.bezierCurveTo(side * w * 0.62, y - 1.6, side * w, y - 0.6, side * w * 0.94, y + drop);
        }
      }
      g.stroke();
      g.lineWidth = 2.6 + grow;               // le sternum et la colonne
      g.beginPath();
      g.moveTo(0, -6.4);
      g.lineTo(0, 2.6);
      g.stroke();
      for (const y of [5, 7.6]) disc(g, 0, y, 1.9 + grow / 2, 1.15 + grow / 2);
    }
    shadeOn(g, CHALK.bone, -9, -9, 18, 18);
  }, 2);
  const hipImage = () => image("bassin", 18, 14, 9, 7, (g) => {
    const wing = mirror([[0, -1.6], [2.6, -3.4], [6.2, -3.6], [6.6, -0.6], [4.2, 1], [3.8, 3], [1.6, 3.2], [0, 1.8]]);
    g.fillStyle = g.strokeStyle = BONE.shade;
    g.lineWidth = 0.9;
    softPath(g, wing);
    g.fill();
    g.stroke();
    g.fillStyle = BONE.pale;
    softPath(g, wing);
    g.fill();
    g.fillStyle = BONE.dark;
    for (const side of [-1, 1]) disc(g, side * 3, -0.6, 1.15, 0.85, side * 0.5);
  }, 2);
  const hatImage = (n) => image("chapeau " + n, 34, 30, 17, 24, (g) => {         // l'origine est le milieu du bord
    const [dark, mid, light, band] = [        // un haut-de-forme, un melon, un canotier, un nœud
      ["#382a5c", "#54418a", "#7c67b8", "#ff9438"], ["#5e2f2a", "#8c4a3c", "#b56e55", "#f3c15a"],
      ["#a87838", "#eac472", "#fbe2a4", "#d6452f"], ["#a83a68", "#f0659a", "#ffa3c4", "#ffd0e2"],
    ][n];
    if (n === 3) {
      for (const side of [-1, 1]) {
        g.fillStyle = mid;
        softPath(g, [[side * 1, -3.6], [side * 6, -8.6], [side * 10.4, -7.8], [side * 10.6, -1.6], [side * 9, 1.8], [side * 5, 0.6], [side * 1, -2]]);
        g.fill();
        g.strokeStyle = dark;
        g.lineWidth = 0.9;
        g.lineCap = "round";
        curve(g, [[side * 2.4, -3.2], [side * 5, -4.6], [side * 7.4, -5]]);
        curve(g, [[side * 2.4, -2.4], [side * 5, -1.8], [side * 7.2, -1.4]]);
      }
      g.fillStyle = light;
      disc(g, 0, -2.8, 2.5, 2.9);
    } else {
      g.fillStyle = dark;
      disc(g, 0, 0, n === 2 ? 13 : 11.4, 2.9);
      g.fillStyle = mid;
      disc(g, 0, -0.7, n === 2 ? 13 : 11.4, 2.5);
      if (n === 1) softPath(g, mirror([[0, -11.4], [5, -10.4], [7.4, -5.6], [7.3, -1.2], [7, 0.4], [0, 1.2]]));
      else {
        const [top, h] = n ? [6.8, 7.4] : [7.7, 15.4];
        g.beginPath();
        g.moveTo(-6.8, 0);
        g.lineTo(-top, -h);
        g.quadraticCurveTo(0, -h - 1.8, top, -h);
        g.lineTo(6.8, 0);
        g.quadraticCurveTo(0, 1.9, -6.8, 0);
        g.closePath();
      }
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = band;
      disc(g, 0, -2.2, 9, 2.2);
      g.fillRect(-9, -4.6, 18, 2.4);
      g.fillStyle = mid;
      disc(g, 0, -5.1, 9, 1.4);
      g.fillStyle = light;
      g.globalAlpha = 0.5;
      g.fillRect(-5.6, -16, 1.9, 11);
      g.restore();
      if (n !== 1) { g.fillStyle = light; disc(g, 0, n ? -7.7 : -15.7, n ? 6.6 : 7.5, 1.5); }
    }
    shadeOn(g, CHALK.bat, -13, -17, 26, 20);
  }, 2);
  const skullImage = () => image("crâne", 26, 24, 13, 13, (g) => {
    const dome = mirror([[0, -10.5], [3.6, -10.3], [7.6, -8.2], [10, -3.4], [9.4, 1.4], [7.2, 3.6], [6.6, 6.4], [3, 7.2], [0, 7.2]]);
    g.fillStyle = BONE.pale;
    softPath(g, dome);
    g.fill();
    shadeOn(g, CHALK.bone, -10, -11, 20, 19);
  }, 2);
  const jawImage = () => image("mâchoire", 20, 14, 10, 5, (g) => {               // l'origine est à la hauteur des dents
    g.fillStyle = BONE.shade;
    softPath(g, mirror([[0, 0], [4, -0.4], [6.6, -3], [7.2, -0.6], [6.2, 3.6], [2.8, 5.8], [0, 6]]));
    g.fill();
    g.fillStyle = BONE.pale;
    softPath(g, mirror([[0, 0.2], [4, -0.2], [6.3, -2.6], [6.7, -0.6], [5.7, 3], [2.6, 5], [0, 5.2]]));
    g.fill();
  }, 2);
  function drawSkull(g, { yaw = 0, pitch = 0, blink = 9, open = 0, joy = 0, awe = 0 }) {         // open : la bouche, de 0 à 1
    const nod = pitch * (pitch < 0 ? 0.42 : 0.34), low = nod * (nod < 0 ? 3.4 : 1.2), jx = 2.6 * Math.sin(yaw);
    // nod : la tête s'incline peu, sinon les yeux passeraient sous le chapeau ou sur les dents
    const at = (l, t) => [9.6 * Math.sin(l + yaw), 8.6 * Math.sin(t + nod) - 1, Math.max(0.12, Math.cos(l + yaw))];
    const teeth = (x, y) => {                 // elles tournent avec la tête, sans quitter la mâchoire
      g.strokeStyle = BONE.shade;
      g.lineWidth = 0.75;
      g.lineCap = "round";
      g.beginPath();
      for (const l of [-0.66, -0.22, 0.22, 0.66]) { const X = x + 5.5 * Math.sin(l + yaw * 0.62); g.moveTo(X, y); g.lineTo(X, y + 2); }
      g.stroke();
    };
    if (open > 0.05) { g.fillStyle = BONE.dark; disc(g, jx, 7 + open * 1.6, 5, 1.6 + open * 2.4); }
    g.save();
    g.translate(jx, 6.6 + low + open * 4.4);
    stamp(g, jawImage());
    g.restore();
    teeth(jx * 0.8, 7.4 + low + open * 4.4);
    stamp(g, skullImage());
    for (const side of [-1, 1]) {
      const [x, y, k] = at(side * 0.42, 0.06), r = 2.9 + 0.3 * awe;
      g.save();
      g.translate(x, y);
      g.scale(k, 1);
      g.fillStyle = BONE.dark;
      disc(g, 0, 0, r, r * 1.1, side * 0.2);
      g.clip();
      if (joy > 0.05) { g.fillStyle = BONE.pale; disc(g, 0, 5.6 - 2.6 * joy, 4.6, 3.4); }
      if (blink >= 0) {                       // une lueur au fond de l'orbite
        g.fillStyle = "#ffd978";
        disc(g, 1.15 * Math.sin(yaw) / k, 1.5 * Math.sin(pitch) - 0.6 * joy, 1.25 - 0.45 * awe, 1.35 - 0.45 * awe);
      } else {
        g.strokeStyle = BONE.shade;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(-2.6, 0.4);
        g.quadraticCurveTo(0, 1.6, 2.6, 0.4);
        g.stroke();
      }
      g.restore();
    }
    const [nx, ny, k] = at(0, 0.44);
    g.fillStyle = BONE.dark;
    softPath(g, mirror([[0, -1.6], [0.9, -0.9], [1.4, 0.7], [0.6, 1], [0, 0.4]]).map(([x, y]) => [nx + x * k, ny + y]));
    g.fill();
    teeth(jx * 0.35, 5 + low);
  }

  /* ---------------- Squelette : vie ----------------
     Un pantin désarticulé. Un clic, un choc ou une chute, et il se défait en tas d'os, qui se
     rassemblent tout seuls. On peut lui prendre son crâne : le corps le cherche à tâtons. Il
     essaie de manger des bonbons, mais tout passe à travers. */
  const crew = [];                            // lui et, le temps de la fête, ses amis
  const PARTS = [                             // nom, côté, rang quand il se reconstruit
    ["thigh", -1, 1], ["shin", -1, 0], ["thigh", 1, 1], ["shin", 1, 0], ["hip", 0, 2], ["ribs", 0, 3],
    ["arm", -1, 4], ["fore", -1, 5], ["arm", 1, 4], ["fore", 1, 5], ["skull", 0, 6], ["hat", 0, 7],
  ];
  const pose = (o = {}) => ({ hip: [0, 0], lean: 0, tilt: 0, hl: [-12, -26], hr: [12, -26], fl: [-4.6, 0], fr: [4.6, 0], ...o });
  const swap = (p) => {                       // la même pose, de l'autre côté
    const flip = ([x, y]) => [-x, y];
    return pose({ hip: flip(p.hip), lean: -p.lean, tilt: -p.tilt, hl: flip(p.hr), hr: flip(p.hl), fl: flip(p.fr), fr: flip(p.fl) });
  };
  const STEPS = (() => {                      // la danse, temps par temps
    const a = pose({ hip: [2.5, 0], lean: 0.12, tilt: 0.2, hl: [-3, -52], hr: [18, -50], fl: [-6, 0], fr: [8, 3.5] });
    const b = pose({ hip: [1.6, -1], tilt: -0.14, hl: [-16, -48], hr: [16, -48], fl: [-3, 9], fr: [4.6, 0] });
    const c = pose({ hip: [-1, 1], lean: -0.1, tilt: -0.24, hl: [-17, -31], hr: [15, -56], fl: [-7, 0], fr: [5, 0] });
    const d = pose({ hip: [0, 5], hl: [-2, -33], hr: [2, -33], fl: [-8, 0], fr: [8, 0] });
    const e = pose({ hip: [0, -1.5], tilt: 0.12, hl: [-17, -40], hr: [17, -40], fl: [-3, 0], fr: [3, 0] });
    return [a, swap(a), a, swap(a), b, swap(b), b, swap(b), c, swap(c), c, swap(c), d, e, d, e];
  })();
  const BEAT = 31;                            // un temps, en images

  function raise(o) {                         // il sort des feuilles
    const b = {
      bones: true, hat: 0, u: 0, x: 0, y: 0, s: ground, vx: 0, vy: 0, rot: 0, size: W > 760 ? 1 : 0.88, mode: "rise", up: 0, t: 0, act: "wave", wait: 100, long: 100,
      p: pose({ hl: [-9, -62], hr: [9, -62] }), want: pose(), goal: null, edge: false, run: 0, way: 1, hop: 0, leap: 0, tuck: 0, hatUp: 0, open: 0, laugh: 0, joy: 0, awe: 0,
      yaw: 0, pitch: 0, blink: rand(40, 200), skull: null, parts: null, meal: null, tired: 0, guest: false, busy: true, grip: 0, ...o,
    };
    crew.push(b);
    kick(b.u, 3);
    return b;
  }
  const near2 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
  function limb(a, b, X, Y, x, y, bend) {     // deux os, d'un point à un autre
    const p = LONG[a], q = LONG[b], d = clamp(Math.hypot(x - X, y - Y), 2, p + q - 0.05), t = Math.atan2(y - Y, x - X);
    const k = Math.acos(clamp((p * p + d * d - q * q) / (2 * p * d), -1, 1)) * bend;
    const ex = X + Math.cos(t + k) * p, ey = Y + Math.sin(t + k) * p, r = Math.atan2(Y + Math.sin(t) * d - ey, X + Math.cos(t) * d - ex);
    return [[(X + ex) / 2, (Y + ey) / 2, t + k - Math.PI / 2], [ex + (Math.cos(r) * q) / 2, ey + (Math.sin(r) * q) / 2, r - Math.PI / 2]];
  }
  const brim = (o) => -7.4 + 1.9 * Math.min(0, o.pitch);                      // le chapeau recule quand il lève la tête
  function solve(o) {                         // la place de chaque os
    const { p, size: k, hop: up } = o, C = Math.cos(o.rot), S = Math.sin(o.rot), list = [];
    const put = ([x, y, r]) => ({ x: o.x + (x * C - (y + up) * S) * k, y: o.y + (x * S + (y + up) * C) * k, rot: r + o.rot });
    const hip = [p.hip[0], -22.6 + p.hip[1]], c = Math.cos(p.lean), s = Math.sin(p.lean);
    const on = (x, y) => [hip[0] + s * 12 + x * c - y * s, hip[1] - c * 12 + x * s + y * c];           // un point du torse
    for (const [side, f] of [[-1, p.fl], [1, p.fr]]) {
      list.push(...limb("thigh", "shin", hip[0] + side * 3.2, hip[1] + 1.6, f[0], -2.6 - f[1] - up * o.tuck, -side).map(put));
    }
    list.push(put([hip[0], hip[1], p.lean * 0.4]), put([...on(0, 0), p.lean]));
    for (const [side, h] of [[-1, p.hl], [1, p.hr]]) list.push(...limb("arm", "fore", ...on(side * 7.4, -6.4), h[0], h[1], side).map(put));
    const t = p.lean + p.tilt, [x, y] = on(p.tilt * 5, -17.4);
    list.push(put([x, y, t]), put([x - brim(o) * Math.sin(t) + 3 * Math.sin(o.yaw), y + brim(o) * Math.cos(t) - o.hatUp * 13, t + 0.07 + o.hatUp * 0.3]));
    return list;
  }
  const edges = (o) => (o.s === ground ? [big.home + big.R + 26, corner() - 14] : [18, o.s.edgeR - o.s.edgeL - 18]);

  function shatter(o, vx = 0, vy = 0) {       // il se défait
    if (o.mode === "apart" || o.mode === "rise") return;
    o.parts = solve(o).map((t) => ({ ...t, vx: vx * rand(0.5, 1) + rand(-2.2, 2.2), vy: vy * 0.5 - rand(0.6, 4.6), spin: rand(-0.3, 0.3), s: null, u: 0 }));
    if (o.skull) o.parts[10].gone = true;
    Object.assign(o, { mode: "apart", t: 0, s: null, meal: freeMeal(o), hop: 0, rot: 0, goal: null });
    watch(o.x, o.y - 20);
  }
  function freeMeal(o) { if (o.meal) o.meal.c.by = null; return null; }
  function moveBones(dt) {
    for (const o of [...crew]) {
      if (o.s && !surfaces.includes(o.s)) o.s = null;
      o.t += dt;
      o.laugh = Math.max(0, o.laugh - dt);
      o.joy = Math.max(0, o.joy - 0.012 * dt);
      o.awe *= Math.pow(0.97, dt);
      o.hatUp += ((o.act === "salute" && o.mode === "live" && o.wait > 26 && o.wait < 74 ? 1 : 0) - o.hatUp) * ease(0.18, dt);
      if (o.skull) moveSkull(o, dt);
      if (!(o.skull && o.skull === hand.held)) gaze(o, dt);
      if (o === hand.held) dangleBones(o, dt);
      else if (o.mode === "rise" || o.mode === "sink") {
        o.up = clamp(o.up + (o.mode === "rise" ? dt / 58 : -dt / 46), 0, 1);
        o.x = o.u;
        o.y = floorY(ground, o.x) + 3 + (1 - smooth(o.up)) * 68;
        o.want = o.mode === "sink" ? pose({ hr: [15 + 2.6 * Math.sin(time * 0.02), -57], tilt: 0.14 })
          : o.up < 0.7 ? pose({ hl: [-9, -62], hr: [9, -62] }) : pose();
        if (o.mode === "rise" && o.up === 1) Object.assign(o, { mode: "live", act: "salute", wait: 96 });
        if (o.mode === "sink" && !o.up) { crew.splice(crew.indexOf(o), 1); continue; }
        limber(o, dt, 0.14);
      } else if (o.mode === "apart" || o.mode === "gather") scatter(o, dt);
      else if (!o.s) tumbleBones(o, dt);
      else {
        for (const g of gourds) {             // strike !
          if (g.s || g === hand.held || Math.hypot(g.vx, g.vy) < 4.5 || Math.abs(g.x - o.x) > 20 || g.y < o.y - 66 || g.y > o.y + 4) continue;
          shatter(o, g.vx, g.vy);
          g.vx *= 0.6;
          break;
        }
        if (o.guest && !party.on && !o.skull && o.s === ground) o.mode = "sink";              // la fête est finie : il retourne sous les feuilles
        if (o.mode === "live") act(o, dt);
        if (o.s) { o.x = o.s.edgeL + o.u; o.y = floorY(o.s, clamp(o.x, 1, W - 1)) + (o.s.el ? 0 : 3); }
      }
      o.busy = true;
    }
  }
  function limber(o, dt, speed) {             // les gestes s'enchaînent en souplesse
    const k = ease(speed, dt), { p, want } = o;
    for (const key of ["hip", "hl", "hr", "fl", "fr"]) p[key] = near2(p[key], want[key], k);
    p.lean = mix(p.lean, want.lean, k);
    p.tilt = mix(p.tilt, want.tilt, k);
  }

  /* Debout : il marche, il salue, il joue du xylophone sur ses côtes… */
  function act(o, dt) {
    const [a, b] = edges(o), side = Math.sign(lure.x - o.x) || 1;
    let speed = 0.2, walk = 0;
    o.wait -= dt;
    if (o.hop || o.leap) {                    // en plein saut
      o.leap += G * 0.8 * dt;
      o.hop = Math.min(0, o.hop + o.leap * dt);
      if (!o.hop) { o.leap = 0; if (Math.random() < 0.5) kick(o.x, 1); }
    }
    o.tuck = o.hop ? -0.3 : 0;
    o.want = pose({ hip: [0, 0.5 * Math.sin(time * 0.003)] });
    const toward = (u, pace) => {             // il y va ; vrai s'il y est
      const d = (o.edge ? u : clamp(u, a, b)) - o.u;
      if (Math.abs(d) < 3) return true;
      walk = Math.sign(d) * Math.min(pace, Math.abs(d) * 0.2 + 0.3);
      return false;
    };
    if (party.on && !o.skull) {
      const n = crew.length, i = crew.indexOf(o), beat = party.t / BEAT, now = STEPS[Math.floor(beat) % STEPS.length];
      if (toward((a + b) / 2 + (i - (n - 1) / 2) * 58 * o.size, 2.6)) {
        o.want = { ...now, hip: [now.hip[0], now.hip[1] - 2.2 * Math.abs(Math.sin(beat * Math.PI))] };
        Object.assign(o, { act: "dance", joy: 1 });
        speed = 0.26;
      }
    }
    if (o.skull) {
      const k = o.skull, there = k.s === o.s && k !== hand.held, high = k.y < o.y - 34, y = high ? -60 : -34, wave = (speed, lag = 0) => Math.sin(time * speed + lag);
      if (o.s === ground || there) toward(k.x - o.s.edgeL, 1.5);
      o.want = pose({ hl: [-9 + 4 * wave(0.011), y + 5 * wave(0.013)], hr: [9 + 4 * wave(0.012, 2), y + 5 * wave(0.014, 1)], lean: 0.1 * wave(0.006) });          // à tâtons
      if (high && o.s === ground && !o.hop && Math.abs(k.x - o.x) < 40 && Math.random() < 0.05 * dt) o.leap = -4.2;      // il saute pour l'attraper
      if (k !== hand.held && k.s) k.lost += dt;
      if (!k.home && ((there && Math.abs(k.x - o.x) < 13) || k.lost > 330)) k.home = 0.001;                  // trop loin, le crâne revient tout seul
    } else if (o.meal) nibble(o, dt);
    else if (!party.on) {
      const near = (q) => q.s === o.s && !q.tried && q.s.edgeL + q.u > o.s.edgeL + a - 6 && q.x < o.s.edgeL + b + 6;
      const c = o.tired <= 0 && o.act !== "juggle" && nearest(o, 360, near);
      if (c) {
        const side = Math.sign(c.x - o.x) || 1;
        c.prey = o;
        if (toward(c.u - side * 9, 1.3)) { o.meal = { c, t: 0, side }; c.by = o; }
      } else {
        o.tired -= dt;
        const far = lured() && stage.FINE && o.act !== "juggle" && Math.abs(lure.x - o.x) > 240;
        if (far && !o.goal && Math.random() < 0.012 * dt) o.goal = lure.x - side * rand(60, 130) - o.s.edgeL;               // il suit la souris
        if (o.goal !== null) { if (toward(o.goal, 1.25)) Object.assign(o, { goal: null, act: lured() ? "wave" : "idle", wait: rand(70, 130) }); }
        else if (o.wait <= 0) nextAct(o, a, b);
        else routine(o, side);
      }
    }
    o.u += walk * dt;
    if (walk) {
      o.way = Math.sign(walk);
      o.run += (Math.abs(walk) / 3.5) * dt;
      const swing = (q) => [o.way * Math.cos(o.run + q) * 5.5, Math.max(0, Math.sin(o.run + q)) * 4.6];
      const [lx, lu] = swing(0), [rx, ru] = swing(Math.PI);
      Object.assign(o.want, { fl: [-3.4 + lx, lu], fr: [3.4 + rx, ru], hip: [0, -Math.abs(Math.sin(o.run)) * 1.6] });
      if (!o.skull) Object.assign(o.want, { hl: [-11 - lx * 0.8, -27 - lu * 0.5], hr: [11 - rx * 0.8, -27 - ru * 0.5], tilt: 0.05 * o.way + 0.05 * Math.sin(o.run) });
      speed = 0.42;
      for (const g of gourds) {               // il pousse ce qui gêne
        if (g.s === o.s && (g.u - o.u) * o.way > 0 && Math.abs(g.u - o.u) < 24) Object.assign(g, { still: false, spin: g.spin + o.way * 0.012 * dt });
      }
      if (o.s === ground && Math.random() < 0.03 * dt) kick(o.x, 0.6);
    }
    if (o.s.el && (o.u < 6 || o.u > o.s.edgeR - o.s.edgeL - 6)) Object.assign(o, { s: null, vx: o.way * 1.4, vy: 0, goal: null });
    if (o.goal === null) o.edge = false;
    limber(o, dt, speed);
  }
  function nextAct(o, a, b) {
    const list = ["idle", "walk", "walk", "wave", "xylo", "dance", "scratch"];
    if (o.s === ground) list.push("juggle", "juggle");
    const next = pick(list.filter((n) => n !== o.act));
    if (o.s.el && (o.guest || Math.random() < 0.3)) {                          // il descend de la carte
      Object.assign(o, { goal: Math.random() < 0.5 ? -30 : b + 60, edge: true, act: "walk", wait: 0 });
      return;
    }
    if (next === "walk") o.goal = rand(a, b);
    o.wait = { idle: rand(90, 200), walk: 0, wave: 100, xylo: 210, dance: BEAT * 8, scratch: 90, juggle: 190 }[next];
    Object.assign(o, { act: next, long: o.wait });
  }
  function routine(o, side) {
    const t = o.long - o.wait, w = o.want, wob = (speed, size) => Math.sin(time * speed) * size;
    if (o.act === "wave") {
      w[side > 0 ? "hr" : "hl"] = [side * (14 + wob(0.02, 3.4)), -56];
      w.tilt = side * 0.12;
    } else if (o.act === "salute") {          // il soulève son chapeau
      Object.assign(w, { hr: [7 + 5 * o.hatUp, -60 - 6 * o.hatUp], tilt: 0.12 * o.hatUp, lean: 0.06 * o.hatUp });
      o.joy = Math.max(o.joy, o.hatUp);
    } else if (o.act === "xylo") {            // une baguette dans chaque main
      const q = t * 0.23, l = Math.max(0, Math.sin(q)), r = Math.max(0, -Math.sin(q)), hit = Math.floor((q + Math.PI / 2) / Math.PI);
      Object.assign(w, { hl: [-12 + 2.4 * Math.sin(q * 0.31), -42 + 9 * l], hr: [12 + 2.4 * Math.sin(q * 0.23), -42 + 9 * r] });
      Object.assign(w, { tilt: 0.12 * Math.sin(q / 2), hip: [Math.sin(q / 2) * 1.5, 0.8 * (l + r)] });
      if (hit !== o.beat && hit > 1) sing(o.x + (hit % 2 ? 1 : -1) * rand(20, 26), o.y - rand(40, 50) * o.size);
      Object.assign(o, { beat: hit, joy: 1 });
    } else if (o.act === "scratch") {
      w.hr = [9 + wob(0.045, 1.6), -56 + wob(0.045, 1.6)];
      w.tilt = 0.2;
    } else if (o.act === "fist") {            // il n'est pas content
      Object.assign(w, { hr: [12 + wob(0.03, 1), -54 + wob(0.05, 4)], hl: [-9, -22], tilt: -0.1 });
    } else if (o.act === "shrug") {
      Object.assign(w, { hl: [-15, -38], hr: [15, -38], tilt: 0.22, hip: [0, -0.5] });
    } else if (o.act === "dance") {
      const beat = time / 16.7 / BEAT, now = STEPS[Math.floor(beat) % STEPS.length];
      Object.assign(w, now, { hip: [now.hip[0], now.hip[1] - 1.8 * Math.abs(Math.sin(beat * Math.PI))] });
      o.joy = 1;
    } else if (o.act === "juggle") {
      const h = tossed(t), y = t < 24 || t > 166 ? -50 : -46 + 6 * Math.max(0, 1 - h / 12);
      Object.assign(w, { hl: [-7, y], hr: [7, y], hip: [0, h < 6 && t > 24 ? 2 : 0] });
    }
  }
  const tossed = (t) => (t < 24 || t > 166 ? 0 : 56 * Math.abs(Math.sin(((t - 24) / 142) * Math.PI * 3)));         // il jongle avec son crâne : de combien il est en l'air

  /* Le bonbon entre dans la bouche, et ressort par les côtes. */
  function nibble(o, dt) {
    const m = o.meal, { c, side } = m, hand0 = side > 0 ? "hr" : "hl", from = m.t;
    m.t += dt;
    if (!sweets.includes(c)) { o.meal = null; return; }
    const spot = (x, y) => { c.x = o.x + x * o.size; c.y = o.y + y * o.size; c.busy = true; };
    if (m.t < 20) {                           // il se penche
      o.want[hand0] = [side * 11, -7];
      Object.assign(o.want, { lean: side * 0.42, hip: [0, 5] });
    } else if (m.t < 46) {                    // il le porte à sa bouche
      const [x, y] = o.p[hand0];
      c.s = null;
      spot(x + side * 2, y + 3);
      o.want[hand0] = [side * 4, -47];
      if (m.t > 34) o.open = 1;
    } else if (m.t < 78) {                    // et tout retombe
      const q = (m.t - 46) / 32;
      spot(Math.sin(q * 9) * 2.2, mix(-47, -19, q * q));
      o.open *= 0.8;
      if (from < 52 && m.t >= 52) o.joy = 1;
    } else if (from < 78) {
      Object.assign(c, { by: null, tried: true, prey: null, vx: rand(-0.6, 0.6), vy: 1 });
      o.joy = 0;
    } else { o.toPitch = 0.9; o.toYaw = 0; o.want.tilt = 0.08; }
    if (m.t > 118) Object.assign(o, { meal: null, act: "shrug", wait: 80, long: 80, tired: 300 });
  }

  /* En l'air, tenu, ou en morceaux. */
  function dangleBones(o, dt) {
    const s = clamp(hand.sweep.x * 0.045, -1, 1), wave = (speed, lag = 0) => Math.sin(time * speed + lag);
    Object.assign(o, { mode: "held", meal: freeMeal(o), goal: null, hop: 0 });
    o.rot += (s - o.rot) * ease(0.12, dt);
    o.want = pose({
      hl: [-13 - 3 * wave(0.013), -46 + 6 * wave(0.017)], hr: [13 + 3 * wave(0.015), -46 + 6 * wave(0.019, 1)],
      fl: [-5 - 12 * o.rot + 2 * wave(0.016), 0], fr: [5 - 12 * o.rot + 2 * wave(0.018), 0],
    });
    o.awe = 1;
    limber(o, dt, 0.25);
  }
  function tumbleBones(o, dt) {
    const y0 = o.y;
    o.mode = "fall";
    o.vy = Math.min(o.vy + G * dt, 16);
    o.x = clamp(o.x + o.vx * dt, 14, W - 14);
    o.y += o.vy * dt;
    o.rot += (0 - o.rot) * ease(0.05, dt);
    o.want = pose({ hl: [-15, -54], hr: [15, -54], fl: [-7, 2], fr: [7, 2] });
    o.awe = 1;
    limber(o, dt, 0.3);
    const s = o.vy > 0 ? landing(o.x, y0, o.y) : null;
    if (!s) return;
    o.y = floorY(s, o.x);
    jostle(s, o.x, 5);
    if (o.vy > 7.2) { shatter(o, o.vx, -2.5); return; }
    Object.assign(o, { mode: "live", s, u: o.x - s.edgeL, vx: 0, vy: 0, rot: 0, act: "fist", wait: 90, long: 90 });
  }
  function scatter(o, dt) {
    const { parts } = o;
    if (o.mode === "apart") {
      for (const [i, b] of parts.entries()) {
        const r = [3, 3, 3, 3, 4, 7, 3, 3, 3, 3, 8.5, 3][i] * o.size;
        if (b.s) { b.x = b.s.edgeL + b.u; b.y = floorY(b.s, b.x) - r + 2; continue; }
        const y0 = b.y + r;
        b.vy += G * dt;
        b.x = clamp(b.x + b.vx * dt, 6, W - 6);
        b.y += b.vy * dt;
        b.rot += b.spin * dt;
        const s = b.vy > 0 ? landing(b.x, y0, b.y + r) : null;
        if (!s) continue;
        b.y = floorY(s, b.x) - r + 2;
        if (b.vy > 1.8) { b.vy *= -0.4; b.vx *= 0.7; b.spin = b.vx * 0.12 + rand(-0.1, 0.1); continue; }
        Object.assign(b, { s, u: b.x - s.edgeL });
        if (i < 10 && i !== 5) b.rot = (Math.round(b.rot / Math.PI - 0.5) + 0.5) * Math.PI + rand(-0.25, 0.25);          // un os se couche
      }
      if (o.t < 118 || parts.some((b) => !b.s && !b.gone)) return;
      const { s } = parts[4], a = parts.slice(0, 10).reduce((q, b) => q + b.x / 10, 0);
      Object.assign(o, { mode: "gather", t: 0, s, act: "idle" });
      const [lo, hi] = edges(o);
      o.u = clamp(a - s.edgeL, lo, hi);
      for (const b of parts) Object.assign(b, { from: [b.x, b.y, b.rot], high: rand(16, 38) });
      return;
    }
    o.x = o.s ? o.s.edgeL + o.u : o.x;
    o.y = o.s ? floorY(o.s, clamp(o.x, 1, W - 1)) + (o.s.el ? 0 : 3) : o.y;
    o.want = pose();
    o.p = pose();
    const goal = solve(o);
    let done = true;
    for (const [i, b] of parts.entries()) {   // chaque os revient à sa place, des pieds au chapeau
      const k = clamp((o.t - PARTS[i][2] * 8 - (i % 2) * 3) / 27, 0, 1), q = smooth(k), turn = goal[i].rot - b.from[2];
      if (k < 1) done = false;
      b.x = mix(b.from[0], goal[i].x, q);
      b.y = mix(b.from[1], goal[i].y, q) - Math.sin(Math.PI * q) * b.high;
      b.rot = b.from[2] + Math.atan2(Math.sin(turn), Math.cos(turn)) * q;
    }
    if (done) Object.assign(o, { mode: o.s ? "live" : "fall", parts: null, act: pick(["fist", "salute", "shrug"]), wait: 96, long: 96, joy: 0.4 });
  }

  /* Le crâne, loin du corps. */
  function takeSkull(o, x, y) {
    const t = solve(o)[10];
    o.skull = { skull: true, owner: o, x: t.x, y: t.y, vx: 0, vy: 0, rot: 0, s: null, u: 0, home: 0, lost: 0, busy: true, grip: clamp(t.y - y, -8, 8) };
    hand.held = o.skull;
    Object.assign(o, { meal: freeMeal(o), goal: null, awe: 1 });
  }
  function moveSkull(o, dt) {
    const k = o.skull;
    if (k === hand.held) {                    // dans la main, il regarde son corps
      Object.assign(k, { home: 0, lost: 0, s: null });
      k.rot += (clamp(hand.sweep.x * 0.04, -0.8, 0.8) - k.rot) * ease(0.14, dt);
      o.awe = Math.max(o.awe, 0.5);
      lookTo(o, o.x, o.y - 40, k);
      turnTo(o, dt);
      if ((o.blink -= dt) < -7) o.blink = 120;
      return;
    }
    if (k.home) {                             // il retrouve ses épaules
      const t = o.parts || !o.s ? null : solve(o)[10];
      if (!t) { k.home = 0; return; }
      if (k.home < 0.01) k.from = [k.x, k.y, Math.atan2(Math.sin(k.rot), Math.cos(k.rot))];
      k.home = Math.min(1, k.home + dt / 30);
      const q = smooth(k.home);
      k.s = null;
      k.x = mix(k.from[0], t.x, q);
      k.y = mix(k.from[1], t.y, q) - Math.sin(Math.PI * q) * 26;
      k.rot = mix(k.from[2], t.rot, q);
      if (k.home === 1) { o.skull = null; Object.assign(o, { act: "salute", wait: 100, long: 100, joy: 1, laugh: 40 }); }
      return;
    }
    const r = 7.6 * o.size;
    if (k.s) {
      if (!surfaces.includes(k.s)) { k.s = null; return; }
      k.vx *= Math.pow(0.955, dt);
      if (Math.abs(k.vx) < 0.05) { k.vx = 0; k.rot += (0 - Math.atan2(Math.sin(k.rot), Math.cos(k.rot))) * ease(0.1, dt); }
      k.u += k.vx * dt;
      k.rot += (k.vx / r) * dt;
      k.x = k.s.edgeL + k.u;
      k.y = floorY(k.s, clamp(k.x, 1, W - 1)) - r + 2;
      if (k.s === ground) {
        const a = big.home + big.R + 18;
        if (k.u < a || k.u > W - 16) { k.u = clamp(k.u, a, W - 16); k.vx *= -0.6; }
      } else if (k.u < 8 || k.u > k.s.edgeR - k.s.edgeL - 8) Object.assign(k, { s: null, vy: 0 });
      return;
    }
    const y0 = k.y + r;
    k.vy += G * dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.rot += (k.vx / r) * 0.7 * dt;
    if (k.x < r || k.x > W - r) { k.x = clamp(k.x, r, W - r); k.vx *= -0.6; }
    const s = k.vy > 0 ? landing(k.x, y0, k.y + r) : null;
    if (!s) return;
    k.y = floorY(s, k.x) - r;
    if (k.vy > 2) { k.vy *= -0.46; k.vx *= 0.8; o.awe = 1; } else Object.assign(k, { s, u: k.x - s.edgeL, vy: 0 });
  }

  /* ---------------- Squelette : dessin ---------------- */
  function putSkull(g, o, x, y, rot, hat) {   // le crâne, et son chapeau s'il l'a encore
    const ha = cackle(o.laugh);
    g.save();
    g.translate(x, y - ha * 1.6);
    g.rotate(rot);
    g.scale(o.size, o.size);
    const open = Math.max(ha, o.open * 0.9, o.awe > 0.4 ? 0.55 : 0);
    drawSkull(g, { yaw: o.yaw, pitch: o.pitch, blink: o.blink, open, joy: Math.min(1, o.joy * 1.4), awe: o.awe });
    if (hat) { g.translate(3 * Math.sin(o.yaw), brim(o)); g.rotate(0.07); stamp(g, hatImage(o.hat)); }
    g.restore();
  }
  function drawBones(g, o) {
    const T = o.parts || solve(o), live = o.mode === "live", idle = live && !o.skull && !o.meal && o.goal === null && !party.on;
    const t = idle && o.act === "juggle" ? tossed(o.long - o.wait) : 0, walk = live && Math.abs(o.p.fl[0] + 3.4) > 1.6;
    for (const [i, [name, side]] of PARTS.entries()) {
      const b = T[i];
      if (name === "skull") {
        if (!o.skull && !b.gone) putSkull(g, o, b.x, b.y - t, b.rot + (t > 1 ? time * 0.012 : 0), t > 1);
        continue;
      }
      if (name === "hat" && (t > 1 || (o.skull && !o.parts))) continue;
      const img = name === "hip" ? hipImage() : name === "ribs" ? ribImage() : name === "hat" ? hatImage(o.hat) : longBone(name);
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.rot);
      g.scale((name === "shin" && walk ? o.way : side || 1) * o.size, o.size);
      stamp(g, img);
      g.restore();
    }
    if (o.act === "xylo" && idle) drawSticks(g, o);
  }
  function drawSticks(g, o) {                 // les baguettes du xylophone
    const at = ([x, y]) => [o.x + x * o.size, o.y + y * o.size];
    g.lineCap = "round";
    for (const h of [o.p.hl, o.p.hr]) {
      const [x, y] = at([h[0] * 1.08, h[1] - 1]), [u, v] = at([h[0] * 0.24, h[1] + 3.4]);
      g.strokeStyle = "#8a4a2c";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(u, v);
      g.stroke();
      g.fillStyle = "#ff8a3c";
      disc(g, u, v, 2.1);
    }
  }
  function drawFree(g, k) { putSkull(g, k.owner, k.x, k.y, k.rot, true); }
  /* ---------------- Bonbons : dessin ---------------- */
  const SWEETS = [["#ff9a3c", "#fff3e0"], ["#9a6cf0", "#a6e85f"], ["#f0648c", "#ffffff"], ["#5cc8a8", "#fff3e0"]];
  const sweetImage = (kind) => image("bonbon " + kind, 34, 34, 17, 17, (g) => {
    if (kind < 4) {                           // une papillote
      const [a, b] = SWEETS[kind];
      for (const side of [-1, 1]) {
        g.fillStyle = tint(a, [60, 20, 70], 0.16);
        softPath(g, [[side * 4, -1.4], [side * 8, -4.4], [side * 12.4, -5.4], [side * 11, -1.8], [side * 12.8, 0.6], [side * 11, 2.4], [side * 12, 5.4], [side * 7.6, 4], [side * 4, 1.4]]);
        g.fill();
        g.strokeStyle = b;
        g.globalAlpha = 0.6;
        g.lineWidth = 0.7;
        g.beginPath();
        for (const y of [-3, 0, 3]) { g.moveTo(side * 5.4, y * 0.3); g.lineTo(side * 10.6, y); }
        g.stroke();
        g.globalAlpha = 1;
      }
      g.fillStyle = a;
      disc(g, 0, 0, 6.2);
      g.save();
      g.clip();
      g.fillStyle = b;
      for (let i = 0; i < 6; i++) {           // ses rayures tournent
        const t = (i / 6) * TAU, at = (a, r) => [Math.cos(t + a) * r, Math.sin(t + a) * r];
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(...at(0, 3), ...at(0.3, 6), ...at(0.8, 8));
        g.lineTo(...at(1.32, 8));
        g.bezierCurveTo(...at(0.9, 6), ...at(0.52, 3), 0, 0);
        g.fill();
      }
      g.restore();
    } else if (kind === 4) {                  // un grain de maïs
      const shape = mirror([[0, -8], [2.6, -6.4], [5.6, 1.6], [6.2, 5], [4.4, 7], [0, 7.4]]);
      g.fillStyle = "#ffd04e";
      softPath(g, shape);
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = "#ff8f35";
      g.fillRect(-9, -9, 18, 11.6);
      g.fillStyle = "#fff6e6";
      g.fillRect(-9, -9, 18, 5.4);
      g.restore();
    } else {                                  // une sucette
      g.fillStyle = "#f7efe4";
      g.fillRect(-0.9, 4, 1.8, 12);
      g.fillStyle = "#8f5cf0";
      disc(g, 0, -2, 7.6);
      g.strokeStyle = "#ffb04a";
      g.lineWidth = 2;
      g.lineCap = "round";
      g.beginPath();
      for (let i = 0; i <= 60; i++) { const t = (i / 60) * TAU * 2.1, r = 0.3 + i * 0.108; g.lineTo(Math.cos(t) * r, -2 + Math.sin(t) * r); }
      g.stroke();
    }
    shadeOn(g, CHALK.sweet, -8, -9, 16, 17);
    g.fillStyle = "rgba(255,255,255,0.5)";
    if (kind !== 4) disc(g, -2.4, kind === 5 ? -5.2 : -3, 1.7, 1, -0.7);
  }, 2);

  /* ---------------- Bonbons ----------------
     Un clic dans le vide en lance une poignée ; un appui long, une pluie. Les habitués de la
     page viennent les manger. */
  const sweets = [];
  function candy(x, y, vx, vy, kind = Math.floor(rand(0, 6))) {
    if (sweets.length > 44) sweets.shift();
    const o = {
      sweet: true, kind, x, y, vx, vy, rot: rand(0, TAU), spin: rand(-0.2, 0.2), s: null, u: 0, size: 0.2, life: rand(1500, 2300),
      busy: true, prey: null, by: null, tried: false,
    };
    sweets.push(o);
    return o;
  }
  function tap(x, y) {
    for (let i = -1; i < 2; i++) candy(x, y, i * 1.7 + rand(-0.5, 0.5), rand(-6.4, -4.8));
    for (let i = 0; i < 8; i++) spark(x, y, rand(-2, 2), rand(-3, 0.4), rand(16, 30), 1.3, pick(["#ffb35c", "#c79bff", "#b6f07a"]));
    Object.assign(lure, { x, y, at: time });
  }
  function moveSweets(dt) {
    for (let i = sweets.length - 1; i >= 0; i--) {
      const o = sweets[i];
      o.size += ((o.life > 30 ? 1 : 0) - o.size) * ease(0.2, dt);
      if (o === hand.held) { o.life = Math.max(o.life, 900); continue; }
      if (o.by) continue;                     // quelqu'un le tient
      if ((o.life -= dt) <= 0 || (o.s && !surfaces.includes(o.s))) { sweets.splice(i, 1); continue; }
      if (o.s) {
        o.x = o.s.edgeL + within(o);
        o.y = floorY(o.s, o.x) - 5;
        o.busy = o.size < 0.98 || o.life < 40;
        continue;
      }
      const y0 = o.y + 5;
      o.busy = true;
      o.vy = Math.min(o.vy + G * 0.86 * dt, 13);
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.rot += o.spin * dt;
      if (o.x < 8 || o.x > W - 8) { o.x = clamp(o.x, 8, W - 8); o.vx *= -0.6; }
      const s = o.vy > 0 ? landing(o.x, y0, o.y + 5) : null;
      if (!s) continue;
      o.y = floorY(s, o.x) - 5;
      if (o.vy > 2) { o.vy *= -0.42; o.vx *= 0.75; o.spin = o.vx * 0.12; } else Object.assign(o, { s, u: o.x - s.edgeL, vx: 0, vy: 0, rot: o.kind === 4 ? 0.2 : o.rot });
    }
  }
  function nearest(o, reach, ok = () => true) {           // le bonbon le plus proche, que personne d'autre ne vise
    let best = null;
    for (const c of sweets) {
      const d = Math.hypot(c.x - o.x, c.y - o.y);
      if (d < reach && c.life > 60 && (!c.prey || c.prey === o) && ok(c)) { best = c; reach = d; }
    }
    return best;
  }
  function gobble(o, c) {                     // avalé
    const i = sweets.indexOf(c);
    if (i < 0) return;
    sweets.splice(i, 1);
    if (hand.held === c) letGo();
    for (let n = 0; n < 5; n++) spark(c.x, c.y, rand(-1.4, 1.4), rand(-1.8, 0.4), rand(10, 20), 1.2, SWEETS[c.kind % 4][0]);
  }
  function drawSweet(g, o) {
    g.save();
    g.translate(o.x, o.y);
    g.rotate(o.rot);
    g.scale(o.size * 0.92, o.size * 0.92);
    stamp(g, sweetImage(o.kind));
    g.restore();
  }

  /* ---------------- Fumée ----------------
     Une bougie qu'on éteint : une volute qui monte, s'élargit et se dissipe. */
  const wisps = [];
  function puff(x, y, n = 5) {
    for (let i = 0; i < n; i++) soon(i * 3, () => {
      if (wisps.length < 60) wisps.push({ x: x + rand(-1.5, 1.5), y, vx: rand(-0.15, 0.15), vy: -rand(0.5, 1), r: rand(1.6, 2.6), life: 1 });
    });
  }
  function moveWisps(dt) {
    for (let i = wisps.length - 1; i >= 0; i--) {
      const w = wisps[i];
      if ((w.life -= 0.014 * dt) <= 0) { wisps.splice(i, 1); continue; }
      w.vx += (noise(w.x * 0.03, w.y * 0.03 + time * 0.0006) - 0.5) * 0.06 * dt + (breeze(w.x) * 0.1 + gust.x * 0.03 * swept(w.x, w.y, 40)) * dt;
      w.vx *= Math.pow(0.97, dt);
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.r += 0.1 * dt;
    }
  }
  const wispImage = () => image("fumée", 40, 40, 20, 20, (g) => {              // une bouffée aux bords doux
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 20);
    for (const [at, a] of [[0, 0.42], [0.35, 0.3], [0.7, 0.09], [1, 0]]) fill.addColorStop(at, `rgba(214,206,236,${a})`);
    g.fillStyle = fill;
    g.fillRect(-20, -20, 40, 40);
  }, 1);
  function drawWisps(g) {
    if (!wisps.length) return;
    const soft = wispImage();
    for (const w of wisps) {
      const r = w.r * 1.9;
      g.globalAlpha = w.life * Math.min(1, (1 - w.life) * 8);
      g.drawImage(soft, w.x - r, w.y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
  }
  /* ---------------- Sorcière : dessin ----------------
     Elle vole vers la droite. L'origine est le manche, sous elle ; t fait onduler ce qui flotte. */
  const broomImage = () => image("balai", 108, 26, 60, 13, (g) => {
    g.lineCap = "round";
    for (const [color, w, y] of [["#6b4029", 3.1, 0.3], ["#a56a41", 1.7, -0.4]]) {
      g.strokeStyle = color;
      g.lineWidth = w;
      curve(g, [[-34, 1 + y], [-8, 1.6 + y], [20, 0.4 + y], [44, -2 + y]]);
    }
    g.fillStyle = "#c98f45";
    softPath(g, [[-32, -3], [-38, -6.4], [-50, -8.6], [-58, -7], [-56, -3.4], [-59, 0], [-56, 3.4], [-58, 7.6], [-49, 8.8], [-38, 7.4], [-32, 4.6]]);
    g.fill();
    g.strokeStyle = "#8d5a2a";
    g.lineWidth = 0.9;
    g.beginPath();
    for (const [y, Y] of [[-2, -6.6], [-0.6, -3.8], [0.8, 0], [2, 3.6], [3.4, 6.8]]) { g.moveTo(-35, y); g.quadraticCurveTo(-44, (y + Y) / 2 + (Y > 0 ? 1 : -1), -54, Y); }
    g.stroke();
    g.strokeStyle = "#ff8f3c";
    g.lineWidth = 1.7;
    for (const [x, y, Y] of [[-34.4, -3, 4.6], [-37, -4.6, 6]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, Y); g.stroke(); }
    shadeOn(g, CHALK.leaf, -59, -9, 104, 18);
  }, 2);
  const witchHat = () => image("chapeau pointu", 60, 48, 34, 38, (g) => {        // l'origine est le milieu du bord
    g.fillStyle = "#33245a";
    disc(g, 0, 1, 19, 4.6, -0.06);
    g.fillStyle = "#4e3a82";
    disc(g, 0, 0, 19, 4, -0.06);
    softPath(g, [[-10.6, -0.4], [-9.6, -8], [-9, -17], [-13, -25], [-22, -29.4], [-29, -27.6], [-31, -25], [-24.6, -33], [-13, -35.4], [-2.6, -29], [4, -17], [9, -6], [10.6, -0.6], [0, 2.2]]);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = "#ff8f3c";
    softPath(g, [[-14, -6.6], [0, -4], [14, -7.4], [14, -1], [0, 2.4], [-14, 0]]);
    g.fill();
    g.strokeStyle = "#6d57aa";
    g.lineWidth = 1.6;
    g.lineCap = "round";
    curve(g, [[-7.6, -9], [-6.6, -18], [-11, -26.6]]);
    curve(g, [[-1, -9.6], [-2, -19], [-9, -29]]);
    g.restore();
    g.strokeStyle = "#ffe08a";
    g.lineWidth = 1.5;
    g.strokeRect(-1.4, -5.6, 5.2, 4.8);
    shadeOn(g, CHALK.bat, -20, -36, 40, 42);
  }, 2);
  const witchBody = () => image("robe", 60, 48, 28, 28, (g) => {
    g.lineCap = g.lineJoin = "round";
    for (const [x, y, X, Y] of [[3, 2, 9, 14], [-1, 3, 1, 15]]) {        // les jambes et leurs bas rayés
      g.strokeStyle = "#f6efe4";
      g.lineWidth = 3.6;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(X, Y);
      g.stroke();
      g.strokeStyle = "#e8622d";
      g.lineCap = "butt";
      g.setLineDash([2.2, 2.2]);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(X, Y);
      g.stroke();
      g.setLineDash([]);
      g.lineCap = "round";
      g.fillStyle = "#33245a";
      softPath(g, [[X - 3.4, Y - 1.4], [X + 2, Y - 1.6], [X + 7, Y + 0.8], [X + 11, Y - 2.6], [X + 10, Y + 2.4], [X + 5, Y + 4.4], [X - 3, Y + 4]]);
      g.fill();
      g.fillStyle = "#ffe08a";
      disc(g, X + 1.4, Y + 0.6, 1.3);
    }
    g.fillStyle = "#6a4aa4";
    softPath(g, [[-2, -21], [6, -20], [9.4, -13], [9, -5], [13, 2], [14.6, 6.6], [4, 8.4], [-8, 8], [-16, 4], [-12, -2], [-8, -10], [-6, -17]]);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = "#543888";
    g.lineWidth = 1.3;
    curve(g, [[2, -8], [4, 0], [9, 7]]);
    curve(g, [[-4, -8], [-4, 0], [-3, 8]]);
    g.fillStyle = "#ff8f3c";
    softPath(g, [[-11, -9.4], [0, -7.6], [11, -10], [11, -7], [0, -4.8], [-12, -6.4]]);
    g.fill();
    g.restore();
    shadeOn(g, CHALK.bat, -14, -22, 30, 30);
  }, 2);
  function drawWitch(g, { t = 0, yaw = 0, pitch = 0, blink = 9, joy = 0 }) {
    const wave = (k, lag) => Math.sin(t * 0.16 - lag) * k, skin = "#bcd99c", ink = "#2b1a3d";
    g.fillStyle = "#442f73";                  // la cape
    softPath(g, [
      [3, -22], [-8, -19 + wave(1, 0.6)], [-20, -17 + wave(2.6, 1.4)], [-33, -17 + wave(4.6, 2.2)], [-30, -11 + wave(4.6, 2.4)],
      [-34, -5 + wave(5, 2.7)], [-22, -5 + wave(3, 1.8)], [-10, -4 + wave(1, 1)], [2, -10],
    ]);
    g.fill();
    stamp(g, broomImage());
    drawCat(g, t);
    stamp(g, witchBody());
    g.save();
    g.translate(8, -28 + wave(0.7, 0));
    const hair = (dy, k, color) => {
      g.fillStyle = color;
      softPath(g, [
        [2, -5], [-7, -6], [-13, dy], [-20, 3 + dy + wave(k, 0.9)], [-29, 3 + dy + wave(k * 1.8, 1.8)], [-22, 7 + dy + wave(k, 1.2)],
        [-26, 11 + dy + wave(k * 1.6, 1.9)], [-16, 9 + dy + wave(k * 0.6, 0.8)], [-7, 9], [0, 7],
      ]);
      g.fill();
    };
    hair(1.4, 1.8, "#c24d24");
    hair(-1, 2, "#ee7434");
    g.fillStyle = skin;
    disc(g, 0, 0, 9.4, 9);
    const at = (l, a) => [9 * Math.sin(l + yaw), 8.4 * Math.sin(a + pitch * 0.2), Math.max(0.15, Math.cos(l + yaw))];
    for (const side of [-1, 1]) {
      const [cx, cy, ck] = at(side * 0.74, 0.4);
      g.fillStyle = "rgba(240,110,130,0.45)";
      disc(g, cx, cy, 2 * ck, 1.4);
      const [x, y, k] = at(side * 0.4, 0.13);
      if (blink < 0 || joy > 0.5) {
        g.strokeStyle = ink;
        g.lineWidth = 1.2;
        g.beginPath();
        if (joy > 0.5) g.arc(x, y + 1, 2, Math.PI + 0.3, TAU - 0.3); else g.arc(x, y - 0.6, 2, 0.3, Math.PI - 0.3);
        g.stroke();
        continue;
      }
      g.fillStyle = "#fffaf0";
      disc(g, x, y, 2.4 * k, 2.8);
      g.fillStyle = ink;
      disc(g, x + 0.7 * Math.sin(yaw), y + 0.95 * Math.sin(pitch), 1.5 * k, 1.8);
      g.fillStyle = "#ffffff";
      disc(g, x - 0.5 + 0.7 * Math.sin(yaw), y - 0.7 + 0.95 * Math.sin(pitch), 0.55);
    }
    const [nx, ny] = at(0, 0.34), [mx, my, mk] = at(0, 0.62);
    g.fillStyle = "#9fc07f";
    disc(g, nx + 0.5 * Math.sin(yaw), ny, 1.5, 1.2);
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(mx - 3 * mk, my - 0.8);
    g.quadraticCurveTo(mx, my + 0.6, mx + 3 * mk, my - 0.8);
    g.quadraticCurveTo(mx + 1.6, my + 2.8 + joy, mx, my + 2.8 + joy);
    g.quadraticCurveTo(mx - 1.6, my + 2.8 + joy, mx - 3 * mk, my - 0.8);
    g.fill();
    g.fillStyle = "#ffffff";
    g.fillRect(mx + 0.4, my - 0.2, 1.2, 1.2);
    g.fillStyle = "#ee7434";                  // la frange
    softPath(g, [[-9.4, -1.6], [-8.6, -7], [0, -9.6], [8.6, -7], [9.2, -2.4], [6, -4.6], [2.4, -4], [-1.6, -5], [-5.4, -3.6]]);
    g.fill();
    g.translate(-0.6, -7);
    g.rotate(-0.12 + wave(0.02, 0.4));
    stamp(g, witchHat());
    g.restore();
    g.lineCap = g.lineJoin = "round";         // le bras, qui tient le manche
    for (const [color, w, pts] of [["#7d5cba", 5, [[5, -16], [11, -9], [17, -3.4]]], [skin, 3.4, [[17.4, -3], [18.6, -1.6], [19.4, -0.8]]]]) {
      g.strokeStyle = color;
      g.lineWidth = w;
      curve(g, pts);
    }
    g.fillStyle = skin;
    disc(g, 19.6, -0.4, 2.6, 2.3);
  }
  function drawCat(g, t) {                    // le chat noir, à l'arrière du balai
    const ink = "#241a38", sway = Math.sin(t * 0.11);
    g.save();
    g.translate(-24, 0);
    g.strokeStyle = g.fillStyle = ink;
    g.lineCap = "round";
    g.lineWidth = 2.6;
    curve(g, [[-4, -1.6], [-9, -4], [-11 + sway * 1.6, -10], [-8 + sway * 3, -14.6]]);
    softPath(g, mirror([[0, -11], [3.4, -9.6], [5.6, -3], [5.2, 0.6], [0, 1]]));
    g.fill();
    softPath(g, mirror([[0, -18.4], [3, -18.2], [5.4, -21.8], [6.4, -15.4], [5, -11], [0, -9.8]]));
    g.fill();
    g.fillStyle = "#ffd65c";
    for (const side of [-1, 1]) disc(g, side * 2.5 + 0.7, -14.4, 1.5, 1.7);
    g.fillStyle = ink;
    for (const side of [-1, 1]) disc(g, side * 2.5 + 1.1, -14.4, 0.55, 1.3);
    g.fillStyle = "#e58aa6";
    disc(g, 0.8, -12.3, 0.7, 0.5);
    g.restore();
  }

  /* ---------------- Sorcière : vie ----------------
     De temps en temps, elle traverse le ciel, derrière la page, et livre une citrouille. Un clic,
     et elle fait un looping en semant des bonbons. */
  const witch = {
    witch: true, fixed: true, hand: "tap", on: false, x: 0, y: 0, px: 0, py: 0, base: 0, way: 1, t: 0, next: 460, rot: 0, loop: 0, size: 1,
    joy: 0, yaw: 0, pitch: 0, blink: 90, load: null,
  };
  const dust = [];                            // la poussière d'étoiles qu'elle laisse
  function flyBy() {
    const way = pick([-1, 1]), size = W > 760 ? 1 : 0.74;
    let load = { x: rand(0.3, 0.7) * W, sweets: true };
    if (gourds.length < (W > 760 ? 9 : 5)) for (let i = 0; i < 16 && load.sweets; i++) {                // où déposer une citrouille ?
      const x = rand(0.12, 0.9) * W, s = landing(x, 60, 1e9);
      if (!s || x > corner() - 30 || floorY(s, x) < 210 || taken(s, x - s.edgeL, 46)) continue;
      if (!s.el || (s.cap >= 14 && x - s.edgeL > 34 && s.edgeR - x > 34 && clear(s, x - s.edgeL, 20, 40))) load = { x };
    }
    Object.assign(witch, { on: true, way, size, x: way > 0 ? -90 : W + 90, base: clamp(H * rand(0.17, 0.27), 110, 260), t: 0, loop: 0, joy: 0, load });
  }
  function moveWitch(dt) {
    const o = witch;
    for (let i = dust.length - 1; i >= 0; i--) {
      const d = dust[i];
      if ((d.life -= dt) <= 0) { dust.splice(i, 1); continue; }
      d.vy += 0.012 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }
    if (!o.on) { if ((o.next -= dt) <= 0) flyBy(); return; }
    o.t += dt;
    o.joy = Math.max(0, o.joy - 0.012 * dt);
    const speed = clamp(W / 480, 1.5, 3.4) * (o.loop ? 0.55 : 1), from = o.x;
    o.x += o.way * speed * dt;
    o.y = o.base + Math.sin(o.t * 0.022) * 22;
    let rot = Math.cos(o.t * 0.022) * 0.13 - 0.04, up = 0, side = 0;
    if (o.loop) {
      o.loop = Math.min(1, o.loop + dt / 74);
      const a = smooth(o.loop) * TAU;
      side = Math.sin(a) * 54 * o.way;
      up = (1 - Math.cos(a)) * 54;
      rot -= a;
      if (o.loop === 1) o.loop = 0;
    }
    o.px = o.x + side;
    o.py = o.y - up;
    o.rot = rot;
    gaze(o, dt, o.px + o.way * 8, o.py - 28);
    if (dust.length < 60 && Math.random() < 0.6 * dt) {
      const [x, y] = [o.px - o.way * 50 * o.size * Math.cos(rot), o.py - 50 * o.size * Math.sin(rot) + rand(-6, 8)];
      dust.push({ x, y, vx: -o.way * rand(0, 0.5), vy: rand(-0.2, 0.3), life: rand(30, 70), size: rand(0.8, 2.2), color: pick(["#ffd978", "#ffb35c", "#c9a6ff"]) });
    }
    if (o.load && (o.x - o.load.x) * (from - o.load.x) <= 0) {
      if (o.load.sweets) for (let i = 0; i < 5; i++) soon(i * 5, () => candy(o.px, o.py + 14, o.way * rand(0.2, 1.8), rand(-2, 1)));
      else sprout({ x: o.load.x, y: o.py + 26, vy: 1, size: 0.4, soft: true, peak: 0, wait: 170, spin: rand(-0.04, 0.04) });
      o.load = null;
      o.joy = 1;
    }
    if (o.x < -120 || o.x > W + 120) Object.assign(o, { on: false, next: rand(2300, 4200) });
  }
  function cheerWitch() {
    Object.assign(witch, { joy: 1, loop: witch.loop || 0.001 });
    for (let i = 0; i < 6; i++) soon(8 + i * 8, () => candy(witch.px, witch.py + 10, rand(-1.5, 1.5), rand(-2, 0)));
  }
  function drawWitchAll(g) {
    for (const d of dust) { g.globalAlpha = Math.min(1, d.life / 26); g.fillStyle = d.color; star(g, d.x, d.y, d.size * 1.5); }
    g.globalAlpha = 1;
    if (!witch.on) return;
    g.save();
    g.translate(witch.px, witch.py);
    g.scale(witch.way * witch.size, witch.size);
    g.rotate(witch.rot);
    drawWitch(g, { ...witch, yaw: 0.8 * clamp(witch.yaw * witch.way, -0.5, 0.9) + 0.12 });
    g.restore();
  }
  function star(g, x, y, r) {                 // un éclat à quatre branches
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, q = i % 2 ? r * 0.36 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.fill();
  }
  /* ---------------- Pierres tombales ---------------- */
  const stoneImage = (n) => image("tombe " + n, 50, 60, 25, 54, (g) => {         // l'origine est son pied
    g.fillStyle = "#9791b4";
    const slab = (low) => softPath(g, mirror([[0, -45], [9, -44], [17, -37], [19, -26], [18.4, low], [18, low + 1]]));
    if (n) {                                  // une croix
      softPath(g, mirror([[0, -46.6], [5, -44], [5, -32.6], [15, -33], [16.4, -28], [15, -23], [5, -24], [4.4, -22], [5, 4]]));
    } else slab(4);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = "#b3adcb";                  // le chant, à la lumière
    if (n) { g.fillRect(-16, -33.5, 32, 2); g.fillRect(-5.6, -46, 2, 50); } else { g.lineWidth = 3; g.strokeStyle = "#b3adcb"; slab(6); g.stroke(); }
    g.fillStyle = "#6f8f5a";                  // la mousse
    for (let i = 0; i < 26; i++) {
      g.globalAlpha = rand(0.35, 0.8);
      disc(g, rand(-20, n ? 6 : 2), rand(-9, 5) * (n ? 0.8 : 1), rand(1, 3.4), rand(0.8, 2));
    }
    if (!n) for (let i = 0; i < 12; i++) { g.globalAlpha = rand(0.3, 0.7); disc(g, rand(9, 18), rand(-43, -33), rand(0.8, 2.6), rand(0.6, 1.6)); }
    g.globalAlpha = 1;
    g.strokeStyle = "#625b86";                // une fêlure
    g.lineWidth = 0.9;
    g.lineJoin = "round";
    poly(g, n ? [[5, -29], [1.6, -27.6], [2.4, -24.8], [-1, -22]] : [[19, -20], [13.6, -18.6], [14.4, -14.4], [9.6, -12.6], [10.2, -9.4]], false);
    g.stroke();
    if (!n) {                                 // un crâne gravé
      for (const [color, d] of [["#c3bdd8", 0.7], ["#625b86", 0]]) {
        g.fillStyle = color;
        softPath(g, mirror([[0, -36.6 + d], [5.6, -35.6 + d], [7.4, -30 + d], [5.6, -26.4 + d], [3.6, -25.4 + d], [3.2, -22 + d], [0, -21.6 + d]]));
        g.fill();
      }
      g.fillStyle = "#9791b4";
      for (const side of [-1, 1]) disc(g, side * 2.9, -29.6, 1.9, 2.1);
      poly(g, [[0, -27.4], [0.9, -25.6], [-0.9, -25.6]]);
      g.fill();
    }
    g.restore();
    shadeOn(g, CHALK.stone, -21, -48, 42, 54);
  }, 2);
  /* ---------------- Lune ---------------- */
  const MOON = 66;                            // son rayon
  const moonImage = () => image("lune", 4 * MOON, 4 * MOON, 2 * MOON, 2 * MOON, (g) => {
    const halo = g.createRadialGradient(0, 0, MOON * 0.8, 0, 0, MOON * 2);
    for (const [at, a] of [[0, 0.34], [0.2, 0.17], [0.5, 0.06], [1, 0]]) halo.addColorStop(at, `rgba(255,214,150,${a})`);
    g.fillStyle = halo;
    g.fillRect(-2 * MOON, -2 * MOON, 4 * MOON, 4 * MOON);
    g.save();
    g.fillStyle = "#f4dfae";
    disc(g, 0, 0, MOON);
    g.clip();
    const seas = (u, v) => 0.5 * smooth((noise(u * 1.7 + 7.3, v * 1.7 + 2.1) * 0.62 + noise(u * 4.6 + 3, v * 4.6) * 0.26 + noise(u * 13, v * 13) * 0.12 - 0.46) / 0.24) + grain(u, v);
    g.drawImage(powder([176, 134, 104], seas, 300), -MOON, -MOON, 2 * MOON, 2 * MOON);
    for (let i = 0; i < 13; i++) {            // les cratères
      const t = hash(i, 71) * TAU, q = Math.sqrt(hash(i, 72)) * MOON * 0.88, r = mix(1.6, 5.4, hash(i, 73) ** 2), x = Math.cos(t) * q, y = Math.sin(t) * q;
      g.fillStyle = "rgba(255,246,220,0.6)";
      disc(g, x + r * 0.16, y + r * 0.2, r, r * 0.94);
      g.fillStyle = "rgba(190,148,112,0.55)";
      disc(g, x - r * 0.1, y - r * 0.12, r * 0.84, r * 0.8);
    }
    g.drawImage(chalk(CHALK.moon), -MOON, -MOON, 2 * MOON, 2 * MOON);
    g.restore();
  }, 1);

  /* ---------------- La lune & le cimetière ----------------
     La lune est posée dans la page, derrière tout le reste : elle défile avec elle. */
  const moon = { el: null, key: "" };
  function hangMoon() {
    const top = document.querySelector("#terminal"), nav = document.querySelector(".nav"), wide = W > 760;
    const r = top ? top.getBoundingClientRect() : { right: W * 0.95 }, y0 = top ? pageY(top) : 300, key = [W, H, Math.round(y0)].join();
    if (key === moon.key) return;
    moon.key = key;
    if (!moon.el) {
      const layer = document.createElement("div"), sky = document.getElementById("decor-sky");
      layer.className = "decor-layer";
      Object.assign(layer.style, { zIndex: -1, overflow: "hidden" });          // coupée au bord : elle n'élargit pas la page
      layer.setAttribute("aria-hidden", "true");
      moon.el = moonImage();
      layer.append(moon.el);
      sky.before(layer);                      // les fantômes et la sorcière passent devant
    }
    const k = wide ? clamp((y0 - (nav ? nav.offsetHeight : 60)) / 230, 0.7, 1.25) : 0.62, side = 4 * MOON * k;
    const x = wide ? r.right - 70 * k - 20 : W - 46, y = wide ? Math.max(118 * k + 30, y0 - 84 * k) : 128;
    moon.el.parentNode.style.height = Math.round(y + side / 2) + "px";
    const transform = `translate(${Math.round(x - side / 2)}px, ${Math.round(y - side / 2)}px)`;
    Object.assign(moon.el.style, { width: side + "px", height: side + "px", transform, opacity: wide ? 0.92 : 0.62 });
  }
  const pageY = (el) => { let y = 0; for (; el; el = el.offsetParent) y += el.offsetTop; return y; };

  const tombs = [];
  function digTombs() {
    const spots = W > 1100 ? [[0.34, 0, 1.04], [0.66, 1, 1]] : W > 760 ? [[0.44, 0, 1]] : [[0.62, 0, 0.8]];
    tombs.length = 0;
    for (const [x, kind, size] of spots) tombs.push({ tomb: true, fixed: true, hand: "tap", x: x * W, kind, size, lean: kind ? 0.09 : -0.05, sway: 0, spin: 0 });
  }
  function moveTombs(dt) {
    for (const t of tombs) {
      t.spin = (t.spin - t.sway * 0.09 * dt) * Math.pow(0.9, dt);
      t.sway += t.spin * dt;
      if (Math.abs(t.sway) + Math.abs(t.spin) < 0.002) t.sway = t.spin = 0;
    }
  }
  function drawTombs(g) {
    const up = smooth((ground.age - 20) / 60);
    for (const t of tombs) {
      g.save();
      g.translate(t.x, floorY(ground, t.x) + 6 + (1 - up) * 56);
      g.rotate(t.lean + t.sway);
      g.scale(t.size, t.size);
      stamp(g, stoneImage(t.kind));
      g.restore();
    }
  }

  /* Dans le ciel : ceux qui passent derrière la page. */
  function drawHeavens() {
    const behind = ghosts.filter((o) => !o.front && o !== hand.held && !o.sheet && o.alpha > 0.02);
    let zone = null;
    for (const o of behind) for (const p of o.cloth) zone = union(zone, [p.x - 34, p.y - 34, p.x + 34, p.y + 12]);
    if (witch.on) zone = union(zone, [witch.px - 74, witch.py - 84, witch.px + 74, witch.py + 60]);
    for (const d of dust) zone = union(zone, [d.x - 4, d.y - 4, d.x + 4, d.y + 4]);
    paintSky(zone, (g) => { drawWitchAll(g); for (const o of behind) drawGhost(g, o); });
  }

  /* ---------------- La nuit d'Halloween ---------------- */
  const visit = { age: 0 }, party = { on: false, t: 0, long: 1050 };
  /* Les dessins de chacun se fabriquent un par un, avant son arrivée : rien ne saccade quand il paraît. */
  const prepare = () => [
    () => gourdImage(1), () => chalk(CHALK.white), () => gourdImage(2), () => chalk(CHALK.sheet), () => chalk(CHALK.bone), skullImage, jawImage, ribImage, hipImage, ...Object.keys(LONG).map((kind) => () => longBone(kind)),
    () => hatImage(0), spiderBody, broomImage, witchHat, witchBody, () => chalk(CHALK.sweet), ...[0, 1, 2, 3, 4, 5].map((kind) => () => sweetImage(kind)),
    wispImage, seedImage, knifeImage, ...[1, 2, 3].map((n) => () => hatImage(n)),
  ].forEach((make, i) => soon(i * 4, make));
  function direct(dt) {
    const was = visit.age, at = (t) => was < t && visit.age >= t;
    visit.age += dt;
    if (at(1)) chalk(CHALK.rind);
    if (at(5)) gourdImage(0);
    if (at(9)) shellImage();
    if (at(20)) digTombs();
    if (at(24)) prepare();
    if (at(120)) for (let i = 0; i < (W > 760 ? 2 : 1); i++) {
      haunt({ x: i ? W * 0.93 : W * (W > 760 ? 0.07 : 0.86), y: H * (0.42 + 0.14 * i), calm: 420 + 500 * i });
    }
    if (at(210)) raise({ u: clamp(W * 0.42, big.home + big.R + 60, corner() - 40) });
    if (!party.on) return;
    party.t += dt;
    const beat = Math.floor(party.t / BEAT);
    if (beat !== party.beat) {                // tout le monde en rythme
      party.beat = beat;
      for (const o of gourds) {
        if (!o.s || o === hand.held) continue;
        o.laugh = Math.max(o.laugh, 16);
        if (Math.random() < 0.3) sing(o.x, o.y - 14);
      }
      if (big.side.holes) { big.laugh = Math.max(big.laugh, 16); sing(big.x + rand(10, 40), big.y - rand(10, 40)); }
    }
    if (party.t < 420 && Math.random() < (W > 760 ? 0.09 : 0.05) * dt) candy(rand(0.04, 0.96) * W, -16, rand(-0.6, 0.6), rand(0, 2));
    if (party.t < party.long) return;
    party.on = false;
    for (const b of bats) b.left = Math.min(b.left, rand(60, 240));
  }
  function celebrate() {                      // la grosse citrouille est finie : la danse des squelettes
    big.laugh = 120;
    big.stir = 1;
    for (let i = 0; i < 7; i++) soon(i * 6, () => candy(big.x + rand(-6, 14), big.y + big.V * 0.3, rand(1, 6), rand(-8, -4)));
    for (const o of gourds) soon(Math.abs(o.x - big.x) * 0.06 + 10, () => {    // de proche en proche, tout s'allume
      if (!gourds.includes(o)) return;
      if (!o.on) light(o, true);
      o.laugh = 80;
    });
    if (party.on) return;
    Object.assign(party, { on: true, t: 0, beat: -1 });
    watch(W / 2, H * 0.7);
    squall(1, 1);
    for (const b of bats) soon(rand(10, 90), () => wakeBat(b, party.long));
    for (let i = 0; i < (W > 1100 ? 3 : W > 760 ? 2 : 1); i++) soon(30 + i * 26, () => {
      const [a, b] = [big.home + big.R + 40, corner() - 20], n = W > 1100 ? 4 : W > 760 ? 3 : 2;
      raise({ guest: true, hat: i + 1, u: clamp((a + b) / 2 + (i + 1 - (n - 1) / 2) * 58, a, b) });
    });
  }
  const notes = [];                           // la musique : des notes qui montent en se balançant
  const TUNES = ["#ffb35c", "#c9a6ff", "#8fe3c0", "#ffd978"];
  function sing(x, y) {
    if (notes.length < 24) notes.push({ x, y, u: x, vy: rand(0.5, 0.9), t: 0, life: rand(70, 110), kind: Math.random() < 0.4 ? 1 : 0, color: pick(TUNES), seed: rand(0, 9) });
  }
  function moveNotes(dt) {
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      n.t += dt;
      n.y -= n.vy * dt;
      n.x = n.u + 7 * Math.sin(n.t * 0.06 + n.seed) * Math.min(1, n.t / 30);
      if (n.t > n.life) notes.splice(i, 1);
    }
  }
  function drawNotes(g) {
    for (const n of notes) {
      const k = pop(Math.min(1, n.t / 14)), two = n.kind ? 6.4 : 0;
      g.save();
      g.globalAlpha = clamp((n.life - n.t) / 28, 0, 1);
      g.translate(n.x, n.y);
      g.rotate(0.2 * Math.sin(n.t * 0.06 + n.seed));
      g.scale(k, k);
      g.fillStyle = g.strokeStyle = n.color;
      g.lineWidth = 1.3;
      g.lineCap = g.lineJoin = "round";
      for (const x of two ? [0, two] : [0]) {
        disc(g, x, 0, 2.5, 1.9);
        g.beginPath();
        g.moveTo(x + 2.1, -0.4);
        g.lineTo(x + 2.1, -9);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(2.1, -9);
      if (two) { g.lineWidth = 2.2; g.lineTo(two + 2.1, -9); } else g.quadraticCurveTo(5.8, -8, 5, -4.4);
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
  }
  function startle(x, y, reach) {             // un grand bruit
    for (const b of bats) if (Math.hypot(b.x - x, b.y - y) < reach * 1.3) wakeBat(b, rand(260, 520));
    if (spider.on && spider.mode === "hang" && Math.hypot(spider.x - x, spider.y - y) < reach) { spider.fear = 200; spider.goal = 12; }
    for (const o of ghosts) if (o.mode === "roam" && Math.hypot(o.x - x, o.y - y) < reach) Object.assign(o, { mode: "shy", left: 130 });
  }

  /* ---------------- Souris & doigt ---------------- */
  function thingAt(x, y) {
    let best = null, near = 1;
    const aim = (o, dx, dy, k = 1) => { const d = Math.hypot(dx, dy); if (d < 1 && d * k < near) { best = o; near = d * k; } };
    for (const o of crew) {
      if (o.skull) aim(o.skull, (x - o.skull.x) / 13, (y - o.skull.y) / 13, 0.4);
      if (o.mode === "live" || o.mode === "fall") aim(o, (x - o.x) / (15 * o.size), (y - o.y + 33 * o.size) / (38 * o.size), 0.7);
    }
    for (const o of sweets) if (o.life > 40 && !o.by) aim(o, (x - o.x) / 12, (y - o.y) / 11, 0.75);
    for (const o of ghosts) {
      if (o.sheet) aim(o.sheet, (x - o.sheet.mid[0]) / 22, (y - o.sheet.mid[1]) / 18, 0.8);
      else if (o.alpha > 0.2 && Math.abs(x - o.x) < 40 && (o.front || !covered(x, y))) aim(o, (x - o.x) / (19 * o.size), (y - o.y - 9 * o.size) / (29 * o.size), 0.9);
    }
    for (const b of bats) aim(b, (x - b.x) / 14, (y - b.y) / 17, 0.8);
    if (spider.on) aim(spider, (x - spider.x) / 17, (y - spider.y) / 15, 0.8);
    for (const o of gourds) aim(o, (x - o.x) / (GR * o.size + 3), (y - o.y + 2) / (GV * o.size + 6), 0.9);
    if (best) return best;
    if (witch.on && Math.abs(x - witch.px) < 50 && Math.abs(y - witch.py + 20) < 46 && !covered(x, y)) return witch;
    const dx = x - big.x, dy = y - big.y;
    if (big.age > 60 && big.spin === 1) {
      if (Math.abs(dx / big.R) ** 2.4 + Math.abs(dy / big.V) ** 2.4 < 1) return big;
      if (Math.abs(dx) < 15 && dy < 0 && dy > -big.V * 1.45) return stemOf;
    }
    return tombs.find((t) => ground.age > 90 && Math.abs(x - t.x) < 18 * t.size && y > H - 12 - 44 * t.size) || null;
  }
  function grab(o, x, y) {
    o.grip = clamp(o.y - y, -14, 14);         // là où on l'a pris
    if (o.big) grabLantern(x, y);
    else if (o.bones) {                       // par le crâne, il se détache ; ailleurs, tout vient avec
      if (!o.skull && y < o.y - 43 * o.size) { o.s = o.was; takeSkull(o, x, y); } else o.grip = clamp(o.y - y, 12, 58);
    } else if (o.skull) o.home = 0;
    else if (o.sweet) Object.assign(o, { prey: null, tried: false });
    else if (o.ghost) o.prey = null;
    else if (o.bat) { o.mode = "fly"; o.left = 500; o.grip = 0; }
  }
  function poke(o) {                          // un clic ou un appui
    if (o.big) pokeLantern();
    else if (o.stem) turnLantern();
    else if (o.gourd) light(o, !o.on);
    else if (o.bones && o.skull) {            // un clic sur le crâne : il salue
      Object.assign(o, { skull: null, mode: "live", act: "salute", wait: 100, long: 100, laugh: 56, joy: 1, goal: null });
    }
    else if (o.bones) { if (!o.s) o.s = o.was; shatter(o); }
    else if (o.skull) Object.assign(o, { s: null, vx: rand(-2, 2), vy: -5 });
    else if (o.ghost) { if (!o.sheet) Object.assign(o, { mode: "boo", left: 54, awe: 1 }); }
    else if (o.bat) wakeBat(o);
    else if (o.spider) Object.assign(o, { joy: 90, goal: Math.min(longest() * 1.2, o.len + 40), wait: 160, left: 60 });
    else if (o.sweet) Object.assign(o, { s: null, vx: rand(-1.6, 1.6), vy: -6 });
    else if (o.tomb) { o.spin += 0.05 * pick([-1, 1]); kick(o.x, 3); startle(o.x, H, 200); }
    else if (o.witch) cheerWitch();
  }
  function drop(o, vx, vy) {
    if (o.big) { dropLantern(); return; }
    Object.assign(o, { vx, vy });
    if (o.gourd) Object.assign(o, { still: false, peak: o.y, spin: vx * 0.02 });
    if (o.bones) o.mode = "fall";
    if (o.owner && o.cloth) Object.assign(o, { vx: vx * 0.7, vy: 0, y: o.y + 8 });
    if (o.ghost) Object.assign(o, { mode: "giggle", left: 70 });
  }
  let rained = 0, wet = false;
  function hold(dt) {
    carry(dt);
    const { held, sweep, void: press } = hand;
    if (held && (held.gourd || held.sweet)) { // il se balance au bout des doigts
      const rot = Math.atan2(Math.sin(held.rot), Math.cos(held.rot));
      held.rot = rot + (clamp(sweep.x * 0.035, -0.8, 0.8) - rot) * ease(0.13, dt);
    }
    if (press && !wet && press.far > 6) hand.void = null;                      // il sélectionne du texte
    const rain = !!hand.void && performance.now() - press.at > 260;            // un appui long : une fontaine de bonbons
    if (rain !== wet) soak(rain);
    if (!rain || !ptr.inside || (rained -= dt) > 0) return;
    rained = 4;
    candy(ptr.x, ptr.y, rand(-2.6, 2.6), rand(-8, -5));
    Object.assign(lure, { x: ptr.x, y: ptr.y, at: time });
  }

  function soak(on) {                         // pendant l'averse, promener la souris ne sélectionne pas la page
    wet = on;
    if (on) getSelection().removeAllRanges();
    const { style } = document.documentElement;
    style.userSelect = style.webkitUserSelect = on ? "none" : "";
  }

  /* ---------------- À chaque image ---------------- */
  let beats = 0, wait = 0;                    // pas de 1/60 s à faire ; attente entre deux dessins d'une bougie
  function resize(w, h, wider) {
    W = w;
    H = h;
    grow();
    if (tombs.length) digTombs();
    if (!wider) return;
    for (const o of crew) if (o.s === ground) o.u = clamp(o.u, 0, W - 30);
    for (const b of bats) if (b.x > W + 60) b.x = W;
  }
  function place(s, dt) {
    s.wide = s.edgeR - s.edgeL;
    if (s.el && s.el.offsetWidth !== s.dressed) dress(s);
    if (s.live && s.alpha > 0.5) s.age += dt;
    if (!s.stocked && s.age > 50) stock(s);
  }
  function step(dt, now) {
    time = now;
    wait = 50 * stage.patience(dt, now);
    feel(dt);
    if (gust.speed > 0 && stage.FINE) Object.assign(lure, { x: ptr.x, y: ptr.y, at: time });
    blow(dt);
    tick(dt);
    hangMoon();
    direct(dt);
    hold(dt);
    moveLantern(dt);
    moveGourds(dt);
    moveSweets(dt);
    moveLeaves(dt);
    moveBones(dt);
    moveGhosts(dt);
    moveBats(dt);
    moveSpider(dt);
    moveWitch(dt);
    moveTombs(dt);
    moveWisps(dt);
    moveNotes(dt);
    moveSparks(dt);
    for (beats = Math.min(beats + dt, 4); beats >= 1; beats--) {
      for (const s of surfaces) if (s.web && s.live && s.age > s.web.born) moveWeb(s);
      for (const o of ghosts) ripple(o);
      dangle();
    }
    for (const s of surfaces) s.things.length = 0;
    for (const o of crumbs) if (o.s) o.s.things.push(o);
    for (const o of [...sweets, ...gourds, ...crew]) {
      if (!o.s || o === hand.held || o.parts) continue;
      o.s.things.push(o);
      o.was = o.s;
    }
    for (const o of crew) if (o.skull && o.skull.s) o.skull.s.things.push(o.skull);
    if (spider.on && spider.mode === "walk" && spider.s) spider.s.things.push(spider);
    cursor();
  }

  const asleep = (b) => b.mode === "sleep";
  function drawThing(g, o) {
    if (o.gourd) drawGourd(g, o);
    else if (o.sweet) drawSweet(g, o);
    else if (o.bones) drawBones(g, o);
    else if (o.skull) drawFree(g, o);
    else if (o.spider) drawSpiderAll(g, o);
    else if (o.bat) drawBat(g, o);
    else if (o.ghost) drawGhost(g, o);
    else drawCrumb(g, o);
  }
  function stale(s, now) {
    if (!s.live) return false;
    if (s.nav) return s.hung !== bats.filter(asleep).length || bats.some((b) => asleep(b) && (b.awake > 0 || b.fold < 0.99 || Math.abs(b.sway - b.shown) > 0.012));
    if (s.stir > 0.03 || s.things.some((o) => o.busy)) return true;
    const late = now - s.at > wait;           // une flamme n'a pas besoin de trembler à chaque image
    if (s.el) return (s.web && (s.web.stir > 0.04 || s.age < s.web.born + 134)) || (late && s.things.some((o) => o.lit > 0.05));
    return late || s.age < 90 || big.busy || chunks.length > 0 || tombs.some((t) => t.sway);
  }
  function paint(s) {
    const { g } = s;
    if (s.nav) {
      const hung = bats.filter(asleep);
      for (const b of hung) { drawBat(g, b); b.shown = b.sway; }
      s.hung = hung.length;
      return;
    }
    if (!s.el) { drawTombs(g); drawLitter(g, false); drawLantern(g); for (const c of chunks) drawChunk(g, c); }
    drawPile(s, false);
    for (const o of s.things) drawThing(g, o);
    drawPile(s, true);
    if (s.web) drawWeb(s);
    if (!s.el) drawLitter(g, true);
  }
  function draw() {
    drawHeavens();
    const { held } = hand, free = (o) => o !== held, thread = spider.on && spider.mode !== "walk";
    const flying = [                          // ce qui n'est posé nulle part
      ...[...crumbs, ...sweets, ...gourds].filter((o) => !o.s),
      ...crew.filter((o) => !o.s || o.parts),
      ...crew.filter((o) => o.skull && !o.skull.s).map((o) => o.skull),
      ...ghosts.filter((o) => o.front || o.sheet),
      ...bats.filter((b) => !asleep(b) && b.wait <= 0),
    ].filter((o) => free(o) || o.skull);
    for (const l of leaves) drawLeaf(ctx, l, l.x, l.y, false);
    if (thread) drawSpiderAll(ctx, spider);
    for (const o of flying) drawThing(ctx, o);
    drawWisps(ctx);
    drawNotes(ctx);
    drawSparks(ctx);
    if (held && !held.big && !held.spider && !held.skull && !held.owner) drawThing(ctx, held);
    return drawKnife(ctx) || !!(held || thread || leaves.length || flying.length || wisps.length || notes.length || sparks.length);
  }
  function reset() {
    soak(false);
    for (const list of [leaves, gourds, crumbs, chunks, sweets, wisps, notes, bats, ghosts, crew, dust, tombs]) list.length = 0;
    for (const s of surfaces) { blank(s); s.stocked = false; }              // les cartes se rhabillent d'elles-mêmes
    Object.assign(visit, { age: 0 });
    Object.assign(party, { on: false, t: 0 });
    Object.assign(spider, { on: false, wait: 160, rope: [], mode: "hang", s: null });
    Object.assign(witch, { on: false, next: 460 });
    Object.assign(big, { age: 0, idle: 0, glow: 0, laugh: 0 });
    grow(true);
  }
})();
