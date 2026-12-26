/* ============================================================
   THÈMES — choisit le décor du moment, et ne charge que lui
   ------------------------------------------------------------
   · Rien dans l'adresse : c'est la date qui décide
   · ?snow=1, ?easter=1, ?bastille=1, ?birthday=1 ou ?halloween=1 : ce thème-là, quelle
     que soit la date
   · ?snow=0 : jamais celui-là ; ?theme=0 : aucun thème
   La page /theme fait ces liens. Pour ajouter un thème : une ligne dans SEASONS,
   son script dans ce dossier et une case dans index.html, juste à côté.
   ============================================================ */
(() => {
  "use strict";

  const today = new Date();                 // date de l'appareil du visiteur
  const date = (today.getMonth() + 1) * 100 + today.getDate();   // 25 décembre → 1225

  /* Dimanche de Pâques (algorithme de Butcher), puis nombre de jours d'ici là :
     négatif une fois Pâques passé. */
  function daysToEaster() {
    const y = today.getFullYear(), a = y % 19, b = Math.floor(y / 100), c = y % 100;
    const g = Math.floor((8 * b + 13) / 25);
    const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
    const m = Math.floor((a + 11 * h + 19 * l) / 433);
    const month = Math.floor((h + l - 7 * m + 90) / 25);
    const day = (h + l - 7 * m + 33 * month + 19) % 32;
    return Math.round((new Date(y, month - 1, day) - new Date(y, today.getMonth(), today.getDate())) / 864e5);
  }

  /* Pour chaque thème, est-ce la saison ? */
  const SEASONS = {
    snow: () => date >= 1201 || date <= 114,                         // 1er décembre → 14 janvier
    easter: () => { const d = daysToEaster(); return d <= 14 && d >= -7; },   // de 2 semaines avant à 1 semaine après
    bastille: () => date >= 701 && date <= 721,                      // 1er → 21 juillet
    birthday: () => date >= 823 && date <= 906,                      // 23 août → 6 septembre, autour du 30
    halloween: () => date >= 1015 && date <= 1104,                   // 15 octobre → 4 novembre
  };

  const qs = new URLSearchParams(location.search), names = Object.keys(SEASONS);
  if (qs.get("theme") === "0" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const name = names.find((n) => qs.get(n) === "1") ||
    names.find((n) => qs.get(n) !== "0" && SEASONS[n]());
  if (!name) return;

  for (const file of ["decor.js", name + ".js"]) {
    const script = document.createElement("script");
    script.src = new URL(file, document.currentScript.src);
    script.async = false;                   // dans l'ordre : le socle, puis le thème
    document.head.append(script);
  }
})();
