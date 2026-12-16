/* ==========================================================================
   LE DERNIER TRAIN : escape game de révision, Terminale STI2D
   Module de jeu commun à la page autonome et au paquetage SCORM.

   Principe : jeu d'exploration « pointer-cliquer ». Chaque voiture est une scène
   dessinée en SVG ; on examine le décor, on ramasse des objets (inventaire),
   on les utilise ailleurs, on ouvre des cadenas et on résout des énigmes,
   dont certaines demandent une notion du programme.

   Organisation du fichier :
     1. outils (création d'éléments HTML et SVG) ;
     2. boîte à outils des scènes (pièces à glisser, molettes, clavier…) ;
     3. objets de l'inventaire et fragments de l'énigme finale ;
     4. les 6 voitures (dessin, énigmes, étapes et indices) ;
     5. le moteur (bandeau, inventaire, gros plans, sauvegarde, accueil, arrivée).

   La sauvegarde est confiée à window.EscapeStockage (stockage-local.js ou scorm.js) :
   { mode, charger() -> Promise(etat|null), sauver(etat), fermer(etat) }.

   Pour retrouver une réponse : chercher « SOLUTION » dans ce fichier.
   ========================================================================== */
(function(){
  "use strict";

  /* ======================================================================
     1. Outils
     ====================================================================== */
  function h(tag, attrs){
    var e = document.createElement(tag);
    regler(e, attrs);
    ajouterEnfants(e, Array.prototype.slice.call(arguments, 2));
    return e;
  }
  var SVGNS = "http://www.w3.org/2000/svg";
  function s(tag, attrs){
    var e = document.createElementNS(SVGNS, tag);
    regler(e, attrs);
    ajouterEnfants(e, Array.prototype.slice.call(arguments, 2));
    return e;
  }
  function regler(e, attrs){
    if(attrs) Object.keys(attrs).forEach(function(k){
      var v = attrs[k];
      if(v === null || v === undefined || v === false) return;
      if(k === "class") e.setAttribute("class", v);
      else if(k === "html") e.innerHTML = v;
      else if(k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    });
  }
  function ajouterEnfants(e, liste){
    liste.forEach(function(c){
      if(c === null || c === undefined || c === false) return;
      if(Array.isArray(c)) return ajouterEnfants(e, c);
      e.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
    });
  }
  function texte(x, y, contenu, classe, ancre){
    return s("text", { x:x, y:y, class:classe || "txt", "text-anchor":ancre || "start" }, contenu);
  }
  function deplacer(el, x, y){ el.setAttribute("transform", "translate(" + x + " " + y + ")"); }
  // rend un élément SVG utilisable à la souris, au doigt et au clavier
  function cliquable(el, nom, action){
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", nom);
    el.addEventListener("click", action);
    el.addEventListener("keydown", function(e){ if(e.key === "Enter" || e.key === " "){ e.preventDefault(); action(e); } });
    return el;
  }
  function format1(v){ return (Math.round(v * 10) / 10).toFixed(1).replace(".", ","); }
  var compteurId = 0;
  function nouvelId(p){ return p + (++compteurId); }

  /* ======================================================================
     2. Boîte à outils des scènes
     ====================================================================== */

  // Scène SVG de 1000 × 560, en couches : décor, objets, zones de dépôt, pièces, dessus
  function Scene(){
    this.svg = s("svg", { class:"scene", viewBox:"0 0 1000 560", role:"img" });
    this.defs = s("defs");
    this.defs.appendChild(s("radialGradient", { id:nouvelId("halo") }, s("stop", { offset:"0", "stop-color":"#ffe6a8", "stop-opacity":".28" }), s("stop", { offset:"1", "stop-color":"#ffe6a8", "stop-opacity":"0" })));
    this.halo = "url(#" + this.defs.lastChild.id + ")";
    this.defs.appendChild(s("marker", { id:nouvelId("fleche"), viewBox:"0 0 10 10", refX:"9", refY:"5", markerWidth:"7", markerHeight:"7", orient:"auto-start-reverse" }, s("path", { d:"M0,0 L10,5 L0,10 z", fill:"#ffb627" })));
    this.fleche = "url(#" + this.defs.lastChild.id + ")";
    this.svg.appendChild(this.defs);
    this.couches = {};
    var self = this;
    ["decor", "objets", "zones", "pieces", "dessus"].forEach(function(n){ self.couches[n] = s("g"); self.svg.appendChild(self.couches[n]); });
  }
  Scene.prototype.c = function(nom){ return this.couches[nom]; };
  Scene.prototype.point = function(ev){
    var p = this.svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    return p.matrixTransform(this.svg.getScreenCTM().inverse());
  };

  // Élément du décor que l'on peut examiner, ou sur lequel on peut utiliser un objet de l'inventaire.
  // o = { nom, voir:function, avec:{ idObjet:function }, refus:"message si l'objet en main ne sert à rien" }
  function objet(sc, x, y, w, hh, o){
    var g = s("g", { class:"hot" }, s("rect", { x:x, y:y, width:w, height:hh, rx:6, class:"zone-hot" }));
    cliquable(g, o.nom, function(){ J.interagir(o); });
    sc.c("objets").appendChild(g);
    return g;
  }

  // Fond illustré de la scène (images intégrées par build.py dans window.EscapeImages)
  function fond(sc, nom){
    var src = (window.EscapeImages || {})[nom];
    sc.fond = src || null;
    if(src) sc.c("decor").appendChild(s("image", { href:src, x:0, y:-1, width:1000, height:562.5, preserveAspectRatio:"none" }));
    else sc.c("decor").appendChild(s("rect", { x:0, y:0, width:1000, height:560, fill:"#151b24" }));
  }
  // Gros plan d'un contenant ouvert (valise, coffre…) : un clic sur l'un des objets visibles ramasse tout le contenu
  function grosPlanOuvert(titre, image, objets, prendreTout, msgOuverture){
    J.grosPlan(titre, function(gp){
      fond(gp, image);
      pastille(gp.c("objets"), 500, 24, 300, "Cliquez sur ce que vous voulez prendre");
      objets.forEach(function(ob){
        objet(gp, ob[1], ob[2], ob[3], ob[4], { nom:ob[0], voir:function(){ J.fermerGP(); prendreTout(); } });
      });
    });
    if(msgOuverture) J.dire(msgOuverture, "ok");
  }
  // Petite étiquette sombre et lisible posée sur une illustration
  function pastille(parent, cx, cy, w, contenu){
    parent.appendChild(s("rect", { x:cx - w / 2, y:cy - 12, width:w, height:24, rx:12, fill:"rgba(6,8,11,.8)" }));
    parent.appendChild(texte(cx, cy + 5, contenu, "txt-p", "middle"));
  }
  // Tampon : recopie un morceau du fond décalé de (dx, dy) sur le rectangle donné,
  // pour effacer de l'illustration un objet que l'on a ramassé ou ouvert.
  // Calque illustré d'un état (valise ouverte, vitres dégelées…) posé sur le décor ; null si l'image manque
  function calque(nom, x, y, w, hh){
    var src = (window.EscapeImages || {})[nom];
    return src ? s("image", { href:src, x:x, y:y, width:w, height:hh, preserveAspectRatio:"none" }) : null;
  }
  function poserCalque(sc, nom, x, y, w, hh){
    var c = calque(nom, x, y, w, hh);
    if(c) sc.c("decor").appendChild(c);
    return !!c;
  }

  function tampon(sc, x, y, w, hh, dx, dy){
    if(!sc.fond) return;
    var id = nouvelId("tampon"), flou = nouvelId("flou");
    sc.defs.appendChild(s("filter", { id:flou, x:"-20%", y:"-20%", width:"140%", height:"140%" }, s("feGaussianBlur", { stdDeviation:"5" })));
    sc.defs.appendChild(s("mask", { id:id, maskUnits:"userSpaceOnUse", x:0, y:0, width:1000, height:560 },
      s("rect", { x:x, y:y, width:w, height:hh, rx:Math.min(w, hh) / 3, fill:"#fff", filter:"url(#" + flou + ")" })));
    sc.c("decor").appendChild(s("image", { href:sc.fond, x:-dx, y:-1 - dy, width:1000, height:562.5, preserveAspectRatio:"none", mask:"url(#" + id + ")" }));
  }

  /* Pièces à glisser-déposer (dans les gros plans).
     Glisser à la souris ou au doigt, ou cliquer la pièce puis l'emplacement (clavier : Entrée). */
  function Plateau(sc, onChange){
    this.sc = sc; this.zones = []; this.pieces = []; this.sel = null; this.onChange = onChange; this.fige = false;
  }
  Plateau.prototype.zone = function(x, y, w, hh, nom){
    var self = this;
    var r = s("rect", { x:x, y:y, width:w, height:hh, rx:8, class:"zone" });
    var z = { x:x, y:y, w:w, h:hh, el:r, occupant:null, nom:nom };
    cliquable(r, "Emplacement : " + nom, function(){ if(self.sel && !self.fige) self.placer(self.sel, z); });
    this.sc.c("zones").appendChild(r);
    this.zones.push(z);
    return z;
  };
  Plateau.prototype.piece = function(x, y, val, nom, dessiner){
    var self = this;
    var g = s("g", { class:"piece" });
    dessiner(g);
    var p = { g:g, val:val, nom:nom, home:{ x:x, y:y }, zone:null, x:x, y:y };
    deplacer(g, x, y);
    this.sc.c("pieces").appendChild(g);
    this.pieces.push(p);
    cliquable(g, nom, function(ev){ if(ev.type === "keydown") self.clicPiece(p); });
    var drag = null;
    g.addEventListener("pointerdown", function(ev){
      if(self.fige || ev.button > 0) return;
      ev.preventDefault();
      // la pièce passe au premier plan AVANT la capture du pointeur :
      // déplacer l'élément dans le document pendant le glisser ferait perdre la capture (pièce « collée »)
      if(g.nextSibling) self.sc.c("pieces").appendChild(g);
      var pt = self.sc.point(ev);
      drag = { dx:pt.x - p.x, dy:pt.y - p.y, cx:ev.clientX, cy:ev.clientY, bouge:false };
      try{ g.setPointerCapture(ev.pointerId); }catch(e){}
    });
    g.addEventListener("pointermove", function(ev){
      if(!drag) return;
      // seuil en pixels d'écran : un clic un peu tremblé (pavé tactile) reste un clic
      if(!drag.bouge && Math.abs(ev.clientX - drag.cx) + Math.abs(ev.clientY - drag.cy) < 10) return;
      var pt = self.sc.point(ev);
      if(!drag.bouge){ drag.bouge = true; g.classList.add("glisse"); g.classList.remove("anim"); }
      p.x = pt.x - drag.dx; p.y = pt.y - drag.dy; deplacer(g, p.x, p.y);
      var c = self.cible(pt, p);
      self.zones.forEach(function(z){ z.el.classList.toggle("vise", z === c); });
    });
    function fin(ev){
      if(!drag) return;
      var d = drag; drag = null;
      g.classList.remove("glisse");
      self.zones.forEach(function(z){ z.el.classList.remove("vise"); });
      if(!d.bouge){ self.clicPiece(p); return; }
      var cible = self.cible(self.sc.point(ev), p);
      if(cible) self.placer(p, cible); else self.retour(p);
    }
    g.addEventListener("pointerup", fin);
    g.addEventListener("pointercancel", fin);
    g.addEventListener("lostpointercapture", fin);
    return p;
  };
  Plateau.prototype.dans = function(z, pt, marge){ marge = marge || 0; return pt.x >= z.x - marge && pt.x <= z.x + z.w + marge && pt.y >= z.y - marge && pt.y <= z.y + z.h + marge; };
  // emplacement visé : celui sous le pointeur, sinon celui sous le centre de la pièce (avec une marge), le plus proche
  Plateau.prototype.cible = function(pt, p){
    var self = this, sous = this.zones.filter(function(z){ return self.dans(z, pt); });
    if(sous.length) return sous[0];
    var proches = this.zones.filter(function(z){ return self.dans(z, p, 24); });
    proches.sort(function(a, b){
      function d(z){ var dx = z.x + z.w / 2 - p.x, dy = z.y + z.h / 2 - p.y; return dx * dx + dy * dy; }
      return d(a) - d(b);
    });
    return proches[0] || null;
  };
  // clic sur une pièce : si une autre pièce est en main et que celle-ci est posée, on l'échange
  Plateau.prototype.clicPiece = function(p){
    if(this.fige) return;
    if(this.sel && this.sel !== p && p.zone) return this.placer(this.sel, p.zone);
    this.selectionner(p);
  };
  Plateau.prototype.selectionner = function(p){
    if(this.fige) return;
    if(this.sel) this.sel.g.classList.remove("sel");
    this.sel = this.sel === p ? null : p;
    if(this.sel) p.g.classList.add("sel");
  };
  Plateau.prototype.aller = function(p, x, y){
    p.g.classList.add("anim"); p.x = x; p.y = y; deplacer(p.g, x, y);
    setTimeout(function(){ p.g.classList.remove("anim"); }, 260);
  };
  Plateau.prototype.placer = function(p, z){
    if(z.occupant && z.occupant !== p) this.retour(z.occupant);
    if(p.zone) p.zone.occupant = null;
    p.zone = z; z.occupant = p;
    this.aller(p, z.x + z.w / 2, z.y + z.h / 2);
    p.g.classList.add("posee");
    if(this.sel){ this.sel.g.classList.remove("sel"); this.sel = null; }
    if(this.onChange) this.onChange();
  };
  Plateau.prototype.retour = function(p){
    if(p.zone){ p.zone.occupant = null; p.zone = null; }
    p.g.classList.remove("posee");
    this.aller(p, p.home.x, p.home.y);
    if(this.onChange) this.onChange();
  };
  Plateau.prototype.valeur = function(z){ return z.occupant ? z.occupant.val : null; };

  // Dessins de pièces
  function dessinEtiquette(label, w){
    return function(g){
      g.classList.add("etiquette-piece");
      g.appendChild(s("rect", { x:-w / 2, y:-20, width:w, height:40, rx:5, class:"fond" }));
      g.appendChild(s("circle", { cx:-w / 2 + 12, cy:0, r:4, fill:"#b9a77f" }));
      g.appendChild(texte(6, 5, label, "piece-txt", "middle"));
    };
  }
  function dessinCarte(label, icone, w, taille){
    return function(g){
      g.appendChild(s("rect", { x:-w / 2, y:-23, width:w, height:46, rx:7, class:"fond" }));
      if(icone){ var ic = icone(); deplacer(ic, -w / 2 + (taille ? 18 : 24), 0); g.appendChild(ic); }
      var tx = texte(icone ? (taille ? 18 : 16) : 0, 5, label, "piece-txt", "middle");
      if(taille) tx.style.fontSize = taille + "px";
      g.appendChild(tx);
    };
  }

  // Pictogrammes de composants
  var ICONES = {
    ldr:function(){ return s("g", null, s("circle", { r:12, fill:"#c9783a" }), s("path", { d:"M-8 -2 l4 4 l4 -4 l4 4 l4 -4", stroke:"#3a1f0c", "stroke-width":2, fill:"none" })); },
    pir:function(){ return s("g", null, s("rect", { x:-12, y:0, width:24, height:9, fill:"#cfd6de" }), s("path", { d:"M-12 0 A12 12 0 0 1 12 0 Z", fill:"#f4f6f8" })); },
    temp:function(){ return s("g", null, s("rect", { x:-3, y:-13, width:6, height:18, rx:3, fill:"#e6edf3" }), s("circle", { cy:8, r:6, fill:"#ff6359" })); },
    bouton:function(){ return s("g", null, s("rect", { x:-12, y:-6, width:24, height:14, rx:3, fill:"#59636f" }), s("circle", { cy:-6, r:7, fill:"#ff6359" })); },
    rfid:function(){ return s("g", null, s("rect", { x:-11, y:-13, width:22, height:26, rx:3, fill:"#2f6fb0" }), s("path", { d:"M-4 -4 a6 6 0 0 1 0 8 M0 -7 a10 10 0 0 1 0 14", stroke:"#fff", "stroke-width":1.8, fill:"none" })); },
    led:function(){ return s("g", null, s("path", { d:"M-7 4 L-7 -4 A7 7 0 0 1 7 -4 L7 4 Z", fill:"#ff4d4d" }), s("line", { x1:-3, y1:4, x2:-3, y2:13, stroke:"#aaa", "stroke-width":2 }), s("line", { x1:3, y1:4, x2:3, y2:11, stroke:"#aaa", "stroke-width":2 })); },
    buzzer:function(){ return s("g", null, s("circle", { r:11, fill:"#222", stroke:"#888", "stroke-width":2 }), s("circle", { r:3, fill:"#888" })); },
    servo:function(){ return s("g", null, s("rect", { x:-12, y:-8, width:24, height:16, rx:2, fill:"#2f6fb0" }), s("rect", { x:-2, y:-15, width:16, height:4, rx:2, fill:"#eee" })); },
    moteur:function(){ return s("g", null, s("rect", { x:-12, y:-9, width:20, height:18, rx:3, fill:"#9aa6b2" }), s("rect", { x:8, y:-2, width:7, height:4, fill:"#ddd" })); },
    aimant:function(){ return s("g", null, s("rect", { x:-10, y:-12, width:20, height:24, rx:3, fill:"#b06b2f" }), s("path", { d:"M-10 -6 H10 M-10 0 H10 M-10 6 H10", stroke:"#6b3a12", "stroke-width":2 })); }
  };

  // Interrupteur à levier (0 / 1)
  function interrupteur(parent, x, y, nom){
    var obj = { val:0 };
    var g = s("g", { class:"inter cliquable" },
      s("rect", { x:x, y:y, width:36, height:66, rx:18, class:"inter-fond" }),
      s("circle", { cx:x + 18, cy:y + 46, r:12, class:"inter-bille" }));
    var v = texte(x + 18, y + 88, "0", "txt-m", "middle");
    parent.appendChild(g); parent.appendChild(v);
    cliquable(g, "Interrupteur " + nom, function(){
      obj.val = obj.val ? 0 : 1;
      g.classList.toggle("on", !!obj.val);
      v.textContent = String(obj.val);
      g.setAttribute("aria-pressed", String(!!obj.val));
    });
    return obj;
  }

  // Molette numérique horizontale : afficheur + boutons − / +
  function molette(parent, x, y, o){
    var obj = { val:o.val !== undefined ? o.val : o.min };
    var largeur = o.largeur || 150;
    var g = s("g");
    g.appendChild(s("rect", { x:x, y:y, width:largeur, height:52, rx:8, class:"lcd" }));
    var aff = texte(x + largeur / 2, y + 35, "", "lcd-txt", "middle");
    g.appendChild(aff);
    function maj(){ aff.textContent = o.format ? o.format(obj.val) : String(obj.val); }
    function ajoute(d){ obj.val = Math.round(Math.min(o.max, Math.max(o.min, obj.val + d)) * 1000) / 1000; maj(); }
    var boutons = [[-o.pas, "−"], [o.pas, "+"]];
    var bw = 44, total = boutons.length * bw + 8, bx = x + largeur / 2 - total / 2;
    boutons.forEach(function(b, i){
      var bg = s("g", { class:"bouton-svg cliquable" },
        s("rect", { x:bx + i * (bw + 8), y:y + 60, width:bw, height:32, rx:6, class:"fond-b" }),
        texte(bx + i * (bw + 8) + bw / 2, y + 82, b[1], "txt-b2", "middle"));
      cliquable(bg, (o.nom || "valeur") + (b[0] > 0 ? " plus " : " moins ") + format1(Math.abs(b[0])), function(){ ajoute(b[0]); });
      g.appendChild(bg);
    });
    parent.appendChild(g);
    maj();
    obj.valeur = function(){ return obj.val; };
    return obj;
  }

  // Roue de cadenas verticale : ▲ / valeur / ▼, valeurs prises dans une liste
  function roue(parent, x, y, o){
    var obj = { i:o.depart || 0 };
    var w = o.largeur || 56, g = s("g");
    g.appendChild(s("rect", { x:x - 4, y:y + 32, width:w + 8, height:64, rx:8, fill:o.couleur || "#3a4655" }));
    g.appendChild(s("rect", { x:x, y:y + 36, width:w, height:56, rx:6, class:"cadran" }));
    var aff = texte(x + w / 2, y + 75, "", "cadran-txt", "middle");
    g.appendChild(aff);
    function maj(){ aff.textContent = o.valeurs[obj.i]; }
    [[1, y, "▲"], [-1, y + 98, "▼"]].forEach(function(b){
      var bg = s("g", { class:"bouton-svg cliquable" },
        s("rect", { x:x, y:b[1], width:w, height:30, rx:6, class:"fond-b" }),
        texte(x + w / 2, b[1] + 21, b[2], "txt-b2", "middle"));
      cliquable(bg, (o.nom || "molette") + (b[0] > 0 ? " : valeur suivante" : " : valeur précédente"), function(){
        var n = o.valeurs.length; obj.i = (obj.i + b[0] + n) % n; maj();
      });
      g.appendChild(bg);
    });
    parent.appendChild(g);
    maj();
    obj.valeur = function(){ return o.valeurs[obj.i]; };
    return obj;
  }

  // Variante compacte : la lettre dans une petite fenêtre (cy = haut de la fenêtre), ▼ et ▲ côte à côte dessous
  function roueFenetre(parent, cx, y, o){
    var obj = { i:0 }, g = s("g");
    g.appendChild(s("rect", { x:cx - 30, y:y, width:60, height:58, rx:6, class:"cadran" }));
    var aff = texte(cx, y + 40, "", "cadran-txt", "middle");
    g.appendChild(aff);
    function maj(){ aff.textContent = o.valeurs[obj.i]; }
    [[-1, cx - 42, "▼"], [1, cx + 2, "▲"]].forEach(function(b){
      var bg = s("g", { class:"bouton-svg cliquable" },
        s("rect", { x:b[1], y:y + 80, width:40, height:28, rx:6, class:"fond-b" }),
        texte(b[1] + 20, y + 100, b[2], "txt-b2", "middle"));
      cliquable(bg, o.nom + (b[0] > 0 ? " : valeur suivante" : " : valeur précédente"), function(){
        var n = o.valeurs.length; obj.i = (obj.i + b[0] + n) % n; maj();
      });
      g.appendChild(bg);
    });
    parent.appendChild(g);
    maj();
    obj.valeur = function(){ return o.valeurs[obj.i]; };
    return obj;
  }

  // Clavier numérique (coffre-fort) : afficheur, chiffres, C, OK
  function clavier(parent, x, y, n, valider){
    var saisie = "", g = s("g");
    g.appendChild(s("rect", { x:x, y:y, width:216, height:56, rx:6, class:"lcd" }));
    var aff = texte(x + 108, y + 38, "", "lcd-txt", "middle");
    g.appendChild(aff);
    function maj(){ var t = saisie; while(t.length < n) t += "_"; aff.textContent = t.split("").join(" "); }
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "OK"].forEach(function(k, i){
      var bx = x + (i % 3) * 74, by = y + 70 + Math.floor(i / 3) * 56;
      var bg = s("g", { class:"bouton-svg cliquable" + (k === "OK" ? " action" : "") },
        s("rect", { x:bx, y:by, width:66, height:48, rx:7, class:"fond-b" }),
        texte(bx + 33, by + 31, k, "txt-b2", "middle"));
      cliquable(bg, k === "C" ? "Effacer" : k === "OK" ? "Valider le code" : "Touche " + k, function(){
        if(k === "C") saisie = "";
        else if(k === "OK"){ var t = saisie; saisie = ""; maj(); valider(t); return; }
        else if(saisie.length < n) saisie += k;
        maj();
      });
      g.appendChild(bg);
    });
    parent.appendChild(g);
    maj();
  }

  // Champ où l'élève écrit le résultat de son calcul (accepte la virgule, le point et les fractions « 2/5 »)
  function saisie(parent, x, y, w, nom){
    var fo = s("foreignObject", { x:x, y:y, width:w, height:38 });
    var input = document.createElement("input");
    input.type = "text"; input.className = "saisie-num"; input.setAttribute("inputmode", "decimal");
    input.setAttribute("autocomplete", "off"); input.setAttribute("aria-label", nom); input.placeholder = "?";
    fo.appendChild(input);
    parent.appendChild(fo);
    return { el:input, valeur:function(){
      var v = input.value.replace(/\s/g, "").replace(",", ".");
      var f = v.split("/");
      if(f.length === 2) return parseFloat(f[0]) / parseFloat(f[1]);
      return v === "" ? NaN : Number(v);
    } };
  }

  // Bouton dessiné dans la scène (action de jeu)
  function bouton(parent, x, y, w, hh, libelle, action, classe){
    var g = s("g", { class:"bouton-svg cliquable " + (classe === undefined ? "action" : classe) },
      s("rect", { x:x, y:y, width:w, height:hh, rx:9, class:"fond-b" }),
      texte(x + w / 2, y + hh / 2 + 5, libelle, "txt-b2", "middle"));
    cliquable(g, libelle, action);
    parent.appendChild(g);
    return g;
  }

  // Engrenage : polygone de dents
  function engrenage(cx, cy, z, module, classe){
    var rp = module * z / 2, ra = rp + module, rr = rp - 1.25 * module, pas = 2 * Math.PI / z, pts = [];
    for(var i = 0; i < z; i++){
      var a = i * pas;
      [[rr, a], [ra, a + .25 * pas], [ra, a + .5 * pas], [rr, a + .75 * pas]].forEach(function(p){
        pts.push((cx + p[0] * Math.cos(p[1])).toFixed(1) + "," + (cy + p[0] * Math.sin(p[1])).toFixed(1));
      });
    }
    return s("g", null,
      s("polygon", { points:pts.join(" "), class:"roue " + (classe || "") }),
      s("circle", { cx:cx, cy:cy, r:Math.max(7, rp * .28), fill:"#0b0e12", stroke:"#93a1b3", "stroke-width":1.5 }));
  }

  // Fragment de note (symbole + lettre), en HTML pour les messages
  function fragmentDessin(sym, lettre){
    return '<span class="fragment"><span class="sym">' + sym + '</span><span class="let">' + lettre + '</span></span>';
  }

  /* ======================================================================
     3. Objets de l'inventaire et fragments
     ====================================================================== */
  var OBJETS = {
    table:{ nom:"Page de cours", icone:function(){ return s("g", null, s("rect", { x:9, y:5, width:22, height:30, fill:"#ece2c8" }), s("path", { d:"M13 12 h14 M13 18 h14 M13 24 h10", stroke:"#8a7a5a", "stroke-width":2 })); },
      voir:"<p>Une page arrachée d'un cahier de cours :</p><table><tr><th>Caractères</th><th>Codes ASCII (en décimal)</th></tr><tr><td>'0' à '9'</td><td>48 à 57</td></tr><tr><td>'A' à 'Z'</td><td>65 à 90</td></tr></table><p>Les caractères se suivent dans l'ordre : 'A' = 65, 'B' = 66, 'C' = 67…</p>" },
    tournevis:{ nom:"Tournevis", icone:function(){ return s("g", null, s("rect", { x:5, y:16, width:15, height:9, rx:3, fill:"#e0a040" }), s("rect", { x:20, y:19, width:15, height:3, fill:"#c3ccd6" })); },
      voir:"<p>Un tournevis cruciforme, au manche usé.</p>" },
    fusible:{ nom:"Fusible", icone:function(){ return s("g", null, s("rect", { x:10, y:14, width:20, height:12, rx:3, fill:"#e8eef5", opacity:.8 }), s("rect", { x:5, y:16, width:6, height:8, fill:"#c3ccd6" }), s("rect", { x:29, y:16, width:6, height:8, fill:"#c3ccd6" }), s("line", { x1:11, y1:20, x2:29, y2:20, stroke:"#555" })); },
      voir:"<p>Un fusible 10 A, avec une étiquette : « Armoire de la porte, voiture 2 ».</p>" },
    lampe:{ nom:"Lampe torche", icone:function(){ return s("g", null, s("rect", { x:5, y:16, width:20, height:9, rx:2, fill:"#59636f" }), s("path", { d:"M25 14 L32 11 V30 L25 27 Z", fill:"#8794a5" }), s("path", { d:"M34 13 L39 9 M34 20 H40 M34 27 L39 31", stroke:"#ffe6a8", "stroke-width":1.6 })); },
      voir:"<p>Une lampe torche, piles chargées.</p>" },
    badge:{ nom:"Badge", icone:function(){ return s("g", null, s("rect", { x:5, y:10, width:30, height:20, rx:3, fill:"#e8eef5" }), s("rect", { x:9, y:14, width:9, height:11, fill:"#62c6ff" }), s("path", { d:"M21 16 h10 M21 21 h10 M21 26 h7", stroke:"#556", "stroke-width":2 })); },
      voir:"<p>Badge sans contact du contrôleur : « Accès zones techniques ».</p>" },
    sonde:{ nom:"Sonde de température", icone:function(){ return s("g", null, s("rect", { x:17, y:5, width:6, height:22, rx:3, fill:"#e6edf3" }), s("circle", { cx:20, cy:29, r:6, fill:"#ff6359" }), s("path", { d:"M23 10 q8 4 10 14", stroke:"#888", fill:"none", "stroke-width":2 })); },
      voir:"<p>Une sonde de température neuve, avec son câble. Elle mesure la température de l'air et transmet la mesure à un régulateur.</p>" },
    fragments:{ nom:"Fragments de note", icone:function(){ return s("g", null, s("path", { d:"M8 8 L30 6 L32 20 L22 22 L24 33 L9 34 Z", fill:"#ece2c8", stroke:"#b9a77f" }), s("path", { d:"M12 14 h12 M12 20 h8", stroke:"#8a7a5a", "stroke-width":2 })); } }
  };
  /* ---------- Valeurs propres à chaque partie ----------
     Chaque partie reçoit un numéro (0 à 1023) tiré au hasard au départ. Toutes les réponses
     (codes, mots, données des calculs…) en découlent : deux groupes voisins n'ont pas les
     mêmes réponses. Le numéro est affiché dans le carnet d'indices et dans la sauvegarde ;
     les réponses d'un numéro s'affichent en ajoutant ?prof à l'adresse de la page. */
  var NB_PARTIES = 1024;
  function alea(graine){
    var a = graine >>> 0;
    return function(){
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function milliers(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }
  function virgule(x){ return String(x).replace(".", ","); }
  function hex2(x){ return ("0" + x.toString(16).toUpperCase()).slice(-2); }
  var SYMBOLES_PORTES = { "ET":"&", "OU":"≥1", "OU-X":"=1", "NON":"1", "NON-ET":"&" };
  var MOTS_FRIGO = ["DIODE", "LASER", "ROBOT", "PIXEL", "RADAR", "VOLTS", "TURBO", "CABLE", "OCTET", "WATTS", "JOULE", "ONDES", "CYCLE", "TESLA", "BOSON", "QUARK", "PILES", "SOUDE"];
  var MOTS_FREIN = ["FREIN", "ARRET", "SABOT", "PATIN", "RAILS", "QUAIS", "WAGON", "TRAIN", "VOIES", "GARES", "CALME", "LIGNE"];
  var ROUES_TREUIL = [15, 20, 30, 40, 50, 75];
  function genererPartie(n){
    var r = alea(Math.imul(n + 1, 2654435761));
    function ent(a, b){ return a + Math.floor(r() * (b - a + 1)); }
    function choix(t){ return t[Math.floor(r() * t.length)]; }
    function melanger(t){ t = t.slice(); for(var i = t.length - 1; i > 0; i--){ var j = Math.floor(r() * (i + 1)), x = t[i]; t[i] = t[j]; t[j] = x; } return t; }
    var P = { n:n };
    // voiture 1 : cadenas de la valise (rouge, bleu, vert) et équation du boîtier logique
    P.valise = [ent(1, 9), ent(1, 9), ent(1, 9)];
    P.logique = choix([
      { g1:"OU", g3:"ET", eq:"S = (A OU B) ET (NON C)" },
      { g1:"OU-X", g3:"ET", eq:"S = (A OU-X B) ET (NON C)" },
      { g1:"ET", g3:"OU", eq:"S = (A ET B) OU (NON C)" } ]);
    P.logique.hs = choix(["A", "B"]);
    P.logique.marche = P.logique.hs === "A" ? "B" : "A";
    // voiture 2 : mot du réfrigérateur, codes du ticket imprimés dans le désordre
    P.mot = choix(MOTS_FRIGO);
    P.ticket = melanger([0, 1, 2, 3, 4]);
    // voiture 3 : retour sur investissement des LED, programme du tiroir
    var ans = ent(3, 8), eco = choix([500, 600, 700, 800, 900]), neuf = choix([300, 400, 500]), annee = choix([2025, 2026]);
    P.coffre = { invest:ans * eco, ancien:neuf + eco, neuf:neuf, eco:eco, ans:ans, annee:annee, code:String(annee + ans) };
    var t = { depart:ent(15, 80) * 10, fin:choix([5, 6]), reste:choix([1, 0]), plus:choix(["i * i", "3 * i"]), moins:choix(["i", "2 * i"]) };
    var code = t.depart, etapes = [];
    for(var i = 1; i < t.fin; i++){
      if(i % 2 === t.reste) code += t.plus === "i * i" ? i * i : 3 * i;
      else code -= t.moins === "i" ? i : 2 * i;
      etapes.push("i = " + i + " (" + (i % 2 ? "impair" : "pair") + ") : " + code);
    }
    t.code = String(code); t.etapes = etapes;
    P.tiroir = t;
    // voiture 4 : étiquettes des bagages (petite rose, bleue à roulettes, grosse marron), treuil
    P.caisse = [ent(1, 9), ent(1, 9), ent(1, 9)];
    var rap = choix([.2, .3, .4, .5, .6, .75, .8]), mot = choix([1000, 1500, 3000]);
    var paires = [];
    ROUES_TREUIL.forEach(function(a){ ROUES_TREUIL.forEach(function(b){ if(a < b && Math.abs(a / b - rap) < 1e-9) paires.push([a, b]); }); });
    P.treuil = { r:rap, moteur:mot, tambour:Math.round(mot * rap), paires:paires };
    // voiture 5 : température demandée, passerelle
    P.temp = ent(19, 22);
    for(var essai = 0; essai < 500; essai++){
      var F = choix([800, 1000, 1200, 1500]), L = choix([1000, 1200, 1500]), M = F * L / 4;
      var pool = [];
      [150, 200, 250, 300].forEach(function(b){ [18, 22, 25, 27, 30, 35, 40, 45].forEach(function(hh){ pool.push([b, hh, M / (b * hh * hh / 6)]); }); });
      pool = melanger(pool);
      var bonne = pool.filter(function(p){ return p[2] >= 6 && p[2] <= 9.5; })[0];
      var mauvaises = pool.filter(function(p){ return p[2] >= 10.6 && p[2] <= 35; }).slice(0, 3);
      if(bonne && mauvaises.length === 3){
        P.passerelle = { F:F, L:L, M:M, planches:melanger([bonne].concat(mauvaises)).map(function(p){ return [p[0], p[1]]; }), bonne:[bonne[0], bonne[1]], sigma:bonne[2] };
        break;
      }
    }
    // voiture 6 : compresseur du frein, mot du frein d'urgence
    var cas = choix([16, 20]);
    var P_W = cas === 16 ? ent(25, 35) * 100 : ent(39, 44) * 100;
    P.disj = { P:P_W, I:P_W / 230, calibre:cas, section:cas === 16 ? "1,5" : "2,5" };
    P.ordre = melanger(["■", "▲", "●", "◆", "★"]);
    P.motFinal = choix(MOTS_FREIN);
    P.lettre = {};
    P.ordre.forEach(function(sy, k){ P.lettre[sy] = P.motFinal[k]; });
    return P;
  }
  var cachePartie = null;
  function pt(){
    var n = etat && typeof etat.partie === "number" ? etat.partie : 0;
    if(!cachePartie || cachePartie.n !== n) cachePartie = genererPartie(n);
    return cachePartie;
  }
  function tirerPartie(){ return Math.floor(Math.random() * NB_PARTIES); }
  function frag(sym){ return fragmentDessin(sym, pt().lettre[sym]); }

  // Icônes illustrées (src/img/ico-*.webp) à la place des petits dessins, quand elles existent
  function icoImage(nom, x, taille){
    var src = (window.EscapeImages || {})["ico-" + nom];
    return src ? s("image", { href:src, x:x, y:x, width:taille, height:taille, preserveAspectRatio:"xMidYMid meet" }) : null;
  }
  Object.keys(OBJETS).forEach(function(id){
    var dessin = OBJETS[id].icone;
    OBJETS[id].icone = function(){ return icoImage(id, 0, 40) || dessin(); };
  });
  Object.keys(ICONES).forEach(function(id){
    var dessin = ICONES[id];
    ICONES[id] = function(){ return icoImage(id, -16, 32) || dessin(); };
  });

  // SOLUTION (énigme finale) : un fragment par voiture ; l'ordre des symboles est affiché dans la cabine.
  var FRAGMENTS = [
    { drapeau:"fragE", sym:"●" },
    { drapeau:"fragN", sym:"★" },
    { drapeau:"fragF", sym:"■" },
    { drapeau:"fragR", sym:"▲" },
    { drapeau:"fragI", sym:"◆" } ];
  FRAGMENTS.forEach(function(fr){ Object.defineProperty(fr, "lettre", { get:function(){ return pt().lettre[fr.sym]; } }); });

  /* ======================================================================
     4. Les voitures
     Chaque voiture : titre, intro (à la première entrée), dessiner(sc),
     porteFermee (message quand on clique la porte fermée), etapes (objectif et
     indices, dans l'ordre : l'étape en cours est la première non faite).
     J est l'interface du moteur (partie 5).
     ====================================================================== */
  var VOITURES = [

    /* ---------- Voiture 1 : compartiment couchettes ---------- */
    {
      titre:"Voiture 1 · couchettes",
      intro:"Vous vous réveillez dans un compartiment couchettes. Le train roule à vive allure, le couloir est désert et la porte vers la voiture 2 est verrouillée. Dans le haut-parleur, une annonce grésille : « … voie fermée après la gare de Vacances… freinage impossible depuis le poste central… ». Il faut rejoindre la cabine de conduite.",
      porteFermee:"La porte est verrouillée électriquement. Son boîtier de commande est juste à côté.",
      etapes:[
        { fait:function(){ return J.f("valise") && (J.a("tournevis") || J.f("capot")); }, objectif:"Ouvrir la valise.",
          get indices(){ var v = pt().valise; return ["Le cadenas de la valise a trois molettes de couleurs : rouge, bleu, vert. Cherchez des chiffres de ces couleurs dans le compartiment.",
                   "Rouge : la plaque du compartiment (" + v[0] + "). Bleu : l'oreiller (" + v[1] + "). Vert : l'étiquette de la bouteille (" + v[2] + "). Code : " + v.join("-") + "."]; } },
        { fait:function(){ return J.f("capot"); }, objectif:"Ouvrir le boîtier de commande de la porte.",
          indices:["Le capot du boîtier est vissé : il faut un outil.",
                   "Cliquez sur le tournevis dans l'inventaire pour le prendre en main, puis cliquez sur le boîtier, à droite, à côté de la porte."] },
        { fait:function(){ return J.f("porte1"); }, objectif:"Réparer la logique de commande de la porte.",
          get indices(){ var L = pt().logique; return ["La notice donne l'équation : il faut d'abord combiner A et B, inverser C, puis réunir les deux résultats.",
                   "Case 1 : " + L.g1 + " (" + SYMBOLES_PORTES[L.g1] + "). Case 2 : NON. Case 3 : " + L.g3 + " (" + SYMBOLES_PORTES[L.g3] + "). " + L.hs + " est hors service et reste à 0 : pour S = 1, il faut " + (L.g1 === "ET" ? "C = 0" : L.marche + " = 1 et C = 0") + "."]; } }
      ],
      image:"voiture1",
      porte:{ x:808, y:28, w:110, h:510, feu:[845, 43] },
      dessiner:function(sc){
        var o = sc.c("objets");
        // inscriptions ajoutées sur l'illustration
        var V = pt().valise;
        o.appendChild(s("text", { x:300, y:386, class:"chiffre-oreiller", "text-anchor":"middle", transform:"rotate(-4 300 376)" }, String(V[1])));
        o.appendChild(s("text", { x:707, y:185, class:"plaque-txt", "text-anchor":"middle", style:"font-size:8px" }, "COMPARTIMENT"));
        o.appendChild(texte(707, 217, String(V[0]), "chiffre-plaque", "middle"));
        o.appendChild(s("rect", { x:532, y:331, width:18, height:18, rx:2, fill:"#2fbf71", stroke:"#1b4d30" }));
        o.appendChild(s("text", { x:541, y:345, class:"chiffre-etiquette", "text-anchor":"middle", style:"font-size:13px" }, String(V[2])));
        if(J.a("table")) tampon(sc, 196, 420, 116, 72, 0, 58);
        // valise ouverte
        if(J.f("valise") && !poserCalque(sc, "etat-valise", 550, 380.25, 181.25, 171.88)){
          o.appendChild(s("path", { d:"M572 432 L588 372 H716 L698 432 Z", fill:"#3f2716", stroke:"#2a180c", "stroke-width":3 }));
          o.appendChild(s("path", { d:"M582 426 L594 380 H706 L692 426 Z", fill:"#5b3a22", stroke:"#2a180c", "stroke-width":1.5 }));
          o.appendChild(s("path", { d:"M574 432 H696 L692 446 H578 Z", fill:"#1a0f08" }));
        }
        // boîtier de commande de la porte
        if(J.f("capot") && !poserCalque(sc, "etat-capot", 921.25, 196.5, 51.25, 83.75)){
          o.appendChild(s("rect", { x:934, y:209, width:38, height:58, rx:3, fill:"#121821", stroke:"#2a3442" }));
          o.appendChild(s("path", { d:"M940 222 h26 M940 237 h14 M940 252 h22", stroke:J.f("porte1") ? "#ffb627" : "#4b5768", "stroke-width":3 }));
        }

        objet(sc, 380, 145, 256, 190, { nom:"Fenêtre", voir:function(){ J.dire("Dehors, la campagne défile dans la nuit. Le train roule beaucoup trop vite."); } });
        objet(sc, 80, 100, 282, 148, { nom:"Couchette du haut", voir:function(){ J.dire("La couchette du haut est vide. Le drap est encore tiède…"); } });
        objet(sc, 222, 335, 148, 70, { nom:"Oreiller", voir:function(){ J.dire("Un oreiller bleu, brodé d'un grand " + V[1] + ". Drôle de décoration."); } });
        if(!J.a("table")) objet(sc, 200, 425, 108, 62, { nom:"Feuille sur la couchette", voir:function(){ J.prendre("table", "Vous ramassez une page de cours arrachée : une table de codes ASCII. Elle pourra servir."); } });
        objet(sc, 662, 164, 92, 64, { nom:"Plaque du compartiment", voir:function(){ J.dire("Une plaque rouge : « Compartiment " + V[0] + " »."); } });
        objet(sc, 522, 300, 38, 66, { nom:"Bouteille", voir:function(){ J.dire("Une bouteille d'eau gazeuse. Sur l'étiquette verte, un gros " + V[2] + "."); } });
        objet(sc, 562, 400, 145, 135, { nom:"Valise", voir:function(){
          if(J.f("valise")) return (J.a("tournevis") || J.f("capot")) ? J.dire("La valise est vide maintenant.") : valiseOuverte();
          J.grosPlan("Valise", function(gp){
            var g = gp.c("objets");
            fond(gp, "gp-valise");
            pastille(g, 500, 186, 190, "Cadenas à 3 chiffres");
            var chiffres = "0123456789".split("");
            // SOLUTION : chiffres rouge, bleu, vert de la partie (pt().valise)
            var r1 = roue(g, 382, 218, { valeurs:chiffres, couleur:"#9e2b25", nom:"molette rouge" });
            var r2 = roue(g, 472, 218, { valeurs:chiffres, couleur:"#2f6fb0", nom:"molette bleue" });
            var r3 = roue(g, 562, 218, { valeurs:chiffres, couleur:"#2e7d4f", nom:"molette verte" });
            bouton(g, 400, 392, 200, 50, "Ouvrir la valise", function(){
              var code = r1.valeur() + r2.valeur() + r3.valeur();
              if(code !== V.join("")) return J.essai(false, "Le cadenas ne bouge pas.");
              J.essai(true);
              J.set("valise");
              valiseOuverte("Clic ! Le cadenas s'ouvre.");
            });
          });
        } });
        function valiseOuverte(msg){
          grosPlanOuvert("Valise ouverte", "gp-valise-ouverte", [["Tournevis", 298, 274, 230, 96], ["Morceau de papier déchiré", 530, 294, 198, 98]], function(){
            J.set("fragE"); J.prendre("tournevis");
            J.dire("Vous prenez le <b>tournevis</b> et le <b>morceau de papier déchiré</b>, où l'on lit " + frag("●") + ". Les deux vont dans l'inventaire.", "ok");
          }, msg);
        }
        objet(sc, 922, 196, 62, 84, { nom:"Boîtier de commande de la porte",
          voir:function(){
            if(!J.f("capot")) return J.dire("Le capot du boîtier est fixé par quatre vis cruciformes.");
            if(J.f("porte1")) return J.dire("Le boîtier fonctionne : la porte est ouverte.");
            grosPlanLogique();
          },
          avec:{ tournevis:function(){
            if(J.f("capot")) return J.dire("Le capot est déjà démonté.");
            J.set("capot"); J.dire("Vous dévissez les quatre vis : le capot tombe. À l'intérieur, trois supports de portes logiques sont vides. Cliquez sur le boîtier pour l'examiner.", "ok");
          } } });
      }
    },

    /* ---------- Voiture 2 : voiture-bar ---------- */
    {
      titre:"Voiture 2 · bar",
      intro:"La voiture-bar, éclairée par des néons blafards. La porte vers la voiture 3 est une porte motorisée : elle est restée bloquée, et le voyant de l'armoire électrique est rouge.",
      porteFermee:"La porte motorisée ne réagit pas : elle n'est plus alimentée. L'armoire électrique est juste à côté.",
      etapes:[
        { fait:function(){ return J.f("frigo") && (J.a("fusible") || J.f("fusiblePose")); }, objectif:"Ouvrir le réfrigérateur.",
          get indices(){ var m = pt().mot; return ["Le dernier ticket de la caisse donne le code du cadenas en hexadécimal : chaque nombre est le code d'une lettre, et le rang indique sa place dans le mot. La page de cours trouvée dans la voiture 1 donne les codes ASCII.",
                   "Dans l'ordre des rangs : " + m.split("").map(function(c){ var x = c.charCodeAt(0); return hex2(x) + " = " + Math.floor(x / 16) + " × 16 + " + (x % 16) + " = " + x + " '" + c + "'"; }).join(" ; ") + ". Code : " + m + "."]; } },
        { fait:function(){ return J.f("fusiblePose"); }, objectif:"Remettre l'armoire électrique en état.",
          indices:["Il manque une pièce dans l'armoire. Elle était rangée au frais…",
                   "Ouvrez l'armoire, prenez le fusible en main (inventaire) et cliquez sur le porte-fusible vide."] },
        { fait:function(){ return J.f("porte2"); }, objectif:"Réarmer la chaîne d'énergie de la porte.",
          indices:["Dans une chaîne d'énergie, l'énergie est fournie (alimenter), mise en réserve (stocker), dosée (distribuer), transformée (convertir), puis amenée jusqu'à la porte (transmettre).",
                   "Alimentation 72 V : Alimenter. Batterie : Stocker. Variateur : Distribuer. Moteur : Convertir. Réducteur et courroie : Transmettre."] }
      ],
      image:"voiture2",
      porte:{ x:845, y:118, w:122, h:385, feu:[877, 210] },
      dessiner:function(sc){
        var o = sc.c("objets");
        // ardoise du menu
        o.appendChild(texte(598, 156, "MENU", "craie", "middle"));
        [170, 182].forEach(function(y){ o.appendChild(s("line", { x1:548, x2:648, y1:y, y2:y, stroke:"#cfd8cf", "stroke-width":2, "stroke-dasharray":"22 5 34 6", opacity:.6 })); });
        // réfrigérateur ouvert : plus de cadenas, lumière intérieure
        if(J.f("frigo") && !poserCalque(sc, "etat-frigo", 608.75, 202.75, 78.75, 215)){
          tampon(sc, 608, 294, 34, 60, 0, -58);
        }
        o.appendChild(s("circle", { cx:765, cy:210, r:5, class:J.f("porte2") ? "voyant vert" : "voyant" }));

        objet(sc, 320, 160, 232, 165, { nom:"Étagères à bouteilles", voir:function(){ J.dire("Des bouteilles et des verres, alignés avec soin. Rien d'utile."); } });
        objet(sc, 522, 120, 154, 82, { nom:"Ardoise du menu", voir:function(){ J.zoom("Menu du bar", "<p class='mono'>Café ……………… 2,00 €<br>Thé ………………… 2,00 €<br>Chocolat chaud … ÉPUISÉ<br>Jambon-beurre … 4,50 €<br>────────────────<br>Les desserts sont au réfrigérateur.<br>Il est fermé au cadenas depuis<br>qu'on nous les vole.</p>"); } });
        objet(sc, 138, 234, 178, 120, { nom:"Caisse enregistreuse", voir:function(){
          J.zoom("Dernier ticket de la caisse", "<p class='mono'>BAR · TRAIN DE NUIT N° 2026<br>────────────────<br>*** MAINTENANCE ***<br>Nouveau code du cadenas<br>du réfrigérateur :<br><br>" + pt().ticket.map(function(k){ return "lettre n° " + (k + 1) + " ..... <b>" + hex2(pt().mot.charCodeAt(k)) + "</b>"; }).join("<br>") + "<br><br>(un octet par lettre, écrit en<br>hexadécimal ; imprimé dans le<br>désordre : suivez les numéros)<br>────────────────<br>Merci de votre visite</p>");
        } });
        objet(sc, 810, 230, 28, 52, { nom:"Bouton de la porte", voir:function(){ J.dire("Le bouton d'ouverture de la porte. Sans courant, il ne fait rien."); } });
        objet(sc, 552, 210, 132, 235, { nom:"Réfrigérateur", voir:function(){
          if(J.f("frigo")) return (J.a("fusible") || J.f("fusiblePose")) ? J.dire("Le réfrigérateur est ouvert. Il ne reste que des yaourts.") : frigoOuvert();
          J.grosPlan("Cadenas du réfrigérateur", function(gp){
            var g = gp.c("objets");
            fond(gp, "gp-frigo");
            var lettres = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
            var roues = [];
            for(var i = 0; i < 5; i++) roues.push(roue(g, 419 + i * 33, 323, { valeurs:lettres, largeur:30, couleur:"#7a6224", nom:"lettre " + (i + 1) }));
            pastille(g, 500, 474, 180, "Cadenas à 5 lettres");
            bouton(g, 400, 496, 200, 46, "Ouvrir", function(){
              var mot = roues.map(function(r){ return r.valeur(); }).join("");
              // SOLUTION : mot de la partie (pt().mot), codes ASCII en hexadécimal sur le ticket
              if(mot !== pt().mot) return J.essai(false, "Le cadenas reste fermé.");
              J.essai(true);
              J.set("frigo");
              frigoOuvert("Le cadenas s'ouvre, les portes du réfrigérateur aussi.");
            });
          });
        } });
        function frigoOuvert(msg){
          grosPlanOuvert("Réfrigérateur ouvert", "gp-frigo-ouvert", [["Fusible", 432, 236, 64, 48], ["Morceau de papier déchiré", 496, 242, 70, 46]], function(){
            J.set("fragN"); J.prendre("fusible");
            J.dire("Entre deux yaourts : un <b>fusible</b> étiqueté « Armoire de la porte, voiture 2 », et un papier déchiré : " + frag("★") + ". Vous prenez les deux.", "ok");
          }, msg);
        }
        objet(sc, 686, 184, 102, 148, { nom:"Armoire électrique", voir:grosPlanArmoire, avec:{ fusible:function(){ grosPlanArmoire(); J.dire("L'armoire est ouverte : prenez de nouveau le fusible en main et cliquez sur le porte-fusible vide."); } } });
      }
    },

    /* ---------- Voiture 3 : bureau du contrôleur ---------- */
    {
      titre:"Voiture 3 · bureau du contrôleur",
      intro:"Le bureau du contrôleur. Des papiers en désordre, un coffre-fort au sol. La porte vers le fourgon est tenue par une ventouse magnétique, commandée par un lecteur de badge… dont l'électronique a été démontée.",
      porteFermee:"La porte est maintenue fermée par une ventouse magnétique. Le lecteur de badge, à côté, est éteint.",
      etapes:[
        { fait:function(){ return J.f("coffre") && J.a("lampe"); }, objectif:"Ouvrir le coffre-fort.",
          get indices(){ var c = pt().coffre; return ["Le post-it du coffre parle de l'année où les LED seront remboursées. Il faut le temps de retour sur investissement : coût de l'investissement ÷ économie réalisée chaque année.",
                   "Économie : " + milliers(c.ancien) + " − " + milliers(c.neuf) + " = " + milliers(c.eco) + " € par an. " + milliers(c.invest) + " ÷ " + milliers(c.eco) + " = " + c.ans + " ans. Installées en janvier " + c.annee + " : remboursées en " + c.code + "."]; } },
        { fait:function(){ return (J.f("tiroir") && J.a("badge")) || J.f("porte3"); }, objectif:"Ouvrir le petit meuble à tiroirs du bureau.",
          get indices(){ var t = pt().tiroir; return ["Le pense-bête du contrôleur, au mur, est un programme Python : exécutez-le à la main en notant la valeur de code à chaque tour de boucle. Attention, range(1, " + t.fin + ") donne i = " + [1, 2, 3, 4, 5].slice(0, t.fin - 1).join(", ") + ".",
                   "Départ " + t.depart + ". " + t.etapes.join(". ") + ". Code : " + t.code.split("").join("-") + "."]; } },
        { fait:function(){ return J.f("porte3"); }, objectif:"Remettre le lecteur de badge en service et ouvrir la porte.",
          indices:["La chaîne d'information doit acquérir l'identifiant du badge (capteur), le traiter (microcontrôleur), puis agir sur la ventouse magnétique qui tient la porte (actionneur).",
                   "Capteur : lecteur RFID. Actionneur : électroaimant. Ensuite, prenez le badge en main et cliquez sur la zone de lecture."] }
      ],
      image:"voiture3",
      porte:{ x:845, y:76, w:110, h:448, feu:[898, 64] },
      dessiner:function(sc){
        var o = sc.c("objets");
        // tableau blanc : composition du train
        o.appendChild(s("text", { x:652, y:196, class:"etiq-txt", "text-anchor":"middle", style:"font-size:12px" }, "COMPOSITION DU TRAIN"));
        for(var k = 0; k < 6; k++) o.appendChild(s("rect", { x:571 + k * 28, y:214, width:24, height:18, rx:3, fill:k === 2 ? "#ffb627" : (k === 5 ? "#7a2018" : "#2c4a7a") }));
        o.appendChild(s("text", { x:652, y:264, class:"etiq-txt", "text-anchor":"middle", style:"font-size:11px" }, "Vous êtes ici : voiture 3"));
        // coffre ouvert
        if(J.f("coffre") && !poserCalque(sc, "etat-coffre", 500, 370.25, 112.5, 153.75)){
          o.appendChild(s("rect", { x:513, y:368, width:88, height:118, rx:3, fill:"#0d1117", stroke:"#1f2731", "stroke-width":3 }));
          o.appendChild(s("path", { d:"M513 368 L474 350 V502 L513 486 Z", fill:"#4a5563", stroke:"#1f2731", "stroke-width":2 }));
        }
        if(J.f("tiroir") && !poserCalque(sc, "etat-tiroir", 375, 361.5, 106.25, 96.25)) o.appendChild(s("path", { d:"M429 322 h56 l8 14 h-72 Z", fill:"#8a939c", stroke:"#2a3038", "stroke-width":1.5 }));
        o.appendChild(s("circle", { cx:823, cy:240, r:3.5, class:J.f("porte3") ? "voyant vert" : "voyant" }));

        objet(sc, 552, 160, 200, 145, { nom:"Affiche : composition du train", voir:function(){ J.zoom("Composition du train de nuit", "<p class='mono'>1 · Couchettes<br>2 · Bar<br>3 · Service, bureau du contrôleur ← vous êtes ici<br>4 · Fourgon à bagages<br>5 · Couchettes<br>6 · Locomotive (cabine de conduite)</p>"); } });
        objet(sc, 25, 135, 180, 270, { nom:"Veste du contrôleur", voir:function(){ J.dire("La veste et la casquette du contrôleur. Dans les poches : un stylo et un vieux ticket de métro. Rien d'utile."); } });
        // SOLUTION (tiroir) : programme de la partie exécuté à la main (pt().tiroir)
        var T = pt().tiroir, C = pt().coffre;
        objet(sc, 150, 226, 270, 84, { nom:"Notes au mur", voir:function(){ J.zoom("Pense-bête du contrôleur", "<p>Au milieu des horaires et des consignes, une feuille épinglée :</p><pre class='mono code'># code du tiroir du bureau\n# (pour ne plus l'oublier)\ncode = " + T.depart + "\nfor i in range(1, " + T.fin + "):\n    if i % 2 == " + T.reste + ":\n        code = code + " + T.plus + "\n    else:\n        code = code - " + T.moins + "\nprint(code)</pre>"); } });
        objet(sc, 424, 284, 66, 40, { nom:"Meuble à tiroirs", voir:function(){
          if(J.f("tiroir")) return (J.a("badge") || J.f("porte3")) ? J.dire("Le tiroir est vide.") : tiroirOuvert();
          J.grosPlan("Meuble à tiroirs", function(gp){
            var g = gp.c("objets");
            fond(gp, "gp-tiroir");
            var chiffres = "0123456789".split("");
            var r = [0, 1, 2].map(function(k){ return roue(g, 437 + k * 44, 219, { valeurs:chiffres, largeur:38, nom:"chiffre " + (k + 1) + " du tiroir" }); });
            bouton(g, 390, 400, 220, 50, "Ouvrir le tiroir", function(){
              var code = r.map(function(x){ return x.valeur(); }).join("");
              if(code !== T.code) return J.essai(false, "Le tiroir reste bloqué.");
              J.essai(true);
              J.set("tiroir");
              tiroirOuvert("Le tiroir s'ouvre.");
            });
          });
        } });
        function tiroirOuvert(msg){
          grosPlanOuvert("Tiroir ouvert", "gp-tiroir-ouvert", [["Badge", 472, 232, 284, 96]], function(){
            J.prendre("badge");
            J.dire("Le <b>badge</b> du contrôleur était là, à moitié sous un carnet à souches. Vous le prenez.", "ok");
          }, msg);
        }
        objet(sc, 442, 152, 64, 52, { nom:"Radio", voir:function(){ J.dire("Une vieille radio. Elle ne capte que du grésillement."); } });
        // SOLUTION (coffre) : année d'installation + investissement ÷ (ancien coût − nouveau coût) (pt().coffre)
        objet(sc, 190, 326, 82, 42, { nom:"Devis", voir:function(){ J.zoom("Devis", "<p class='mono'>DEVIS N° " + (C.annee - 1) + "-118<br>Remplacement de l'éclairage du train par des LED<br>────────────────<br>Fourniture et pose : <b>" + milliers(C.invest) + " €</b><br><br>Installation réalisée en <b>janvier " + C.annee + "</b>.</p>"); } });
        objet(sc, 272, 324, 100, 44, { nom:"Facture d'électricité", voir:function(){ J.zoom("Ancienne facture", "<p class='mono'>FACTURE D'ÉLECTRICITÉ " + (C.annee - 1) + "<br>Éclairage par tubes fluorescents<br>────────────────<br>Coût annuel : <b>" + milliers(C.ancien) + " €</b></p>"); } });
        objet(sc, 372, 324, 110, 44, { nom:"Bilan énergétique", voir:function(){ J.zoom("Bilan énergétique", "<p class='mono'>BILAN APRÈS INSTALLATION DES LED<br>────────────────<br>Coût annuel de l'éclairage avec les LED : <b>" + milliers(C.neuf) + " €</b><br><br>Durée de vie annoncée : 50 000 h.</p>"); } });
        objet(sc, 500, 355, 112, 142, { nom:"Coffre-fort", voir:function(){
          if(J.f("coffre")) return J.a("lampe") ? J.dire("Le coffre est vide.") : coffreOuvert();
          J.grosPlan("Coffre-fort", function(gp){
            var g = gp.c("objets");
            fond(gp, "gp-coffre");
            pastille(g, 663, 124, 170, "Code à 4 chiffres");
            clavier(g, 555, 150, 4, function(code){
              if(code !== C.code) return J.essai(false, "Bip-bip : code refusé.");
              J.essai(true);
              J.set("coffre");
              coffreOuvert("Bip ! La porte du coffre s'ouvre.");
            });
          });
        } });
        function coffreOuvert(msg){
          grosPlanOuvert("Coffre-fort ouvert", "gp-coffre-ouvert", [["Lampe torche", 270, 212, 156, 70], ["Morceau de papier déchiré", 428, 224, 156, 70]], function(){
            J.set("fragF"); J.prendre("lampe");
            J.dire("Vous prenez la <b>lampe torche</b> et un nouveau morceau de note : " + frag("■") + ". Pas de badge : le contrôleur a dû le ranger ailleurs.", "ok");
          }, msg);
        }
        objet(sc, 554, 390, 42, 38, { nom:"Post-it", voir:function(){ J.zoom("Post-it collé sur le coffre", "<p style='font-size:20px'>Code du coffre :<br><b>l'année où les LED auront été remboursées par les économies d'électricité.</b></p>"); } });
        objet(sc, 804, 222, 38, 72, { nom:"Lecteur de badge", voir:grosPlanBadge, avec:{ badge:function(){ grosPlanBadge(); J.dire("Le lecteur est éteint : il faut d'abord remettre son électronique en place."); } } });
      }
    },

    /* ---------- Voiture 4 : fourgon à bagages, dans le noir ---------- */
    {
      titre:"Voiture 4 · fourgon à bagages",
      intro:"Le fourgon à bagages est plongé dans le noir complet. Vous allumez la lampe torche : le faisceau suit vos gestes. Au fond, le rideau métallique est relevé par un treuil… à moitié démonté.",
      porteFermee:"Le rideau métallique est baissé. Il est relevé par un treuil électrique, juste à côté.",
      sombre:true,
      etapes:[
        { fait:function(){ return J.f("caisse") || J.f("porte4"); }, objectif:"Ouvrir la caisse de pièces.",
          get indices(){ var c = pt().caisse; return ["Le cadenas de la caisse parle des étiquettes rouges accrochées aux bagages : balayez le tas de valises avec la lampe.",
                   "Petite valise rose : " + c[0] + ". Valise à roulettes bleue : " + c[1] + ". Grosse valise marron : " + c[2] + ". Du plus petit au plus grand : " + c.join("-") + "."]; } },
        { fait:function(){ return J.f("porte4"); }, objectif:"Faire fonctionner le treuil du rideau.",
          get indices(){ var t = pt().treuil; return ["Les plaques du moteur et du tambour donnent les vitesses. Pour un engrenage : N sortie = N entrée × (Z menant ÷ Z mené).",
                   "Il faut " + milliers(t.tambour) + " = " + milliers(t.moteur) + " × Z menant ÷ Z mené, donc r = " + milliers(t.tambour) + " ÷ " + milliers(t.moteur) + " = " + virgule(t.r) + " (à noter dans le champ du réducteur), et Z menant ÷ Z mené doit valoir " + virgule(t.r) + ". Par exemple : roue de " + t.paires[0][0] + " dents sur le moteur, roue de " + t.paires[0][1] + " dents sur le tambour."]; } },
        { fait:function(){ return J.a("sonde") || J.f("sondePosee"); }, objectif:"Fouiller les bagages.",
          indices:["Une des valises est éventrée : regardez de près.", "La valise ouverte, en bas à gauche, contient une sonde de température : elle servira plus loin."] },
        { fait:function(){ return J.f("fragR"); }, objectif:"Inspecter les parois du fourgon.",
          indices:["Quelqu'un a laissé une marque à la craie sur une paroi.", "Elle est sur la paroi de gauche, en hauteur."] }
      ],
      image:"voiture4",
      porte:{ x:802, y:150, w:146, h:358, feu:[968, 252] },
      dessiner:function(sc){
        var o = sc.c("objets");
        o.appendChild(texte(124, 276, "▲ " + pt().lettre["▲"], "craie-grande", "middle"));
        if(!J.a("sonde") && !J.f("sondePosee")){
          o.appendChild(s("path", { d:"M290 486 q-30 20 -70 6", stroke:"#20252b", "stroke-width":3, fill:"none" }));
          o.appendChild(s("rect", { x:286, y:446, width:7, height:38, rx:3, fill:"#e6edf3", stroke:"#59636f" }));
          o.appendChild(s("circle", { cx:289.5, cy:487, r:6, fill:"#ff6359" }));
        }
        if(J.f("porte4")) o.appendChild(s("circle", { cx:704, cy:404, r:8, fill:"#45d98f" }));
        // étiquettes rouges des bagages (SOLUTION caisse : pt().caisse, du plus petit au plus grand)
        var K = pt().caisse.map(String), TR = pt().treuil;
        [[336, 318, K[0], -8], [366, 372, K[1], 6], [104, 432, K[2], -4]].forEach(function(e){
          o.appendChild(s("g", { transform:"rotate(" + e[3] + " " + e[0] + " " + e[1] + ")" },
            s("rect", { x:e[0] - 9, y:e[1] - 12, width:18, height:24, rx:3, fill:"#b3261e", stroke:"#5e1612" }),
            s("circle", { cx:e[0], cy:e[1] - 7, r:2, fill:"#2a0d0a" }),
            s("text", { x:e[0], y:e[1] + 9, class:"chiffre-etiquette", fill:"#fff", "text-anchor":"middle", style:"font-size:13px;fill:#fff" }, e[2])));
        });
        if(!J.f("caisse")){
          o.appendChild(s("path", { d:"M450 372 v-8 a7 7 0 0 1 14 0 v8", fill:"none", stroke:"#9aa6b2", "stroke-width":3 }));
          o.appendChild(s("rect", { x:446, y:371, width:22, height:18, rx:3, fill:"#c3a24a", stroke:"#7a6224" }));
        }

        objet(sc, 72, 220, 104, 90, { nom:"Marque à la craie", voir:function(){
          if(J.f("fragR")) return J.dire("La marque à la craie : " + frag("▲") + ". Vous l'avez déjà notée.");
          J.set("fragR");
          J.dire("À la craie, sur la paroi : " + frag("▲") + ". Le même genre de marque que sur les papiers déchirés. Vous la notez avec les autres fragments.", "ok");
        } });
        objet(sc, 90, 272, 272, 122, { nom:"Tas de valises", voir:function(){ J.dire("Des valises fermées, étiquetées « Vacances ». Rien à en tirer."); } });
        objet(sc, 156, 396, 188, 136, { nom:"Valise éventrée", voir:function(){
          if(J.a("sonde") || J.f("sondePosee")) return J.dire("Des vêtements froissés. Plus rien d'utile.");
          J.prendre("sonde", "Au milieu des vêtements : une <b>sonde de température</b> neuve, avec son câble. Vous la prenez.");
        } });
        objet(sc, 384, 348, 146, 126, { nom:"Caisse de pièces", voir:function(){
          if(J.f("caisse")) return grosPlanTreuil();
          J.grosPlan("Cadenas de la caisse de pièces", function(gp){
            var g = gp.c("objets");
            fond(gp, "gp-caisse");
            ["Code :", "étiquettes rouges", "des bagages, du plus", "petit au plus grand"].forEach(function(l, k){
              g.appendChild(s("text", { x:478, y:88 + k * 13, class:"etiq-txt", "text-anchor":"middle", style:"font-size:" + (k ? 9.5 : 11) + "px" }, l));
            });
            var chiffres = "0123456789".split("");
            var r = [0, 1, 2].map(function(k){ return roue(g, 445 + k * 38, 309, { valeurs:chiffres, largeur:32, nom:"chiffre " + (k + 1) + " de la caisse" }); });
            bouton(g, 390, 470, 220, 50, "Ouvrir la caisse", function(){
              var code = r.map(function(x){ return x.valeur(); }).join("");
              if(code !== K.join("")) return J.essai(false, "Le cadenas ne cède pas.");
              J.essai(true);
              J.set("caisse");
              J.fermerGP();
              J.dire("Le cadenas cède. La caisse est pleine de <b>roues dentées</b> : de quoi remonter le réducteur du treuil.", "ok");
            });
          });
        } });
        objet(sc, 544, 350, 240, 104, { nom:"Treuil du rideau", voir:grosPlanTreuil });
        [[324, 302, "petite valise rose"], [352, 358, "valise à roulettes bleue"], [90, 416, "grosse valise marron"]].forEach(function(e, k){
          objet(sc, e[0], e[1], 28, 32, { nom:"Étiquette rouge " + (k + 1), voir:function(){ J.dire("Une étiquette à bagage rouge, accrochée à la " + e[2] + ". Un seul chiffre y est écrit : <b>" + K[k] + "</b>."); } });
        });
        objet(sc, 580, 396, 44, 32, { nom:"Plaque du moteur", voir:function(){ J.zoom("Plaque du moteur du treuil", "<p class='mono'>MOTEUR ASYNCHRONE<br>────────────────<br>230 V · 0,55 kW<br>Vitesse : <b>" + milliers(TR.moteur) + " tr/min</b></p>"); } });
        objet(sc, 690, 436, 84, 24, { nom:"Plaque du tambour", voir:function(){ J.zoom("Plaque du tambour", "<p class='mono'>TAMBOUR D'ENROULEMENT DU RIDEAU<br>────────────────<br>Vitesse nominale : <b>" + milliers(TR.tambour) + " tr/min</b><br>Toute autre vitesse déclenche la sécurité.<br><br>Réducteur : une roue dentée sur l'arbre du moteur,<br>une roue dentée sur l'arbre du tambour.</p>"); } });
      }
    },

    /* ---------- Voiture 5 : couchettes glacées ---------- */
    {
      titre:"Voiture 5 · couchettes",
      intro:"Un froid glacial. Les vitres sont couvertes de givre et la serrure de la porte vers la locomotive est prise dans la glace. Le chauffage est arrêté, et le thermostat a perdu sa sonde.",
      porteFermee:function(){
        if(!J.f("degel")) return J.dire("La serrure est prise dans la glace : impossible de l'actionner tant qu'il fait aussi froid.");
        grosPlanPasserelle();
      },
      etapes:[
        { fait:function(){ return J.f("degel") || J.f("porte5"); }, objectif:"Remettre le chauffage en route.",
          get indices(){ var T = pt().temp; return ["Il manque l'élément qui mesure la température : il en traînait un dans les bagages de la voiture 4. Avec une hystérésis, le chauffage s'allume au seuil bas et s'éteint au seuil haut.",
                   "Posez la sonde dans le schéma de régulation, réglez les seuils à " + (T - 1) + " °C et " + (T + 1) + " °C (" + T + " °C ± 1 °C) et passez en boucle fermée."]; } },
        { fait:function(){ return J.f("fragI"); }, objectif:"Regarder ce que le dégel a révélé.",
          indices:["Le givre a fondu sur les vitres.", "Cliquez sur la vitre du fond, entre les sièges."] },
        { fait:function(){ return J.f("porte5"); }, objectif:"Réparer la passerelle vers la locomotive.",
          get indices(){ var q = pt().passerelle, b = q.bonne; return ["Cliquez sur la porte. La planche repose sur deux appuis avec la charge au milieu : M max = F × L ÷ 4, puis σ = M ÷ (I/v) avec I/v = b × h² ÷ 6. Comparez à 10 MPa, en travaillant en N et en mm (1 MPa = 1 N/mm²).",
                   "M = " + milliers(q.F) + " × " + milliers(q.L) + " ÷ 4 = " + milliers(q.M) + " N·mm. Planche " + b[0] + " × " + b[1] + " : I/v = " + b[0] + " × " + b[1] + "² ÷ 6 ≈ " + milliers(Math.round(b[0] * b[1] * b[1] / 6)) + " mm³, σ ≈ " + format1(q.sigma) + " MPa ≤ 10 MPa. Toutes les autres dépassent 10 MPa."]; } }
      ],
      image:"voiture5",
      porte:{ x:902, y:12, w:98, h:528, feu:[952, 28] },
      dessiner:function(sc){
        var o = sc.c("objets"), chaud = J.f("degel") || J.f("porte5");
        if(chaud){
          // dégel : les vitres redeviennent transparentes
          if(poserCalque(sc, "etat-degel-g", 0, -1, 245, 518.75)){
            poserCalque(sc, "etat-degel-f", 538.75, 177.75, 191.25, 163.75);
            poserCalque(sc, "etat-degel-p", 938.75, 181.5, 55, 155);
          } else {
            o.appendChild(s("rect", { x:6, y:44, width:194, height:392, rx:22, fill:"#0d1a2e", opacity:.72 }));
            o.appendChild(s("rect", { x:554, y:186, width:170, height:146, rx:16, fill:"#0d1a2e", opacity:.82 }));
          }
          o.appendChild(texte(639, 276, "◆ " + pt().lettre["◆"], "buee", "middle"));
        }
        o.appendChild(s("rect", { x:495, y:213, width:22, height:13, rx:2, fill:"#0b1a10" }));
        o.appendChild(s("text", { x:506, y:223.5, class:"lcd-mini", "text-anchor":"middle", style:"font-size:9.5px" }, chaud ? pt().temp + "°" : "6°"));

        objet(sc, 398, 444, 74, 48, { nom:"Note sur le siège", voir:function(){ J.zoom("Note des voyageurs", "<p style='font-size:19px'>« Il fait 6 °C ici ! On voudrait <b>" + pt().temp + " °C</b>, à <b>1 °C près</b>.<br>Et pas un chauffage qui claque toutes les trente secondes, merci. »</p><p>— les voyageurs de la voiture 5 (partis se réchauffer au bar)</p>"); } });
        objet(sc, 650, 395, 146, 110, { nom:"Couvertures", voir:function(){ J.dire("Une couverture abandonnée. Elle ne suffira pas à dégeler la serrure."); } });
        objet(sc, 0, 40, 206, 400, { nom:chaud ? "Vitre de gauche" : "Vitre givrée", voir:function(){ J.dire(chaud ? "La vitre est dégagée. Dehors, la neige tombe sur la campagne." : "La vitre est couverte d'une épaisse couche de givre."); } });
        if(chaud) objet(sc, 550, 182, 178, 154, { nom:"Vitre désembuée", voir:function(){
          if(!J.f("fragI")){ J.set("fragI"); return J.dire("Sur la vitre désembuée, quelqu'un a tracé du doigt : " + frag("◆") + ". Vous l'ajoutez à vos fragments.", "ok"); }
          J.dire("Sur la vitre : " + frag("◆") + ". Déjà noté.");
        } });
        else objet(sc, 550, 182, 178, 154, { nom:"Vitre givrée du fond", voir:function(){ J.dire("La vitre est couverte d'une épaisse couche de givre. On devine des traces dessous…"); } });
        objet(sc, 476, 194, 58, 68, { nom:"Thermostat", voir:grosPlanThermostat, avec:{ sonde:function(){ grosPlanThermostat(); J.dire("Le thermostat est ouvert : prenez de nouveau la sonde en main et cliquez sur l'emplacement vide du schéma."); } } });
      }
    },

    /* ---------- Voiture 6 : cabine de conduite ---------- */
    {
      titre:"Voiture 6 · cabine de conduite",
      intro:"La cabine de conduite est vide. Par le pare-brise, la voie défile dans la nuit. Au loin, les lumières de la gare de Vacances… et juste après, un signal rouge : la voie fermée. Le frein d'urgence est verrouillé par un code, et l'aiguille de son manomètre est à zéro.",
      etapes:[
        { fait:function(){ return J.f("compresseur") || J.f("frein"); }, objectif:"Remettre en marche le compresseur d'air du frein.",
          get indices(){ var d = pt().disj; return ["Le compresseur consomme P = U × I. Le calibre du disjoncteur doit être au moins égal au courant consommé, sans dépasser le courant que le câble supporte.",
                   "I = " + milliers(d.P) + " ÷ 230 ≈ " + format1(d.I) + " A. Câble de " + d.section + " mm² : " + d.calibre + " A au maximum. Seul le calibre " + d.calibre + " A convient."]; } },
        { fait:function(){ return J.f("frein"); }, objectif:"Déverrouiller et tirer le frein d'urgence.",
          get indices(){ var q = pt(); return ["Chaque voiture cachait un fragment de note : un symbole et une lettre. Le panneau du frein donne l'ordre des symboles. S'il vous en manque, retournez fouiller (valise, réfrigérateur, coffre, paroi du fourgon, vitre givrée).",
                   "Dans l'ordre " + q.ordre.join(" ") + " : " + q.motFinal.split("").join(", ") + ". Le mot est " + q.motFinal + "."]; } }
      ],
      image:"cabine",
      dessiner:function(sc){
        var o = sc.c("objets"), arrete = J.f("frein");
        if(!arrete) o.appendChild(s("circle", { cx:566, cy:212, r:5, class:"signal" }));
        // tachymètre et radio
        o.appendChild(s("circle", { cx:400, cy:381, r:27, fill:"#0b0e12", stroke:"#93a1b3", "stroke-width":2 }));
        for(var a = 0; a <= 8; a++){ var an = Math.PI * (.75 + a * .1875); o.appendChild(s("line", { x1:400 + 20 * Math.cos(an), y1:381 + 20 * Math.sin(an), x2:400 + 25 * Math.cos(an), y2:381 + 25 * Math.sin(an), stroke:"#93a1b3", "stroke-width":1.5 })); }
        var vit = arrete ? 0 : 142, ang = Math.PI * (.75 + vit / 200 * 1.5);
        o.appendChild(s("line", { x1:400, y1:381, x2:400 + 20 * Math.cos(ang), y2:381 + 20 * Math.sin(ang), stroke:"#ff5f56", "stroke-width":2.5 }));
        o.appendChild(s("text", { x:400, y:400, class:"lcd-mini", "text-anchor":"middle", style:"font-size:8px" }, String(vit)));
        o.appendChild(s("text", { x:503, y:366, class:"lcd-mini", "text-anchor":"middle", style:"font-size:8px" }, "CANAL 2"));
        o.appendChild(s("circle", { cx:270, cy:366, r:4.5, class:J.f("compresseur") || arrete ? "voyant vert" : "voyant" }));

        objet(sc, 360, 128, 282, 190, { nom:"Pare-brise", voir:function(){ J.dire(J.f("frein") ? "Le train est arrêté le long du quai." : "Au loin, les lumières de la gare de Vacances… et juste après, le signal rouge de la voie fermée."); } });
        objet(sc, 290, 344, 50, 100, { nom:"Téléphone", voir:function(){ J.dire("Le téléphone de la cabine ne donne aucune tonalité."); } });
        objet(sc, 450, 344, 110, 46, { nom:"Radio de bord", voir:function(){ J.zoom("Radio de bord", "<p class='mono'>… ici le poste central… train 2026, répondez…<br>La voie 2 est fermée après la gare de Vacances.<br>Le freinage à distance ne répond pas.<br>Le frein d'urgence est verrouillé : le code est le mot<br>que le contrôleur a réparti dans les voitures…</p>"); } });
        objet(sc, 366, 346, 68, 70, { nom:"Tachymètre", voir:function(){ J.dire(J.f("frein") ? "L'aiguille est retombée à zéro." : "142 km/h. La gare approche vite."); } });
        objet(sc, 150, 352, 128, 94, { nom:"Tableau des disjoncteurs", voir:grosPlanDisjoncteur });
        objet(sc, 572, 342, 74, 82, { nom:"Panneau du frein d'urgence", voir:grosPlanFrein });
        objet(sc, 672, 388, 140, 104, { nom:"Levier du frein d'urgence", voir:grosPlanFrein });
      }
    }
  ];

  /* ---------- Gros plans des énigmes ---------- */

  // Voiture 1 : logique combinatoire
  function grosPlanLogique(){
    J.grosPlan("Boîtier de commande de la porte", function(gp){
      var o = gp.c("objets");
      fond(gp, "gp-logique");
      // notice scotchée dans le boîtier
      var LG = pt().logique;
      [["NOTICE DE CÂBLAGE", 142, 12, 700], [LG.eq, 170, 11.5, 700], ["S = 1 : ouverture", 192, 11]].forEach(function(l){
        o.appendChild(s("text", { x:661, y:l[1], class:"etiq-txt", "text-anchor":"middle", style:"font-size:" + l[2] + "px;font-weight:" + (l[3] || 400) }, l[0]));
      });
      // câblage sur la carte verte
      var fils = {};
      function fil(id, d){ var p = s("path", { d:d, class:"fil" }); o.appendChild(p); (fils[id] = fils[id] || []).push(p); }
      fil("A", "M304 137 H322 V156 H340"); fil("B", "M304 231 H322 V200 H340"); fil("C", "M304 325 H340");
      fil("p1", "M420 178 H438 V220 H455"); fil("p2", "M420 330 H438 V280 H455");
      fil("S", "M535 246 H594"); fil("S", "M626 246 H775");
      pastille(o, 700, 272, 140, "vers la gâche");
      var inter = {};
      [["A", 104], ["B", 198], ["C", 292]].forEach(function(e){
        o.appendChild(texte(240, e[1] + 38, e[0], "txt txt-b", "middle"));
        inter[e[0]] = interrupteur(o, 268, e[1], e[0]);
      });
      var yHS = LG.hs === "A" ? 168 : 250;
      o.appendChild(s("rect", { x:306, y:yHS, width:42, height:18, rx:2, fill:"#e8d36a", transform:"rotate(-8 327 " + (yHS + 9) + ")" }));
      o.appendChild(texte(327, yHS + 14, "HS", "etiq-txt", "middle"));
      pastille(o, 682, 322, 190, "Capteur " + LG.hs + " hors service :");
      pastille(o, 682, 348, 190, "laisser l'interrupteur " + LG.hs + " à 0");
      var lampe = s("circle", { cx:610, cy:246, r:16, class:"lampe" });
      o.appendChild(lampe); o.appendChild(texte(610, 284, "S", "txt txt-b", "middle"));
      var pl = new Plateau(gp);
      var z1 = pl.zone(340, 130, 80, 96, "porte logique n° 1 (entrées A et B)");
      var z2 = pl.zone(340, 300, 80, 60, "porte logique n° 2 (entrée C)");
      var z3 = pl.zone(455, 190, 80, 112, "porte logique n° 3 (sortie S)");
      o.appendChild(texte(380, 123, "1", "txt-p txt-b", "middle")); o.appendChild(texte(380, 294, "2", "txt-p txt-b", "middle")); o.appendChild(texte(495, 184, "3", "txt-p txt-b", "middle"));
      // portes logiques en vrac dans le bac
      [["ET", "&", false], ["OU-X", "=1", false], ["NON", "1", true], ["OU", "≥1", false], ["NON-ET", "&", true]].forEach(function(gt, i){
        pl.piece(285 + i * 108, 446, gt[0], "Porte " + gt[0], function(g){
          g.appendChild(s("rect", { x:-38, y:-30, width:76, height:60, rx:6, class:"fond" }));
          g.appendChild(texte(0, 2, gt[1], "piece-sym", "middle"));
          if(gt[2]) g.appendChild(s("circle", { cx:38, cy:-8, r:6, fill:"#263142", stroke:"#ffb627", "stroke-width":2 }));
          g.appendChild(texte(0, 22, gt[0], "txt-p", "middle"));
        });
      });
      function porte(type, a, b){
        if(type === "OU") return a || b ? 1 : 0;
        if(type === "ET") return a && b ? 1 : 0;
        if(type === "NON") return a ? 0 : 1;
        if(type === "NON-ET") return a && b ? 0 : 1;
        if(type === "OU-X") return a !== b ? 1 : 0;
        return 0;
      }
      bouton(o, 380, 4, 240, 42, "Mettre sous tension", function(){
        var g1 = pl.valeur(z1), g2 = pl.valeur(z2), g3 = pl.valeur(z3);
        var A = inter.A.val, B = inter.B.val, C = inter.C.val;
        if(!g1 || !g2 || !g3) return J.essai(false, "Il manque encore des portes logiques dans le boîtier.", true);
        var x1 = porte(g1, A, B), x2 = porte(g2, C, C), S = porte(g3, x1, x2);
        Object.keys(fils).forEach(function(k){
          var val = { A:A, B:B, C:C, p1:x1, p2:x2, S:S }[k];
          fils[k].forEach(function(p){ p.classList.toggle("on", !!val); });
        });
        lampe.setAttribute("class", "lampe " + (S ? "on" : "rouge"));
        // SOLUTION : portes de l'équation de la partie (pt().logique), capteur hors service à 0, puis S = 1
        if(!(g1 === LG.g1 && g2 === "NON" && g3 === LG.g3)) return J.essai(false, "Le boîtier ne réalise pas l'équation de la notice : la porte ne réagit pas comme prévu.");
        if(inter[LG.hs].val === 1) return J.essai(false, "Le capteur " + LG.hs + " est hors service : son interrupteur doit rester à 0.");
        if(!S) return J.essai(false, "Le câblage semble bon, mais la sortie S vaut 0 : la porte reste fermée.");
        pl.fige = true;
        J.reussir(1, "S = 1 : la gâche claque, la porte vers la voiture 2 s'ouvre.");
      });
    });
  }

  // Voiture 2 : armoire électrique, chaîne d'énergie
  function grosPlanArmoire(){
    if(J.f("porte2")) return J.dire("L'armoire fonctionne, la porte est ouverte.");
    J.grosPlan("Armoire électrique de la porte", function(gp){
      var o = gp.c("objets");
      fond(gp, "gp-armoire");
      // organes de la chaîne d'énergie, sur la platine orange
      var flux = [];
      function fl(d){ var p = s("path", { d:d, class:"fil" }); o.appendChild(p); flux.push(p); }
      fl("M418 168 H435"); [178, 243, 308, 373].forEach(function(y){ fl("M480 " + y + " V" + (y + 15)); });
      function organe(y, l1, l2){
        o.appendChild(s("rect", { x:435, y:y, width:90, height:50, rx:6, fill:"rgba(18,24,33,.9)", stroke:"#8794a5", "stroke-width":2 }));
        o.appendChild(s("text", { x:480, y:l2 ? y + 22 : y + 30, class:"txt txt-b", "text-anchor":"middle", style:"font-size:14px" }, l1));
        if(l2) o.appendChild(s("text", { x:480, y:y + 40, class:"txt-m", "text-anchor":"middle", style:"font-size:12px" }, l2));
      }
      organe(128, "Alim.", "72 V"); organe(193, "Batterie"); organe(258, "Variateur"); organe(323, "Moteur"); organe(388, "Réducteur", "+ courroie");
      var r1 = s("g", { class:"tourne" }); r1.style.animationDuration = "1.2s"; r1.appendChild(engrenage(372, 413, 12, 2)); o.appendChild(r1);
      var r2 = s("g", { class:"tourne inverse" }); r2.style.animationDuration = "1.8s"; r2.appendChild(engrenage(402, 413, 18, 2, "menee")); o.appendChild(r2);
      // porte-fusible (en haut à gauche de la platine)
      o.appendChild(s("rect", { x:331, y:244, width:110, height:20, rx:10, fill:"rgba(6,8,11,.8)" }));
      o.appendChild(s("text", { x:386, y:258, class:"txt-p", "text-anchor":"middle", style:"font-size:11px" }, "Fusible 10 A"));
      var fus = s("g", { class:J.f("fusiblePose") ? "" : "cache" }, calque("etat-fusible", 368.75, 149, 35, 75) || s("g", null, s("rect", { x:373, y:164, width:30, height:52, rx:7, fill:"#e8eef5", stroke:"#5a6676", "stroke-width":2 }), s("line", { x1:388, y1:170, x2:388, y2:210, stroke:"#555", "stroke-width":2 })));
      o.appendChild(fus);
      objet(gp, 350, 140, 75, 100, { nom:"Porte-fusible", voir:function(){ J.dire(J.f("fusiblePose") ? "Le fusible est en place." : "Le porte-fusible est vide."); },
        avec:{ fusible:function(){ J.retirer("fusible"); J.set("fusiblePose"); fus.setAttribute("class", ""); J.dire("Vous clipsez le fusible dans son support.", "ok"); } } });
      var pl = new Plateau(gp);
      // SOLUTION : alim -> Alimenter, batterie -> Stocker, variateur -> Distribuer, moteur -> Convertir, réducteur -> Transmettre
      var zones = [
        ["Alimenter", pl.zone(530, 133, 122, 40, "fonction de l'alimentation")],
        ["Stocker", pl.zone(530, 198, 122, 40, "fonction de la batterie")],
        ["Distribuer", pl.zone(530, 263, 122, 40, "fonction du variateur")],
        ["Convertir", pl.zone(530, 328, 122, 40, "fonction du moteur")],
        ["Transmettre", pl.zone(530, 393, 122, 40, "fonction du réducteur")] ];
      pastille(o, 122, 96, 230, "Étiquettes tombées de l'armoire");
      ["Transmettre", "Stocker", "Alimenter", "Convertir", "Distribuer"].forEach(function(f, i){
        pl.piece(122, 146 + i * 62, f, "Étiquette " + f, dessinEtiquette(f, 130));
      });
      bouton(o, 380, 506, 240, 46, "Réarmer le disjoncteur", function(){
        if(!J.f("fusiblePose")) return J.essai(false, "Rien ne se passe : le circuit est coupé, il manque le fusible.", true);
        if(zones.some(function(z){ return !z[1].occupant; })) return J.essai(false, "Consigne de sécurité : chaque organe doit porter son étiquette avant le réarmement.", true);
        if(zones.some(function(z){ return pl.valeur(z[1]) !== z[0]; })) return J.essai(false, "Le disjoncteur refuse de se réarmer : des fonctions sont mal identifiées.");
        pl.fige = true;
        flux.forEach(function(p){ p.classList.add("flux"); });
        r1.classList.add("marche"); r2.classList.add("marche");
        J.reussir(2, "L'énergie circule : le moteur tourne, la porte vers la voiture 3 coulisse.");
      });
    });
  }

  // Voiture 3 : chaîne d'information du lecteur de badge
  function grosPlanBadge(){
    if(J.f("porte3")) return J.dire("Le lecteur est allumé, la porte est ouverte.");
    J.grosPlan("Lecteur de badge", function(gp){
      var o = gp.c("objets");
      fond(gp, "gp-badge");
      pastille(o, 241, 140, 96, "ACQUÉRIR"); pastille(o, 356, 140, 86, "TRAITER"); pastille(o, 473, 140, 70, "AGIR");
      var pl = new Plateau(gp);
      var zc = pl.zone(174, 176, 134, 50, "capteur");
      var za = pl.zone(406, 176, 134, 50, "actionneur");
      pastille(o, 728, 310, 150, "Zone de lecture");
      pastille(o, 500, 384, 200, "Composants démontés");
      [["bouton", "Bouton-poussoir"], ["ldr", "LDR"], ["pir", "Capteur PIR"], ["temp", "Sonde de temp."], ["rfid", "Lecteur RFID"],
       ["led", "LED"], ["buzzer", "Buzzer"], ["servo", "Servomoteur"], ["moteur", "Moteur"], ["aimant", "Électroaimant"]].forEach(function(c, i){
        pl.piece(180 + (i % 5) * 160, 428 + Math.floor(i / 5) * 50, c[0], c[1], dessinCarte(c[1], ICONES[c[0]], 140, 12));
      });
      pastille(o, 500, 540, 560, "Pour tester : prenez le badge en main, puis cliquez sur la zone de lecture.");
      function tester(){
        var cap = pl.valeur(zc), act = pl.valeur(za);
        // SOLUTION : lecteur RFID -> microcontrôleur -> électroaimant
        if(!cap || !act) return J.essai(false, "La carte n'est pas complète : il manque un capteur ou un actionneur.", true);
        if(cap !== "rfid" || act !== "aimant") return J.essai(false, "La porte reste fermée : cette chaîne d'information ne permet pas d'ouvrir la porte avec un badge.");
        pl.fige = true;
        J.reussir(3, "Bip ! Badge reconnu : l'électroaimant relâche la porte du fourgon.");
      }
      objet(gp, 602, 110, 254, 182, { nom:"Zone de lecture du badge", voir:function(){ J.dire("La zone de lecture attend un badge."); }, avec:{ badge:tester } });
    });
  }

  // Voiture 4 : engrenages du treuil
  function grosPlanTreuil(){
    if(J.f("porte4")) return J.dire("Le treuil a relevé le rideau.");
    if(!J.f("caisse")) return J.dire("Le réducteur du treuil est démonté : il manque les roues dentées. Elles doivent être dans la caisse de pièces… fermée par un cadenas.");
    J.grosPlan("Réducteur du treuil", function(gp){
      var o = gp.c("objets");
      fond(gp, "gp-treuil");
      pastille(o, 185, 182, 110, "Moteur");
      pastille(o, 755, 172, 110, "Tambour");
      pastille(o, 408, 92, 330, "Rapport calculé :  r = N tambour ÷ N moteur");
      var champR = saisie(o, 584, 73, 100, "Rapport de réduction calculé");
      pastille(o, 375, 158, 200, "arbre du moteur (menant)");
      pastille(o, 605, 158, 200, "arbre du tambour (mené)");
      var pl = new Plateau(gp);
      var zA = pl.zone(290, 175, 170, 200, "arbre du moteur");
      var zB = pl.zone(520, 175, 170, 200, "arbre du tambour");
      pastille(o, 130, 418, 220, "Caisse de pièces : roues dentées");
      var roues = [];
      [15, 20, 30, 40, 50, 75].forEach(function(z, i){
        var t = s("g", { class:"tourne" + (i % 2 ? " inverse" : "") }); t.style.animationDuration = (z / 10) + "s";
        t.appendChild(engrenage(0, 0, z, 2.1));
        var p = pl.piece([95, 225, 375, 540, 710, 885][i], 545 - (z * 1.05 + 30), z, "Roue dentée de " + z + " dents", function(g){
          g.appendChild(s("circle", { r:z * 1.05 + 6, fill:"transparent" }));
          g.appendChild(t);
          g.appendChild(s("rect", { x:-30, y:z * 1.05 + 6, width:60, height:22, rx:4, fill:"#0b0e12", opacity:.9 }));
          g.appendChild(texte(0, z * 1.05 + 22, "Z = " + z, "piece-z", "middle"));
        });
        roues.push({ t:t, p:p });
      });
      bouton(o, 380, 18, 240, 44, "Démarrer le treuil", function(){
        var za = pl.valeur(zA), zb = pl.valeur(zB);
        if(!za || !zb) return J.essai(false, "Il faut une roue dentée sur chaque arbre.", true);
        var r = champR.valeur();
        if(isNaN(r)) return J.essai(false, "Notez d'abord le rapport de réduction que vous avez calculé.", true);
        var TR = pt().treuil;
        if(Math.abs(r - TR.r) > .005) return J.essai(false, "Le rapport de réduction noté est faux : comparez la vitesse demandée au tambour et celle du moteur.");
        var n = Math.round(TR.moteur * za / zb);
        roues.forEach(function(r){ if(r.p.zone) r.t.classList.add("marche"); });
        // SOLUTION : Z menant / Z mené = N tambour / N moteur = pt().treuil.r (paires dans pt().treuil.paires)
        if(n !== TR.tambour){
          setTimeout(function(){ roues.forEach(function(r){ r.t.classList.remove("marche"); }); }, 1300);
          return J.essai(false, "Le tambour ne tourne pas à sa vitesse nominale : la sécurité coupe le moteur. Ces roues ne donnent pas le rapport que vous avez calculé.");
        }
        pl.fige = true;
        J.reussir(4, "Le tambour tourne à " + milliers(TR.tambour) + " tr/min : le rideau métallique se relève.");
      });
    });
  }

  // Voiture 5 : thermostat à hystérésis
  function grosPlanThermostat(){
    var TC = pt().temp;
    if(J.f("degel") || J.f("porte5")) return J.dire("Le chauffage maintient " + TC + " °C. Il fait enfin bon.");
    J.grosPlan("Thermostat du chauffage", function(gp){
      var o = gp.c("objets"), fleche = gp.fleche;
      fond(gp, "gp-thermostat");
      // réglages, en haut à gauche de l'écran
      o.appendChild(s("text", { x:250, y:150, class:"txt txt-b", style:"font-size:13px" }, "Thermostat tout ou rien"));
      o.appendChild(s("text", { x:305, y:168, class:"txt-p", "text-anchor":"middle", style:"font-size:10.5px" }, "Seuil bas (allumage)"));
      o.appendChild(s("text", { x:430, y:168, class:"txt-p", "text-anchor":"middle", style:"font-size:10.5px" }, "Seuil haut (extinction)"));
      var bas = molette(o, 250, 174, { min:15, max:25, pas:.5, val:16, largeur:110, nom:"seuil bas", format:function(v){ return format1(v) + " °C"; } });
      var haut = molette(o, 375, 174, { min:15, max:25, pas:.5, val:25, largeur:110, nom:"seuil haut", format:function(v){ return format1(v) + " °C"; } });
      var mode = "ouverte";
      var bMode = bouton(o, 250, 274, 235, 32, "Boucle ouverte", function(){
        mode = mode === "ouverte" ? "fermée" : "ouverte";
        bMode.querySelector("text").textContent = "Boucle " + mode;
      }, "");
      // schéma de régulation, en haut à droite de l'écran
      o.appendChild(texte(600, 147, "Schéma de régulation", "txt-p txt-b", "middle"));
      function bloc(x, y, t){ o.appendChild(s("rect", { x:x, y:y, width:90, height:34, rx:6, fill:"#263142", stroke:"#6b7a8d", "stroke-width":2 })); o.appendChild(s("text", { x:x + 45, y:y + 22, class:"txt-p txt-b", "text-anchor":"middle", style:"font-size:12px" }, t)); }
      bloc(500, 158, "Thermostat"); bloc(610, 158, "Radiateurs"); bloc(610, 244, "Voiture");
      ["M590 175 H607", "M655 192 V241", "M610 261 H593", "M545 244 V195"].forEach(function(d){ o.appendChild(s("path", { d:d, fill:"none", stroke:"#ffb627", "stroke-width":2.5, "marker-end":fleche })); });
      o.appendChild(s("rect", { x:500, y:244, width:90, height:34, rx:6, class:"zone" }));
      var sondeDessin = s("g", { class:J.f("sondePosee") ? "" : "cache" }, s("rect", { x:502, y:246, width:86, height:30, rx:6, fill:"#263142", stroke:"#ffb627", "stroke-width":2 }), s("text", { x:556, y:266, class:"piece-txt", "text-anchor":"middle", style:"font-size:12px" }, "Sonde"));
      var ic = ICONES.temp(); deplacer(ic, 516, 261); sondeDessin.appendChild(ic);
      o.appendChild(sondeDessin);
      var legende = texte(545, 296, J.f("sondePosee") ? "" : "emplacement vide", "txt-p", "middle");
      o.appendChild(legende);
      objet(gp, 496, 240, 98, 42, { nom:"Emplacement vide du schéma", voir:function(){ J.dire(J.f("sondePosee") ? "La sonde est branchée : le thermostat reçoit la température de la voiture." : "Un connecteur pend dans le vide : il manque un élément ici."); },
        avec:{ sonde:function(){ J.retirer("sonde"); J.set("sondePosee"); sondeDessin.setAttribute("class", ""); legende.textContent = ""; J.dire("Vous branchez la sonde : le thermostat peut maintenant mesurer la température.", "ok"); } } });
      // courbe de simulation, en bas de l'écran
      o.appendChild(s("line", { x1:245, x2:705, y1:316, y2:316, stroke:"#3a4757" }));
      function yT(t){ return 324 + (26 - t) / 22 * 88; }
      [[6, "6 °C", 4], [15, "15 °C", 4], [25, "25 °C", 4]].forEach(function(l){
        o.appendChild(s("line", { x1:290, x2:702, y1:yT(l[0]), y2:yT(l[0]), stroke:"#5a6676", "stroke-dasharray":"5 5" }));
        o.appendChild(texte(248, yT(l[0]) + l[2], l[1], "txt-p"));
      });
      o.appendChild(texte(248, 434, "chauffe", "txt-p"));
      var courbeT = s("polyline", { class:"courbe-t" }), courbeC = s("polyline", { class:"courbe-c" });
      o.appendChild(courbeT); o.appendChild(courbeC);
      var enCours = false;
      bouton(o, 355, 462, 290, 40, "Lancer le chauffage", function(){
        if(enCours) return;
        var b = bas.valeur(), hh = haut.valeur(), sonde = J.f("sondePosee");
        var T = 6, on = false, pts = [], cmd = [], bascules = 0, mini = 99, maxi = -99;
        for(var k = 0; k <= 200; k++){
          var avant = on;
          if(sonde && mode === "fermée"){ if(T <= b) on = true; else if(T >= hh) on = false; }
          else on = true;
          if(on !== avant) bascules++;
          T += on ? .2 : -.1;
          if(k > 120){ mini = Math.min(mini, T); maxi = Math.max(maxi, T); }
          pts.push((290 + k * 2.06).toFixed(1) + "," + yT(Math.max(4, Math.min(26, T))).toFixed(1)); cmd.push((290 + k * 2.06).toFixed(1) + "," + (on ? 422 : 436));
        }
        enCours = true;
        var n = 0;
        (function anim(){
          n = Math.min(pts.length, n + 5);
          courbeT.setAttribute("points", pts.slice(0, n).join(" ")); courbeC.setAttribute("points", cmd.slice(0, n).join(" "));
          if(n < pts.length) return requestAnimationFrame(anim);
          enCours = false;
          // SOLUTION : sonde branchée, boucle fermée, seuils pt().temp − 1 et pt().temp + 1 °C
          if(!sonde) return J.essai(false, "Le chauffage ne s'arrête jamais : sans mesure de la température, le thermostat ne sait pas quand couper.");
          if(mode !== "fermée") return J.essai(false, "En boucle ouverte, le thermostat ignore la mesure de la sonde : la température monte sans fin.");
          if(b >= hh) return J.essai(false, "Réglage impossible : le seuil bas doit être plus petit que le seuil haut.");
          if(hh - b < 1) return J.essai(false, "Le relais claque sans arrêt (" + bascules + " commutations) : les voyageurs avaient prévenu…");
          if(b !== TC - 1 || hh !== TC + 1) return J.essai(false, "La température n'est pas maintenue à " + TC + " °C à 1 °C près : ce n'est pas ce que demandent les voyageurs.");
          J.essai(true);
          J.set("degel");
          J.dire("La température se stabilise entre " + (TC - 1) + " et " + (TC + 1) + " °C. Le givre fond, la serrure de la porte se libère !", "ok");
          setTimeout(function(){
            J.fermerGP();
            J.dire("Le givre a fondu et la serrure est libre. <b>Cliquez sur la porte vers la locomotive.</b>", "ok");
          }, 1600);
        })();
      });
    });
  }

  // Voiture 5 : passerelle vers la locomotive (RDM : flexion d'une planche sur deux appuis)
  function grosPlanPasserelle(){
    J.grosPlan("Passerelle vers la locomotive", function(gp){
      var o = gp.c("objets");
      fond(gp, "gp-passerelle");
      // fiche de calcul, dans le ciel entre la voiture et la locomotive
      o.appendChild(s("rect", { x:335, y:62, width:330, height:166, rx:6, class:"etiq", opacity:.95 }));
      [["Planche sur deux appuis, charge au milieu", 82, 12, 700], ["Moment maxi : M = F × L ÷ 4", 103, 12], ["Section b × h (h = épaisseur) : I/v = b × h² ÷ 6", 124, 12],
       ["Contrainte : σ = M ÷ (I/v)", 145, 12], ["Bois : Rpe = 10 MPa     (1 MPa = 1 N/mm²)", 166, 12, 700], ["Condition : σ ≤ Rpe", 187, 12],
       ["Planches de rechange : en bas ↓", 214, 11]].forEach(function(l){
        o.appendChild(s("text", { x:500, y:l[1], class:"etiq-txt", "text-anchor":"middle", style:"font-size:" + l[2] + "px;font-weight:" + (l[3] || 400) }, l[0]));
      });
      // charge et portée
      o.appendChild(s("line", { x1:497, y1:238, x2:497, y2:312, stroke:"#ffb627", "stroke-width":4, "marker-end":gp.fleche }));
      o.appendChild(s("rect", { x:508, y:256, width:212, height:22, rx:11, fill:"rgba(6,8,11,.75)" }));
      var Q = pt().passerelle;
      o.appendChild(texte(614, 272, "F = " + milliers(Q.F) + " N (personne + bagages)", "txt-p", "middle"));
      o.appendChild(s("path", { d:"M390 362 V448 M605 362 V448", stroke:"#cfd8e3", "stroke-width":1.2, "stroke-dasharray":"4 4" }));
      o.appendChild(s("line", { x1:392, y1:440, x2:603, y2:440, stroke:"#cfd8e3", "stroke-width":1.5, "marker-start":gp.fleche, "marker-end":gp.fleche }));
      o.appendChild(s("rect", { x:452, y:429, width:96, height:22, rx:11, fill:"rgba(6,8,11,.8)" }));
      o.appendChild(texte(500, 445, "L = " + virgule((Q.L / 1000).toFixed(2)) + " m", "txt-p", "middle"));
      pastille(o, 165, 34, 310, "Contrainte σ calculée pour la planche posée :");
      var champS = saisie(o, 60, 54, 130, "Contrainte calculée en MPa");
      pastille(o, 232, 73, 60, "MPa");
      var pl = new Plateau(gp);
      var z = pl.zone(362, 322, 268, 40, "planche entre les deux appuis");
      // SOLUTION : M = F × L ÷ 4 ; seule la planche pt().passerelle.bonne donne σ ≤ 10 MPa
      Q.planches.forEach(function(p, k){
        pl.piece(125 + k * 250, 492, p, "Planche " + p[0] + " × " + p[1] + " mm", function(g){
          var e = p[1] * .9;
          g.appendChild(s("rect", { x:-115, y:-e / 2, width:230, height:e, rx:3, class:"fond", style:"fill:#8a6238" }));
          g.appendChild(s("rect", { x:-60, y:-11, width:120, height:22, rx:4, fill:"#0f141b", opacity:.85 }));
          g.appendChild(texte(0, 5, "b × h = " + p[0] + " × " + p[1], "piece-z", "middle"));
        });
      });
      bouton(o, 380, 10, 240, 44, "Traverser la passerelle", function(){
        var p = pl.valeur(z);
        if(!p) return J.essai(false, "Il faut d'abord poser une planche sur les deux appuis.", true);
        var sigma = Q.M / (p[0] * p[1] * p[1] / 6);
        var note = champS.valeur();
        if(isNaN(note)) return J.essai(false, "Avant de marcher dessus, notez la contrainte σ que vous avez calculée pour cette planche.", true);
        if(Math.abs(note - sigma) > .3) return J.essai(false, "Ce calcul de σ ne correspond pas à la planche posée : reprenez M = F × L ÷ 4 puis I/v = b × h² ÷ 6, en N et en mm.");
        if(sigma > 10) return J.essai(false, "Votre calcul est juste, mais σ dépasse les 10 MPa admissibles : au premier pas, la planche " + p[0] + " × " + p[1] + " plie et craque. Vous reculez juste à temps.");
        pl.fige = true;
        J.reussir(5, "σ ≈ " + format1(sigma) + " MPa ≤ 10 MPa : la planche " + p[0] + " × " + p[1] + " tient bon. La passerelle vers la locomotive est praticable.");
      });
    });
  }

  // Voiture 6 : protection du compresseur du frein (I = P / U, calibre du disjoncteur)
  function grosPlanDisjoncteur(){
    if(J.f("compresseur") || J.f("frein")) return J.dire("Le disjoncteur du compresseur est enclenché : le frein a sa pression.");
    J.grosPlan("Tableau des disjoncteurs", function(gp){
      var o = gp.c("objets");
      fond(gp, "gp-disjoncteur");
      var D = pt().disj;
      [["COMPRESSEUR D'AIR DU FREIN", 196, 14, 700], ["Moteur monophasé 230 V ~", 228, 13], ["Puissance absorbée : " + milliers(D.P) + " W", 252, 13], ["(facteur de puissance pris égal à 1)", 274, 11],
       ["Câble d'alimentation : cuivre " + D.section + " mm²", 314, 12], ["courant admissible : " + D.calibre + " A au maximum", 336, 12, 700]].forEach(function(l){
        o.appendChild(s("text", { x:277, y:l[1], class:"etiq-txt", "text-anchor":"middle", style:"font-size:" + l[2] + "px;font-weight:" + (l[3] || 400) }, l[0]));
      });
      o.appendChild(s("line", { x1:170, x2:385, y1:292, y2:292, stroke:"#8a7a50" }));
      o.appendChild(s("rect", { x:530, y:134, width:330, height:26, rx:13, fill:"rgba(6,8,11,.78)" }));
      o.appendChild(texte(695, 152, "Disjoncteur manquant : choisir le calibre", "txt-p", "middle"));
      // SOLUTION : I = P ÷ 230 ; I ≤ calibre ≤ courant admissible du câble → pt().disj.calibre
      var calibres = ["6 A", "10 A", "16 A", "20 A", "32 A"];
      var r = roue(o, 640, 192, { valeurs:calibres, largeur:90, nom:"calibre du disjoncteur" });
      pastille(o, 610, 366, 150, "Courant I calculé :");
      var champI = saisie(o, 694, 347, 96, "Courant absorbé calculé en ampères");
      pastille(o, 812, 366, 34, "A");
      bouton(o, 565, 398, 260, 44, "Enclencher le disjoncteur", function(){
        var c = parseInt(r.valeur(), 10);
        var i = champI.valeur();
        if(isNaN(i)) return J.essai(false, "Notez d'abord le courant absorbé par le compresseur, que vous avez calculé.", true);
        if(Math.abs(i - D.I) > .15) return J.essai(false, "Le courant noté est faux : reprenez la relation entre puissance, tension et courant.");
        if(c < D.I) return J.essai(false, "Le compresseur démarre… et le disjoncteur déclenche aussitôt : le calibre de " + c + " A est trop faible pour le courant consommé.");
        if(c > D.calibre) return J.essai(false, "Le compresseur tourne, mais un disjoncteur de " + c + " A laisserait passer plus que ce que supporte le câble : en cas de surcharge, il chaufferait sans être protégé. Refusé par l'automate de sécurité.");
        J.essai(true);
        J.set("compresseur");
        J.fermerGP();
        J.dire("Le compresseur ronronne, l'aiguille du manomètre monte à 5 bar : le frein d'urgence peut fonctionner. Reste à le déverrouiller.", "ok");
      });
    });
  }

  // Voiture 6 : frein d'urgence
  function grosPlanFrein(){
    if(J.f("frein")) return;
    if(!J.f("compresseur")) return J.dire("Le levier du frein est inerte : le manomètre indique 0 bar. Ce frein est pneumatique, et son compresseur est à l'arrêt. Le tableau des disjoncteurs est à gauche du pupitre.");
    J.grosPlan("Frein d'urgence", function(gp){
      var o = gp.c("objets");
      fond(gp, "gp-frein");
      pastille(o, 500, 26, 430, "Verrouillé : une lettre dans chaque fenêtre, sous son symbole");
      var lettres = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
      var roues = pt().ordre.map(function(sy, i){
        var cx = [256, 377, 500, 623, 744][i];
        o.appendChild(s("rect", { x:cx - 22, y:76, width:44, height:38, rx:8, fill:"rgba(6,8,11,.72)" }));
        o.appendChild(texte(cx, 106, sy, "sym-grand", "middle"));
        return roueFenetre(o, cx, 134, { valeurs:lettres, nom:"lettre sous le symbole " + sy });
      });
      bouton(o, 330, 494, 340, 50, "Tirer le frein d'urgence", function(){
        var mot = roues.map(function(r){ return r.valeur(); }).join("");
        // SOLUTION : mot de la partie (pt().motFinal), lettres des fragments dans l'ordre des symboles
        if(mot !== pt().motFinal) return J.essai(false, "Verrou refusé : le levier ne descend pas.");
        J.essai(true);
        J.fermerGP();
        J.finir();
      });
    });
  }

  /* ======================================================================
     5. Le moteur du jeu
     ====================================================================== */
  var NB = VOITURES.length;
  var PENALITE_INDICE = 120;      // secondes ajoutées au chrono par indice lu
  var DELAI_INDICES = [180, 360];  // un indice n'est proposé qu'après 3 min (puis 6 min) passées sur l'étape
  var ERREURS_AVANT_BLOCAGE = 3, DUREE_BLOCAGE = 20;
  var stockage = window.EscapeStockage;

  /* État sauvegardé :
     partie = numéro de la partie (fixe toutes les réponses, voir genererPartie) ;
     voiture = voiture où l'on se trouve ; salle = nombre de portes ouvertes (NB à l'arrivée) ;
     validees = voitures dont la porte de sortie est ouverte ; f = drapeaux ; inv = inventaire ;
     temps = secondes de jeu ; penalite = secondes ajoutées par les indices ; indices = indices lus par étape ;
     debut = temps de jeu au moment où chaque étape est devenue l'étape en cours */
  var etat = nouvelEtat(false);
  function nouvelEtat(commence, partie){ return { version:3, nb:NB, partie:typeof partie === "number" ? partie : tirerPartie(), commence:commence, voiture:0, salle:0, validees:[], f:{}, inv:[], temps:0, penalite:0, indices:{}, debut:{} }; }
  function sauver(){ try{ stockage.sauver(etat); }catch(e){} }

  var el = {};
  var enJeu = false, enMain = null, erreurs = 0, bloqueJusqua = 0, animPorte = -1;

  // Interface donnée aux voitures
  var J = {
    f:function(d){ return !!etat.f[d]; },
    a:function(id){ return etat.inv.indexOf(id) >= 0; },
    set:function(d){ etat.f[d] = true; sauver(); redessiner(); },
    prendre:function(id, msg){
      if(etat.inv.indexOf(id) < 0) etat.inv.push(id);
      sauver(); redessiner();
      if(msg) J.dire(msg, "ok");
    },
    retirer:function(id){ etat.inv = etat.inv.filter(function(x){ return x !== id; }); if(enMain === id) lacher(); sauver(); majInventaire(); },
    dire:function(html, type){ dire(html, type); },
    zoom:function(titre, html){ ouvrirFiche(titre, html); },
    grosPlan:function(titre, construire){ ouvrirGrosPlan(titre, construire); },
    fermerGP:function(){ fermerGrosPlan(); },
    interagir:function(o){
      if(Date.now() < bloqueJusqua) return;
      if(enMain){
        var it = enMain; lacher();
        if(o.avec && o.avec[it]) return o.avec[it]();
        return J.dire(o.refus || (OBJETS[it].nom + " : cela ne donne rien ici."));
      }
      if(o.voir) o.voir();
    },
    // oubli = true : simple étourderie (pièce manquante…), ne compte pas pour le signal rouge
    essai:function(ok, message, oubli){
      if(ok){ erreurs = 0; return true; }
      if(Date.now() < bloqueJusqua) return false;
      J.dire(message, "ko");
      if(el.cadre){ el.cadre.classList.remove("secoue"); void el.cadre.offsetWidth; el.cadre.classList.add("secoue"); }
      if(oubli) return false;
      erreurs++;
      if(erreurs >= ERREURS_AVANT_BLOCAGE){ erreurs = 0; bloquer(); }
      return false;
    },
    reussir:function(n, message){
      erreurs = 0;
      J.dire(message, "ok");
      etat.f["porte" + n] = true;
      if(etat.validees.indexOf(n - 1) < 0) etat.validees.push(n - 1);
      etat.salle = etat.validees.length;
      sauver();
      setTimeout(function(){
        fermerGrosPlan();
        if(etat.voiture === n - 1) animPorte = n - 1;
        redessiner(); majPlan();
        J.dire(message + " <b>Cliquez sur la porte pour continuer.</b>", "ok");
      }, 1100);
    },
    finir:function(){
      etat.f.frein = true;
      if(etat.validees.indexOf(NB - 1) < 0) etat.validees.push(NB - 1);
      etat.salle = NB;
      sauver();
      redessiner();
      J.dire("Vous tirez le levier de toutes vos forces. Les freins hurlent, le train ralentit…", "ok");
      setTimeout(ecranFin, 1800);
    }
  };

  /* ---------- Bandeau, chronomètre ---------- */
  // conteneur du jeu : #escape dans la page du site, sinon toute la page (paquetage SCORM)
  var racine = document.getElementById("escape") || document.body;
  function construireInterface(){
    el.plan = h("nav", { class:"plan", "aria-label":"Voitures du train" });
    el.chrono = h("span", { class:"chrono", title:"Temps de jeu, indices compris" }, "00:00");
    el.reperer = h("button", { class:"btn-hud", type:"button", onclick:reperer, title:"Montrer un instant les zones cliquables" }, "Repérer");
    el.carnet = h("button", { class:"btn-hud", type:"button", onclick:ouvrirCarnet }, "Indices");
    el.sauve = h("button", { class:"btn-hud", type:"button", onclick:ouvrirSauvegarde, title:"Obtenir un code (et un fichier) pour reprendre plus tard, sur n'importe quel poste" }, "Sauvegarder");
    racine.appendChild(h("header", { class:"hud" }, h("div", { class:"hud-int" },
      h("span", { class:"hud-titre" }, "Le dernier train"), el.plan, h("div", { class:"hud-infos" }, el.chrono, el.reperer, el.carnet, el.sauve))));
    el.jeu = h("main", { class:"jeu" });
    racine.appendChild(el.jeu);
    // Textes du jeu non copiables (pas de sélection, de copier ni de clic droit « Rechercher »),
    // sauf les champs de saisie et le code de sauvegarde
    racine.classList.add("anti-copie");
    function libre(t){ return t && t.closest && t.closest("input, textarea, .code-sauvegarde, .copiable"); }
    ["copy", "cut", "contextmenu", "dragstart", "selectstart"].forEach(function(ev){
      racine.addEventListener(ev, function(e){
        var t = e.target && e.target.nodeType === 3 ? e.target.parentNode : e.target;
        if(ev === "copy" || ev === "cut"){ var sel = window.getSelection && window.getSelection(); t = sel && sel.anchorNode ? (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentNode : sel.anchorNode) : t; if(document.activeElement && libre(document.activeElement)) return; }
        if(!libre(t)) e.preventDefault();
      });
    });
  }
  function accessible(k){ return k === 0 || !!etat.f["porte" + k]; }
  function majPlan(){
    el.plan.innerHTML = "";
    for(var i = 0; i < NB; i++){
      var ici = enJeu && i === etat.voiture;
      var c = "wagon" + (i === NB - 1 ? " loco" : "") + (etat.validees.indexOf(i) >= 0 ? " fait" : "") + (ici ? " ici" : "");
      var b = h("button", { class:c, type:"button", title:VOITURES[i].titre, "aria-label":VOITURES[i].titre + (ici ? " (vous êtes ici)" : "") }, i === NB - 1 ? "Loco" : String(i + 1));
      b.disabled = !enJeu || !accessible(i);
      (function(k){ b.addEventListener("click", function(){ if(k !== etat.voiture) entrer(k); }); })(i);
      el.plan.appendChild(b);
    }
    el.carnet.disabled = el.reperer.disabled = el.sauve.disabled = !enJeu;
  }
  function formatTemps(sec){ sec = Math.max(0, Math.round(sec)); var m = Math.floor(sec / 60), ss = sec % 60; return (m < 10 ? "0" : "") + m + ":" + (ss < 10 ? "0" : "") + ss; }
  function majChrono(){ el.chrono.textContent = formatTemps(etat.temps + etat.penalite); }
  setInterval(function(){
    if(!enJeu || document.hidden) return;
    etat.temps++;
    majChrono();
    if(etat.temps % 15 === 0) sauver();
  }, 1000);
  function reperer(){
    if(!el.cadre) return;
    el.cadre.classList.add("reperer");
    setTimeout(function(){ el.cadre.classList.remove("reperer"); }, 1600);
  }

  /* ---------- Écran : bandeau (retour + inventaire), scène, bulle de message ----------
     En jeu (avecInventaire), les messages s'affichent dans une bulle par-dessus la scène,
     près de l'endroit cliqué ; sous la scène ne reste que le nom de la voiture et l'objectif.
     À l'accueil et à l'arrivée, le texte reste dans le cadre de dialogue, sous la scène. */
  function ecran(svg, nom, message, avecInventaire, boutons){
    el.jeu.innerHTML = "";
    el.cadre = h("div", { class:"cadre" }, svg);
    el.svg = svg;
    el.objectif = h("div", { class:"objectif" });
    el.gp = null; el.fiche = null; el.bulle = null; el.retour = null;
    if(avecInventaire){
      el.retour = h("button", { class:"btn-retour", type:"button", onclick:retour }, "← Retour");
      el.inv = h("div", { class:"inventaire", role:"toolbar", "aria-label":"Inventaire" });
      el.jeu.appendChild(h("div", { class:"bandeau" }, el.retour, el.inv));
      el.bulleTxt = h("p", { class:"bulle-txt" });
      el.bulle = h("div", { class:"bulle", role:"status", "aria-live":"polite" },
        h("button", { class:"bulle-fermer", type:"button", "aria-label":"Fermer le message", onclick:cacherBulle }, "×"), el.bulleTxt);
      el.cadre.appendChild(el.bulle);
      el.cadre.addEventListener("pointerdown", function(e){
        var r = el.cadre.getBoundingClientRect();
        dernierClic = { x:e.clientX - r.left, y:e.clientY - r.top, t:Date.now() };
        if(!el.bulle.contains(e.target)) cacherBulle();
      }, true);
      el.msg = null;
    } else {
      el.inv = null;
      el.msg = h("p", { class:"dialogue-msg", html:message || "" });
    }
    el.jeu.appendChild(el.cadre);
    el.jeu.appendChild(h("div", { class:"dialogue" },
      h("div", { class:"dialogue-txt" }, h("div", { class:"dialogue-nom" }, nom), el.msg, el.objectif),
      boutons ? h("div", { class:"dialogue-actions" }, boutons) : null));
    if(avecInventaire && message) dire(message);
    majRetour();
    // ne remonte que si le haut du jeu est sorti de l'écran (dans la page du site, le menu reste au-dessus)
    var haut = racine === document.body ? 0 : racine.getBoundingClientRect().top + window.pageYOffset;
    if(window.pageYOffset > haut) window.scrollTo(0, haut);
  }

  // Bulle semi-transparente : placée sous (ou au-dessus de) l'endroit cliqué, dans le cadre de la scène
  var dernierClic = null;
  function dire(html, type){
    if(el.msg){ el.msg.className = "dialogue-msg" + (type ? " " + type : ""); el.msg.innerHTML = html; return; }
    if(!el.bulle) return;
    el.bulleTxt.className = "bulle-txt" + (type ? " " + type : "");
    el.bulleTxt.innerHTML = html;
    var b = el.bulle, W = el.cadre.clientWidth, H = el.cadre.clientHeight;
    b.classList.remove("visible", "large");
    b.style.left = b.style.top = "";
    if(W < 560){ b.classList.add("large"); }
    else {
      var x = W / 2, y = H * .78, ae = document.activeElement;
      if(dernierClic && Date.now() - dernierClic.t < 1500){ x = dernierClic.x; y = dernierClic.y; }
      else if(ae && ae !== document.body && el.cadre.contains(ae) && ae.getBoundingClientRect){
        var r = ae.getBoundingClientRect(), rc = el.cadre.getBoundingClientRect();
        x = r.left + r.width / 2 - rc.left; y = r.top + r.height / 2 - rc.top;
      }
      b.style.left = "0px"; b.style.top = "0px";
      var bw = b.offsetWidth, bh = b.offsetHeight;
      var left = Math.max(10, Math.min(W - bw - 10, x - bw / 2));
      var top = y + 22 + bh <= H - 10 ? y + 22 : Math.max(10, y - 22 - bh);
      b.style.left = left + "px"; b.style.top = top + "px";
    }
    void b.offsetWidth;
    b.classList.add("visible");
  }
  function cacherBulle(){ if(el.bulle) el.bulle.classList.remove("visible"); }

  // Bouton « Retour » du bandeau : ferme la fiche ou le gros plan ouvert, sinon revient dans la voiture précédente
  function retour(){
    if(el.fiche){ if(!el.fiche.classList.contains("bloque")) fermerFiche(); return; }
    if(el.gp) return fermerGrosPlan();
    if(enJeu && etat.voiture > 0){ lacher(); entrer(etat.voiture - 1); }
  }
  function majRetour(){
    if(!el.retour) return;
    var t, actif = true;
    if(el.fiche){ t = "Fermer la fenêtre"; actif = !el.fiche.classList.contains("bloque"); }
    else if(el.gp) t = "Quitter le gros plan";
    else if(enJeu && etat.voiture > 0) t = "Revenir dans la " + VOITURES[etat.voiture - 1].titre.toLowerCase();
    else { t = "Pas de voiture avant celle-ci"; actif = false; }
    el.retour.title = t;
    el.retour.setAttribute("aria-label", "Retour : " + t.charAt(0).toLowerCase() + t.slice(1));
    el.retour.disabled = !actif;
  }

  function sceneVoiture(i){
    var v = VOITURES[i], sc = new Scene();
    sc.svg.setAttribute("aria-label", v.titre);
    decorVoiture(sc, i, v);
    v.dessiner(sc);
    if(v.sombre) obscurite(sc);
    return sc.svg;
  }

  // Décor commun : l'illustration de la voiture et la porte avant (v.porte) ; le retour se fait par le bandeau
  function decorVoiture(sc, i, v){
    fond(sc, v.image);
    var p = v.porte;
    if(!p) return;
    var d = sc.c("decor"), ouverte = J.f("porte" + (i + 1)), anim = animPorte === i;
    animPorte = -1;
    var suivante = i + 2 === NB ? "locomotive" : "voiture " + (i + 2);
    // porte ouverte : l'ouverture sombre, éclairée par la voiture suivante
    var idg = nouvelId("ouverture");
    sc.defs.appendChild(s("linearGradient", { id:idg, x1:"0", y1:"0", x2:"0", y2:"1" },
      s("stop", { offset:"0", "stop-color":"#05080c" }), s("stop", { offset:".55", "stop-color":"#141821" }), s("stop", { offset:"1", "stop-color":"#2a2416" })));
    var ouv = s("g", { class:"ouverture" + (ouverte && !anim ? " visible" : "") },
      s("rect", { x:p.x, y:p.y, width:p.w, height:p.h, rx:5, fill:"url(#" + idg + ")", stroke:"#0a0d12", "stroke-width":3 }),
      s("ellipse", { cx:p.x + p.w / 2, cy:p.y + p.h * .62, rx:p.w * .45, ry:p.h * .3, fill:sc.halo }));
    d.appendChild(ouv);
    if(anim) requestAnimationFrame(function(){ requestAnimationFrame(function(){ ouv.classList.add("visible"); }); });
    d.appendChild(s("circle", { cx:p.feu[0], cy:p.feu[1], r:7, class:"feu-porte" + (ouverte ? " vert" : "") }));
    var ex = p.x + p.w / 2, ey = p.y + p.h * .8;
    d.appendChild(s("rect", { x:ex - 46, y:ey - 15, width:92, height:22, rx:11, class:"etiquette-porte" }));
    d.appendChild(texte(ex, ey, i + 2 === NB ? "Locomotive" : "Voiture " + (i + 2), "txt-p", "middle"));
    var zone = s("g", { class:"hot porte-cliquable" }, s("rect", { x:p.x, y:p.y, width:p.w, height:p.h, rx:6, class:"zone-hot" }));
    if(ouverte) zone.appendChild(s("path", { d:"M" + (ex - 16) + " " + (ey - 70) + " l32 15 l-32 15 Z", class:"fleche-suite" }));
    cliquable(zone, ouverte ? "Passer dans la " + suivante : "Porte vers la " + suivante, function(){
      if(enMain){ var it = enMain; lacher(); return J.dire(OBJETS[it].nom + " : cela ne donne rien sur cette porte."); }
      if(J.f("porte" + (i + 1))) entrer(i + 1);
      else if(typeof v.porteFermee === "function") v.porteFermee();
      else J.dire(v.porteFermee);
    });
    sc.c("objets").appendChild(zone);
  }
  // Obscurité : seul le faisceau de la lampe éclaire ; il suit le pointeur
  function obscurite(sc){
    var idg = nouvelId("faisceau"), idm = nouvelId("masque");
    sc.defs.appendChild(s("radialGradient", { id:idg }, s("stop", { offset:".5", "stop-color":"#000" }), s("stop", { offset:"1", "stop-color":"#fff" })));
    var cercle = s("circle", { cx:470, cy:320, r:160, fill:"url(#" + idg + ")" });
    sc.defs.appendChild(s("mask", { id:idm }, s("rect", { x:0, y:0, width:1000, height:560, fill:"#fff" }), cercle));
    sc.c("dessus").appendChild(s("rect", { x:0, y:0, width:1000, height:560, class:"obscurite", mask:"url(#" + idm + ")" }));
    function suivre(ev){ var p = sc.point(ev); cercle.setAttribute("cx", p.x.toFixed(0)); cercle.setAttribute("cy", p.y.toFixed(0)); }
    sc.svg.addEventListener("pointermove", suivre);
    sc.svg.addEventListener("pointerdown", suivre);
    sc.svg.addEventListener("focusin", function(ev){
      if(!ev.target.getBBox) return;
      var r = ev.target.getBBox();
      cercle.setAttribute("cx", r.x + r.width / 2); cercle.setAttribute("cy", r.y + r.height / 2);
    });
  }

  function redessiner(){
    majInventaire();
    if(!enJeu || !el.svg) return;
    var nouveau = sceneVoiture(etat.voiture);
    el.cadre.replaceChild(nouveau, el.svg);
    el.svg = nouveau;
    majObjectif();
  }

  function etapeCourante(i){
    var et = VOITURES[i].etapes;
    for(var k = 0; k < et.length; k++) if(!et[k].fait()) return { cle:i + "-" + k, etape:et[k] };
    return null;
  }
  function majObjectif(){
    if(!el.objectif) return;
    var e = etapeCourante(etat.voiture);
    if(e && typeof etat.debut[e.cle] !== "number"){ etat.debut[e.cle] = etat.temps; sauver(); }
    el.objectif.innerHTML = e ? "<b>Objectif :</b> " + e.etape.objectif : (etat.voiture < NB - 1 ? "<b>Objectif :</b> passer dans la voiture suivante." : "");
  }

  function entrer(k){
    enJeu = true; enMain = null; erreurs = 0;
    etat.voiture = k;
    var v = VOITURES[k];
    var premiere = !etat.f["vu" + k];
    etat.f["vu" + k] = true;
    sauver();
    ecran(sceneVoiture(k), v.titre, premiere ? v.intro : "Vous revenez dans la " + v.titre.toLowerCase() + ".", true, null);
    majObjectif(); majInventaire(); majPlan(); majChrono();
  }

  /* ---------- Inventaire ---------- */
  function nbFragments(){ return FRAGMENTS.filter(function(fr){ return etat.f[fr.drapeau]; }).length; }
  function majInventaire(){
    if(!el.inv) return;
    el.inv.innerHTML = "";
    el.inv.appendChild(h("span", { class:"inv-titre" }, "Inventaire"));
    var ids = etat.inv.slice();
    if(nbFragments()) ids.push("fragments");
    if(!ids.length) el.inv.appendChild(h("span", { class:"inv-vide" }, "vide pour l'instant"));
    ids.forEach(function(id){
      var ob = OBJETS[id];
      var nom = id === "fragments" ? ob.nom + " (" + nbFragments() + "/5)" : ob.nom;
      var ic = s("svg", { viewBox:"0 0 40 40", width:34, height:34, "aria-hidden":"true" }, ob.icone());
      var b = h("button", { class:"objet" + (enMain === id ? " sel" : ""), type:"button", "aria-pressed":String(enMain === id), "data-objet":id }, ic, h("span", null, nom));
      b.addEventListener("click", function(){
        if(enMain === id){ lacher(); return; }
        if(id === "fragments"){ lacher(); return examiner(id); }
        enMain = id;
        if(el.cadre) el.cadre.classList.add("en-main");
        majInventaire();
        J.dire("Vous avez en main : <b>" + ob.nom + "</b>. Cliquez dans la scène, là où vous voulez l'utiliser.");
      });
      el.inv.appendChild(b);
    });
    if(enMain){
      el.inv.appendChild(h("button", { class:"btn-inv", type:"button", onclick:function(){ examiner(enMain); } }, "Examiner"));
      el.inv.appendChild(h("button", { class:"btn-inv", type:"button", onclick:lacher }, "Ranger"));
    }
  }
  function lacher(){
    if(!enMain) return;
    enMain = null;
    if(el.cadre) el.cadre.classList.remove("en-main");
    majInventaire();
  }
  function examiner(id){
    if(id === "fragments"){
      var html = "<p>Des morceaux de note laissés par le contrôleur :</p><p class='fragments'>" +
        FRAGMENTS.filter(function(fr){ return etat.f[fr.drapeau]; }).map(function(fr){ return fragmentDessin(fr.sym, fr.lettre); }).join(" ") + "</p>";
      if(nbFragments() < 5) html += "<p>Il en manque " + (5 - nbFragments()) + ".</p>";
      return ouvrirFiche("Fragments de note", html);
    }
    ouvrirFiche(OBJETS[id].nom, OBJETS[id].voir);
  }

  /* ---------- Fenêtres par-dessus la scène ---------- */
  function ouvrirGrosPlan(titre, construire){
    fermerGrosPlan();
    var sc = new Scene();
    sc.svg.setAttribute("aria-label", "Gros plan : " + titre);
    sc.c("decor").appendChild(s("rect", { x:0, y:0, width:1000, height:560, fill:"#0f141b" }));
    construire(sc);
    el.gp = h("div", { class:"gros-plan", role:"dialog", "aria-label":titre }, sc.svg, h("span", { class:"gp-titre" }, titre));
    el.cadre.insertBefore(el.gp, el.bulle || null);
    cacherBulle();
    majRetour();
    if(el.retour) el.retour.focus();
  }
  function fermerGrosPlan(){ if(el.gp){ el.gp.remove(); el.gp = null; } majRetour(); }
  function ouvrirFiche(titre, html, sombre, contenu){
    fermerFiche();
    var f = contenu || h("div", { class:"fiche" + (sombre ? " sombre" : ""), role:"dialog", "aria-label":titre },
      h("button", { class:"fermer", type:"button", "aria-label":"Fermer", onclick:fermerFiche }, "×"),
      h("h3", null, titre), h("div", { html:html }));
    var v = h("div", { class:"voile" }, f);
    v.addEventListener("click", function(e){ if(e.target === v && !v.classList.contains("bloque")) fermerFiche(); });
    el.fiche = v;
    el.cadre.appendChild(v);
    var b = v.querySelector(".fermer"); if(b) b.focus();
    majRetour();
    return v;
  }
  function fermerFiche(){ if(el.fiche){ el.fiche.remove(); el.fiche = null; } majRetour(); }
  document.addEventListener("keydown", function(e){
    if(e.key !== "Escape") return;
    if(el.fiche){ if(!el.fiche.classList.contains("bloque")) fermerFiche(); return; }
    if(el.gp) return fermerGrosPlan();
    lacher();
  });

  function bloquer(){
    bloqueJusqua = Date.now() + DUREE_BLOCAGE * 1000;
    var dec = h("div", { class:"decompte" }, String(DUREE_BLOCAGE));
    var v = ouvrirFiche("", "", false, h("div", { class:"blocage", role:"alert" }, h("div", { class:"feu" }), h("p", null, "Trois erreurs d'affilée : signal rouge."), dec, h("p", null, "Profitez-en pour vérifier votre raisonnement.")));
    v.classList.add("bloque");
    majRetour();
    var t = setInterval(function(){
      var reste = Math.ceil((bloqueJusqua - Date.now()) / 1000);
      if(reste <= 0){ clearInterval(t); if(el.fiche === v) fermerFiche(); return; }
      dec.textContent = String(reste);
    }, 250);
  }

  function ouvrirCarnet(){
    if(!enJeu) return;
    var e = etapeCourante(etat.voiture);
    var contenu = h("div", { class:"fiche sombre", role:"dialog", "aria-label":"Indices" },
      h("button", { class:"fermer", type:"button", "aria-label":"Fermer", onclick:fermerFiche }, "×"),
      h("h3", null, "Indices · " + VOITURES[etat.voiture].titre),
      h("p", { class:"petit" }, "Partie n° " + etat.partie + " (à indiquer au professeur si vous lui demandez de l'aide)."));
    if(!e){
      contenu.appendChild(h("p", null, etat.voiture < NB - 1 ? "Tout est fait dans cette voiture : passez à la suivante." : "Tout est fait ici."));
    } else {
      var n = etat.indices[e.cle] || 0;
      contenu.appendChild(h("p", null, h("b", null, "Objectif : "), e.etape.objectif));
      for(var k = 0; k < n; k++) contenu.appendChild(h("div", { class:"indice" }, h("b", null, "Indice " + (k + 1) + " : "), e.etape.indices[k]));
      if(n < e.etape.indices.length){
        var depart = typeof etat.debut[e.cle] === "number" ? etat.debut[e.cle] : etat.temps;
        var attente = function(){ return DELAI_INDICES[n] - (etat.temps - depart); };
        var info = h("p", null);
        var lire = h("button", { class:"btn btn-ambre", type:"button", onclick:function(){
          if(attente() > 0) return;
          etat.indices[e.cle] = n + 1; etat.penalite += PENALITE_INDICE; sauver(); majChrono(); ouvrirCarnet();
        } }, "Lire l'indice " + (n + 1) + " (+2 min au chrono)");
        var maj = function(){
          var r = attente();
          lire.disabled = r > 0;
          info.textContent = r > 0
            ? "Cherchez encore un peu : l'indice " + (n + 1) + " sera disponible dans " + formatTemps(r) + "."
            : (n ? "Toujours bloqués ?" : "Fouillez bien la scène avant de demander de l'aide.");
        };
        maj();
        contenu.appendChild(info);
        contenu.appendChild(lire);
        var minuterie = setInterval(function(){ if(!contenu.isConnected) return clearInterval(minuterie); maj(); }, 500);
      } else contenu.appendChild(h("p", null, "Vous avez lu tous les indices de cette étape."));
    }
    ouvrirFiche("Indices", "", true, contenu);
  }

  /* ---------- Accueil ---------- */
  function sceneQuai(){
    var sc = new Scene(), d = sc.c("decor");
    sc.svg.setAttribute("aria-label", "Le train de nuit à quai");
    fond(sc, "quai");
    panneauGare(d, "VACANCES", "Train de nuit n° 2026 · voie 2");
    return sc.svg;
  }
  // Texte du panneau d'affichage du quai
  function panneauGare(d, titre, sous){
    d.appendChild(s("rect", { x:728, y:268, width:138, height:40, rx:2, fill:"#050607", opacity:.85 }));
    d.appendChild(s("text", { x:797, y:288, class:"lcd-txt", "text-anchor":"middle", style:"font-size:15px" }, titre));
    d.appendChild(s("text", { x:797, y:302, class:"lcd-txt", "text-anchor":"middle", style:"font-size:7.5px;font-weight:400" }, sous));
  }


  function ecranAccueil(){
    enJeu = false; enMain = null;
    var enCours = etat.commence && etat.salle < NB;
    var termine = etat.salle >= NB;
    var boutons = [];
    if(enCours){
      boutons.push(h("button", { class:"btn btn-ambre", type:"button", onclick:function(){ entrer(etat.voiture); } }, "Reprendre (" + VOITURES[etat.voiture].titre + ")"));
      boutons.push(h("button", { class:"btn", type:"button", onclick:recommencer }, "Recommencer"));
    } else if(termine){
      boutons.push(h("button", { class:"btn btn-ambre", type:"button", onclick:ecranFin }, "Revoir l'arrivée"));
      boutons.push(h("button", { class:"btn", type:"button", onclick:recommencer }, "Refaire le parcours"));
    } else {
      boutons.push(h("button", { class:"btn btn-ambre", type:"button", onclick:function(){ etat = nouvelEtat(true); sauver(); entrer(0); } }, "Monter à bord"));
    }
    boutons.push(h("button", { class:"btn", type:"button", onclick:ouvrirChargement }, "Charger une sauvegarde"));
    if(MODE_PROF) boutons.push(h("button", { class:"btn", type:"button", onclick:ouvrirSolutions }, "Réponses (enseignant)"));
    ecran(sceneQuai(), "Train de nuit n° 2026",
      "Dernier train avant les vacances. Vous vous êtes endormis dans la voiture 1… À votre réveil, le personnel a disparu, les portes entre les voitures sont verrouillées et le train fonce vers une voie fermée. <b>Rejoignez la cabine de conduite et arrêtez le train.</b>",
      false, boutons);
    var memoire = stockage.mode === "scorm"
      ? "La progression est enregistrée dans ELEA : vous pourrez reprendre plus tard, même depuis un autre ordinateur."
      : "La progression est enregistrée dans ce navigateur, sur cet ordinateur : en rechargeant la page, vous reprenez où vous en étiez.";
    memoire += " Pour changer de poste : bouton « Sauvegarder » pendant le jeu (un code et un fichier), puis « Charger une sauvegarde » ici.";
    el.jeu.appendChild(h("div", { class:"panneau-regles" },
      regle("Fouiller", "Survolez le décor : ce qui s'encadre peut être examiné. Le bouton « Repérer » montre un instant toutes les zones cliquables."),
      regle("Inventaire", "Les objets trouvés vont dans l'inventaire, dans le bandeau au-dessus de la scène. Cliquez sur un objet pour le prendre en main, puis sur l'endroit où l'utiliser."),
      regle("Allers-retours", "Une fois ouvertes, les portes le restent : on peut revenir dans une voiture précédente (bouton « ← Retour », ou plan du train en haut)."),
      regle("Signal rouge", "Trois erreurs d'affilée sur une énigme : 20 secondes de blocage."),
      regle("Indices", "Deux indices par étape, proposés après 3 puis 6 minutes de recherche. Chacun ajoute 2 minutes au chronomètre."),
      regle("Sauvegarde", memoire)));
    majPlan(); majChrono();
  }
  /* ---------- Code de sauvegarde (changement de poste) ----------
     Le code ramène au DÉBUT de la voiture la plus avancée atteinte, avec tout ce qui
     s'obtient dans les voitures précédentes (objets, fragments, portes ouvertes).
     Il contient aussi le numéro de la partie, le temps de jeu (en minutes) et le nombre d'indices lus.
     10 caractères : sel aléatoire (11 bits) + données brouillées (31 bits) + contrôle (8 bits).
     Les anciens codes à 8 caractères (sans numéro de partie) restent acceptés. */
  var ALPHABET_CODE = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  var VERSION_CODE = 2;
  function melange(x){
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
    return (x ^ (x >>> 15)) >>> 0;
  }
  function nbIndicesLus(){ return Object.keys(etat.indices).reduce(function(a, k){ return a + (etat.indices[k] | 0); }, 0); }
  function fabriquerCode(voiture, minutes, indices, partie){
    var donnees = (VERSION_CODE | (voiture << 2) | (Math.min(1023, minutes) << 5) | (Math.min(63, indices) << 15) | ((partie & 1023) << 21)) >>> 0;
    var sel = Math.floor(Math.random() * 2048);
    var brouille = ((donnees ^ melange(sel + 40503)) & 0x7FFFFFFF) >>> 0;
    var controle = melange((melange(sel + 977) ^ donnees ^ 0xA5A5) >>> 0) & 255;
    var n = (sel * 2147483648 + brouille) * 256 + controle, c = "";
    for(var i = 0; i < 10; i++){ c = ALPHABET_CODE[n % 32] + c; n = Math.floor(n / 32); }
    return c.slice(0, 5) + "-" + c.slice(5);
  }
  function lireCode(texte){
    var t = String(texte || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
    if(t.length === 10){
      var m = 0;
      for(var j = 0; j < 10; j++){ var w = ALPHABET_CODE.indexOf(t[j]); if(w < 0) return null; m = m * 32 + w; }
      var ctl = m % 256; m = Math.floor(m / 256);
      var br = m % 2147483648, sl = Math.floor(m / 2147483648);
      var dn = ((br ^ melange(sl + 40503)) & 0x7FFFFFFF) >>> 0;
      if((melange((melange(sl + 977) ^ dn ^ 0xA5A5) >>> 0) & 255) !== ctl) return null;
      if((dn & 3) !== VERSION_CODE) return null;
      var vt = (dn >> 2) & 7;
      if(vt >= NB) return null;
      return { voiture:vt, minutes:(dn >> 5) & 1023, indices:(dn >> 15) & 63, partie:(dn >>> 21) & 1023 };
    }
    if(t.length !== 8) return null;
    var n = 0;
    for(var i = 0; i < 8; i++){ var v = ALPHABET_CODE.indexOf(t[i]); if(v < 0) return null; n = n * 32 + v; }
    var controle = n % 256; n = Math.floor(n / 256);
    var brouille = n % 2097152, sel = Math.floor(n / 2097152);
    var donnees = (brouille ^ melange(sel + 40503)) & 0x1FFFFF;
    if((melange((((sel << 21) | donnees) >>> 0) ^ 0xA5A5) & 255) !== controle) return null;
    if((donnees & 3) !== 1) return null;
    var voiture = (donnees >> 2) & 7;
    if(voiture >= NB) return null;
    return { voiture:voiture, minutes:(donnees >> 5) & 1023, indices:(donnees >> 15) & 63 };
  }
  // État d'un joueur qui entre dans la voiture k après avoir tout fait dans les précédentes
  var ACQUIS = [
    { f:["valise", "fragE", "capot", "porte1"], inv:["table", "tournevis"] },
    { f:["frigo", "fragN", "fusiblePose", "porte2"], inv:[] },
    { f:["coffre", "fragF", "tiroir", "porte3"], inv:["lampe", "badge"] },
    { f:["caisse", "fragR", "porte4"], inv:["sonde"] },
    { f:["degel", "sondePosee", "fragI", "porte5"], inv:[], retire:["sonde"] }
  ];
  function etatPointDeControle(k, minutes, indices, partie){
    var e = nouvelEtat(true, partie);
    for(var i = 0; i < k; i++){
      ACQUIS[i].f.forEach(function(d){ e.f[d] = true; });
      e.f["vu" + i] = true;
      e.inv = e.inv.concat(ACQUIS[i].inv).filter(function(x){ return (ACQUIS[i].retire || []).indexOf(x) < 0; });
      e.validees.push(i);
    }
    e.salle = k; e.voiture = k;
    e.temps = minutes * 60;
    e.penalite = indices * PENALITE_INDICE;
    if(indices) e.indices = { "sauvegarde":indices };
    return e;
  }
  function ouvrirSauvegarde(){
    if(!enJeu) return;
    var k = Math.min(etat.salle, NB - 1);
    var code = fabriquerCode(k, Math.floor(etat.temps / 60), nbIndicesLus(), etat.partie);
    var contenu = h("div", { class:"fiche sombre", role:"dialog", "aria-label":"Sauvegarde" },
      h("button", { class:"fermer", type:"button", "aria-label":"Fermer", onclick:fermerFiche }, "×"),
      h("h3", null, "Sauvegarde"),
      h("p", null, "Votre code de sauvegarde (partie n° " + etat.partie + ") :"),
      h("p", { class:"code-sauvegarde" }, code),
      h("p", null, "Il vous ramènera au début de la " + VOITURES[k].titre.toLowerCase() + ", avec tous les objets des voitures précédentes. Le chronomètre et les indices sont conservés." + (k === etat.voiture && etapeCourante(k) && etapeCourante(k).cle !== k + "-0" ? " Les énigmes déjà faites dans cette voiture seront à refaire." : "")),
      h("button", { class:"btn btn-ambre", type:"button", onclick:function(){ telechargerCode(code); } }, "Télécharger le fichier"),
      h("p", { class:"petit" }, "Vous pouvez aussi simplement recopier le code. Pour reprendre : page d'accueil du jeu, bouton « Charger une sauvegarde »."));
    ouvrirFiche("Sauvegarde", "", true, contenu);
  }
  function telechargerCode(code){
    var texte = "LE DERNIER TRAIN · sauvegarde\r\n\r\nCode : " + code + "\r\n\r\nPour reprendre : ouvrir le jeu, cliquer sur « Charger une sauvegarde »,\r\npuis choisir ce fichier (ou recopier le code).\r\n";
    try{
      var url = URL.createObjectURL(new Blob(["\ufeff" + texte], { type:"text/plain;charset=utf-8" }));
      var a = h("a", { href:url, download:"le-dernier-train-sauvegarde.txt" });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(url); }, 4000);
    }catch(e){ alert("Téléchargement impossible ici : recopiez le code " + code + "."); }
  }
  function ouvrirChargement(){
    var champ = h("input", { type:"text", class:"champ-code", placeholder:"ex. : K7F2M-9XQ4B", maxlength:"14", autocomplete:"off", spellcheck:"false", "aria-label":"Code de sauvegarde" });
    var fichier = h("input", { type:"file", accept:".txt,text/plain", "aria-label":"Fichier de sauvegarde" });
    var info = h("p", { class:"petit", role:"status" });
    function valider(){
      var d = lireCode(champ.value);
      if(!d){ info.textContent = "Code non reconnu : vérifiez-le (10 caractères, chiffres et lettres)."; info.className = "petit ko"; return; }
      if(etat.commence && etat.salle < NB && !confirm("Remplacer la partie en cours par cette sauvegarde (" + VOITURES[d.voiture].titre + ") ?")) return;
      etat = etatPointDeControle(d.voiture, d.minutes, d.indices, d.partie);
      sauver();
      fermerFiche();
      entrer(d.voiture);
      J.dire("Sauvegarde chargée : vous reprenez au début de la " + VOITURES[d.voiture].titre.toLowerCase() + ", avec les objets des voitures précédentes.", "ok");
    }
    fichier.addEventListener("change", function(){
      var f = fichier.files && fichier.files[0];
      if(!f) return;
      var lecteur = new FileReader();
      lecteur.onload = function(){
        var t = String(lecteur.result || ""), m = t.match(/Code\s*:\s*([0-9A-Za-z]{4,5}-?[0-9A-Za-z]{4,5})/);
        champ.value = m ? m[1].toUpperCase() : t.trim().slice(0, 12);
        valider();
      };
      lecteur.readAsText(f);
    });
    champ.addEventListener("keydown", function(e){ if(e.key === "Enter") valider(); });
    var contenu = h("div", { class:"fiche sombre", role:"dialog", "aria-label":"Charger une sauvegarde" },
      h("button", { class:"fermer", type:"button", "aria-label":"Fermer", onclick:fermerFiche }, "×"),
      h("h3", null, "Charger une sauvegarde"),
      h("p", null, "Choisissez le fichier téléchargé avec le bouton « Sauvegarder »…"),
      h("label", { class:"choix-fichier" }, fichier),
      h("p", null, "… ou tapez le code :"),
      h("div", { class:"ligne-code" }, champ, h("button", { class:"btn btn-ambre", type:"button", onclick:valider }, "Charger")),
      info);
    ouvrirFiche("Charger une sauvegarde", "", true, contenu);
    champ.focus();
  }
  window.EscapeCode = { fabriquer:fabriquerCode, lire:lireCode };   // pour les tests automatiques

  /* ---------- Réponses d'une partie (vue enseignant : ajouter ?prof à l'adresse) ---------- */
  var MODE_PROF = /[?&#]prof\b/i.test((window.location.search || "") + (window.location.hash || ""));
  function solutions(n){
    var P = genererPartie(n), L = P.logique, t = P.tiroir, c = P.coffre, q = P.passerelle, d = P.disj, tr = P.treuil;
    function x(k){ return hex2(P.mot.charCodeAt(k)); }
    return [
      ["1 · couchettes", "Valise : rouge " + P.valise[0] + " (plaque), bleu " + P.valise[1] + " (oreiller), vert " + P.valise[2] + " (bouteille) → <b>" + P.valise.join("") + "</b>. Boîtier (" + L.eq + ") : case 1 <b>" + L.g1 + "</b>, case 2 <b>NON</b>, case 3 <b>" + L.g3 + "</b> ; capteur " + L.hs + " hors service à 0, " + (L.g1 === "ET" ? "<b>C = 0</b> (" + L.marche + " indifférent)" : "<b>" + L.marche + " = 1, C = 0</b>") + "."],
      ["2 · bar", "Ticket : " + [0, 1, 2, 3, 4].map(function(k){ return x(k) + " = " + P.mot.charCodeAt(k) + " " + P.mot[k]; }).join(", ") + " → <b>" + P.mot + "</b>. Armoire : Alimenter, Stocker, Distribuer, Convertir, Transmettre (de haut en bas)."],
      ["3 · contrôleur", "Coffre : " + milliers(c.invest) + " ÷ (" + milliers(c.ancien) + " − " + milliers(c.neuf) + ") = " + c.ans + " ans, depuis " + c.annee + " → <b>" + c.code + "</b>. Tiroir : départ " + t.depart + ", " + t.etapes.join(", ") + " → <b>" + t.code + "</b>. Badge : <b>lecteur RFID</b> et <b>électroaimant</b>."],
      ["4 · fourgon", "Caisse : rose " + P.caisse[0] + ", bleue " + P.caisse[1] + ", marron " + P.caisse[2] + " → <b>" + P.caisse.join("") + "</b>. Treuil : " + milliers(tr.tambour) + " ÷ " + milliers(tr.moteur) + " → r = <b>" + virgule(tr.r) + "</b>, roues " + tr.paires.map(function(p){ return "<b>" + p[0] + " et " + p[1] + "</b>"; }).join(" ou ") + " (moteur puis tambour)."],
      ["5 · couchettes", "Thermostat : sonde, seuils <b>" + (P.temp - 1) + " °C et " + (P.temp + 1) + " °C</b>, boucle fermée. Passerelle : M = " + milliers(q.F) + " × " + milliers(q.L) + " ÷ 4 = " + milliers(q.M) + " N·mm ; planche <b>" + q.bonne[0] + " × " + q.bonne[1] + "</b>, σ ≈ <b>" + format1(q.sigma) + " MPa</b> (autres : " + q.planches.filter(function(p){ return p !== q.bonne && !(p[0] === q.bonne[0] && p[1] === q.bonne[1]); }).map(function(p){ return p[0] + " × " + p[1] + " : " + format1(q.M / (p[0] * p[1] * p[1] / 6)); }).join(" ; ") + " MPa)."],
      ["6 · cabine", "Disjoncteur : I = " + milliers(d.P) + " ÷ 230 ≈ <b>" + format1(d.I) + " A</b>, câble " + d.section + " mm² → calibre <b>" + d.calibre + " A</b>. Frein : " + P.ordre.map(function(sy){ return sy + " " + P.lettre[sy]; }).join(", ") + " → <b>" + P.motFinal + "</b>."] ];
  }
  function ouvrirSolutions(){
    var champ = h("input", { type:"number", class:"champ-code", min:"0", max:String(NB_PARTIES - 1), value:String(etat.partie), "aria-label":"Numéro de partie" });
    var liste = h("div", { class:"solutions" });
    function afficher(){
      var n = parseInt(champ.value, 10);
      liste.innerHTML = "";
      if(isNaN(n) || n < 0 || n >= NB_PARTIES){ liste.appendChild(h("p", { class:"petit ko" }, "Numéro de partie entre 0 et " + (NB_PARTIES - 1) + ".")); return; }
      solutions(n).forEach(function(l){ liste.appendChild(h("p", null, h("b", null, "Voiture " + l[0] + " : "), h("span", { html:l[1] }))); });
    }
    champ.addEventListener("input", afficher);
    var contenu = h("div", { class:"fiche sombre", role:"dialog", "aria-label":"Réponses d'une partie" },
      h("button", { class:"fermer", type:"button", "aria-label":"Fermer", onclick:fermerFiche }, "×"),
      h("h3", null, "Réponses d'une partie"),
      h("p", null, "Numéro de la partie (affiché dans le carnet d'indices des élèves) : "),
      h("div", { class:"ligne-code" }, champ),
      liste);
    afficher();
    ouvrirFiche("Réponses d'une partie", "", true, contenu);
  }

  function regle(t, txt){ return h("div", { class:"regle" }, h("b", null, t), txt); }
  function recommencer(){
    if(!confirm("Recommencer depuis la voiture 1 ? La progression, l'inventaire et le chronomètre seront remis à zéro.")) return;
    etat = nouvelEtat(true); sauver(); entrer(0);
  }

  /* ---------- Arrivée ---------- */
  function ecranFin(){
    enJeu = false; enMain = null;
    etat.salle = NB; sauver();
    var sc = new Scene(), d = sc.c("decor");
    sc.svg.setAttribute("aria-label", "Le train arrêté en gare de Vacances, sous la neige");
    fond(sc, "arrivee");
    panneauGare(d, "VACANCES", "Train n° 2026 · arrivé · terminus");
    var total = etat.temps + etat.penalite;
    var nbIndices = Object.keys(etat.indices).reduce(function(a, k){ return a + etat.indices[k]; }, 0);
    ecran(sc.svg, "Gare de Vacances",
      "<b>Bravo, vous êtes arrivés !</b> Le train s'immobilise le long du quai, à quelques mètres du signal rouge. Logique, codage, programmation, chaînes d'énergie et d'information, rentabilité, engrenages, régulation, résistance des matériaux et protection électrique : tout y est passé. Temps : <b>" + formatTemps(total) + "</b>" + (nbIndices ? " (dont " + nbIndices + " indice" + (nbIndices > 1 ? "s" : "") + ")" : ", sans aucun indice") + ".<br><b>Bonnes vacances, rendez-vous à la rentrée !</b>",
      false, [h("button", { class:"btn", type:"button", onclick:recommencer }, "Refaire le parcours")]);
    majPlan(); majChrono();
  }

  /* ---------- Démarrage ---------- */
  function demarrer(sauve){
    if(sauve && typeof sauve === "object" && sauve.version === 3){
      if(typeof sauve.partie === "number" && sauve.partie >= 0 && sauve.partie < NB_PARTIES) etat.partie = sauve.partie | 0;
      etat.commence = !!sauve.commence;
      etat.f = sauve.f && typeof sauve.f === "object" ? sauve.f : {};
      etat.validees = Array.isArray(sauve.validees) ? sauve.validees.filter(function(n){ return n >= 0 && n < NB; }) : [];
      etat.salle = Math.max(0, Math.min(NB, sauve.salle | 0));
      etat.inv = Array.isArray(sauve.inv) ? sauve.inv.filter(function(id){ return OBJETS[id] && id !== "fragments"; }) : [];
      etat.temps = sauve.temps | 0;
      etat.penalite = sauve.penalite | 0;
      etat.indices = sauve.indices && typeof sauve.indices === "object" ? sauve.indices : {};
      etat.debut = sauve.debut && typeof sauve.debut === "object" ? sauve.debut : {};
      etat.voiture = Math.max(0, Math.min(NB - 1, sauve.voiture | 0));
      if(!accessible(etat.voiture)) etat.voiture = 0;
    }
    ecranAccueil();
  }

  function init(){
    construireInterface();
    window.addEventListener("pagehide", function(){ sauver(); if(stockage.fermer) try{ stockage.fermer(etat); }catch(e){} });
    Promise.resolve(stockage.charger()).then(demarrer, function(){ demarrer(null); });
  }

  // Accès pour les tests automatiques (ne sert pas au jeu)
  window.EscapeJeu = { voitures:VOITURES, etat:function(){ return etat; }, partie:function(){ return pt(); }, solutions:solutions };

  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
