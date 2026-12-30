/* ============================================================
   SOCLE DES THÈMES — ce que tous les décors ont en commun
   ------------------------------------------------------------
   · Un grand canvas fixe devant la page : ce qui vole ou tombe, et le sol
   · Un petit canvas par carte, posé dans la page : il défile avec elle
   · Les « surfaces », où le décor se pose : le sol, et l'arête du haut du
     terminal, de la nav et des cartes les plus hautes de chaque partie
   · La souris, le bouton en bas à droite et la boucle d'animation

   Sans souris, sur un téléphone ou une tablette, le décor n'est qu'une ambiance. Il
   n'écoute aucun geste : la page attendrait sa réponse avant de défiler. Et il laisse
   la place au reste : 30 images par seconde au plus, des cartes habillées d'avance,
   et des dessins faits petit à petit.

   Un thème appelle decor() en donnant :
     name, icon, label     clé de mémoire, dessin et textes du bouton
     caps, side            hauteur visée au sol, sur la nav et sur les cartes ;
                           marge à garder à gauche et à droite d'une carte
     resize(w, h, wider)   la fenêtre a changé de taille
     surface(s)            nouvelle surface : y ajouter ce dont le thème a besoin
     recap(s)              sa hauteur visée a changé
     place(s, dt, now)     à chaque image, une fois sa position connue
     step(dt, now)         faire bouger le reste
     room(s)               place à garder au-dessus de l'arête d'une carte
     stale(s, now)         faut-il redessiner cette carte ?
     paint(s)              la dessiner, dans s.g
     draw(dt, now)         dessiner le grand canvas ; false s'il est resté vide
     reset()               tout enlever : le visiteur a coupé le décor

   S'il en a besoin (thingAt, grab, poke, drop et tap ne servent qu'à la souris) :
     below(s)              place à garder sous l'arête d'une carte
     crust(s)              épaisseur de ce qui recouvre l'arête : on se pose dessus
     soil: {high, floor}   le sol a son propre canvas, haut de high px ; les objets
                           se posent à floor px du bas
     sky: 1.5              un canvas derrière la page, pour ce qui est loin ; sa
                           netteté maximale, en pixels d'écran par px
     thingAt(x, y)         l'objet à cet endroit : il s'attrape et se clique
     grab(o, x, y)         on vient de le prendre là
     poke(o)               clic ou appui sur un objet
     drop(o, vx, vy)       objet lâché, avec l'élan de la souris
     tap(x, y)             clic ou appui sur la page, à côté de tout
   ============================================================ */
