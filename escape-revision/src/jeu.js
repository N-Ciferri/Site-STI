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
      var pt = self.sc.point(ev);
      drag = { dx:pt.x - p.x, dy:pt.y - p.y, x0:pt.x, y0:pt.y, bouge:false };
      g.setPointerCapture(ev.pointerId);
    });
    g.addEventListener("pointermove", function(ev){
      if(!drag) return;
      var pt = self.sc.point(ev);
      if(!drag.bouge && Math.abs(pt.x - drag.x0) + Math.abs(pt.y - drag.y0) < 6) return;
      if(!drag.bouge){ drag.bouge = true; g.classList.add("glisse"); g.classList.remove("anim"); self.sc.c("pieces").appendChild(g); }
      p.x = pt.x - drag.dx; p.y = pt.y - drag.dy; deplacer(g, p.x, p.y);
      self.zones.forEach(function(z){ z.el.classList.toggle("vise", self.dans(z, pt)); });
    });
    function fin(ev){
      if(!drag) return;
      var d = drag; drag = null;
      g.classList.remove("glisse");
      self.zones.forEach(function(z){ z.el.classList.remove("vise"); });
      if(!d.bouge){ self.clicPiece(p); return; }
      var pt = self.sc.point(ev);
      var cible = self.zones.filter(function(z){ return self.dans(z, pt); })[0];
      if(cible) self.placer(p, cible); else self.retour(p);
    }
    g.addEventListener("pointerup", fin);
    g.addEventListener("pointercancel", fin);
    return p;
  };
  Plateau.prototype.dans = function(z, pt){ return pt.x >= z.x && pt.x <= z.x + z.w && pt.y >= z.y && pt.y <= z.y + z.h; };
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
  function dessinCarte(label, icone, w){
    return function(g){
      g.appendChild(s("rect", { x:-w / 2, y:-23, width:w, height:46, rx:7, class:"fond" }));
      if(icone){ var ic = icone(); deplacer(ic, -w / 2 + 24, 0); g.appendChild(ic); }
      g.appendChild(texte(icone ? 16 : 0, 5, label, "piece-txt", "middle"));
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

  // Feuille de papier dessinée
  function papier(parent, x, y, w, hh, rot, lignes){
    var g = s("g", { transform:"rotate(" + (rot || 0) + " " + (x + w / 2) + " " + (y + hh / 2) + ")" },
      s("rect", { x:x, y:y, width:w, height:hh, fill:"#ece2c8", stroke:"#b9a77f" }));
    for(var i = 0; i < (lignes || 3); i++) g.appendChild(s("line", { x1:x + 8, x2:x + w - 8 - (i % 2) * 14, y1:y + 12 + i * 9, y2:y + 12 + i * 9, stroke:"#9a8a6a", "stroke-width":2 }));
    parent.appendChild(g);
    return g;
  }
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
  // SOLUTION (énigme finale) : un fragment par voiture ; l'ordre des symboles est affiché dans la cabine.
  var FRAGMENTS = [
    { drapeau:"fragE", sym:"●", lettre:"E" },
    { drapeau:"fragN", sym:"★", lettre:"N" },
    { drapeau:"fragF", sym:"■", lettre:"F" },
    { drapeau:"fragR", sym:"▲", lettre:"R" },
    { drapeau:"fragI", sym:"◆", lettre:"I" } ];
  var ORDRE_SYMBOLES = ["■", "▲", "●", "◆", "★"];          // → F R E I N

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
      fenetres:[350],
      etapes:[
        { fait:function(){ return J.f("valise"); }, objectif:"Ouvrir la valise.",
          indices:["Le cadenas de la valise a trois molettes de couleurs : rouge, bleu, vert. Cherchez des chiffres de ces couleurs dans le compartiment.",
                   "Rouge : la plaque du compartiment (4). Bleu : l'oreiller (7). Vert : l'étiquette de la bouteille (2). Code : 4-7-2."] },
        { fait:function(){ return J.f("capot"); }, objectif:"Ouvrir le boîtier de commande de la porte.",
          indices:["Le capot du boîtier est vissé : il faut un outil.",
                   "Cliquez sur le tournevis dans l'inventaire pour le prendre en main, puis cliquez sur le boîtier, à droite, à côté de la porte."] },
        { fait:function(){ return J.f("porte1"); }, objectif:"Réparer la logique de commande de la porte.",
          indices:["La notice donne l'équation : il faut d'abord combiner A et B, inverser C, puis réunir les deux résultats.",
                   "Case 1 : OU (≥1). Case 2 : NON. Case 3 : ET (&). B est hors service et reste à 0 : pour S = 1, il faut A = 1 et C = 0."] }
      ],
      dessiner:function(sc){
        var o = sc.c("objets");
        // couchettes à gauche
        o.appendChild(s("rect", { x:70, y:160, width:250, height:240, fill:"#232d39" }));
        o.appendChild(s("rect", { x:70, y:200, width:250, height:26, rx:4, fill:"#3b4a5e" }));
        o.appendChild(s("rect", { x:70, y:226, width:250, height:10, fill:"#18202a" }));
        o.appendChild(s("rect", { x:70, y:330, width:250, height:30, rx:4, fill:"#3b4a5e" }));
        o.appendChild(s("rect", { x:70, y:360, width:250, height:40, fill:"#18202a" }));
        o.appendChild(s("path", { d:"M300 200 V400 M318 200 V400 M300 250 H318 M300 290 H318 M300 330 H318", stroke:"#6b7a8d", "stroke-width":3 }));
        // oreiller bleu brodé « 7 »
        o.appendChild(s("rect", { x:84, y:306, width:92, height:30, rx:12, fill:"#2f6fb0" }));
        o.appendChild(texte(130, 331, "7", "chiffre-oreiller", "middle"));
        // couverture et feuille
        o.appendChild(s("rect", { x:180, y:322, width:116, height:14, rx:4, fill:"#5b3a3a" }));
        if(!J.a("table")) papier(o, 200, 300, 50, 28, -8, 2);
        // plaque rouge du compartiment
        o.appendChild(s("rect", { x:600, y:60, width:90, height:64, rx:6, fill:"#9e2b25", stroke:"#5e1612", "stroke-width":3 }));
        o.appendChild(texte(645, 80, "COMPARTIMENT", "plaque-txt", "middle"));
        o.appendChild(texte(645, 116, "4", "chiffre-plaque", "middle"));
        // tablette sous la fenêtre, bouteille verte
        o.appendChild(s("rect", { x:380, y:270, width:150, height:12, rx:3, fill:"#5a412b" }));
        o.appendChild(s("path", { d:"M392 282 L400 330 M518 282 L510 330", stroke:"#5a412b", "stroke-width":5 }));
        o.appendChild(s("path", { d:"M450 270 V214 q0 -8 6 -12 V188 h12 v14 q6 4 6 12 V270 Z", fill:"#2e7d4f", stroke:"#1b4d30", "stroke-width":2 }));
        o.appendChild(s("rect", { x:452, y:224, width:20, height:28, fill:"#2fbf71" }));
        o.appendChild(texte(462, 245, "2", "chiffre-etiquette", "middle"));
        // valise par terre
        var ouverte = J.f("valise");
        o.appendChild(s("rect", { x:560, y:410, width:170, height:100, rx:10, fill:"#6e4a2c", stroke:"#3e2814", "stroke-width":3 }));
        if(ouverte) o.appendChild(s("path", { d:"M560 410 L585 350 H755 L730 410 Z", fill:"#5a3c23", stroke:"#3e2814", "stroke-width":3 }));
        else o.appendChild(s("rect", { x:625, y:398, width:40, height:14, rx:5, fill:"none", stroke:"#3e2814", "stroke-width":5 }));
        o.appendChild(s("rect", { x:630, y:446, width:30, height:22, rx:3, fill:"#c3a24a" }));
        // boîtier de commande de la porte
        o.appendChild(s("rect", { x:790, y:210, width:56, height:90, rx:5, fill:J.f("capot") ? "#121821" : "#4a5868", stroke:"#2a3442", "stroke-width":2 }));
        if(!J.f("capot")) [[798, 218], [838, 218], [798, 292], [838, 292]].forEach(function(p){ o.appendChild(s("circle", { cx:p[0], cy:p[1], r:3, fill:"#aab4c0" })); });
        else o.appendChild(s("path", { d:"M800 230 h36 M800 250 h20 M800 270 h30", stroke:J.f("porte1") ? "#ffb627" : "#4b5768", "stroke-width":3 }));

        objet(sc, 76, 300, 106, 42, { nom:"Oreiller", voir:function(){ J.dire("Un oreiller bleu, brodé d'un grand 7. Drôle de décoration."); } });
        if(!J.a("table")) objet(sc, 190, 290, 70, 48, { nom:"Feuille sur la couchette", voir:function(){ J.prendre("table", "Vous ramassez une page de cours arrachée : une table de codes ASCII. Elle pourra servir."); } });
        objet(sc, 594, 54, 102, 76, { nom:"Plaque du compartiment", voir:function(){ J.dire("Une plaque rouge : « Compartiment 4 »."); } });
        objet(sc, 440, 184, 44, 90, { nom:"Bouteille", voir:function(){ J.dire("Une bouteille d'eau gazeuse. Sur l'étiquette verte, un gros 2."); } });
        objet(sc, 74, 196, 220, 40, { nom:"Couchette du haut", voir:function(){ J.dire("La couchette du haut est vide. Le drap est encore tiède…"); } });
        objet(sc, 554, 344, 206, 172, { nom:"Valise", voir:function(){
          if(J.f("valise")) return J.dire("La valise est vide maintenant.");
          J.grosPlan("Valise", function(gp){
            var g = gp.c("objets");
            g.appendChild(s("rect", { x:150, y:120, width:700, height:360, rx:30, fill:"#6e4a2c", stroke:"#3e2814", "stroke-width":6 }));
            g.appendChild(s("rect", { x:420, y:70, width:160, height:60, rx:18, fill:"none", stroke:"#3e2814", "stroke-width":14 }));
            g.appendChild(s("rect", { x:330, y:190, width:340, height:220, rx:14, fill:"#c3a24a", stroke:"#7a6224", "stroke-width":4 }));
            g.appendChild(texte(500, 222, "Cadenas à 3 chiffres", "etiq-txt", "middle"));
            var chiffres = "0123456789".split("");
            // SOLUTION : rouge 4, bleu 7, vert 2
            var r1 = roue(g, 380, 238, { valeurs:chiffres, couleur:"#9e2b25", nom:"molette rouge" });
            var r2 = roue(g, 472, 238, { valeurs:chiffres, couleur:"#2f6fb0", nom:"molette bleue" });
            var r3 = roue(g, 564, 238, { valeurs:chiffres, couleur:"#2e7d4f", nom:"molette verte" });
            bouton(g, 400, 490, 200, 50, "Ouvrir la valise", function(){
              var code = r1.valeur() + r2.valeur() + r3.valeur();
              if(code !== "472") return J.essai(false, "Le cadenas ne bouge pas.");
              J.essai(true);
              J.set("valise"); J.set("fragE");
              J.prendre("tournevis");
              J.fermerGP();
              J.dire("Clic ! Dans la valise, sous des vêtements : un <b>tournevis</b> et un <b>morceau de papier déchiré</b> où l'on lit " + fragmentDessin("●", "E") + ". Les deux vont dans l'inventaire.", "ok");
            });
          });
        } });
        objet(sc, 784, 204, 68, 102, { nom:"Boîtier de commande de la porte",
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
      fenetres:[70],
      etapes:[
        { fait:function(){ return J.f("frigo"); }, objectif:"Ouvrir le réfrigérateur.",
          indices:["Le dernier ticket de la caisse donne le code du cadenas en hexadécimal. Chaque paire de chiffres est le code d'un caractère. La page de cours trouvée dans la voiture 1 donne les codes ASCII.",
                   "47 = 4 × 16 + 7 = 71, c'est 'G'. 4C = 76 'L', 41 = 65 'A', 43 = 67 'C', 45 = 69 'E'. Code : GLACE."] },
        { fait:function(){ return J.f("fusiblePose"); }, objectif:"Remettre l'armoire électrique en état.",
          indices:["Il manque une pièce dans l'armoire. Elle était rangée au frais…",
                   "Ouvrez l'armoire, prenez le fusible en main (inventaire) et cliquez sur le porte-fusible vide."] },
        { fait:function(){ return J.f("porte2"); }, objectif:"Réarmer la chaîne d'énergie de la porte.",
          indices:["Dans une chaîne d'énergie, l'énergie est fournie (alimenter), mise en réserve (stocker), dosée (distribuer), transformée (convertir), puis amenée jusqu'à la porte (transmettre).",
                   "Alimentation 72 V : Alimenter. Batterie : Stocker. Variateur : Distribuer. Moteur : Convertir. Réducteur et courroie : Transmettre."] }
      ],
      dessiner:function(sc){
        var o = sc.c("objets");
        // ardoise du menu
        o.appendChild(s("rect", { x:330, y:30, width:220, height:130, rx:4, fill:"#1d2a22", stroke:"#5a412b", "stroke-width":8 }));
        o.appendChild(texte(440, 62, "MENU", "craie", "middle"));
        [86, 108, 130].forEach(function(y){ o.appendChild(s("line", { x1:356, x2:520, y1:y, y2:y, stroke:"#cfd8cf", "stroke-width":2, "stroke-dasharray":"30 6 50 8", opacity:.6 })); });
        // étagères à bouteilles
        o.appendChild(s("rect", { x:300, y:186, width:270, height:8, fill:"#5a412b" }));
        o.appendChild(s("rect", { x:300, y:244, width:270, height:8, fill:"#5a412b" }));
        for(var i = 0; i < 9; i++){
          var bx = 312 + i * 28, c = ["#2e7d4f", "#7a2e2e", "#c3a24a"][i % 3];
          o.appendChild(s("path", { d:"M" + bx + " 186 v-30 q0 -6 5 -8 v-10 h6 v10 q5 2 5 8 v30 Z", fill:c, opacity:.9 }));
          o.appendChild(s("rect", { x:bx, y:224, width:16, height:20, rx:3, fill:"#d8dde3", opacity:.5 }));
        }
        // comptoir
        o.appendChild(s("rect", { x:70, y:300, width:500, height:110, fill:"#4a3322" }));
        o.appendChild(s("rect", { x:62, y:290, width:516, height:14, rx:3, fill:"#6e4a2c" }));
        o.appendChild(s("path", { d:"M70 330 H570 M70 370 H570", stroke:"#3a2618", "stroke-width":2 }));
        // caisse enregistreuse
        o.appendChild(s("path", { d:"M110 290 L120 246 H220 L232 290 Z", fill:"#3a4655", stroke:"#1f2731", "stroke-width":2 }));
        o.appendChild(s("rect", { x:140, y:220, width:60, height:28, rx:3, fill:"#0b1a10", stroke:"#2c4a35", "stroke-width":2 }));
        o.appendChild(texte(170, 239, "0,00", "lcd-mini", "middle"));
        o.appendChild(s("path", { d:"M218 248 q14 -10 10 -34", fill:"none", stroke:"#ece2c8", "stroke-width":7 }));
        // réfrigérateur vitré
        var frigoOuvert = J.f("frigo");
        o.appendChild(s("rect", { x:596, y:170, width:130, height:232, rx:6, fill:"#cfd8e3", stroke:"#8794a5", "stroke-width":3 }));
        o.appendChild(s("rect", { x:608, y:182, width:106, height:208, rx:3, fill:frigoOuvert ? "#e8f3ff" : "#9fc6e8", opacity:.85 }));
        [240, 300, 350].forEach(function(y){ o.appendChild(s("line", { x1:608, x2:714, y1:y, y2:y, stroke:"#7f97ad", "stroke-width":2 })); });
        [[620, 228], [650, 228], [630, 288], [670, 340]].forEach(function(p){ o.appendChild(s("rect", { x:p[0], y:p[1], width:22, height:12, rx:3, fill:"#f2f2f2" })); });
        if(!frigoOuvert){
          o.appendChild(s("path", { d:"M700 270 v-14 a10 10 0 0 1 20 0 v14", fill:"none", stroke:"#888", "stroke-width":4 }));
          o.appendChild(s("rect", { x:694, y:268, width:32, height:26, rx:4, fill:"#c3a24a" }));
        }
        // armoire électrique
        var arm = J.f("porte2");
        o.appendChild(s("rect", { x:744, y:140, width:100, height:200, rx:4, fill:"#59636f", stroke:"#2a3442", "stroke-width":3 }));
        o.appendChild(s("path", { d:"M794 166 l18 30 h-36 Z", fill:"#ffd23f", stroke:"#222", "stroke-width":2 }));
        o.appendChild(texte(794, 192, "!", "txt txt-b", "middle"));
        o.appendChild(s("circle", { cx:794, cy:230, r:7, class:arm ? "voyant vert" : "voyant" }));
        o.appendChild(s("rect", { x:830, y:236, width:6, height:30, rx:2, fill:"#2a3442" }));

        objet(sc, 324, 24, 232, 142, { nom:"Ardoise du menu", voir:function(){ J.zoom("Menu du bar", "<p class='mono'>Café ……………… 2,00 €<br>Thé ………………… 2,00 €<br>Chocolat chaud … ÉPUISÉ<br>Jambon-beurre … 4,50 €<br>────────────────<br>Les desserts sont au réfrigérateur.<br>Il est fermé au cadenas depuis<br>qu'on nous les vole.</p>"); } });
        objet(sc, 104, 206, 140, 90, { nom:"Caisse enregistreuse", voir:function(){
          J.zoom("Dernier ticket de la caisse", "<p class='mono'>BAR · TRAIN DE NUIT N° 2026<br>────────────────<br>*** MAINTENANCE ***<br>Nouveau code du cadenas<br>du réfrigérateur :<br><br><b>47 4C 41 43 45</b><br><br>(un octet par caractère,<br>écrit en hexadécimal)<br>────────────────<br>Merci de votre visite</p>");
        } });
        objet(sc, 300, 140, 272, 112, { nom:"Étagères à bouteilles", voir:function(){ J.dire("Des bouteilles vides, alignées avec soin. Rien d'utile."); } });
        objet(sc, 590, 164, 142, 244, { nom:"Réfrigérateur", voir:function(){
          if(J.f("frigo")) return J.dire("Le réfrigérateur est ouvert. Il ne reste que des yaourts.");
          J.grosPlan("Cadenas du réfrigérateur", function(gp){
            var g = gp.c("objets");
            g.appendChild(s("rect", { x:120, y:30, width:760, height:500, rx:12, fill:"#cfd8e3", stroke:"#8794a5", "stroke-width":6 }));
            g.appendChild(s("rect", { x:150, y:60, width:700, height:440, rx:6, fill:"#9fc6e8", opacity:.6 }));
            g.appendChild(s("path", { d:"M400 160 v-50 a100 70 0 0 1 200 0 v50", fill:"none", stroke:"#9aa6b2", "stroke-width":18 }));
            g.appendChild(s("rect", { x:220, y:150, width:560, height:250, rx:20, fill:"#c3a24a", stroke:"#7a6224", "stroke-width":5 }));
            g.appendChild(texte(500, 184, "Cadenas à 5 lettres", "etiq-txt", "middle"));
            var lettres = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
            var roues = [];
            for(var i = 0; i < 5; i++) roues.push(roue(g, 290 + i * 86, 196, { valeurs:lettres, nom:"lettre " + (i + 1) }));
            bouton(g, 400, 430, 200, 50, "Ouvrir", function(){
              var mot = roues.map(function(r){ return r.valeur(); }).join("");
              // SOLUTION : 47 4C 41 43 45 = 71 76 65 67 69 = GLACE
              if(mot !== "GLACE") return J.essai(false, "Le cadenas reste fermé.");
              J.essai(true);
              J.set("frigo"); J.set("fragN");
              J.prendre("fusible");
              J.fermerGP();
              J.dire("Le cadenas s'ouvre. Entre deux yaourts : un <b>fusible</b> étiqueté « Armoire de la porte, voiture 2 », et un papier déchiré : " + fragmentDessin("★", "N") + ".", "ok");
            });
          });
        } });
        objet(sc, 738, 134, 112, 212, { nom:"Armoire électrique", voir:grosPlanArmoire, avec:{ fusible:function(){ grosPlanArmoire(); J.dire("L'armoire est ouverte : prenez de nouveau le fusible en main et cliquez sur le porte-fusible vide."); } } });
      }
    },

    /* ---------- Voiture 3 : bureau du contrôleur ---------- */
    {
      titre:"Voiture 3 · bureau du contrôleur",
      intro:"Le bureau du contrôleur. Des papiers en désordre, un coffre-fort au sol. La porte vers le fourgon est tenue par une ventouse magnétique, commandée par un lecteur de badge… dont l'électronique a été démontée.",
      porteFermee:"La porte est maintenue fermée par une ventouse magnétique. Le lecteur de badge, à côté, est éteint.",
      fenetres:[70],
      etapes:[
        { fait:function(){ return J.f("coffre"); }, objectif:"Ouvrir le coffre-fort.",
          indices:["Le post-it du coffre parle de l'année où les LED seront remboursées. Il faut le temps de retour sur investissement : coût de l'investissement ÷ économie réalisée chaque année.",
                   "Économie : 1 100 − 400 = 700 € par an. 4 200 ÷ 700 = 6 ans. Installées en janvier 2026 : remboursées en 2032."] },
        { fait:function(){ return J.f("porte3"); }, objectif:"Remettre le lecteur de badge en service et ouvrir la porte.",
          indices:["La chaîne d'information doit acquérir l'identifiant du badge (capteur), le traiter (microcontrôleur), puis agir sur la ventouse magnétique qui tient la porte (actionneur).",
                   "Capteur : lecteur RFID. Actionneur : électroaimant. Ensuite, prenez le badge en main et cliquez sur la zone de lecture."] }
      ],
      dessiner:function(sc){
        var o = sc.c("objets");
        // affiche : composition du train
        o.appendChild(s("rect", { x:320, y:36, width:250, height:120, fill:"#e8eef5", stroke:"#8794a5", "stroke-width":3 }));
        o.appendChild(texte(445, 60, "COMPOSITION DU TRAIN", "etiq-txt", "middle"));
        for(var k = 0; k < 6; k++) o.appendChild(s("rect", { x:334 + k * 38, y:80, width:32, height:22, rx:3, fill:k === 2 ? "#ffb627" : (k === 5 ? "#7a2018" : "#2c4a7a") }));
        o.appendChild(texte(445, 136, "Vous êtes ici : voiture 3", "etiq-txt", "middle"));
        // porte-manteau et veste
        o.appendChild(s("path", { d:"M640 400 V90 M620 90 H660", stroke:"#5a412b", "stroke-width":6 }));
        o.appendChild(s("path", { d:"M640 100 L606 130 L600 260 L680 260 L674 130 Z", fill:"#24324a", stroke:"#141c2a", "stroke-width":2 }));
        o.appendChild(s("path", { d:"M640 100 L640 260", stroke:"#141c2a", "stroke-width":2 }));
        o.appendChild(s("circle", { cx:648, cy:170, r:3, fill:"#c3a24a" })); o.appendChild(s("circle", { cx:648, cy:200, r:3, fill:"#c3a24a" }));
        // bureau
        o.appendChild(s("rect", { x:270, y:290, width:330, height:16, rx:3, fill:"#6e4a2c" }));
        o.appendChild(s("rect", { x:280, y:306, width:110, height:100, fill:"#5a3c23" }));
        o.appendChild(s("rect", { x:580, y:306, width:12, height:100, fill:"#5a3c23" }));
        papier(o, 300, 258, 70, 32, -6); papier(o, 392, 256, 70, 34, 4); papier(o, 484, 258, 70, 32, -2);
        // coffre-fort
        var ouvert = J.f("coffre");
        o.appendChild(s("rect", { x:80, y:270, width:150, height:140, rx:8, fill:"#3a4655", stroke:"#1f2731", "stroke-width":4 }));
        if(ouvert) o.appendChild(s("rect", { x:94, y:284, width:122, height:112, fill:"#0d1117" }));
        else {
          o.appendChild(s("rect", { x:150, y:300, width:56, height:70, rx:4, fill:"#1f2731" }));
          o.appendChild(s("circle", { cx:115, cy:340, r:16, fill:"#59636f", stroke:"#aab4c0", "stroke-width":2 }));
        }
        o.appendChild(s("rect", { x:96, y:238, width:72, height:36, fill:"#f6e27a", transform:"rotate(-5 132 256)" }));
        o.appendChild(s("path", { d:"M104 250 h50 M104 260 h40", stroke:"#8a7a2a", "stroke-width":2, transform:"rotate(-5 132 256)" }));
        // lecteur de badge
        var ok = J.f("porte3");
        o.appendChild(s("rect", { x:792, y:220, width:54, height:80, rx:6, fill:"#1b2633", stroke:ok ? "#45d98f" : "#3a4757", "stroke-width":3 }));
        o.appendChild(s("path", { d:"M810 252 a10 10 0 0 1 0 16 M818 246 a18 18 0 0 1 0 28", stroke:ok ? "#45d98f" : "#3a4757", "stroke-width":2.5, fill:"none" }));

        objet(sc, 314, 30, 262, 132, { nom:"Affiche : composition du train", voir:function(){ J.zoom("Composition du train de nuit", "<p class='mono'>1 · Couchettes<br>2 · Bar<br>3 · Service, bureau du contrôleur ← vous êtes ici<br>4 · Fourgon à bagages<br>5 · Couchettes<br>6 · Locomotive (cabine de conduite)</p>"); } });
        objet(sc, 596, 90, 92, 176, { nom:"Veste du contrôleur", voir:function(){ J.dire("La veste du contrôleur. Dans les poches : un stylo et un vieux ticket de métro. Rien d'utile."); } });
        // SOLUTION : 4 200 / (1 100 - 400) = 6 ans ; installation 2026 -> 2032
        objet(sc, 294, 248, 82, 50, { nom:"Devis", voir:function(){ J.zoom("Devis", "<p class='mono'>DEVIS N° 2025-118<br>Remplacement de l'éclairage du train par des LED<br>────────────────<br>Fourniture et pose : <b>4 200 €</b><br><br>Installation réalisée en <b>janvier 2026</b>.</p>"); } });
        objet(sc, 386, 246, 82, 52, { nom:"Facture d'électricité", voir:function(){ J.zoom("Ancienne facture", "<p class='mono'>FACTURE D'ÉLECTRICITÉ 2025<br>Éclairage par tubes fluorescents<br>────────────────<br>Coût annuel : <b>1 100 €</b></p>"); } });
        objet(sc, 478, 248, 82, 50, { nom:"Bilan énergétique", voir:function(){ J.zoom("Bilan énergétique", "<p class='mono'>BILAN APRÈS INSTALLATION DES LED<br>────────────────<br>Coût annuel de l'éclairage avec les LED : <b>400 €</b><br><br>Durée de vie annoncée : 50 000 h.</p>"); } });
        objet(sc, 90, 232, 90, 50, { nom:"Post-it", voir:function(){ J.zoom("Post-it collé sur le coffre", "<p style='font-size:20px'>Code du coffre :<br><b>l'année où les LED auront été remboursées par les économies d'électricité.</b></p>"); } });
        objet(sc, 76, 284, 158, 130, { nom:"Coffre-fort", voir:function(){
          if(J.f("coffre")) return J.dire("Le coffre est vide.");
          J.grosPlan("Coffre-fort", function(gp){
            var g = gp.c("objets");
            g.appendChild(s("rect", { x:200, y:30, width:600, height:500, rx:16, fill:"#3a4655", stroke:"#1f2731", "stroke-width":8 }));
            g.appendChild(s("circle", { cx:330, cy:280, r:70, fill:"#59636f", stroke:"#aab4c0", "stroke-width":5 }));
            g.appendChild(s("path", { d:"M330 220 V340 M270 280 H390", stroke:"#aab4c0", "stroke-width":8 }));
            g.appendChild(texte(330, 400, "Code à 4 chiffres", "txt-p", "middle"));
            clavier(g, 480, 90, 4, function(code){
              if(code !== "2032") return J.essai(false, "Bip-bip : code refusé.");
              J.essai(true);
              J.set("coffre"); J.set("fragF");
              J.prendre("lampe"); J.prendre("badge");
              J.fermerGP();
              J.dire("La porte du coffre s'ouvre. Dedans : une <b>lampe torche</b>, le <b>badge</b> du contrôleur et un nouveau morceau de note : " + fragmentDessin("■", "F") + ".", "ok");
            });
          });
        } });
        objet(sc, 786, 214, 66, 92, { nom:"Lecteur de badge", voir:grosPlanBadge, avec:{ badge:function(){ grosPlanBadge(); J.dire("Le lecteur est éteint : il faut d'abord remettre son électronique en place."); } } });
      }
    },

    /* ---------- Voiture 4 : fourgon à bagages, dans le noir ---------- */
    {
      titre:"Voiture 4 · fourgon à bagages",
      intro:"Le fourgon à bagages est plongé dans le noir complet. Vous allumez la lampe torche : le faisceau suit vos gestes. Au fond, le rideau métallique est relevé par un treuil… à moitié démonté.",
      porteFermee:"Le rideau métallique est baissé. Il est relevé par un treuil électrique, juste à côté.",
      sombre:true,
      etapes:[
        { fait:function(){ return J.f("porte4"); }, objectif:"Faire fonctionner le treuil du rideau.",
          indices:["Les plaques du moteur et du tambour donnent les vitesses. Pour un engrenage : N sortie = N entrée × (Z menant ÷ Z mené).",
                   "Il faut 600 = 1 500 × Z menant ÷ Z mené, donc Z menant ÷ Z mené = 2 ÷ 5. Par exemple : roue de 20 dents sur le moteur, roue de 50 dents sur le tambour."] },
        { fait:function(){ return J.a("sonde") || J.f("sondePosee"); }, objectif:"Fouiller les bagages.",
          indices:["Une des valises est éventrée : regardez de près.", "La valise ouverte, en bas à gauche, contient une sonde de température : elle servira plus loin."] },
        { fait:function(){ return J.f("fragR"); }, objectif:"Inspecter les parois du fourgon.",
          indices:["Quelqu'un a laissé une marque à la craie sur une paroi.", "Elle est sur la paroi de gauche, en hauteur."] }
      ],
      dessiner:function(sc){
        var o = sc.c("objets");
        // marque à la craie
        o.appendChild(texte(160, 152, "▲ R", "craie-grande", "middle"));
        o.appendChild(s("path", { d:"M110 170 q50 10 100 -4", stroke:"#e8e8e0", "stroke-width":2, fill:"none", opacity:.6 }));
        // tas de valises
        [[80, 330, 150, 80, "#6e4a2c"], [100, 270, 120, 62, "#2c4a7a"], [240, 340, 120, 70, "#5b3a3a"], [250, 296, 90, 46, "#3a5a48"]].forEach(function(v){
          o.appendChild(s("rect", { x:v[0], y:v[1], width:v[2], height:v[3], rx:8, fill:v[4], stroke:"#111", "stroke-width":2 }));
        });
        // valise éventrée
        o.appendChild(s("rect", { x:90, y:420, width:170, height:90, rx:8, fill:"#7a6224", stroke:"#3e2814", "stroke-width":3 }));
        o.appendChild(s("path", { d:"M90 420 L70 380 H240 L260 420 Z", fill:"#5a4a1a" }));
        o.appendChild(s("path", { d:"M110 440 q30 -20 60 0 t60 0", stroke:"#ccc", "stroke-width":8, fill:"none", opacity:.5 }));
        if(!J.a("sonde") && !J.f("sondePosee")){
          o.appendChild(s("rect", { x:170, y:440, width:8, height:40, rx:4, fill:"#e6edf3" }));
          o.appendChild(s("circle", { cx:174, cy:484, r:7, fill:"#ff6359" }));
        }
        // caisse de pièces
        o.appendChild(s("rect", { x:400, y:350, width:130, height:80, fill:"#8a6a3a", stroke:"#4a3a1a", "stroke-width":3 }));
        o.appendChild(s("path", { d:"M400 350 L530 430 M530 350 L400 430", stroke:"#4a3a1a", "stroke-width":3 }));
        o.appendChild(texte(465, 344, "PIÈCES", "plaque-txt", "middle"));
        // treuil : moteur, réducteur, tambour
        var marche = J.f("porte4");
        o.appendChild(s("rect", { x:580, y:250, width:120, height:80, rx:16, fill:"#5d6977", stroke:"#a8b4c2", "stroke-width":3 }));
        o.appendChild(s("rect", { x:602, y:338, width:76, height:30, rx:3, fill:"#c9d2dc" }));
        o.appendChild(s("rect", { x:700, y:270, width:60, height:40, fill:"#2a3442", stroke:"#93a1b3", "stroke-width":2 }));
        o.appendChild(s("circle", { cx:800, cy:200, r:38, fill:"#3a4655", stroke:"#93a1b3", "stroke-width":3 }));
        o.appendChild(s("rect", { x:770, y:250, width:66, height:28, rx:3, fill:"#c9d2dc" }));
        o.appendChild(s("path", { d:"M760 290 L800 238", stroke:"#93a1b3", "stroke-width":6 }));
        if(marche) o.appendChild(s("circle", { cx:800, cy:200, r:12, fill:"#45d98f" }));

        objet(sc, 100, 110, 130, 70, { nom:"Marque à la craie", voir:function(){
          if(J.f("fragR")) return J.dire("La marque à la craie : " + fragmentDessin("▲", "R") + ". Vous l'avez déjà notée.");
          J.set("fragR");
          J.dire("À la craie, sur la paroi : " + fragmentDessin("▲", "R") + ". Le même genre de marque que sur les papiers déchirés. Vous la notez avec les autres fragments.", "ok");
        } });
        objet(sc, 66, 376, 200, 138, { nom:"Valise éventrée", voir:function(){
          if(J.a("sonde") || J.f("sondePosee")) return J.dire("Des vêtements froissés. Plus rien d'utile.");
          J.prendre("sonde", "Au milieu des vêtements : une <b>sonde de température</b> neuve, avec son câble. Vous la prenez.");
        } });
        objet(sc, 76, 264, 290, 112, { nom:"Tas de valises", voir:function(){ J.dire("Des valises fermées, étiquetées « Vacances ». Rien à en tirer."); } });
        objet(sc, 596, 334, 88, 38, { nom:"Plaque du moteur", voir:function(){ J.zoom("Plaque du moteur du treuil", "<p class='mono'>MOTEUR ASYNCHRONE<br>────────────────<br>230 V · 0,55 kW<br>Vitesse : <b>1 500 tr/min</b></p>"); } });
        objet(sc, 764, 244, 78, 40, { nom:"Plaque du tambour", voir:function(){ J.zoom("Plaque du tambour", "<p class='mono'>TAMBOUR D'ENROULEMENT DU RIDEAU<br>────────────────<br>Vitesse nominale : <b>600 tr/min</b><br>Toute autre vitesse déclenche la sécurité.<br><br>Réducteur : une roue dentée sur l'arbre du moteur,<br>une roue dentée sur l'arbre du tambour.</p>"); } });
        objet(sc, 394, 330, 142, 106, { nom:"Caisse de pièces", voir:grosPlanTreuil });
        objet(sc, 574, 244, 186, 88, { nom:"Treuil du rideau", voir:grosPlanTreuil });
        objet(sc, 758, 156, 86, 86, { nom:"Tambour", voir:grosPlanTreuil });
      }
    },

    /* ---------- Voiture 5 : couchettes glacées ---------- */
    {
      titre:"Voiture 5 · couchettes",
      intro:"Un froid glacial. Les vitres sont couvertes de givre et la serrure de la porte vers la locomotive est prise dans la glace. Le chauffage est arrêté, et le thermostat a perdu sa sonde.",
      porteFermee:"La serrure est prise dans la glace : impossible de l'actionner tant qu'il fait aussi froid.",
      fenetres:[70, 380],
      etapes:[
        { fait:function(){ return J.f("porte5"); }, objectif:"Remettre le chauffage en route.",
          indices:["Il manque l'élément qui mesure la température : il en traînait un dans les bagages de la voiture 4. Avec une hystérésis, le chauffage s'allume au seuil bas et s'éteint au seuil haut.",
                   "Posez la sonde dans le schéma de régulation, réglez les seuils à 19 °C et 21 °C (20 °C ± 1 °C) et passez en boucle fermée."] },
        { fait:function(){ return J.f("fragI"); }, objectif:"Regarder ce que le dégel a révélé.",
          indices:["Le givre a fondu sur les vitres.", "Cliquez sur la vitre de droite."] }
      ],
      dessiner:function(sc){
        var o = sc.c("objets"), chaud = J.f("porte5");
        if(!chaud) [70, 380].forEach(function(x){
          o.appendChild(s("rect", { x:x, y:28, width:210, height:112, rx:14, class:"givre" }));
          for(var i = 0; i < 7; i++) o.appendChild(s("path", { d:"M" + (x + 15 + i * 30) + " 140 l12 -40 l8 22 l10 -50", stroke:"#ffffff", "stroke-width":1.5, fill:"none", opacity:.6 }));
        });
        else o.appendChild(texte(485, 98, "◆ I", "buee", "middle"));
        // banquettes
        [[90, 260], [470, 260]].forEach(function(b){
          o.appendChild(s("rect", { x:b[0], y:b[1], width:290, height:40, rx:8, fill:"#3b4a5e" }));
          o.appendChild(s("rect", { x:b[0], y:b[1] + 40, width:290, height:60, rx:4, fill:"#2b3644" }));
          o.appendChild(s("rect", { x:b[0], y:b[1] + 100, width:290, height:40, fill:"#18202a" }));
        });
        papier(o, 150, 268, 80, 40, 7, 3);
        o.appendChild(s("rect", { x:520, y:262, width:110, height:30, rx:8, fill:"#7a5a3a" }));
        // thermostat
        o.appendChild(s("rect", { x:750, y:200, width:80, height:110, rx:8, fill:"#e8eef5", stroke:"#8794a5", "stroke-width":3 }));
        o.appendChild(s("rect", { x:762, y:214, width:56, height:30, rx:3, fill:"#0b1a10" }));
        o.appendChild(texte(790, 236, chaud ? "20°" : "6°", "lcd-mini", "middle"));
        o.appendChild(s("circle", { cx:790, cy:276, r:16, fill:"#c3ccd6", stroke:"#59636f", "stroke-width":2 }));
        // glace sur la porte
        if(!chaud){
          o.appendChild(s("path", { d:"M860 110 L870 150 L880 112 L888 168 L898 112 L906 140 L916 112 L928 180 L940 112 L950 150 L960 112 L972 160 L986 110 Z", class:"glace" }));
          o.appendChild(s("rect", { x:950, y:255, width:32, height:70, rx:10, class:"glace" }));
        }

        objet(sc, 140, 258, 100, 60, { nom:"Note sur la banquette", voir:function(){ J.zoom("Note des voyageurs", "<p style='font-size:19px'>« Il fait 6 °C ici ! On voudrait <b>20 °C</b>, à <b>1 °C près</b>.<br>Et pas un chauffage qui claque toutes les trente secondes, merci. »</p><p>— les voyageurs de la voiture 5 (partis se réchauffer au bar)</p>"); } });
        objet(sc, 510, 256, 130, 42, { nom:"Couvertures", voir:function(){ J.dire("Des couvertures pliées. Elles ne suffiront pas à dégeler la serrure."); } });
        if(chaud) objet(sc, 380, 28, 210, 112, { nom:"Vitre désembuée", voir:function(){
          if(!J.f("fragI")){ J.set("fragI"); return J.dire("Sur la vitre désembuée, quelqu'un a tracé du doigt : " + fragmentDessin("◆", "I") + ". Vous l'ajoutez à vos fragments.", "ok"); }
          J.dire("Sur la vitre : " + fragmentDessin("◆", "I") + ". Déjà noté.");
        } });
        else [70, 380].forEach(function(x){ objet(sc, x, 28, 210, 112, { nom:"Vitre givrée", voir:function(){ J.dire("La vitre est couverte d'une épaisse couche de givre. On devine des traces dessous…"); } }); });
        objet(sc, 744, 194, 92, 122, { nom:"Thermostat", voir:grosPlanThermostat, avec:{ sonde:function(){ grosPlanThermostat(); J.dire("Le thermostat est ouvert : prenez de nouveau la sonde en main et cliquez sur l'emplacement vide du schéma."); } } });
      }
    },

    /* ---------- Voiture 6 : cabine de conduite ---------- */
    {
      titre:"Voiture 6 · cabine de conduite",
      intro:"La cabine de conduite est vide. Par le pare-brise, la voie défile dans la nuit. Au loin, les lumières de la gare de Vacances… et juste après, un signal rouge : la voie fermée. Le frein d'urgence est verrouillé par un code.",
      cabine:true,
      etapes:[
        { fait:function(){ return J.f("frein"); }, objectif:"Déverrouiller et tirer le frein d'urgence.",
          indices:["Chaque voiture cachait un fragment de note : un symbole et une lettre. Le panneau du frein donne l'ordre des symboles. S'il vous en manque, retournez fouiller (valise, réfrigérateur, coffre, paroi du fourgon, vitre givrée).",
                   "Dans l'ordre ■ ▲ ● ◆ ★ : F, R, E, I, N. Le mot est FREIN."] }
      ],
      dessiner:function(sc){
        var d = sc.c("decor"), o = sc.c("objets"), arrete = J.f("frein");
        d.appendChild(s("rect", { x:0, y:0, width:1000, height:560, fill:"#151b24" }));
        var id = nouvelId("pb");
        d.appendChild(s("clipPath", { id:id }, s("path", { d:"M110 40 H890 L940 270 H60 Z" })));
        var vue = s("g", { "clip-path":"url(#" + id + ")" });
        vue.appendChild(s("rect", { x:0, y:0, width:1000, height:300, fill:"#08101c" }));
        for(var k = 0; k < 50; k++) vue.appendChild(s("circle", { cx:(k * 173) % 1000, cy:(k * 41) % 150, r:(k % 3) * .5 + .6, class:"etoile" }));
        vue.appendChild(s("path", { d:"M60 200 L300 170 L500 150 L700 168 L940 196 L940 270 H60 Z", fill:"#0c1522" }));
        vue.appendChild(s("path", { d:"M380 270 L494 152 M620 270 L506 152", stroke:"#6b7a8d", "stroke-width":3 }));
        for(var t = 0; t < 7; t++){ var yy = 156 + t * t * 2.6, ww = 8 + t * t * 3.2; vue.appendChild(s("line", { x1:500 - ww, x2:500 + ww, y1:yy, y2:yy, stroke:"#3a4655", "stroke-width":1 + t * .4 })); }
        [[440, 146], [462, 148], [540, 147], [560, 149]].forEach(function(l){ vue.appendChild(s("circle", { cx:l[0], cy:l[1], r:2.5, fill:"#ffd27a" })); });
        vue.appendChild(s("rect", { x:526, y:120, width:5, height:32, fill:"#3a4655" }));
        vue.appendChild(s("circle", { cx:528.5, cy:122, r:5, class:"signal" }));
        d.appendChild(vue);
        d.appendChild(s("path", { d:"M110 40 H890 L940 270 H60 Z", fill:"none", stroke:"#2a3442", "stroke-width":14 }));
        d.appendChild(s("line", { x1:500, y1:40, x2:500, y2:270, stroke:"#2a3442", "stroke-width":8 }));
        // pupitre
        d.appendChild(s("path", { d:"M0 300 H1000 V560 H0 Z", fill:"#262f3a" }));
        d.appendChild(s("path", { d:"M0 300 H1000 L960 340 H40 Z", fill:"#323d4a" }));
        // tachymètre
        o.appendChild(s("circle", { cx:300, cy:430, r:70, fill:"#0b0e12", stroke:"#93a1b3", "stroke-width":4 }));
        for(var a = 0; a <= 8; a++){ var an = Math.PI * (.75 + a * .1875); o.appendChild(s("line", { x1:300 + 56 * Math.cos(an), y1:430 + 56 * Math.sin(an), x2:300 + 66 * Math.cos(an), y2:430 + 66 * Math.sin(an), stroke:"#93a1b3", "stroke-width":2 })); }
        var vit = arrete ? 0 : 142, ang = Math.PI * (.75 + vit / 200 * 1.5);
        o.appendChild(s("line", { x1:300, y1:430, x2:300 + 54 * Math.cos(ang), y2:430 + 54 * Math.sin(ang), stroke:"#ff5f56", "stroke-width":4 }));
        o.appendChild(texte(300, 482, vit + " km/h", "txt-m", "middle"));
        // radio
        o.appendChild(s("rect", { x:110, y:380, width:110, height:90, rx:6, fill:"#1b2633", stroke:"#3a4757", "stroke-width":2 }));
        o.appendChild(s("rect", { x:124, y:394, width:82, height:24, rx:3, fill:"#0b1a10" }));
        o.appendChild(texte(165, 412, "CANAL 2", "lcd-mini", "middle"));
        o.appendChild(s("circle", { cx:145, cy:444, r:10, fill:"#59636f" })); o.appendChild(s("circle", { cx:185, cy:444, r:10, fill:"#59636f" }));
        // panneau du frein d'urgence
        o.appendChild(s("rect", { x:560, y:370, width:300, height:150, rx:10, fill:"#3a1414", stroke:"#ff5f56", "stroke-width":3 }));
        o.appendChild(texte(710, 400, "FREIN D'URGENCE", "txt txt-b", "middle"));
        ORDRE_SYMBOLES.forEach(function(sy, i){ o.appendChild(texte(610 + i * 50, 438, sy, "txt-m", "middle")); o.appendChild(s("rect", { x:592 + i * 50, y:452, width:36, height:40, rx:4, fill:"#0b0e12", stroke:"#59636f" })); });
        o.appendChild(s("rect", { x:880, y:360, width:40, height:150, rx:6, fill:"#59636f" }));
        o.appendChild(s("rect", { x:886, y:arrete ? 440 : 330, width:28, height:60, rx:6, fill:"#ff5f56" }));

        objet(sc, 104, 374, 122, 102, { nom:"Radio de bord", voir:function(){ J.zoom("Radio de bord", "<p class='mono'>… ici le poste central… train 2026, répondez…<br>La voie 2 est fermée après la gare de Vacances.<br>Le freinage à distance ne répond pas.<br>Le frein d'urgence est verrouillé : le code est le mot<br>que le contrôleur a réparti dans les voitures…</p>"); } });
        objet(sc, 224, 354, 152, 152, { nom:"Tachymètre", voir:function(){ J.dire(J.f("frein") ? "L'aiguille est retombée à zéro." : "142 km/h. La gare approche vite."); } });
        objet(sc, 554, 364, 380, 162, { nom:"Panneau du frein d'urgence", voir:grosPlanFrein });
      }
    }
  ];

  /* ---------- Gros plans des énigmes ---------- */

  // Voiture 1 : logique combinatoire
  function grosPlanLogique(){
    J.grosPlan("Boîtier de commande de la porte", function(gp){
      var o = gp.c("objets");
      o.appendChild(s("rect", { x:600, y:40, width:370, height:120, rx:4, class:"etiq", transform:"rotate(1 785 100)" }));
      o.appendChild(texte(785, 74, "NOTICE DE CÂBLAGE", "etiq-txt", "middle"));
      o.appendChild(texte(785, 108, "S = (A OU B) ET (NON C)", "etiq-txt", "middle"));
      o.appendChild(texte(785, 138, "S = 1 : ouverture de la porte", "etiq-txt", "middle"));
      o.appendChild(s("rect", { x:30, y:40, width:540, height:360, rx:10, class:"boitier" }));
      var fils = {};
      function fil(id, d){ var p = s("path", { d:d, class:"fil" }); o.appendChild(p); (fils[id] = fils[id] || []).push(p); }
      fil("A", "M118 108 H240"); fil("B", "M118 208 H200 V172 H240"); fil("C", "M118 318 H240");
      fil("p1", "M330 150 H360 V196 H400"); fil("p2", "M330 318 H360 V260 H400");
      fil("S", "M490 228 H514"); fil("S", "M546 228 H600 V300 H960");
      o.appendChild(texte(960, 290, "vers la gâche de la porte", "txt-p", "end"));
      var inter = {};
      [["A", 75], ["B", 175], ["C", 285]].forEach(function(e){
        o.appendChild(texte(52, e[1] + 38, e[0], "txt txt-b"));
        inter[e[0]] = interrupteur(o, 74, e[1], e[0]);
      });
      o.appendChild(s("rect", { x:120, y:188, width:46, height:20, rx:2, fill:"#e8d36a", transform:"rotate(-8 143 198)" }));
      o.appendChild(texte(143, 203, "HS", "etiq-txt", "middle"));
      o.appendChild(texte(48, 388, "Capteur B hors service : laisser son interrupteur à 0", "txt-p"));
      var lampe = s("circle", { cx:530, cy:228, r:16, class:"lampe" });
      o.appendChild(lampe); o.appendChild(texte(530, 266, "S", "txt txt-b", "middle"));
      var pl = new Plateau(gp);
      var z1 = pl.zone(240, 102, 90, 96, "porte logique n° 1 (entrées A et B)");
      var z2 = pl.zone(240, 288, 90, 60, "porte logique n° 2 (entrée C)");
      var z3 = pl.zone(400, 172, 90, 112, "porte logique n° 3 (sortie S)");
      o.appendChild(texte(285, 96, "1", "txt-p", "middle")); o.appendChild(texte(285, 282, "2", "txt-p", "middle")); o.appendChild(texte(445, 166, "3", "txt-p", "middle"));
      o.appendChild(s("rect", { x:30, y:416, width:540, height:132, rx:10, class:"boitier-2" }));
      o.appendChild(texte(48, 438, "Portes logiques en vrac au fond du boîtier", "txt-p"));
      [["ET", "&", false], ["OU-X", "=1", false], ["NON", "1", true], ["OU", "≥1", false], ["NON-ET", "&", true]].forEach(function(gt, i){
        pl.piece(90 + i * 104, 490, gt[0], "Porte " + gt[0], function(g){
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
      bouton(o, 650, 460, 260, 54, "Mettre sous tension", function(){
        var g1 = pl.valeur(z1), g2 = pl.valeur(z2), g3 = pl.valeur(z3);
        var A = inter.A.val, B = inter.B.val, C = inter.C.val;
        if(!g1 || !g2 || !g3) return J.essai(false, "Il manque encore des portes logiques dans le boîtier.", true);
        var x1 = porte(g1, A, B), x2 = porte(g2, C, C), S = porte(g3, x1, x2);
        Object.keys(fils).forEach(function(k){
          var val = { A:A, B:B, C:C, p1:x1, p2:x2, S:S }[k];
          fils[k].forEach(function(p){ p.classList.toggle("on", !!val); });
        });
        lampe.setAttribute("class", "lampe " + (S ? "on" : "rouge"));
        // SOLUTION : portes OU / NON / ET, puis A = 1, B = 0, C = 0
        if(!(g1 === "OU" && g2 === "NON" && g3 === "ET")) return J.essai(false, "Le boîtier ne réalise pas l'équation de la notice : la porte ne réagit pas comme prévu.");
        if(B === 1) return J.essai(false, "Le capteur B est hors service : son interrupteur doit rester à 0.");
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
      o.appendChild(s("rect", { x:20, y:150, width:830, height:250, rx:10, class:"boitier" }));
      var flux = [];
      function fl(d){ var p = s("path", { d:d, class:"fil" }); o.appendChild(p); flux.push(p); }
      fl("M150 250 H220"); fl("M95 290 V330"); fl("M330 250 H400"); fl("M520 250 H585");
      o.appendChild(s("rect", { x:40, y:205, width:110, height:85, rx:6, fill:"#3a4655", stroke:"#8794a5", "stroke-width":2 }));
      o.appendChild(texte(95, 240, "Alim.", "txt txt-b", "middle")); o.appendChild(texte(95, 262, "72 V", "txt-m", "middle"));
      o.appendChild(s("rect", { x:45, y:330, width:100, height:56, rx:5, fill:"#2c5a3e", stroke:"#45d98f", "stroke-width":2 }));
      o.appendChild(s("rect", { x:80, y:322, width:30, height:8, fill:"#45d98f" }));
      o.appendChild(texte(95, 364, "Batterie", "txt txt-b", "middle"));
      o.appendChild(s("rect", { x:220, y:205, width:110, height:85, rx:6, fill:"#2e3a52", stroke:"#62c6ff", "stroke-width":2 }));
      o.appendChild(texte(275, 240, "Variateur", "txt txt-b", "middle")); o.appendChild(s("path", { d:"M245 262 q10 -14 20 0 t20 0", stroke:"#62c6ff", fill:"none", "stroke-width":2 }));
      o.appendChild(s("rect", { x:400, y:210, width:120, height:76, rx:30, fill:"#7d8896", stroke:"#c3ccd6", "stroke-width":2 }));
      o.appendChild(texte(460, 254, "Moteur", "txt txt-b", "middle"));
      var r1 = s("g", { class:"tourne" }); r1.style.animationDuration = "1.2s"; r1.appendChild(engrenage(610, 250, 12, 4)); o.appendChild(r1);
      var r2 = s("g", { class:"tourne inverse" }); r2.style.animationDuration = "3s"; r2.appendChild(engrenage(680, 250, 30, 4, "menee")); o.appendChild(r2);
      o.appendChild(s("path", { d:"M680 190 H840 M680 310 H840", stroke:"#9aa6b2", "stroke-width":4, fill:"none" }));
      o.appendChild(texte(800, 345, "Réducteur et courroie", "txt-p txt-b", "middle"));
      // porte-fusible
      o.appendChild(s("rect", { x:640, y:30, width:210, height:100, rx:8, class:"boitier-2" }));
      o.appendChild(texte(745, 52, "Porte-fusible (10 A)", "txt-p", "middle"));
      o.appendChild(s("rect", { x:680, y:70, width:14, height:36, fill:"#c3ccd6" })); o.appendChild(s("rect", { x:796, y:70, width:14, height:36, fill:"#c3ccd6" }));
      var fus = s("g", { class:J.f("fusiblePose") ? "" : "cache" }, s("rect", { x:694, y:76, width:102, height:24, rx:6, fill:"#e8eef5", opacity:.85 }), s("line", { x1:700, y1:88, x2:790, y2:88, stroke:"#555", "stroke-width":2 }));
      o.appendChild(fus);
      objet(gp, 660, 60, 170, 56, { nom:"Porte-fusible", voir:function(){ J.dire(J.f("fusiblePose") ? "Le fusible est en place." : "Le porte-fusible est vide."); },
        avec:{ fusible:function(){ J.retirer("fusible"); J.set("fusiblePose"); fus.setAttribute("class", ""); J.dire("Vous clipsez le fusible dans son support.", "ok"); } } });
      var pl = new Plateau(gp);
      // SOLUTION : alim -> Alimenter, batterie -> Stocker, variateur -> Distribuer, moteur -> Convertir, réducteur -> Transmettre
      var zones = [
        ["Alimenter", pl.zone(30, 158, 130, 40, "fonction de l'alimentation")],
        ["Distribuer", pl.zone(210, 158, 130, 40, "fonction du variateur")],
        ["Convertir", pl.zone(395, 158, 130, 40, "fonction du moteur")],
        ["Transmettre", pl.zone(700, 352, 130, 40, "fonction du réducteur")],
        ["Stocker", pl.zone(160, 340, 130, 40, "fonction de la batterie")] ];
      o.appendChild(texte(30, 438, "Étiquettes de fonction tombées au fond de l'armoire", "txt-p"));
      ["Transmettre", "Stocker", "Alimenter", "Convertir", "Distribuer"].forEach(function(f, i){
        pl.piece(100 + i * 145, 486, f, "Étiquette " + f, dessinEtiquette(f, 130));
      });
      bouton(o, 30, 40, 280, 50, "Réarmer le disjoncteur", function(){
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
      o.appendChild(s("rect", { x:20, y:50, width:640, height:240, rx:10, class:"boitier" }));
      o.appendChild(texte(40, 78, "Carte électronique de la porte", "txt txt-b"));
      o.appendChild(texte(130, 116, "ACQUÉRIR", "txt-p txt-b", "middle"));
      o.appendChild(texte(340, 116, "TRAITER", "txt-p txt-b", "middle"));
      o.appendChild(texte(550, 116, "AGIR", "txt-p txt-b", "middle"));
      o.appendChild(s("rect", { x:270, y:135, width:140, height:90, rx:6, fill:"#0f4d3a", stroke:"#2f8f6a", "stroke-width":2 }));
      o.appendChild(texte(340, 176, "Micro-", "txt txt-b", "middle")); o.appendChild(texte(340, 198, "contrôleur", "txt txt-b", "middle"));
      o.appendChild(s("path", { d:"M220 180 H270 M410 180 H460", class:"fil" }));
      var pl = new Plateau(gp);
      var zc = pl.zone(40, 150, 180, 60, "capteur");
      var za = pl.zone(460, 150, 180, 60, "actionneur");
      o.appendChild(s("rect", { x:720, y:60, width:230, height:230, rx:14, fill:"#1b2633", stroke:"#62c6ff", "stroke-width":3 }));
      o.appendChild(s("path", { d:"M820 150 a26 26 0 0 1 0 40 M840 136 a46 46 0 0 1 0 68 M860 122 a66 66 0 0 1 0 96", stroke:"#62c6ff", "stroke-width":4, fill:"none" }));
      o.appendChild(texte(835, 262, "Zone de lecture", "txt-p", "middle"));
      o.appendChild(texte(30, 318, "Composants démontés", "txt-p"));
      [["bouton", "Bouton-poussoir"], ["ldr", "LDR"], ["pir", "Capteur PIR"], ["temp", "Sonde de temp."], ["rfid", "Lecteur RFID"],
       ["led", "LED"], ["buzzer", "Buzzer"], ["servo", "Servomoteur"], ["moteur", "Moteur"], ["aimant", "Électroaimant"]].forEach(function(c, i){
        pl.piece(100 + (i % 5) * 165, 360 + Math.floor(i / 5) * 56, c[0], c[1], dessinCarte(c[1], ICONES[c[0]], 156));
      });
      o.appendChild(texte(500, 542, "Pour tester : prenez le badge en main, puis cliquez sur la zone de lecture.", "txt-p", "middle"));
      function tester(){
        var cap = pl.valeur(zc), act = pl.valeur(za);
        // SOLUTION : lecteur RFID -> microcontrôleur -> électroaimant
        if(!cap || !act) return J.essai(false, "La carte n'est pas complète : il manque un capteur ou un actionneur.", true);
        if(cap !== "rfid") return J.essai(false, "Rien ne se passe : ce capteur ne peut pas lire un badge.");
        if(act !== "aimant") return J.essai(false, "Bip ! Le badge est reconnu… mais la ventouse magnétique ne relâche pas la porte.");
        pl.fige = true;
        J.reussir(3, "Bip ! Badge reconnu : l'électroaimant relâche la porte du fourgon.");
      }
      objet(gp, 716, 56, 238, 238, { nom:"Zone de lecture du badge", voir:function(){ J.dire("La zone de lecture attend un badge."); }, avec:{ badge:tester } });
    });
  }

  // Voiture 4 : engrenages du treuil
  function grosPlanTreuil(){
    if(J.f("porte4")) return J.dire("Le treuil a relevé le rideau.");
    J.grosPlan("Réducteur du treuil", function(gp){
      var o = gp.c("objets");
      o.appendChild(s("rect", { x:30, y:150, width:170, height:120, rx:20, fill:"#5d6977", stroke:"#a8b4c2", "stroke-width":3 }));
      o.appendChild(texte(115, 216, "Moteur", "txt txt-b", "middle"));
      o.appendChild(s("rect", { x:200, y:202, width:120, height:16, fill:"#a8b4c2" }));
      o.appendChild(s("circle", { cx:880, cy:210, r:90, fill:"#3a4655", stroke:"#93a1b3", "stroke-width":3 }));
      o.appendChild(texte(880, 216, "Tambour", "txt txt-b", "middle"));
      o.appendChild(s("rect", { x:620, y:202, width:180, height:16, fill:"#a8b4c2" }));
      o.appendChild(texte(320, 82, "arbre du moteur (menant)", "txt-p", "middle"));
      o.appendChild(texte(620, 82, "arbre du tambour (mené)", "txt-p", "middle"));
      var pl = new Plateau(gp);
      var zA = pl.zone(220, 90, 200, 240, "arbre du moteur");
      var zB = pl.zone(520, 90, 200, 240, "arbre du tambour");
      o.appendChild(s("rect", { x:10, y:350, width:980, height:205, rx:10, fill:"#3a2c16", stroke:"#6a5226", "stroke-width":3 }));
      o.appendChild(texte(28, 372, "Caisse de pièces : roues dentées", "txt-p"));
      var roues = [];
      [15, 20, 30, 40, 50, 75].forEach(function(z, i){
        var t = s("g", { class:"tourne" + (i % 2 ? " inverse" : "") }); t.style.animationDuration = (z / 10) + "s";
        t.appendChild(engrenage(0, 0, z, 2.1));
        var p = pl.piece([95, 225, 375, 540, 710, 885][i], 440, z, "Roue dentée de " + z + " dents", function(g){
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
        var n = Math.round(1500 * za / zb);
        roues.forEach(function(r){ if(r.p.zone) r.t.classList.add("marche"); });
        // SOLUTION : Z menant / Z mené = 600 / 1500 = 2/5 (20 et 50, ou 30 et 75)
        if(n !== 600){
          setTimeout(function(){ roues.forEach(function(r){ r.t.classList.remove("marche"); }); }, 1300);
          return J.essai(false, "Le tambour tourne à " + n + " tr/min : la sécurité coupe le moteur.");
        }
        pl.fige = true;
        J.reussir(4, "Le tambour tourne à 600 tr/min : le rideau métallique se relève.");
      });
    });
  }

  // Voiture 5 : thermostat à hystérésis
  function grosPlanThermostat(){
    if(J.f("porte5")) return J.dire("Le chauffage maintient 20 °C. Il fait enfin bon.");
    J.grosPlan("Thermostat du chauffage", function(gp){
      var o = gp.c("objets"), fleche = gp.fleche;
      o.appendChild(s("rect", { x:30, y:30, width:370, height:250, rx:12, fill:"#e8eef5", stroke:"#8794a5", "stroke-width":3 }));
      o.appendChild(texte(48, 58, "Thermostat tout ou rien", "etiq-txt"));
      o.appendChild(texte(127, 88, "Seuil bas (allumage)", "etiq-txt etiq-p", "middle"));
      o.appendChild(texte(303, 88, "Seuil haut (extinction)", "etiq-txt etiq-p", "middle"));
      var bas = molette(o, 52, 98, { min:15, max:25, pas:.5, val:17, largeur:150, nom:"seuil bas", format:function(v){ return format1(v) + " °C"; } });
      var haut = molette(o, 228, 98, { min:15, max:25, pas:.5, val:23, largeur:150, nom:"seuil haut", format:function(v){ return format1(v) + " °C"; } });
      var mode = "ouverte";
      o.appendChild(texte(48, 250, "Mode :", "etiq-txt"));
      var bMode = bouton(o, 110, 224, 270, 40, "Boucle ouverte", function(){
        mode = mode === "ouverte" ? "fermée" : "ouverte";
        bMode.querySelector("text").textContent = "Boucle " + mode;
      }, "");
      // schéma de régulation
      o.appendChild(s("rect", { x:420, y:30, width:550, height:250, rx:12, fill:"#101820", stroke:"#3a4757", "stroke-width":2 }));
      o.appendChild(texte(440, 56, "Schéma de régulation (collé dans le capot)", "txt-p txt-b"));
      function bloc(x, y, t){ o.appendChild(s("rect", { x:x, y:y, width:130, height:44, rx:6, fill:"#263142", stroke:"#6b7a8d", "stroke-width":2 })); o.appendChild(texte(x + 65, y + 27, t, "txt-p txt-b", "middle")); }
      bloc(450, 80, "Thermostat"); bloc(800, 80, "Radiateurs"); bloc(800, 200, "Voiture");
      ["M580 102 H800", "M865 124 V200", "M800 222 H690", "M540 222 H515 V124"].forEach(function(d){ o.appendChild(s("path", { d:d, fill:"none", stroke:"#ffb627", "stroke-width":3, "marker-end":fleche })); });
      o.appendChild(s("rect", { x:540, y:196, width:150, height:52, rx:8, class:"zone" }));
      var sondeDessin = s("g", { class:J.f("sondePosee") ? "" : "cache" }, s("rect", { x:544, y:200, width:142, height:44, rx:7, fill:"#263142", stroke:"#ffb627", "stroke-width":2 }), texte(625, 228, "Sonde", "piece-txt", "middle"));
      var ic = ICONES.temp(); deplacer(ic, 570, 222); sondeDessin.appendChild(ic);
      o.appendChild(sondeDessin);
      var legende = texte(615, 268, J.f("sondePosee") ? "" : "emplacement vide", "txt-p", "middle");
      o.appendChild(legende);
      objet(gp, 536, 192, 158, 60, { nom:"Emplacement vide du schéma", voir:function(){ J.dire(J.f("sondePosee") ? "La sonde est branchée : le thermostat reçoit la température de la voiture." : "Un connecteur pend dans le vide : il manque un élément ici."); },
        avec:{ sonde:function(){ J.retirer("sonde"); J.set("sondePosee"); sondeDessin.setAttribute("class", ""); legende.textContent = ""; J.dire("Vous branchez la sonde : le thermostat peut maintenant mesurer la température.", "ok"); } } });
      // écran de simulation
      o.appendChild(s("rect", { x:30, y:300, width:690, height:240, rx:10, fill:"#0b0e12", stroke:"#3a4757", "stroke-width":2 }));
      function yT(t){ return 320 + (26 - t) / 22 * 170; }
      [[6, "6 °C"], [19, "19 °C"], [21, "21 °C"]].forEach(function(l){
        o.appendChild(s("line", { x1:90, x2:710, y1:yT(l[0]), y2:yT(l[0]), stroke:"#5a6676", "stroke-dasharray":"5 5" }));
        o.appendChild(texte(40, yT(l[0]) + 4, l[1], "txt-p"));
      });
      o.appendChild(texte(40, 522, "chauffe", "txt-p"));
      var courbeT = s("polyline", { class:"courbe-t" }), courbeC = s("polyline", { class:"courbe-c" });
      o.appendChild(courbeT); o.appendChild(courbeC);
      var enCours = false;
      bouton(o, 740, 470, 230, 54, "Lancer le chauffage", function(){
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
          pts.push((90 + k * 3.1).toFixed(1) + "," + yT(Math.max(4, Math.min(26, T))).toFixed(1)); cmd.push((90 + k * 3.1).toFixed(1) + "," + (on ? 508 : 526));
        }
        enCours = true;
        var n = 0;
        (function anim(){
          n = Math.min(pts.length, n + 5);
          courbeT.setAttribute("points", pts.slice(0, n).join(" ")); courbeC.setAttribute("points", cmd.slice(0, n).join(" "));
          if(n < pts.length) return requestAnimationFrame(anim);
          enCours = false;
          // SOLUTION : sonde branchée, boucle fermée, seuils 19 et 21 °C
          if(!sonde) return J.essai(false, "Le chauffage ne s'arrête jamais : sans mesure de la température, le thermostat ne sait pas quand couper.");
          if(mode !== "fermée") return J.essai(false, "En boucle ouverte, le thermostat ignore la mesure de la sonde : la température monte sans fin.");
          if(b >= hh) return J.essai(false, "Réglage impossible : le seuil bas doit être plus petit que le seuil haut.");
          if(hh - b < 1) return J.essai(false, "Le relais claque sans arrêt (" + bascules + " commutations) : les voyageurs avaient prévenu…");
          if(b !== 19 || hh !== 21) return J.essai(false, "La température oscille entre " + format1(mini) + " et " + format1(maxi) + " °C : ce n'est pas ce que demandent les voyageurs.");
          J.reussir(5, "La température se stabilise entre 19 et 21 °C. Le givre fond, la serrure se libère !");
        })();
      });
    });
  }

  // Voiture 6 : frein d'urgence
  function grosPlanFrein(){
    if(J.f("frein")) return;
    J.grosPlan("Frein d'urgence", function(gp){
      var o = gp.c("objets");
      o.appendChild(s("rect", { x:150, y:30, width:700, height:500, rx:16, fill:"#3a1414", stroke:"#ff5f56", "stroke-width":5 }));
      o.appendChild(texte(500, 76, "FREIN D'URGENCE · VERROUILLÉ", "txt txt-b", "middle"));
      o.appendChild(texte(500, 104, "Saisir le code, une lettre sous chaque symbole", "txt-p", "middle"));
      var lettres = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
      var roues = ORDRE_SYMBOLES.map(function(sy, i){
        o.appendChild(texte(282 + i * 110, 152, sy, "sym-grand", "middle"));
        return roue(o, 254 + i * 110, 166, { valeurs:lettres, nom:"lettre sous le symbole " + sy });
      });
      bouton(o, 330, 400, 340, 64, "Tirer le frein d'urgence", function(){
        var mot = roues.map(function(r){ return r.valeur(); }).join("");
        // SOLUTION : F R E I N
        if(mot !== "FREIN") return J.essai(false, "Verrou refusé : le levier ne descend pas.");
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
  var ERREURS_AVANT_BLOCAGE = 3, DUREE_BLOCAGE = 20;
  var stockage = window.EscapeStockage;

  /* État sauvegardé :
     voiture = voiture où l'on se trouve ; salle = nombre de portes ouvertes (NB à l'arrivée) ;
     validees = voitures dont la porte de sortie est ouverte ; f = drapeaux ; inv = inventaire ;
     temps = secondes de jeu ; penalite = secondes ajoutées par les indices ; indices = indices lus par étape */
  var etat = nouvelEtat(false);
  function nouvelEtat(commence){ return { version:3, nb:NB, commence:commence, voiture:0, salle:0, validees:[], f:{}, inv:[], temps:0, penalite:0, indices:{} }; }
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
    dire:function(html, type){ if(!el.msg) return; el.msg.className = "dialogue-msg" + (type ? " " + type : ""); el.msg.innerHTML = html; },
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
  function construireInterface(){
    el.plan = h("nav", { class:"plan", "aria-label":"Voitures du train" });
    el.chrono = h("span", { class:"chrono", title:"Temps de jeu, indices compris" }, "00:00");
    el.reperer = h("button", { class:"btn-hud", type:"button", onclick:reperer, title:"Montrer un instant les zones cliquables" }, "Repérer");
    el.carnet = h("button", { class:"btn-hud", type:"button", onclick:ouvrirCarnet }, "Indices");
    document.body.appendChild(h("header", { class:"hud" }, h("div", { class:"hud-int" },
      h("span", { class:"hud-titre" }, "Le dernier train"), el.plan, h("div", { class:"hud-infos" }, el.chrono, el.reperer, el.carnet))));
    el.jeu = h("main", { class:"jeu" });
    document.body.appendChild(el.jeu);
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
    el.carnet.disabled = el.reperer.disabled = !enJeu;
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

  /* ---------- Écran : scène + inventaire + dialogue ---------- */
  function ecran(svg, nom, message, avecInventaire, boutons){
    el.jeu.innerHTML = "";
    el.cadre = h("div", { class:"cadre" }, svg);
    el.svg = svg;
    el.msg = h("p", { class:"dialogue-msg", html:message || "" });
    el.objectif = h("div", { class:"objectif" });
    el.jeu.appendChild(el.cadre);
    el.inv = avecInventaire ? h("div", { class:"inventaire", role:"toolbar", "aria-label":"Inventaire" }) : null;
    if(el.inv) el.jeu.appendChild(el.inv);
    el.jeu.appendChild(h("div", { class:"dialogue" },
      h("div", { class:"dialogue-txt", role:"status", "aria-live":"polite" }, h("div", { class:"dialogue-nom" }, nom), el.msg, el.objectif),
      boutons ? h("div", { class:"dialogue-actions" }, boutons) : null));
    el.gp = null; el.fiche = null;
    window.scrollTo(0, 0);
  }

  function sceneVoiture(i){
    var v = VOITURES[i], sc = new Scene();
    sc.svg.setAttribute("aria-label", v.titre);
    if(!v.cabine) decorVoiture(sc, i, v);
    v.dessiner(sc);
    if(v.cabine) porteArriere(sc, i);
    if(v.sombre) obscurite(sc);
    return sc.svg;
  }

  // Décor commun : intérieur d'une voiture la nuit, porte arrière (gauche) et porte avant (droite)
  function decorVoiture(sc, i, v){
    var d = sc.c("decor");
    d.appendChild(s("rect", { x:0, y:0, width:1000, height:400, class:"mur" }));
    d.appendChild(s("rect", { x:0, y:300, width:1000, height:100, class:"mur-bas" }));
    d.appendChild(s("rect", { x:0, y:400, width:1000, height:160, class:"sol" }));
    d.appendChild(s("rect", { x:0, y:398, width:1000, height:6, class:"plinthe" }));
    (v.fenetres || []).forEach(function(x){
      var id = nouvelId("vue");
      d.appendChild(s("clipPath", { id:id }, s("rect", { x:x, y:28, width:210, height:112, rx:14 })));
      var vue = s("g", { "clip-path":"url(#" + id + ")" });
      vue.appendChild(s("rect", { x:x, y:28, width:210, height:112, fill:"#0a1422" }));
      vue.appendChild(s("circle", { cx:x + 160, cy:58, r:11, fill:"#e8ecf2", opacity:.85 }));
      var pays = s("g", { class:"paysage" });
      for(var k = 0; k < 3; k++){
        var ox = x + k * 400;
        pays.appendChild(s("path", { class:"colline", d:"M" + ox + " 140 L" + ox + " 112 Q" + (ox + 70) + " 84 " + (ox + 140) + " 108 T" + (ox + 280) + " 100 T" + (ox + 400) + " 112 L" + (ox + 400) + " 140 Z" }));
        [[30, 46], [120, 60], [210, 40], [300, 70], [360, 52]].forEach(function(e){ pays.appendChild(s("circle", { cx:ox + e[0], cy:e[1], r:1.6, class:"etoile" })); });
        pays.appendChild(s("circle", { cx:ox + 250, cy:114, r:2.2, fill:"#ffd27a" }));
      }
      vue.appendChild(pays);
      d.appendChild(vue);
      d.appendChild(s("rect", { x:x, y:28, width:210, height:112, rx:14, class:"vitre", fill:"none" }));
    });
    if(!v.sombre) [180, 470, 760].forEach(function(x){
      d.appendChild(s("ellipse", { cx:x, cy:6, rx:160, ry:70, fill:sc.halo }));
      d.appendChild(s("rect", { x:x - 50, y:0, width:100, height:6, rx:3, class:"lumiere-plafond" }));
    });
    porteArriere(sc, i);
    // porte avant
    var ouverte = J.f("porte" + (i + 1)), anim = animPorte === i;
    animPorte = -1;
    d.appendChild(s("rect", { x:860, y:110, width:126, height:360, rx:6, class:"porte-cadre" }));
    var passage = s("rect", { x:868, y:118, width:110, height:344, class:"passage" + (ouverte && !anim ? " visible" : "") });
    d.appendChild(passage);
    var idp = nouvelId("cadre");
    d.appendChild(s("clipPath", { id:idp }, s("rect", { x:864, y:112, width:118, height:354 })));
    var battant = s("g", { class:"porte-battant" + (ouverte && !anim ? " ouverte" : "") },
      s("rect", { x:866, y:116, width:114, height:348, rx:4 }),
      s("rect", { x:895, y:150, width:56, height:90, rx:10, class:"hublot" }),
      s("rect", { x:960, y:270, width:8, height:44, rx:3, fill:"#6b7a8d" }));
    d.appendChild(s("g", { "clip-path":"url(#" + idp + ")" }, battant));
    d.appendChild(s("circle", { cx:923, cy:94, r:9, class:"feu-porte" + (ouverte ? " vert" : "") }));
    d.appendChild(texte(923, 498, i + 2 === NB ? "Locomotive" : "Voiture " + (i + 2), "txt-p", "middle"));
    if(anim) requestAnimationFrame(function(){ requestAnimationFrame(function(){ battant.classList.add("ouverte"); passage.classList.add("visible"); }); });
    var zone = s("g", { class:"hot porte-cliquable" }, s("rect", { x:860, y:110, width:126, height:360, rx:6, class:"zone-hot" }));
    if(ouverte) zone.appendChild(s("path", { d:"M905 330 L945 345 L905 360 Z", class:"fleche-suite" }));
    cliquable(zone, ouverte ? "Passer dans la " + (i + 2 === NB ? "locomotive" : "voiture " + (i + 2)) : "Porte vers la voiture suivante", function(){
      if(enMain){ var it = enMain; lacher(); return J.dire(OBJETS[it].nom + " : cela ne donne rien sur cette porte."); }
      if(J.f("porte" + (i + 1))) entrer(i + 1); else J.dire(v.porteFermee);
    });
    sc.c("objets").appendChild(zone);
  }
  function porteArriere(sc, i){
    if(i === 0) return;
    var g = s("g", { class:"hot porte-arriere" },
      s("rect", { x:0, y:110, width:46, height:360, fill:"#0d1218", stroke:"#3a4757", "stroke-width":3 }),
      s("path", { d:"M30 278 L14 290 L30 302", fill:"none", stroke:"#9fadbe", "stroke-width":3 }),
      texte(23, 334, String(i), "txt-p", "middle"),
      s("rect", { x:0, y:110, width:46, height:360, class:"zone-hot" }));
    cliquable(g, "Revenir dans la " + VOITURES[i - 1].titre.toLowerCase(), function(){ lacher(); entrer(i - 1); });
    sc.c("objets").appendChild(g);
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
      var ic = s("svg", { viewBox:"0 0 40 40", width:30, height:30, "aria-hidden":"true" }, ob.icone());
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
    var retour = h("button", { class:"gp-retour", type:"button", onclick:function(){ fermerGrosPlan(); } }, "← Retour");
    el.gp = h("div", { class:"gros-plan", role:"dialog", "aria-label":titre }, sc.svg, retour, h("span", { class:"gp-titre" }, titre));
    el.cadre.appendChild(el.gp);
    retour.focus();
  }
  function fermerGrosPlan(){ if(el.gp){ el.gp.remove(); el.gp = null; } }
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
    return v;
  }
  function fermerFiche(){ if(el.fiche){ el.fiche.remove(); el.fiche = null; } }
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
      h("h3", null, "Indices · " + VOITURES[etat.voiture].titre));
    if(!e){
      contenu.appendChild(h("p", null, etat.voiture < NB - 1 ? "Tout est fait dans cette voiture : passez à la suivante." : "Tout est fait ici."));
    } else {
      var n = etat.indices[e.cle] || 0;
      contenu.appendChild(h("p", null, h("b", null, "Objectif : "), e.etape.objectif));
      for(var k = 0; k < n; k++) contenu.appendChild(h("div", { class:"indice" }, h("b", null, "Indice " + (k + 1) + " : "), e.etape.indices[k]));
      if(n < e.etape.indices.length){
        contenu.appendChild(h("p", null, n ? "Toujours bloqués ?" : "Fouillez bien la scène avant de demander de l'aide."));
        contenu.appendChild(h("button", { class:"btn btn-ambre", type:"button", onclick:function(){
          etat.indices[e.cle] = n + 1; etat.penalite += PENALITE_INDICE; sauver(); majChrono(); ouvrirCarnet();
        } }, "Lire l'indice " + (n + 1) + " (+2 min au chrono)"));
      } else contenu.appendChild(h("p", null, "Vous avez lu tous les indices de cette étape."));
    }
    ouvrirFiche("Indices", "", true, contenu);
  }

  /* ---------- Accueil ---------- */
  function sceneQuai(){
    var sc = new Scene(), d = sc.c("decor");
    sc.svg.setAttribute("aria-label", "Le train de nuit à quai");
    d.appendChild(s("rect", { x:0, y:0, width:1000, height:560, fill:"#0a1220" }));
    for(var k = 0; k < 60; k++) d.appendChild(s("circle", { cx:(k * 137) % 1000, cy:(k * 53) % 260, r:(k % 3) * .6 + .6, class:"etoile" }));
    d.appendChild(s("path", { d:"M0 330 L120 270 L260 310 L420 250 L600 300 L760 240 L1000 300 L1000 360 L0 360 Z", class:"colline" }));
    d.appendChild(s("rect", { x:0, y:420, width:1000, height:140, fill:"#1b2129" }));
    d.appendChild(s("rect", { x:0, y:412, width:1000, height:10, fill:"#e8d36a" }));
    d.appendChild(s("rect", { x:0, y:395, width:1000, height:6, fill:"#4a5260" }));
    for(var w = 0; w < 5; w++){
      var x = 40 + w * 150;
      d.appendChild(s("rect", { x:x, y:270, width:144, height:122, rx:6, fill:"#24324a", stroke:"#141c2a", "stroke-width":2 }));
      [14, 58, 102].forEach(function(dx){ d.appendChild(s("rect", { x:x + dx, y:290, width:30, height:26, rx:3, fill:"#ffe6a8", opacity:w === 0 && dx === 14 ? .95 : .15 })); });
      d.appendChild(texte(x + 72, 365, String(w + 1), "txt-m", "middle"));
      d.appendChild(s("circle", { cx:x + 26, cy:394, r:9, fill:"#0d1015" })); d.appendChild(s("circle", { cx:x + 118, cy:394, r:9, fill:"#0d1015" }));
    }
    d.appendChild(s("path", { d:"M790 392 V290 Q790 262 830 260 H950 Q980 262 980 300 V392 Z", fill:"#7a2018", stroke:"#4a120d", "stroke-width":2 }));
    d.appendChild(s("rect", { x:900, y:280, width:60, height:36, rx:4, fill:"#ffe6a8", opacity:.15 }));
    d.appendChild(s("circle", { cx:975, cy:360, r:7, fill:"#ffe6a8" }));
    d.appendChild(s("rect", { x:300, y:40, width:400, height:150, rx:6, fill:"#050607", stroke:"#2d3846", "stroke-width":3 }));
    d.appendChild(texte(320, 72, "DÉPARTS", "txt-m txt-b"));
    [["TRAIN", "DESTINATION", "VOIE"], ["N° 2026", "VACANCES", "2"]].forEach(function(l, i){
      d.appendChild(texte(320, 106 + i * 34, l[0], "lcd-txt")); d.appendChild(texte(440, 106 + i * 34, l[1], "lcd-txt")); d.appendChild(texte(680, 106 + i * 34, l[2], "lcd-txt", "end"));
    });
    d.appendChild(texte(320, 176, "Train de nuit · 6 voitures · dernier départ", "txt-p"));
    return sc.svg;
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
    ecran(sceneQuai(), "Train de nuit n° 2026",
      "Dernier train avant les vacances. Vous vous êtes endormis dans la voiture 1… À votre réveil, le personnel a disparu, les portes entre les voitures sont verrouillées et le train fonce vers une voie fermée. <b>Rejoignez la cabine de conduite et arrêtez le train.</b>",
      false, boutons);
    var memoire = stockage.mode === "scorm"
      ? "La progression est enregistrée dans ELEA : vous pourrez reprendre plus tard, même depuis un autre ordinateur."
      : "La progression est enregistrée dans ce navigateur, sur cet ordinateur : en rechargeant la page, vous reprenez où vous en étiez.";
    el.jeu.appendChild(h("div", { class:"panneau-regles" },
      regle("Fouiller", "Survolez le décor : ce qui s'encadre peut être examiné. Le bouton « Repérer » montre un instant toutes les zones cliquables."),
      regle("Inventaire", "Les objets trouvés vont dans l'inventaire, sous la scène. Cliquez sur un objet pour le prendre en main, puis sur l'endroit où l'utiliser."),
      regle("Allers-retours", "Une fois ouvertes, les portes le restent : on peut revenir dans une voiture précédente (porte de gauche, ou plan du train en haut)."),
      regle("Signal rouge", "Trois erreurs d'affilée sur une énigme : 20 secondes de blocage."),
      regle("Indices", "Deux indices par étape, mais chacun ajoute 2 minutes au chronomètre."),
      regle("Sauvegarde", memoire)));
    majPlan(); majChrono();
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
    sc.svg.setAttribute("aria-label", "Le train arrêté en gare de Vacances");
    d.appendChild(s("rect", { x:0, y:0, width:1000, height:560, fill:"#101c30" }));
    d.appendChild(s("path", { d:"M0 360 L160 200 L260 280 L420 150 L560 290 L700 190 L860 300 L1000 230 L1000 420 L0 420 Z", fill:"#2a3a52" }));
    d.appendChild(s("path", { d:"M420 150 L380 190 L405 185 L420 200 L440 182 L460 192 Z M700 190 L672 218 L690 214 L702 224 L716 212 L728 218 Z", fill:"#e9f1fb" }));
    for(var k = 0; k < 80; k++) d.appendChild(s("circle", { cx:(k * 97) % 1000, cy:(k * 61) % 420, r:(k % 3) + 1, fill:"#fff", opacity:.6 }));
    d.appendChild(s("rect", { x:0, y:420, width:1000, height:140, fill:"#1b2129" }));
    d.appendChild(s("rect", { x:0, y:412, width:1000, height:10, fill:"#e8d36a" }));
    d.appendChild(s("rect", { x:310, y:60, width:380, height:96, rx:8, fill:"#0a3a6a", stroke:"#e9f1fb", "stroke-width":4 }));
    d.appendChild(texte(500, 100, "GARE DE", "txt-m txt-b", "middle"));
    d.appendChild(texte(500, 138, "VACANCES", "lcd-txt", "middle"));
    for(var w = 0; w < 5; w++) d.appendChild(s("rect", { x:20 + w * 150, y:280, width:144, height:112, rx:6, fill:"#24324a" }));
    d.appendChild(s("path", { d:"M770 392 V290 Q770 262 810 260 H930 Q960 262 960 300 V392 Z", fill:"#7a2018" }));
    d.appendChild(s("rect", { x:972, y:300, width:10, height:92, fill:"#3a4655" }));
    d.appendChild(s("circle", { cx:977, cy:300, r:8, fill:"#ff5f56" }));
    var total = etat.temps + etat.penalite;
    var nbIndices = Object.keys(etat.indices).reduce(function(a, k){ return a + etat.indices[k]; }, 0);
    ecran(sc.svg, "Gare de Vacances",
      "<b>Bravo, vous êtes arrivés !</b> Le train s'immobilise le long du quai, à quelques mètres du signal rouge. Logique, codage, chaînes d'énergie et d'information, rentabilité, engrenages et régulation : tout y est passé. Temps : <b>" + formatTemps(total) + "</b>" + (nbIndices ? " (dont " + nbIndices + " indice" + (nbIndices > 1 ? "s" : "") + ")" : ", sans aucun indice") + ".<br><b>Bonnes vacances, rendez-vous à la rentrée !</b>",
      false, [h("button", { class:"btn", type:"button", onclick:recommencer }, "Refaire le parcours")]);
    majPlan(); majChrono();
  }

  /* ---------- Démarrage ---------- */
  function demarrer(sauve){
    if(sauve && typeof sauve === "object" && sauve.version === 3){
      etat.commence = !!sauve.commence;
      etat.f = sauve.f && typeof sauve.f === "object" ? sauve.f : {};
      etat.validees = Array.isArray(sauve.validees) ? sauve.validees.filter(function(n){ return n >= 0 && n < NB; }) : [];
      etat.salle = Math.max(0, Math.min(NB, sauve.salle | 0));
      etat.inv = Array.isArray(sauve.inv) ? sauve.inv.filter(function(id){ return OBJETS[id] && id !== "fragments"; }) : [];
      etat.temps = sauve.temps | 0;
      etat.penalite = sauve.penalite | 0;
      etat.indices = sauve.indices && typeof sauve.indices === "object" ? sauve.indices : {};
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
  window.EscapeJeu = { voitures:VOITURES, etat:function(){ return etat; } };

  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
