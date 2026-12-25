/* ============================================================
   SOCLE DES THÈMES — ce que tous les décors ont en commun
   ------------------------------------------------------------
   · Un grand canvas fixe devant la page : ce qui vole ou tombe, et le sol
   · Un petit canvas par carte, posé dans la page : il défile avec elle
   · Les « surfaces », où le décor se pose : le sol, et l'arête du haut du
     terminal, de la nav et des cartes les plus hautes de chaque partie
   · La souris, le bouton en bas à droite et la boucle d'animation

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
     draw(dt, now)         dessiner le grand canvas
     reset()               tout enlever : le visiteur a coupé le décor
   ============================================================ */
function decor(theme) {
  "use strict";

  const STORE = theme.name + "-off";
  const FINE = matchMedia("(pointer: fine)").matches;

  /* ---------------- DOM ---------------- */
  const canvas = document.createElement("canvas");
  canvas.id = "decor";
  canvas.setAttribute("aria-hidden", "true");
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");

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
      canvas.classList.remove("holding");
      ctx.clearRect(0, 0, W, H);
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
      cv, layer, g: el ? cv.getContext("2d") : ctx,
      px: 0, py: 0, tilt: 0, at: -Infinity,            // petit canvas : place, date du dessin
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

  /* ---------------- Pointeur ---------------- */
  const ptr = { x: -999, y: -999, px: -999, py: -999, vx: 0, vy: 0, inside: false };
  const at = (e) => [e.clientX, e.clientY + OY];           // événement → repère du canvas
  addEventListener("pointermove", (e) => {
    [ptr.x, ptr.y] = at(e);
    if (!ptr.inside) { ptr.px = ptr.x; ptr.py = ptr.y; }   // pas de « coup de vent » à l'entrée
    ptr.inside = true;
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { ptr.inside = false; });
  addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") ptr.inside = false; });
  addEventListener("pointercancel", () => { ptr.inside = false; });
  addEventListener("blur", () => { ptr.inside = false; });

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

  /* Pose le petit canvas sur l'arête de sa carte. Il n'est redessiné que si le
     décor, sa forme ou sa place dans la page a changé : pendant un défilement,
     il n'y a rien à faire. Et toutes les 3 s au cas où, car un téléphone peut
     vider les canvas d'une page laissée en arrière-plan. */
  function paintPanel(s, now, dt) {
    const { cv, g, layer } = s, { side } = theme, dpr = Math.min(devicePixelRatio || 1, 3);
    const wide = s.edgeR - s.edgeL, tilt = s.slope * wide;
    const top = Math.min(s.y0, s.y0 + tilt), room = theme.room(s);
    const x = s.edgeL - layer.x, y = top - layer.y;
    const w = Math.ceil((wide + 2 * side + 1) * dpr);
    const h = Math.ceil((room + Math.abs(tilt) + s.round * 0.4 + 5) * dpr);

    const fade = (s.alpha * behindNav(s, dt)).toFixed(2);
    if (s.fade !== fade) cv.style.opacity = s.fade = fade;

    const resized = Math.abs(cv.width - w) > 1 || Math.abs(cv.height - h) > 1;
    const shift = Math.max(Math.abs(x - s.px), Math.abs(y - s.py), Math.abs(tilt - s.tilt));
    if (!resized && shift * dpr <= 0.2 && now - s.at <= 3000 && !theme.stale(s, now)) return;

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
    cv.style.transform = `translate(${ox}px, ${oy}px)`;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr, 0, 0, dpr, (x - ox - s.edgeL) * dpr, (y - oy - top) * dpr);
    theme.paint(s);
  }

  /* ---------------- Boucle ---------------- */
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (!enabled || document.hidden) { last = now; return; }
    fit();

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
      locate(s);
      theme.place(s, dt, now);
    }
    theme.step(dt, now);

    for (const s of surfaces) if (s.el) paintPanel(s, now, dt);
    ctx.clearRect(0, 0, W, H);
    theme.draw(dt, now);
  }

  /* langue, polices, rotation de l'écran… : la rangée du haut peut changer */
  if (window.ResizeObserver) new ResizeObserver(pickPanels).observe(document.body);
  requestAnimationFrame(frame);

  return {
    canvas, ctx, ptr, surfaces, ground, baseY, at, FINE, get on() { return enabled; },
    noise, smooth, grain, shade, powder, softPath,
  };
}