function decor(theme) {
  "use strict";

  const STORE = theme.name + "-off";
  const FINE = matchMedia("(pointer: fine)").matches;       // une souris, un pavé tactile
  const SHARP = FINE ? 3 : 2;                               // netteté maximale, en pixels d'écran par px

  /* ---------------- Outils ---------------- */
  const TAU = Math.PI * 2;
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

  /* ---------------- DOM ---------------- */
  const canvas = document.createElement("canvas");
  canvas.id = "decor";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const soil = theme.soil && document.createElement("canvas");
  if (soil) {
    soil.id = "decor-ground";
    soil.setAttribute("aria-hidden", "true");
    soil.style.height = theme.soil.high + "px";
    canvas.before(soil);
  }

  /* Le ciel est derrière la page, juste devant son fond : les cartes en verre le
     laissent deviner, et il ne masque aucun texte. */
  const sky = theme.sky && document.createElement("canvas"), air = sky && sky.getContext("2d");
  if (sky) {
    sky.id = "decor-sky";
    sky.setAttribute("aria-hidden", "true");
    sky.style.visibility = "hidden";
    const back = document.querySelector(".bg");
    if (back) back.after(sky); else document.body.prepend(sky);
  }

  /* Le décor des cartes vit dans la page, sur un petit canvas par carte, et
     défile avec elle. Dessiné sur le grand canvas, il courait après les cartes :
     un téléphone fait défiler la page sans attendre le JavaScript. */
  const [pageLayer, navLayer] = ["", " fixed"].map((kind) => {
    const el = document.createElement("div");
    el.className = "decor-layer" + kind;
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
    return { el, x: 0, y: 0 };
  });

  const btn = document.createElement("button");
  btn.id = "decor-toggle";
  btn.type = "button";
  btn.innerHTML = theme.icon;
  document.body.appendChild(btn);

  let enabled = localStorage.getItem(STORE) !== "1";
  function syncBtn() {
    btn.classList.toggle("off", !enabled);
    btn.title = theme.label[document.documentElement.lang === "en" ? "en" : "fr"][enabled ? 1 : 0];
    btn.setAttribute("aria-label", btn.title);
    canvas.style.display = enabled ? "" : "none";
    document.documentElement.classList.toggle("decorated", enabled);
  }
  btn.addEventListener("click", () => {
    enabled = !enabled;
    localStorage.setItem(STORE, enabled ? "0" : "1");
    if (!enabled) {
      theme.reset();
      for (const s of surfaces) s.ahead = false;
      letGo();
      sparks.length = later.length = 0;
      ctx.clearRect(0, 0, W, H);
      if (sky) paintSky(null);
    }
    syncBtn();
  });
  syncBtn();
  new MutationObserver(syncBtn).observe(document.documentElement, { attributeFilter: ["lang"] });

  /* ---------------- Dimensions ----------------
     On lit la taille affichée du canvas, pas celle de la fenêtre : innerWidth
     compte aussi la barre de défilement, et tout le décor serait décalé.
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
    const wider = W !== width;
    W = width;
    H = height;
    canvas.width = w;
    canvas.height = h;
    ctx.setTransform(w / W, 0, 0, h / H, 0, 0);
    if (sky) {
      sky.width = Math.round(W * Math.min(dpr, theme.sky));
      sky.height = Math.round(H * Math.min(dpr, theme.sky));
    }
    theme.resize(W, H, wider);
    pickPanels();
  }

  /* ---------------- Surfaces ----------------
     Une surface a une ligne d'appui qui suit l'arête de la carte : inclinée pour
     le terminal, et courbe dans les coins arrondis. */
  function makeSurface(el, cap) {
    const cv = el && document.createElement("canvas");
    const layer = el && (el.matches(".nav") ? navLayer : pageLayer);
    if (el) layer.el.appendChild(cv);
    const s = {
      el, cap,                                         // carte ; hauteur visée du décor
      nav: !!el && el.matches(".nav"),
      cv, layer, g: (cv || soil || canvas).getContext("2d"),
      px: 0, py: 0, dx: 0, dy: 0, tilt: 0,             // petit canvas : place de la carte, décalage de l'un à l'autre, pente
      at: -Infinity, hollow: false, ahead: false,      // date du dessin ; il y manquait des images ; carte habillée d'avance
      fade: "", veil: 0, was: 0,                       // opacité ; voile derrière la nav
      edgeL: 0, edgeR: 0, y0: 0, slope: 0, round: 0,   // arête et rayon des coins
      left: 0, right: 0, bottom: 0,                    // zone où le décor tient
      alpha: 1, live: false,                           // carte en fondu ; à l'écran
      seed: Math.random() * 6.2832,                    // pour que deux cartes diffèrent
    };
    theme.surface(s);
    return s;
  }
  const ground = makeSurface(null, theme.caps.ground);
  const surfaces = [ground];

  /* Position dans la page, sans tenir compte des transformations CSS
     (les cartes glissent de quelques pixels en apparaissant). */
  function pageTop(el) {
    let y = 0;
    for (; el; el = el.offsetParent) y += el.offsetTop;
    return y;
  }

  /* Place libre entre une carte et ce qui la précède : le décor ne doit pas
     venir recouvrir le titre ou le texte juste au-dessus. */
  function capFor(card, section) {
    let block = card;
    while (block.parentElement !== section) block = block.parentElement;
    const prev = block.previousElementSibling;
    const gap = prev ? pageTop(card) - pageTop(prev) - prev.offsetHeight : 40;
    return Math.max(8, Math.min(theme.caps.card, gap - 6));
  }

  /* Dans chaque partie, le décor se pose sur la rangée de cartes la plus haute :
     photo + texte côte à côte sur ordinateur, la photo seule sur mobile.
     Recalculé dès que la mise en page change. */
  function pickPanels() {
    const wanted = new Map();
    for (const [sel, cap] of [["#terminal", theme.caps.card], [".nav", theme.caps.nav]]) {
      const el = document.querySelector(sel);
      if (el) wanted.set(el, cap);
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
      if (!s) surfaces.push(makeSurface(el, cap));
      else if (s.cap !== cap) { s.cap = cap; theme.recap(s); }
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
    /* Le décor suit l'arrondi du coin, et s'arrête là où la pente devient trop
       raide pour le retenir. */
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

  function locate(s) {
    if (!s.el) {
      s.edgeL = s.left = 0; s.edgeR = s.right = W; s.y0 = s.bottom = H + 1; s.live = true;
    } else {
      Object.assign(s, topEdge(s.el));
    }
  }

  function baseY(s, x) {
    const d = s.round - Math.min(x - s.edgeL, s.edgeR - x);   // > 0 dans un coin
    const drop = d > 0 ? s.round - Math.sqrt(Math.max(0, s.round * s.round - d * d)) : 0;
    return s.y0 + (x - s.edgeL) * s.slope + drop;
  }

  /* ---------------- Ce qui se pose sur une surface ----------------
     Un objet posé garde sa surface (s) et sa distance au bord gauche (u). */
  const floorY = (s, x) => baseY(s, x) - (s.el || !soil ? 1 : theme.soil.floor) - (theme.crust ? theme.crust(s) : 0);
  const within = (o) => clamp(o.u, 14, o.s.edgeR - o.s.edgeL - 14);   // reste sur sa carte, même si la fenêtre rétrécit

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
  /* n'y a-t-il ni texte ni bouton juste au-dessus d'une carte, à cet endroit ? */
  function clear(s, u, half, high) {
    let block = s.el;
    while (block && block.parentElement && !block.parentElement.matches("section")) block = block.parentElement;
    const above = block && block.previousElementSibling;
    if (!above) return true;
    const range = document.createRange(), x = s.edgeL + u, y = baseY(s, x) - OY;
    range.selectNodeContents(above);
    return [...range.getClientRects()].every((r) => r.right < x - half || r.left > x + half || r.bottom < y - high || r.top > y);
  }
  function covered(x, y) {                    // y a-t-il une carte à cet endroit ?
    const el = document.elementFromPoint(x, y - OY);
    return !!(el && el.closest(".glass"));
  }

  /* Une corde : des points reliés (u, v), dont les maillons gardent leur longueur.
     give : de combien un point se laisse tirer ; à 0, il est attaché. */
  function tighten(rope, link) {
    for (let turn = 0; turn < 6; turn++) for (let i = 1; i < rope.length; i++) {
      const a = rope[i - 1], b = rope[i], du = b.u - a.u, dv = b.v - a.v, d = Math.hypot(du, dv) || 1, over = (d - link) / d;
      const { give: p = 1 } = a, { give: q = 1 } = b, all = p + q || 1;
      a.u += du * over * (p / all);
      a.v += dv * over * (p / all);
      b.u -= du * over * (q / all);
      b.v -= dv * over * (q / all);
    }
  }

  /* ---------------- Craie ----------------
     Le trait commun des thèmes : des aplats mats, grenus, ombrés du côté droit. */
  const RAND = Array.from({ length: 1024 }, Math.random);
  function noise(x, y) {                    // hasard continu, de 0 à 1
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const at = (a, b) => RAND[(a * 57 + b * 131) & 1023];
    const mix = (a, b, k) => a + (b - a) * k * k * (3 - 2 * k);
    return mix(mix(at(xi, yi), at(xi + 1, yi), fx), mix(at(xi, yi + 1), at(xi + 1, yi + 1), fx), fy);
  }
  const smooth = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

  /* Force du grain et de l'ombre en un point du dessin ; u et v vont de -1 à 1. */
  const grain = (u, v) => 0.075 * noise(u * 9, v * 9) * noise(u * 52, v * 52);
  function shade(u, v) {
    const rough = noise(u * 14, v * 14) * 0.5 + noise(u * 58, v * 58) * 0.5 - 0.5;
    return smooth((u * 0.92 + v * 0.3 + rough * 0.42 - 0.3) / 0.75);
  }
  /* Image carrée d'une seule couleur, plus ou moins opaque selon alpha(u, v). */
  function powder(rgb, alpha, size) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d"), img = g.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const u = ((i % size) / size) * 2 - 1, v = (Math.floor(i / size) / size) * 2 - 1;
      img.data.set([...rgb, 255 * alpha(u, v)], i * 4);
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
  function curve(g, p) {                      // une ligne lissée
    const end = p.length - 2;
    g.beginPath();
    g.moveTo(...p[0]);
    for (let i = 1; i <= end; i++) {
      const [x, y] = p[i], [X, Y] = p[i + 1];
      if (i === end) g.quadraticCurveTo(x, y, X, Y); else g.quadraticCurveTo(x, y, (x + X) / 2, (y + Y) / 2);
    }
    g.stroke();
  }
  const mirror = (half) => [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
  function disc(g, x, y, rx, ry = rx, a = 0) {
    g.beginPath();
    g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), a, 0, TAU);
    g.fill();
  }
  function furry(g, p, len, fine = 1) {       // même contour, au bord duveteux : des mèches en pointe tout le long
    softPath(g, p);
    g.fill();
    g.beginPath();
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length], n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) * 0.42 / fine);
      for (let j = 0; j < n; j++) {
        const t = (j + Math.random()) / n, at = (k) => mix(mix((a[k] + b[k]) / 2, b[k], t), mix(b[k], (b[k] + c[k]) / 2, t), t);
        const way = (k) => mix(b[k] - a[k], c[k] - b[k], t), d = Math.hypot(way(0), way(1)) || 1;
        const tx = way(0) / d, ty = way(1) / d, x = at(0) - ty, y = at(1) + tx, q = 1 + len * rand(0.5, 1.5), w = rand(-1, 1.4) * fine, o = rand(1, 1.7) * fine;
        g.moveTo(x - tx * o, y - ty * o);
        g.lineTo(x + ty * q + tx * w, y - tx * q + ty * w);
        g.lineTo(x + tx * o, y + ty * o);
      }
    }
    g.fill();
  }

  /* Dessins préparés une fois pour toutes, à la netteté de l'écran. (ax, ay) :
     le point du dessin qui se posera à l'origine. */
  const images = {};
  function image(name, w, h, ax, ay, paint, zoom = 1.5) {
    const k = Math.min(SHARP, Math.ceil(devicePixelRatio || 1) * zoom), key = name + "@" + k;
    if (!images[key]) {
      const c = images[key] = document.createElement("canvas"), g = c.getContext("2d");
      c.width = Math.ceil(w * k);
      c.height = Math.ceil(h * k);
      Object.assign(c, { ax, ay, w, h });
      g.scale(k, k);
      g.translate(ax, ay);
      g.imageSmoothingQuality = "high";
      c.todo = () => paint(g);
      drafts.push(c);
    }
    return ready(images[key]);
  }
  /* Tous les faire d'un coup figerait un téléphone : passé quelques millisecondes, un
     dessin attend une des images suivantes, et reste vide d'ici là. Sauf s'il entre dans
     un autre dessin. */
  const drafts = [];                          // ceux qui restent à faire
  let spent = 0, deep = 0, holes = 0;         // temps passé à dessiner ; un dessin dans un autre ; combien ont été posés encore vides
  function ready(c) {
    if (c.todo && (FINE || deep || spent < 5)) {
      const from = performance.now(), { todo } = c;
      c.todo = null;
      deep++;
      todo();
      if (!--deep) spent += performance.now() - from;
    }
    if (c.todo) holes++;
    return c;
  }
  function draft() {                          // une fois par image
    for (spent = 0; drafts.length && spent < 5;) ready(drafts.shift());
  }
  const stamp = (g, c) => g.drawImage(c, -c.ax, -c.ay, c.w, c.h);

  /* Ombre à la craie, posée sur ce qui est déjà dessiné. tone : [couleur, force]. */
  const powders = new Map();
  function chalk(tone) {
    if (!powders.has(tone)) powders.set(tone, powder(tone[0], (u, v) => tone[1] * shade(u, v) + grain(u, v), 96));
    return powders.get(tone);
  }
  function shadeOn(g, tone, x, y, w, h) {
    g.save();
    g.globalCompositeOperation = "source-atop";
    g.drawImage(chalk(tone), x, y, w, h);
    g.restore();
  }

  /* ---------------- Lumière ---------------- */
  const glowImage = (c) => image("lueur " + c, 80, 80, 40, 40, (g) => {       // le halo d'une petite flamme ; c : [r, v, b]
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 40);
    for (const [at, a] of [[0, 0.5], [0.22, 0.3], [0.5, 0.09], [1, 0]]) fill.addColorStop(at, `rgba(${c.join()},${a})`);
    g.fillStyle = fill;
    g.fillRect(-40, -40, 80, 80);
  }, 0.5);

  const sparks = [];                          // les étincelles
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
    g.lineCap = "round";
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
    g.globalAlpha = 1;
  }

  /* ---------------- Pointeur ---------------- */
  const ptr = { x: -999, y: -999, px: -999, py: -999, vx: 0, vy: 0, inside: false };
  const at = (e) => [e.clientX, e.clientY + OY];           // événement → repère du canvas
  if (FINE) {
    addEventListener("pointermove", (e) => {
      [ptr.x, ptr.y] = at(e);
      if (!ptr.inside) { ptr.px = ptr.x; ptr.py = ptr.y; } // pas de « coup de vent » à l'entrée
      ptr.inside = true;
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { ptr.inside = false; });
    addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") ptr.inside = false; });
    addEventListener("pointercancel", () => { ptr.inside = false; });
    addEventListener("blur", () => { ptr.inside = false; });
  }

  /* ---------------- Main ----------------
     À la souris : attraper un objet, ou cliquer. Au doigt, sur un écran tactile
     d'ordinateur, seulement un appui, pour ne jamais gêner le défilement de la page. */
  const hand = { held: null, void: null, sweep: { x: 0, y: 0 } };      // objet tenu ; appui dans le vide ; vitesse de la souris, moyennée sur quelques images
  let press = null, under = null, shown = "";
  const over = (el) => !!(el && el.closest && el.closest("a, button, input, textarea"));

  function release(e) {
    const p = press, o = hand.held;
    press = hand.held = hand.void = null;
    canvas.classList.remove("holding");
    if (!p) return;
    const click = e && e.type === "pointerup" && p.far < 6;
    if (click && p.from && p.from.s && surfaces.includes(p.from.s)) Object.assign(o, p.from);     // reposé où il était
    else if (o) theme.drop(o, clamp(hand.sweep.x * 0.5, -14, 14), clamp(hand.sweep.y * 0.5, -13, 6));
    if (!click || !(p.from || performance.now() - p.at < 500)) return;
    if (p.o) theme.poke(p.o);
    else theme.tap(...at(e));
  }
  if (FINE && theme.thingAt) {
    addEventListener("pointermove", (e) => {
      under = e.target;
      if (press) press.far = Math.max(press.far, Math.hypot(e.clientX - press.x, e.clientY - press.y));
    }, { passive: true });
    addEventListener("pointerdown", (e) => {
      if (!enabled || e.button !== 0 || hand.held || over(e.target)) return;
      const [x, y] = at(e), o = theme.thingAt(x, y);
      if (!o && !theme.tap) return;
      press = { o, x: e.clientX, y: e.clientY, far: 0, at: performance.now() };
      if (!o && e.pointerType === "mouse") hand.void = press;
      if (!o || e.pointerType === "touch") return;
      e.preventDefault();
      if (o.fixed) return;                    // il se clique, mais ne s'attrape pas
      press.from = { s: o.s, u: o.u };
      Object.assign(o, { s: null, vx: 0, vy: 0, busy: true });
      ptr.x = x;                              // elle peut n'avoir pas bougé avant
      ptr.y = y;
      hand.held = o;
      if (theme.grab) theme.grab(o, x, y);
      canvas.classList.add("holding");        // l'objet tenu passe devant la nav
    });
    for (const end of ["pointerup", "pointercancel", "blur"]) addEventListener(end, release);
    for (const type of ["selectstart", "mousedown"]) addEventListener(type, (e) => { if (hand.held || (press && press.o && type === "selectstart")) e.preventDefault(); });
  }
  function carry(dt) {                        // l'objet tenu suit la souris ; grip : de combien il pend dessous
    const { held, sweep } = hand, k = ease(0.34, dt);
    for (const c of ["x", "y"]) sweep[c] += (ptr["v" + c] / Math.max(dt, 0.2) - sweep[c]) * ease(0.3, dt);
    if (!held) return;
    held.x += (ptr.x - held.x) * k;
    held.y += (ptr.y + (held.grip || 0) - held.y) * k;
  }
  function cursor() {
    const o = !hand.held && ptr.inside && !over(under) && theme.thingAt(ptr.x, ptr.y);
    const { held } = hand, now = held ? (held.hand === "none" ? "none" : "grabbing") : o ? o.hand || "grab" : "";
    if (now !== shown) document.documentElement.dataset.hand = shown = now;
  }
  function letGo() {
    press = hand.held = hand.void = null;
    canvas.classList.remove("holding");
    if (shown) document.documentElement.dataset.hand = shown = "";
  }

  /* ---------------- Courants d'air ----------------
     La souris déplace l'air sur tout son trajet depuis l'image précédente : un geste vif ne
     saute rien. feel() est à appeler une fois par image. */
  const gust = { x: 0, y: 0, speed: 0, slow: 0 };           // sa vitesse, en px par 60e de seconde ; la même, lissée
  function feel(dt) {
    const k = ptr.inside ? 1 / Math.max(dt, 0.3) : 0, speed = Math.hypot(ptr.vx, ptr.vy) * k, cap = Math.min(1, 40 / (speed || 1));
    Object.assign(gust, { x: ptr.vx * k * cap, y: ptr.vy * k * cap, speed });
    gust.slow += (speed - gust.slow) * ease(0.2, dt);
  }
  function swept(x, y, reach) {               // de combien la souris vient de passer près de ce point, de 0 à 1
    if (gust.speed < 0.3) return 0;
    const { vx, vy } = ptr, k = clamp(((x - ptr.x) * vx + (y - ptr.y) * vy) / (vx * vx + vy * vy), -1, 0);
    return Math.max(0, 1 - Math.hypot(ptr.x + vx * k - x, ptr.y + vy * k - y) / reach);
  }

  /* Ce qui se passera dans quelques images. tick() est à appeler une fois par image. */
  const later = [];
  const soon = (wait, act) => later.push({ wait, act });
  function tick(dt) {
    for (let i = later.length - 1; i >= 0; i--) if ((later[i].wait -= dt) <= 0) later.splice(i, 1)[0].act();
  }

  /* ---------------- Dessin des cartes ----------------
     La nav est translucide : le décor arrêté derrière s'estompe pour que les
     liens restent lisibles. Pas en plein défilement : sur un téléphone, il
     ressortirait pâle de la barre, le temps que le JavaScript le rattrape. */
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

  /* Sans souris, le temps est compté : la surface qui attend depuis le plus longtemps
     d'abord, et les autres s'il en reste. */
  let until = 0;
  const rushed = () => !FINE && performance.now() > until;
  const near = (s) => s.y0 < 2 * H && s.bottom > -H;

  /* À refaire même si rien n'a changé : il y manquait des images. Et de temps en temps au
     cas où, car un téléphone peut vider les canvas d'une page laissée en arrière-plan. */
  const old = (s, now) => now - s.at > (s.hollow ? 150 : FINE ? 3000 : 20000);
  function redraw(s) {
    holes = 0;
    theme.paint(s);
    s.hollow = holes > 0;
  }

  /* Pose le petit canvas sur l'arête de sa carte. Il n'est redessiné que si le
     décor, sa forme ou sa place dans la page a changé : pendant un défilement,
     il n'y a rien à faire. */
  function paintPanel(s, now, dt) {
    if (!FINE && !near(s)) return;
    const { cv, g, layer } = s, { side } = theme, dpr = Math.min(devicePixelRatio || 1, SHARP);
    const wide = s.edgeR - s.edgeL, tilt = s.slope * wide;
    const top = Math.min(s.y0, s.y0 + tilt), room = theme.room(s);
    const x = s.edgeL - layer.x, y = top - layer.y;
    const w = Math.ceil((wide + 2 * side + 1) * dpr);
    const h = Math.ceil((room + Math.abs(tilt) + Math.max(s.round * 0.4 + 5, theme.below ? theme.below(s) : 0)) * dpr);

    const fade = (s.alpha * behindNav(s, dt)).toFixed(2);
    if (s.fade !== fade) cv.style.opacity = s.fade = fade;

    const resized = Math.abs(cv.width - w) > 1 || Math.abs(cv.height - h) > 1, bent = Math.abs(tilt - s.tilt) * dpr > 0.2;
    let moved = Math.max(Math.abs(x - s.px), Math.abs(y - s.py)) * dpr > 0.2;
    if (moved && !FINE) {                     // sans être refait, il suit la carte, qui glisse en apparaissant
      s.px = x; s.py = y;
      cv.style.transform = `translate(${x + s.dx}px, ${y + s.dy}px)`;
      moved = false;
    }
    if (!(resized || bent || moved || old(s, now) || theme.stale(s, now)) || rushed()) return;

    s.px = x; s.py = y; s.tilt = tilt; s.at = now;
    if (resized) {
      cv.width = w;
      cv.height = h;
      cv.style.width = w / dpr + "px";
      cv.style.height = h / dpr + "px";
    }
    /* calé sur les pixels de l'écran, le canvas reste net ; la fraction de pixel
       restante est rendue par le dessin */
    const ox = Math.floor((x - side) * dpr) / dpr, oy = Math.floor((y - room) * dpr) / dpr;
    s.dx = ox - x; s.dy = oy - y;
    cv.style.transform = `translate(${ox}px, ${oy}px)`;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr, 0, 0, dpr, (x - ox - s.edgeL) * dpr, (y - oy - top) * dpr);
    redraw(s);
  }

  /* Le sol, s'il a son canvas, est calé en bas de l'écran. */
  function paintSoil(now) {
    const { g } = ground, k = canvas.width / W, h = Math.round(theme.soil.high * k), resized = soil.width !== canvas.width || soil.height !== h;
    if (!(resized || old(ground, now) || theme.stale(ground, now)) || rushed()) return;
    if (resized) { soil.width = canvas.width; soil.height = h; }
    ground.at = now;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, soil.width, h);
    g.setTransform(k, 0, 0, k, 0, h - H * k);
    redraw(ground);
  }

  /* Dans le ciel, on n'efface et ne redessine que la zone utile : recomposer tout
     l'écran à chaque image, avec le flou des cartes, pèse plus que le reste du décor. */
  let zone = null;                            // [gauche, haut, droite, bas] de ce qui y est dessiné
  const union = (a, b) => (a && b ? a.map((v, i) => (i < 2 ? Math.min : Math.max)(v, b[i])) : a || b);
  function paintSky(next, paint) {            // next : la zone à dessiner, ou null s'il est vide
    const all = union(next, zone), k = sky.width / W;
    if (!zone !== !next) sky.style.visibility = next ? "" : "hidden";     // vide, il coûterait quand même
    zone = next;
    if (!all) return;
    const [x0, y0, x1, y1] = all.map((v, i) => (i < 2 ? Math.max(0, Math.floor(v * k)) : Math.ceil(v * k)));
    air.setTransform(1, 0, 0, 1, 0, 0);
    air.clearRect(x0, y0, x1 - x0, y1 - y0);
    air.setTransform(k, 0, 0, k, 0, 0);
    if (next) paint(air);
  }

  /* Le vent, lui, n'a pas besoin de toutes les images. De combien allonger l'attente
     entre deux dessins : plus si l'appareil peine, et sans fin pendant un défilement,
     qui a besoin de tout le processeur. À appeler une fois par image. */
  let pace = 1, scrolled = -1e9;
  addEventListener("scroll", () => { scrolled = performance.now(); }, { passive: true });
  function patience(dt, now) {
    pace += (dt - pace) * 0.03;               // durée d'une image, en 60es de seconde
    return now - scrolled < 160 ? Infinity : Math.max(1, pace / 1.25) ** 2;
  }

  /* Sans souris, une carte est habillée d'un coup, un écran avant d'arriver : pendant un
     défilement, il ne reste presque rien à dessiner. */
  function prepare(s, now) {
    const { live, alpha } = s;
    if (!s.el || s.ahead || !near(s) || (s.y0 < H && s.bottom > 0)) return;
    Object.assign(s, { live: true, alpha: 1, ahead: true });
    theme.place(s, 240, now);
    Object.assign(s, { live, alpha, at: -Infinity });
  }

  /* ---------------- Boucle ---------------- */
  let last = performance.now(), blank = false, rest = 28;                 // sans souris, temps à laisser entre deux images
  function frame(now) {
    requestAnimationFrame(frame);
    if (!enabled || document.hidden) { last = now; return; }
    if (!FINE && now - last < rest) return;
    const from = performance.now();
    fit();
    draft();

    const dt = Math.max(0, Math.min(2.6, (now - last) / 16.667));   // la 1re image peut être datée d'avant le script
    last = now;

    ptr.vx = ptr.x - ptr.px;
    ptr.vy = ptr.y - ptr.py;
    ptr.px = ptr.x;
    ptr.py = ptr.y;

    for (const layer of [pageLayer, navLayer]) {
      const r = layer.el.getBoundingClientRect();
      layer.x = r.left;
      layer.y = r.top + OY;
    }
    for (const s of surfaces) {
      const { live } = s;
      locate(s);
      theme.place(s, dt, now);
      if (FINE) continue;
      prepare(s, now);
      if (s.live && !live) s.at = -Infinity;  // elle arrive : on la refait, ses objets ont grandi depuis
    }
    theme.step(dt, now);

    const turns = [...surfaces.slice(1), ground];
    if (!FINE) turns.sort((a, b) => a.at - b.at);
    until = performance.now() + 5;
    for (const s of turns) if (s.el) paintPanel(s, now, dt); else if (soil) paintSoil(now);
    if (!blank) ctx.clearRect(0, 0, W, H);
    const empty = theme.draw(dt, now) === false;
    if (empty !== blank) canvas.style.visibility = (blank = empty) ? "hidden" : "";       // même vide, un si grand calque coûte
    rest += (clamp(3 * (performance.now() - from), 28, 90) - rest) * 0.1;                 // un tiers du temps, si possible
  }

  /* langue, polices, rotation de l'écran… : la rangée du haut peut changer */
  if (window.ResizeObserver) new ResizeObserver(pickPanels).observe(document.body);
  if (FINE) requestAnimationFrame(frame);
  else {
    setTimeout(() => requestAnimationFrame(frame), 900);                  // la page s'installe d'abord
    for (const back of ["visibilitychange", "pageshow"]) addEventListener(back, () => { for (const s of surfaces) s.at = -Infinity; });
  }

  return {
    canvas, ctx, ptr, surfaces, ground, baseY, at, FINE, get on() { return enabled; },
    TAU, rand, pick, clamp, mix, ease, hash, pop,
    floorY, within, landing, clear, covered, tighten, hand, carry, cursor, letGo, patience,
    gust, feel, swept, soon, tick,
    noise, smooth, grain, shade, powder, softPath, curve, mirror, disc, furry, image, stamp, chalk, shadeOn,
    glowImage, sparks, spark, moveSparks, drawSparks, union, paintSky,
  };
}
