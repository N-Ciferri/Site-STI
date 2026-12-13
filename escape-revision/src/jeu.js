/* ==========================================================================
   LE DERNIER TRAIN : escape game de révision, Terminale STI2D
   Module de jeu commun à la page autonome et au paquetage SCORM.

   Ce fichier contient :
     1. des petits outils d'affichage ;
     2. le contenu des 9 salles (« voitures ») : énoncés, indices, interactions,
        et la vérification des réponses ;
     3. le moteur : écrans d'accueil, de salle et de fin, progression, sauvegarde.

   La sauvegarde est confiée à window.EscapeStockage, fourni par un autre fichier :
     - stockage-local.js : localStorage (page autonome) ;
     - scorm.js          : API SCORM 1.2 de Moodle / ELEA, sinon localStorage.
   Interface attendue : { mode, charger() -> Promise(etat|null), sauver(etat), fermer(etat) }.

   Pour modifier une valeur numérique d'une salle : chercher « SOLUTION » dans la salle
   concernée ; les données affichées et la réponse attendue y sont côte à côte.
   ========================================================================== */
(function(){
  "use strict";

  /* ======================================================================
     1. Outils
     ====================================================================== */

  // Crée un élément : h("button", { class:"btn", onclick:f }, "texte", autreElement)
  function h(tag, attrs){
    var e = document.createElement(tag);
    if(attrs) Object.keys(attrs).forEach(function(k){
      var v = attrs[k];
      if(v === null || v === undefined || v === false) return;
      if(k === "class") e.className = v;
      else if(k === "html") e.innerHTML = v;
      else if(k === "text") e.textContent = v;
      else if(k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    });
    (function ajouter(liste){
      liste.forEach(function(c){
        if(c === null || c === undefined || c === false) return;
        if(Array.isArray(c)) return ajouter(c);   // une liste d'éléments est acceptée
        e.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
      });
    })(Array.prototype.slice.call(arguments, 2));
    return e;
  }
  var SVGNS = "http://www.w3.org/2000/svg";
  function s(tag, attrs, texte){
    var e = document.createElementNS(SVGNS, tag);
    if(attrs) Object.keys(attrs).forEach(function(k){ e.setAttribute(k, attrs[k]); });
    if(texte !== undefined) e.textContent = texte;
    return e;
  }
  // « 1 500,5 » -> 1500.5 ; renvoie NaN si ce n'est pas un nombre
  function nombre(txt){
    var t = String(txt || "").trim().replace(/\s| | /g, "").replace(",", ".");
    if(!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
    return parseFloat(t);
  }
  function egal(a, b){ return Math.abs(a - b) < 1e-6; }

  /* Glisser-déposer + association cliquable.
     Les jetons (.jeton, data-val) vont de la réserve vers des cases (.case).
     Deux façons de faire : glisser le jeton avec la souris / le doigt,
     ou cliquer sur le jeton puis sur la case (fonctionne aussi au clavier). */
  function glisserDeposer(reserve, cases, onChange){
    var selection = null, drag = null, vientDeGlisser = false;

    function poser(jeton, cible){
      if(cible.classList.contains("case")){
        var ancien = cible.querySelector(".jeton");
        if(ancien && ancien !== jeton) reserve.appendChild(ancien);
        cible.appendChild(jeton);
      } else {
        reserve.appendChild(jeton);
      }
      cases.forEach(function(c){ c.classList.toggle("remplie", !!c.querySelector(".jeton")); });
      deselectionner();
      if(onChange) onChange();
    }
    function deselectionner(){
      if(selection) selection.classList.remove("selection");
      selection = null;
    }
    function cibleSous(x, y){
      var e = document.elementFromPoint(x, y);
      while(e && e !== document.body){
        if(e.classList && (e.classList.contains("case") || e === reserve)) return e;
        e = e.parentNode;
      }
      return null;
    }

    function brancher(jeton){
      jeton.addEventListener("click", function(ev){
        ev.stopPropagation();
        if(vientDeGlisser){ vientDeGlisser = false; return; }
        if(selection === jeton){ deselectionner(); return; }
        deselectionner();
        selection = jeton;
        jeton.classList.add("selection");
      });
      jeton.addEventListener("pointerdown", function(ev){
        if(ev.button !== 0) return;
        drag = { jeton:jeton, x:ev.clientX, y:ev.clientY, fantome:null, cible:null };
        jeton.setPointerCapture(ev.pointerId);
      });
      jeton.addEventListener("pointermove", function(ev){
        if(!drag || drag.jeton !== jeton) return;
        if(!drag.fantome){
          if(Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) < 6) return;
          var r = jeton.getBoundingClientRect();
          drag.dx = ev.clientX - r.left; drag.dy = ev.clientY - r.top;
          drag.fantome = jeton.cloneNode(true);
          drag.fantome.classList.add("fantome");
          drag.fantome.style.width = r.width + "px";
          document.body.appendChild(drag.fantome);
          jeton.style.visibility = "hidden";
        }
        drag.fantome.style.left = (ev.clientX - drag.dx) + "px";
        drag.fantome.style.top = (ev.clientY - drag.dy) + "px";
        var c = cibleSous(ev.clientX, ev.clientY);
        if(drag.cible && drag.cible !== c) drag.cible.classList.remove("survol");
        drag.cible = c;
        if(c && c !== reserve) c.classList.add("survol");
      });
      function finDrag(ev){
        if(!drag || drag.jeton !== jeton) return;
        var d = drag; drag = null;
        if(!d.fantome) return;                    // simple clic : géré par « click »
        vientDeGlisser = true;
        setTimeout(function(){ vientDeGlisser = false; }, 0);
        d.fantome.remove();
        jeton.style.visibility = "";
        if(d.cible){ d.cible.classList.remove("survol"); poser(jeton, d.cible); }
      }
      jeton.addEventListener("pointerup", finDrag);
      jeton.addEventListener("pointercancel", finDrag);
    }

    cases.concat([reserve]).forEach(function(c){
      c.addEventListener("click", function(){ if(selection) poser(selection, c); });
    });
    Array.prototype.forEach.call(reserve.querySelectorAll(".jeton"), brancher);

    return {
      valeur:function(c){ var j = c.querySelector(".jeton"); return j ? j.getAttribute("data-val") : null; }
    };
  }

  /* Association cliquable : cliquer un élément à gauche puis un élément à droite.
     Chaque paire reçoit une couleur et un numéro. */
  var COULEURS = ["#ffb627", "#62c6ff", "#45d98f", "#ff8fb1", "#c3a6ff"];
  function associer(colG, colD, gauche, droite){
    var liens = {}, choixG = null, boutonsG = {}, boutonsD = {};
    function maj(){
      Object.keys(boutonsG).forEach(function(id, i){
        var b = boutonsG[id], p = b.querySelector(".pastille");
        var lie = liens[id] !== undefined;
        b.classList.toggle("lie", lie);
        p.style.background = lie ? COULEURS[i] : ""; p.style.borderColor = lie ? COULEURS[i] : "";
        p.textContent = lie ? String(i + 1) : "";
        b.classList.toggle("selection", choixG === id);
      });
      Object.keys(boutonsD).forEach(function(id){
        var b = boutonsD[id], p = b.querySelector(".pastille");
        var g = Object.keys(liens).filter(function(k){ return liens[k] === id; })[0];
        var i = g === undefined ? -1 : Object.keys(boutonsG).indexOf(g);
        b.classList.toggle("lie", i >= 0);
        p.style.background = i >= 0 ? COULEURS[i] : ""; p.style.borderColor = i >= 0 ? COULEURS[i] : "";
        p.textContent = i >= 0 ? String(i + 1) : "";
      });
    }
    gauche.forEach(function(it){
      var b = h("button", { class:"choix", type:"button", onclick:function(){ choixG = choixG === it.id ? null : it.id; maj(); } },
        h("span", { class:"pastille" }), h("span", null, it.texte));
      boutonsG[it.id] = b; colG.appendChild(b);
    });
    droite.forEach(function(it){
      var b = h("button", { class:"choix", type:"button", onclick:function(){
        if(!choixG) return;
        Object.keys(liens).forEach(function(k){ if(liens[k] === it.id) delete liens[k]; });  // une seule paire par élément
        liens[choixG] = it.id;
        choixG = null; maj();
      } }, h("span", { class:"pastille" }), h("span", null, it.texte));
      boutonsD[it.id] = b; colD.appendChild(b);
    });
    maj();
    return { liens:function(){ return liens; } };
  }

  /* ======================================================================
     2. Les 9 salles
     Chaque salle : titre, lieu (texte d'ambiance), consigne, deux indices,
     et construire(zone) qui crée l'interaction et renvoie { verifier() }.
     verifier() renvoie { ok:true/false, message:"..." }.
     ====================================================================== */
  var SALLES = [

    /* ---------- Voiture 1 : logique combinatoire ---------- */
    {
      titre:"La porte d'intercirculation",
      lieu:"La porte entre le quai et la voiture 1 est commandée par un petit circuit logique. Trois interrupteurs A, B et C, une sortie S : quand S = 1, la porte s'ouvre.",
      consigne:"Le circuit réalise <b>S = (A OU B) ET (NON C)</b>. Attention : <b>le capteur B est en panne</b>, il doit rester à 0. Trouvez la position des interrupteurs qui ouvre la porte, puis validez.",
      indices:[
        "La porte ET ne donne 1 que si ses deux entrées valent 1 : il faut à la fois (A OU B) = 1 et (NON C) = 1.",
        "NON C vaut 1 quand C = 0. Et comme B doit rester à 0, il faut A = 1 pour que (A OU B) = 1."
      ],
      construire:function(zone){
        var v = { A:0, B:0, C:0 };
        var svg = s("svg", { viewBox:"0 0 520 220", class:"svg-schema", role:"img", "aria-label":"Schéma du circuit logique" });
        var fils = {};
        function fil(id, d){ var p = s("path", { d:d, class:"fil" }); svg.appendChild(p); (fils[id] = fils[id] || []).push(p); }
        fil("A", "M40 45 H170"); fil("B", "M40 90 H170"); fil("C", "M40 170 H170");
        fil("ou", "M240 67 H290 V100 H330"); fil("non", "M252 170 H290 V150 H330"); fil("S", "M400 125 H446");
        svg.appendChild(s("rect", { x:170, y:28, width:70, height:78, class:"porte-logique" }));
        svg.appendChild(s("text", { x:205, y:73, class:"txt-svg", "text-anchor":"middle" }, "≥1"));
        svg.appendChild(s("rect", { x:170, y:146, width:70, height:48, class:"porte-logique" }));
        svg.appendChild(s("text", { x:205, y:175, class:"txt-svg", "text-anchor":"middle" }, "1"));
        svg.appendChild(s("circle", { cx:246, cy:170, r:6, class:"porte-logique" }));
        svg.appendChild(s("rect", { x:330, y:78, width:70, height:96, class:"porte-logique" }));
        svg.appendChild(s("text", { x:365, y:131, class:"txt-svg", "text-anchor":"middle" }, "&"));
        var lampe = s("circle", { cx:466, cy:125, r:18, class:"lampe" });
        svg.appendChild(lampe);
        svg.appendChild(s("text", { x:466, y:166, class:"txt-svg", "text-anchor":"middle" }, "S"));
        var etiq = {};
        [["A", 45], ["B", 90], ["C", 170]].forEach(function(x){
          etiq[x[0]] = s("text", { x:14, y:x[1] + 5, class:"txt-svg" }, x[0] + "=0");
          svg.appendChild(etiq[x[0]]);
        });
        var tOu = s("text", { x:250, y:58, class:"txt-svg petit" }, "");
        var tNon = s("text", { x:258, y:198, class:"txt-svg petit" }, "");
        svg.appendChild(tOu); svg.appendChild(tNon);

        function calc(){
          var ou = v.A || v.B ? 1 : 0, non = v.C ? 0 : 1, S = ou && non ? 1 : 0;
          var val = { A:v.A, B:v.B, C:v.C, ou:ou, non:non, S:S };
          Object.keys(fils).forEach(function(k){ fils[k].forEach(function(p){ p.classList.toggle("on", !!val[k]); }); });
          ["A", "B", "C"].forEach(function(k){ etiq[k].textContent = k + "=" + v[k]; });
          tOu.textContent = "A OU B = " + ou; tNon.textContent = "NON C = " + non;
          lampe.classList.toggle("on", !!S);
          return S;
        }
        var inters = h("div", { class:"inters" });
        ["A", "B", "C"].forEach(function(k){
          var b = h("button", { class:"inter" + (k === "B" ? " panne" : ""), type:"button", "aria-pressed":"false",
            "aria-label":"Interrupteur " + k,
            onclick:function(){ v[k] = v[k] ? 0 : 1; b.setAttribute("aria-pressed", String(!!v[k])); b.querySelector(".valeur").textContent = v[k]; calc(); } },
            h("span", null, "Entrée " + k), h("span", { class:"levier" }), h("span", { class:"valeur" }, "0"),
            k === "B" ? h("small", null, "capteur en panne") : null);
          inters.appendChild(b);
        });
        zone.appendChild(h("div", { class:"grille-2" }, h("div", null, inters), svg));
        calc();
        return { verifier:function(){
          var S = calc();
          // SOLUTION : A = 1, B = 0, C = 0 (seule combinaison avec S = 1 et B = 0)
          if(v.B === 1) return { ok:false, message:"Le capteur B est en panne : il doit rester à 0." };
          if(S !== 1) return { ok:false, message:"La sortie S vaut 0 : la porte reste fermée." };
          return { ok:true, message:"S = 1 : la porte s'ouvre." };
        } };
      }
    },

    /* ---------- Voiture 2 : hexadécimal, décimal, ASCII ---------- */
    {
      titre:"Le casier du contrôleur",
      lieu:"Dans la voiture 2, le casier du contrôleur est fermé par un cadenas à une lettre. Sur la porte, une étiquette indique un octet écrit en hexadécimal.",
      consigne:"Convertissez l'octet de l'étiquette <b>en décimal</b>, puis trouvez dans la table ASCII <b>le caractère</b> qui correspond. Réglez le cadenas sur ce caractère et validez.",
      indices:[
        "En hexadécimal, chaque chiffre vaut une puissance de 16 : 4E = 4 × 16 + E. Et E vaut 14.",
        "4 × 16 + 14 = 78. Cherchez maintenant le code 78 dans la table ASCII."
      ],
      construire:function(zone){
        var CARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""), pos = 10;
        var lettre = h("div", { class:"lettre", "aria-live":"polite" }, CARS[pos]);
        function tourner(d){ pos = (pos + d + CARS.length) % CARS.length; lettre.textContent = CARS[pos]; }
        var champ = h("input", { id:"s2-dec", type:"text", inputmode:"numeric", autocomplete:"off" });
        var table = h("div", { class:"table-ascii" });
        CARS.forEach(function(c){ table.appendChild(h("div", null, h("b", null, c), h("span", null, String(c.charCodeAt(0))))); });
        zone.appendChild(h("div", { class:"grille-2" },
          h("div", null,
            h("div", { class:"etiquette-bagage" }, h("span", null, "OCTET (HEXA)"), h("b", null, "4E")),
            h("div", { class:"champ" }, h("label", { for:"s2-dec" }, "1. Valeur en décimal"), champ),
            h("div", { class:"champ" }, h("label", null, "2. Caractère ASCII (cadenas)"),
              h("div", { class:"tambour" }, lettre, h("div", { class:"tambour-col" },
                h("button", { class:"btn-mini", type:"button", "aria-label":"Caractère précédent", onclick:function(){ tourner(-1); } }, "▲"),
                h("button", { class:"btn-mini", type:"button", "aria-label":"Caractère suivant", onclick:function(){ tourner(1); } }, "▼"))))),
          h("div", null, h("p", { class:"intro" }, "Table ASCII (extrait) : chiffres '0' à '9' = 48 à 57, majuscules 'A' à 'Z' = 65 à 90."), table)));
        return { verifier:function(){
          // SOLUTION : 4E (hexa) = 78 (décimal) = 'N'
          var d = nombre(champ.value);
          if(isNaN(d)) return { ok:false, message:"Écrivez d'abord la valeur décimale de l'octet." };
          if(d !== 78) return { ok:false, message:"La valeur décimale n'est pas la bonne : refaites la conversion." };
          if(CARS[pos] !== "N") return { ok:false, message:"La valeur décimale est juste, mais le cadenas n'est pas sur le bon caractère." };
          return { ok:true, message:"4E = 78 = 'N' : le casier s'ouvre." };
        } };
      }
    },

    /* ---------- Voiture 3 : chaîne d'information ---------- */
    {
      titre:"Le contrôle des badges",
      lieu:"La voiture 3 est réservée au personnel. Sa porte est maintenue fermée par une ventouse magnétique, qui se relâche quand un contrôleur présente son badge devant le lecteur.",
      consigne:"1. Associez chaque <b>capteur</b> à ce qu'il détecte, et chaque <b>actionneur</b> à ce qu'il produit (cliquez à gauche puis à droite). 2. Reconstituez la <b>chaîne d'information</b> de la porte en déposant le bon capteur et le bon actionneur.",
      indices:[
        "Un PIR détecte la présence d'une personne (le rayonnement infrarouge du corps), une LDR la luminosité. Le servomoteur tourne jusqu'à un angle précis, le moteur tourne en continu.",
        "Pour la porte : le badge est lu par le lecteur RFID, et la ventouse magnétique est un électroaimant."
      ],
      construire:function(zone){
        var capteurs = [
          { id:"inter", texte:"Interrupteur / bouton-poussoir" }, { id:"ldr", texte:"Capteur de luminosité (LDR)" },
          { id:"pir", texte:"Capteur de présence (PIR)" }, { id:"temp", texte:"Capteur de température" }, { id:"rfid", texte:"Lecteur RFID" } ];
        var grandeurs = [   // ordre mélangé à l'affichage
          { id:"temp", texte:"La température" }, { id:"rfid", texte:"L'identifiant d'un badge" }, { id:"inter", texte:"Un appui (action mécanique)" },
          { id:"pir", texte:"La présence d'une personne (infrarouge)" }, { id:"ldr", texte:"La luminosité" } ];
        var actionneurs = [
          { id:"led", texte:"LED" }, { id:"buzzer", texte:"Buzzer" }, { id:"servo", texte:"Servomoteur" },
          { id:"moteur", texte:"Moteur" }, { id:"aimant", texte:"Électroaimant" } ];
        var actions = [
          { id:"moteur", texte:"Tourner en continu" }, { id:"aimant", texte:"Attirer / maintenir une pièce métallique" },
          { id:"led", texte:"Émettre de la lumière" }, { id:"servo", texte:"Tourner jusqu'à un angle précis" }, { id:"buzzer", texte:"Émettre un son" } ];

        function blocAssoc(titreG, titreD, g, d){
          var cg = h("div", { class:"assoc-col" }, h("h3", null, titreG)), cd = h("div", { class:"assoc-col" }, h("h3", null, titreD));
          zone.appendChild(h("div", { class:"assoc", style:"margin:12px 0 22px" }, cg, cd));
          return associer(cg, cd, g, d);
        }
        zone.appendChild(h("h3", null, "1. Capteurs et actionneurs"));
        var a1 = blocAssoc("Capteur", "Ce qu'il détecte", capteurs, grandeurs);
        var a2 = blocAssoc("Actionneur", "Ce qu'il produit", actionneurs, actions);

        zone.appendChild(h("h3", null, "2. La chaîne d'information de la porte"));
        var reserve = h("div", { class:"reserve", "aria-label":"Réserve de composants" });
        capteurs.concat(actionneurs).forEach(function(c){
          reserve.appendChild(h("button", { class:"jeton", type:"button", "data-val":c.id }, c.texte));
        });
        var caseCapteur = h("button", { class:"case", type:"button", "aria-label":"Case Acquérir (capteur)" }, h("span", { class:"place" }, "Acquérir : capteur ?"));
        var caseAct = h("button", { class:"case", type:"button", "aria-label":"Case Agir (actionneur)" }, h("span", { class:"place" }, "Agir : actionneur ?"));
        zone.appendChild(reserve);
        zone.appendChild(h("div", { class:"chaine" },
          caseCapteur, h("span", { class:"fleche" }, "→"),
          h("div", { class:"fixe" }, "Traiter", h("small", null, "carte microcontrôleur")), h("span", { class:"fleche" }, "→"),
          caseAct, h("span", { class:"fleche" }, "→"), h("div", { class:"fixe" }, "Porte déverrouillée")));
        var dnd = glisserDeposer(reserve, [caseCapteur, caseAct]);

        return { verifier:function(){
          // SOLUTION : chaque capteur/actionneur avec son id ; chaîne = RFID -> microcontrôleur -> électroaimant
          var l1 = a1.liens(), l2 = a2.liens();
          var ok1 = capteurs.filter(function(c){ return l1[c.id] === c.id; }).length;
          var ok2 = actionneurs.filter(function(c){ return l2[c.id] === c.id; }).length;
          var okChaine = dnd.valeur(caseCapteur) === "rfid" && dnd.valeur(caseAct) === "aimant";
          if(ok1 === 5 && ok2 === 5 && okChaine) return { ok:true, message:"Badge reconnu : l'électroaimant relâche la porte." };
          return { ok:false, message:"Capteurs : " + ok1 + "/5 associations justes. Actionneurs : " + ok2 + "/5. Chaîne de la porte : " + (okChaine ? "juste." : "à revoir.") };
        } };
      }
    },

    /* ---------- Voiture 4 : chaîne d'énergie ---------- */
    {
      titre:"Le moteur des portes",
      lieu:"Les portes coulissantes de la voiture 4 sont bloquées : le schéma de leur chaîne d'énergie a été mélangé. Le moteur électrique fait tourner un réducteur et une courroie qui entraînent la porte.",
      consigne:"Remettez les <b>fonctions de la chaîne d'énergie</b> dans le bon ordre, de l'énergie d'entrée jusqu'à l'action sur la porte. Une des fonctions se place <b>en dérivation</b>.",
      indices:[
        "L'ordre de la chaîne principale est : Alimenter, puis Distribuer, puis Convertir, puis Transmettre.",
        "La fonction en dérivation est celle qui garde de l'énergie en réserve (batterie) pour la rendre plus tard : Stocker."
      ],
      construire:function(zone){
        var fonctions = ["Transmettre", "Stocker", "Alimenter", "Convertir", "Distribuer"];
        var reserve = h("div", { class:"reserve", "aria-label":"Réserve de fonctions" });
        fonctions.forEach(function(f){ reserve.appendChild(h("button", { class:"jeton", type:"button", "data-val":f }, f)); });
        var cases = [1, 2, 3, 4].map(function(i){ return h("button", { class:"case", type:"button", "aria-label":"Case fonction " + i }, h("span", { class:"place" }, "Fonction " + i)); });
        var caseDeriv = h("button", { class:"case", type:"button", "aria-label":"Case en dérivation" }, h("span", { class:"place" }, "En dérivation"));
        zone.appendChild(reserve);
        zone.appendChild(h("div", { class:"chaine" },
          h("div", { class:"fixe" }, "Énergie", h("small", null, "réseau du train")), h("span", { class:"fleche" }, "→"),
          cases[0], h("span", { class:"fleche" }, "→"), cases[1], h("span", { class:"fleche" }, "→"),
          cases[2], h("span", { class:"fleche" }, "→"), cases[3], h("span", { class:"fleche" }, "→"),
          h("div", { class:"fixe" }, "Action", h("small", null, "la porte coulisse"))));
        zone.appendChild(h("div", { class:"chaine" },
          h("span", { class:"intro" }, "Branchée en dérivation sur la fonction 1 :"), h("span", { class:"fleche" }, "↕"), caseDeriv));
        zone.appendChild(h("p", { class:"intro" }, "Composants de la porte, pour vous aider : alimentation 24 V, batterie de secours, variateur, moteur électrique, réducteur et courroie."));
        var dnd = glisserDeposer(reserve, cases.concat([caseDeriv]));
        return { verifier:function(){
          // SOLUTION : Alimenter -> Distribuer -> Convertir -> Transmettre, Stocker en dérivation
          var attendu = ["Alimenter", "Distribuer", "Convertir", "Transmettre"];
          var vals = cases.map(function(c){ return dnd.valeur(c); });
          if(vals.indexOf(null) >= 0 || dnd.valeur(caseDeriv) === null) return { ok:false, message:"Placez les cinq fonctions avant de valider." };
          var justes = vals.filter(function(v, i){ return v === attendu[i]; }).length;
          if(justes === 4 && dnd.valeur(caseDeriv) === "Stocker") return { ok:true, message:"Chaîne d'énergie rétablie : la porte coulisse." };
          return { ok:false, message:"Chaîne principale : " + justes + "/4 fonctions bien placées. Dérivation : " + (dnd.valeur(caseDeriv) === "Stocker" ? "juste." : "à revoir.") };
        } };
      }
    },

    /* ---------- Voiture 5 : analyse de cycle de vie ---------- */
    {
      titre:"La voiture-bar",
      lieu:"Dans la voiture-bar, les gobelets jetables vont être remplacés par des gobelets réutilisables. Pour comparer leurs impacts sur l'environnement, on réalise une analyse de cycle de vie (ACV).",
      consigne:"Remettez les <b>étapes du cycle de vie</b> d'un gobelet dans l'ordre, de la première à la dernière, avec les flèches.",
      indices:[
        "Le cycle commence dans la nature, avec les ressources qu'on prélève, et se termine quand le produit n'est plus utilisé.",
        "L'ordre est : extraction, production, distribution, utilisation, fin de vie."
      ],
      construire:function(zone){
        var ordre = ["Utilisation", "Extraction des matières premières", "Fin de vie (recyclage, valorisation)", "Distribution (transport, vente)", "Production (fabrication du gobelet)"];
        var liste = h("ol", { class:"ordre" });
        function afficher(focusIndex, focusDir){
          liste.innerHTML = "";
          ordre.forEach(function(t, i){
            var haut = h("button", { class:"btn-mini", type:"button", "aria-label":"Monter « " + t + " »", disabled:i === 0,
              onclick:function(){ var x = ordre[i - 1]; ordre[i - 1] = t; ordre[i] = x; afficher(i - 1, "haut"); } }, "▲");
            var bas = h("button", { class:"btn-mini", type:"button", "aria-label":"Descendre « " + t + " »", disabled:i === ordre.length - 1,
              onclick:function(){ var x = ordre[i + 1]; ordre[i + 1] = t; ordre[i] = x; afficher(i + 1, "bas"); } }, "▼");
            liste.appendChild(h("li", null, h("span", { class:"rang" }, String(i + 1)), h("span", { class:"libelle" }, t), h("span", { class:"fleches" }, haut, bas)));
            if(focusIndex === i) setTimeout(function(){ (focusDir === "haut" && i > 0 ? haut : (i < ordre.length - 1 ? bas : haut)).focus(); }, 0);
          });
        }
        afficher();
        zone.appendChild(liste);
        return { verifier:function(){
          // SOLUTION : extraction -> production -> distribution -> utilisation -> fin de vie
          var attendu = ["Extraction des matières premières", "Production (fabrication du gobelet)", "Distribution (transport, vente)", "Utilisation", "Fin de vie (recyclage, valorisation)"];
          var justes = ordre.filter(function(t, i){ return t === attendu[i]; }).length;
          if(justes === 5) return { ok:true, message:"Cycle de vie complet : de l'extraction à la fin de vie." };
          return { ok:false, message:justes + " étape(s) sur 5 à la bonne place." };
        } };
      }
    },

    /* ---------- Voiture 6 : coût et rentabilité ---------- */
    {
      titre:"La voiture des économies",
      lieu:"La compagnie veut remplacer les vieux tubes fluorescents de la voiture 6 par des LED. La porte du local technique est fermée par un cadenas à deux chiffres.",
      consigne:"Le cadenas s'ouvre avec la <b>durée de retour sur investissement</b> des LED, <b>exprimée en mois</b>. Réglez les deux molettes puis validez.",
      indices:[
        "Durée de retour sur investissement = coût de l'investissement ÷ économie annuelle. Le résultat est en années.",
        "4 200 ÷ 700 = 6 ans. Il reste à convertir en mois : 1 an = 12 mois."
      ],
      construire:function(zone){
        zone.appendChild(h("div", { class:"donnees" },
          h("div", null, "Coût des LED (matériel + pose) : 4 200 €"),   // SOLUTION : 4 200 / 700 = 6 ans = 72 mois
          h("div", null, "Économie d'électricité réalisée : 700 € par an")));
        var chiffres = [0, 0];
        var cad = h("div", { class:"cadenas", role:"group", "aria-label":"Cadenas à deux molettes" });
        chiffres.forEach(function(_, i){
          var aff = h("div", { class:"chiffre", "aria-live":"polite" }, "0");
          function tourner(d){ chiffres[i] = (chiffres[i] + d + 10) % 10; aff.textContent = chiffres[i]; }
          cad.appendChild(h("div", { class:"molette" },
            h("button", { class:"btn-mini", type:"button", "aria-label":"Molette " + (i + 1) + " : plus", onclick:function(){ tourner(1); } }, "▲"),
            aff,
            h("button", { class:"btn-mini", type:"button", "aria-label":"Molette " + (i + 1) + " : moins", onclick:function(){ tourner(-1); } }, "▼")));
        });
        zone.appendChild(h("div", null, cad, h("span", { class:"intro", style:"margin-left:12px" }, "mois")));
        return { verifier:function(){
          var code = chiffres[0] * 10 + chiffres[1];
          if(code === 72) return { ok:true, message:"72 mois : les LED sont remboursées en 6 ans. Le cadenas s'ouvre." };
          if(code === 6) return { ok:false, message:"6, c'est la durée en années. Le cadenas attend des mois." };
          return { ok:false, message:"Le cadenas ne s'ouvre pas avec " + (code < 10 ? "0" : "") + code + "." };
        } };
      }
    },

    /* ---------- Voiture 7 : régulation tout ou rien à hystérésis ---------- */
    {
      titre:"Le chauffage de la voiture-couchettes",
      lieu:"Dans la voiture 7, le chauffage est piloté par un thermostat tout ou rien (TOR) à hystérésis. Consigne : 20 °C. Le chauffage s'allume à 19 °C (seuil bas) et s'éteint à 21 °C (seuil haut). Entre les deux, il ne change pas d'état.",
      consigne:"Faites varier la température avec le curseur et observez le chauffage. Puis répondez aux <b>deux questions</b> et validez.",
      indices:[
        "Entre 19 °C et 21 °C, le chauffage garde l'état qu'il avait juste avant. Dans le scénario, que s'est-il passé en arrivant à 22 °C ?",
        "La sonde mesure la température et le thermostat corrige le chauffage en fonction de cette mesure : il y a un retour d'information."
      ],
      construire:function(zone){
        var BAS = 19, HAUT = 21, CONS = 20;   // SOLUTION : scénario -> éteint ; boucle fermée
        var T = 17, on = true, histo = [[T, on]];
        var aff = h("div", { class:"temp", "aria-live":"polite" }, "17,0 °C");
        var etat = h("div", { class:"etat-chauffage on" }, h("div", { class:"radiateur" }, h("span"), h("span"), h("span"), h("span"), h("span")), aff, h("strong", null, "Chauffage : allumé"));
        var curseur = h("input", { type:"range", min:"15", max:"25", step:"0.5", value:"17", class:"curseur", "aria-label":"Température de la voiture (°C)" });
        var W = 620, H = 210;
        var courbe = s("svg", { viewBox:"0 0 " + W + " " + H, class:"courbe svg-schema", role:"img", "aria-label":"Historique de la température et du chauffage" });
        function y(t){ return 12 + (25 - t) / 10 * 132; }          // 15 °C à 25 °C
        [[BAS, "seuil", "seuil bas 19 °C"], [HAUT, "seuil", "seuil haut 21 °C"], [CONS, "consigne-l", "consigne 20 °C"]].forEach(function(x){
          courbe.appendChild(s("line", { x1:10, x2:W - 130, y1:y(x[0]), y2:y(x[0]), class:x[1] }));
          courbe.appendChild(s("text", { x:W - 122, y:y(x[0]) + 4, class:"txt-svg petit" }, x[2]));
        });
        courbe.appendChild(s("line", { x1:10, x2:W - 130, y1:158, y2:158, stroke:"#2f3a48" }));
        courbe.appendChild(s("text", { x:W - 122, y:176, class:"txt-svg petit" }, "chauffage ON"));
        courbe.appendChild(s("text", { x:W - 122, y:200, class:"txt-svg petit" }, "chauffage OFF"));
        var lT = s("polyline", { class:"t" }), lC = s("polyline", { class:"cmd" });
        courbe.appendChild(lT); courbe.appendChild(lC);
        function maj(){
          if(T <= BAS) on = true; else if(T >= HAUT) on = false;   // entre les seuils : pas de changement
          histo.push([T, on]); if(histo.length > 60) histo.shift();
          var dx = (W - 150) / 59;
          lT.setAttribute("points", histo.map(function(p, i){ return (14 + i * dx) + "," + y(Math.max(15, Math.min(25, p[0]))); }).join(" "));
          lC.setAttribute("points", histo.map(function(p, i){ return (14 + i * dx) + "," + (p[1] ? 172 : 196); }).join(" "));
          aff.textContent = T.toFixed(1).replace(".", ",") + " °C";
          etat.classList.toggle("on", on);
          etat.querySelector("strong").textContent = "Chauffage : " + (on ? "allumé" : "éteint");
        }
        curseur.addEventListener("input", function(){ T = parseFloat(curseur.value); maj(); });
        maj();
        zone.appendChild(h("div", { class:"thermo" }, h("div", null, curseur, courbe), etat));

        var rep = { q1:null, q2:null };
        function question(id, texte, options){
          var bs = options.map(function(o){
            return h("button", { class:"btn-choix", type:"button", "aria-pressed":"false", onclick:function(){
              rep[id] = o; bs.forEach(function(b){ b.setAttribute("aria-pressed", String(b.textContent === o)); });
            } }, o);
          });
          zone.appendChild(h("div", { class:"question" }, h("p", null, texte), h("div", { class:"boutons-choix" }, bs)));
        }
        question("q1", "1. La température part de 18 °C, monte jusqu'à 22 °C, puis redescend et se stabilise à 20 °C. Dans quel état est le chauffage à la fin ?", ["Allumé", "Éteint"]);
        question("q2", "2. Ce système de chauffage fonctionne-t-il en boucle ouverte ou en boucle fermée ?", ["Boucle ouverte", "Boucle fermée"]);
        return { verifier:function(){
          if(!rep.q1 || !rep.q2) return { ok:false, message:"Répondez aux deux questions avant de valider." };
          var ok1 = rep.q1 === "Éteint", ok2 = rep.q2 === "Boucle fermée";
          if(ok1 && ok2) return { ok:true, message:"Exact : éteint à 20 °C en redescendant, et la sonde ferme la boucle." };
          return { ok:false, message:"Question 1 : " + (ok1 ? "juste" : "à revoir") + ". Question 2 : " + (ok2 ? "juste" : "à revoir") + "." };
        } };
      }
    },

    /* ---------- Voiture 8 : engrenages ---------- */
    {
      titre:"Le réducteur de la locomotive",
      lieu:"Dans la voiture 8, on accède au réducteur qui entraîne la pompe de refroidissement. Un pignon menant, monté sur le moteur, entraîne une roue menée.",
      consigne:"Calculez la <b>vitesse de rotation de sortie</b> (roue menée) avec <b>N sortie = N entrée × (Z menant ÷ Z mené)</b>, puis saisissez-la.",
      indices:[
        "Le pignon menant a 20 dents, la roue menée en a 50 : le rapport vaut 20 ÷ 50 = 0,4.",
        "N sortie = 1 500 × 0,4. La roue menée, plus grande, tourne moins vite que le pignon."
      ],
      construire:function(zone){
        var ZMENANT = 20, ZMENE = 50, NE = 1500;   // SOLUTION : 1500 × 20 / 50 = 600 tr/min
        function roue(cx, cy, z, classe, duree, inverse){
          var rp = 2 * z, ra = rp + 4, rr = rp - 5, pas = 2 * Math.PI / z, pts = [];
          for(var i = 0; i < z; i++){
            var a = i * pas;
            [[rr, a], [ra, a + .22 * pas], [ra, a + .5 * pas], [rr, a + .72 * pas]].forEach(function(p){
              pts.push((cx + p[0] * Math.cos(p[1])).toFixed(1) + "," + (cy + p[0] * Math.sin(p[1])).toFixed(1));
            });
          }
          var g = s("g", { class:"tourne" + (inverse ? " inverse" : "") });
          g.style.animationDuration = duree + "s";
          g.appendChild(s("polygon", { points:pts.join(" "), class:"roue " + classe }));
          g.appendChild(s("circle", { cx:cx, cy:cy, r:Math.max(8, rp * .22), class:"moyeu" }));
          g.appendChild(s("line", { x1:cx, y1:cy, x2:cx + rp * .7, y2:cy, stroke:"#8794a5", "stroke-width":2 }));
          return g;
        }
        var svg = s("svg", { viewBox:"0 0 380 290", class:"svg-schema", role:"img", "aria-label":"Pignon menant de 20 dents engrené avec une roue menée de 50 dents" });
        svg.appendChild(roue(90, 130, ZMENANT, "menant", 3, false));
        svg.appendChild(roue(232, 130, ZMENE, "menee", 3 * ZMENE / ZMENANT, true));
        svg.appendChild(s("text", { x:8, y:266, class:"txt-svg" }, "Menant : Z = " + ZMENANT));
        svg.appendChild(s("text", { x:8, y:284, class:"txt-svg petit" }, "N entrée = 1 500 tr/min"));
        svg.appendChild(s("text", { x:372, y:266, class:"txt-svg", "text-anchor":"end" }, "Mené : Z = " + ZMENE));
        svg.appendChild(s("text", { x:372, y:284, class:"txt-svg petit", "text-anchor":"end" }, "N sortie = ?"));
        var champ = h("input", { id:"s8-n", type:"text", inputmode:"decimal", autocomplete:"off" });
        zone.appendChild(h("div", { class:"grille-2" },
          h("div", { class:"engrenages-zone" }, svg),
          h("div", null,
            h("div", { class:"donnees" }, h("div", null, "N entrée = " + NE.toLocaleString("fr-FR") + " tr/min"), h("div", null, "Z menant = " + ZMENANT + " dents"), h("div", null, "Z mené = " + ZMENE + " dents")),
            h("div", { class:"champ" }, h("label", { for:"s8-n" }, "N sortie"), h("div", null, champ, h("span", { class:"unite" }, "tr/min"))))));
        return { verifier:function(){
          var n = nombre(champ.value);
          if(isNaN(n)) return { ok:false, message:"Saisissez une vitesse (un nombre, en tr/min)." };
          if(egal(n, NE * ZMENANT / ZMENE)) return { ok:true, message:"600 tr/min : la pompe redémarre." };
          if(egal(n, NE * ZMENE / ZMENANT)) return { ok:false, message:"Vous avez inversé le rapport : la grande roue doit tourner moins vite que le pignon." };
          return { ok:false, message:"Ce n'est pas la bonne vitesse de sortie." };
        } };
      }
    },

    /* ---------- Voiture 9 : aire et puissance ---------- */
    {
      titre:"Le toit solaire",
      lieu:"Dernière voiture avant le terminus ! Sur son toit, un panneau photovoltaïque en forme de trapèze alimente l'éclairage de secours. Il faut connaître sa puissance pour le remettre en service.",
      consigne:"1. Choisissez la <b>formule d'aire</b> qui convient. 2. Calculez l'<b>aire</b> du panneau. 3. Calculez sa <b>puissance</b> avec <b>P = aire × puissance surfacique</b>.",
      indices:[
        "L'aire d'un trapèze vaut (grande base + petite base) × hauteur ÷ 2.",
        "Aire = (3 + 2) × 1,2 ÷ 2 = 3 m². Puis P = 3 × 150."
      ],
      construire:function(zone){
        var GB = 3, PB = 2, HT = 1.2, PS = 150;   // SOLUTION : aire = 3 m², P = 450 W
        var svg = s("svg", { viewBox:"0 0 360 220", class:"svg-schema", role:"img", "aria-label":"Panneau en trapèze : grande base 3 m, petite base 2 m, hauteur 1,2 m" });
        svg.appendChild(s("polygon", { points:"40,170 320,170 273,60 87,60", class:"forme" }));
        svg.appendChild(s("line", { x1:40, y1:194, x2:320, y2:194, class:"cote" }));
        svg.appendChild(s("text", { x:180, y:214, class:"txt-svg", "text-anchor":"middle" }, "grande base = 3 m"));
        svg.appendChild(s("line", { x1:87, y1:40, x2:273, y2:40, class:"cote" }));
        svg.appendChild(s("text", { x:180, y:32, class:"txt-svg", "text-anchor":"middle" }, "petite base = 2 m"));
        svg.appendChild(s("line", { x1:180, y1:60, x2:180, y2:170, class:"cote", "stroke-dasharray":"5 4" }));
        svg.appendChild(s("text", { x:188, y:120, class:"txt-svg" }, "h = 1,2 m"));
        var formules = [
          { id:"rect", nom:"Rectangle", f:"L × l" }, { id:"tri", nom:"Triangle", f:"b × h ÷ 2" },
          { id:"trap", nom:"Trapèze", f:"(B + b) × h ÷ 2" }, { id:"disque", nom:"Disque", f:"π × R²" } ];
        var choix = null, bf = [];
        var grille = h("div", { class:"formules" });
        formules.forEach(function(f){
          var b = h("button", { class:"formule", type:"button", "aria-pressed":"false", onclick:function(){
            choix = f.id; bf.forEach(function(x){ x.setAttribute("aria-pressed", String(x === b)); });
          } }, h("b", null, f.nom), h("code", null, f.f));
          bf.push(b); grille.appendChild(b);
        });
        var cAire = h("input", { id:"s9-aire", type:"text", inputmode:"decimal", autocomplete:"off" });
        var cP = h("input", { id:"s9-p", type:"text", inputmode:"decimal", autocomplete:"off" });
        zone.appendChild(h("div", { class:"grille-2" },
          h("div", { class:"engrenages-zone" }, svg),
          h("div", null,
            h("div", { class:"donnees" }, "Puissance surfacique du panneau : " + PS + " W/m²"),
            grille,
            h("div", { class:"champ" }, h("label", { for:"s9-aire" }, "Aire du panneau"), h("div", null, cAire, h("span", { class:"unite" }, "m²"))),
            h("div", { class:"champ" }, h("label", { for:"s9-p" }, "Puissance du panneau"), h("div", null, cP, h("span", { class:"unite" }, "W"))))));
        return { verifier:function(){
          var aire = (GB + PB) * HT / 2, a = nombre(cAire.value), p = nombre(cP.value);
          if(choix !== "trap") return { ok:false, message:choix ? "Ce n'est pas la bonne formule pour cette forme." : "Choisissez d'abord une formule d'aire." };
          if(!egal(a, aire)) return { ok:false, message:"La formule est la bonne, mais l'aire calculée n'est pas juste." };
          if(!egal(p, aire * PS)) return { ok:false, message:"L'aire est juste, mais pas la puissance." };
          return { ok:true, message:"3 m² × 150 W/m² = 450 W : l'éclairage de secours se rallume." };
        } };
      }
    }
  ];

  /* ======================================================================
     3. Le moteur du jeu
     ====================================================================== */
  var NB = SALLES.length;
  var stockage = window.EscapeStockage;
  var racine, zoneVoitures, texteProgression;

  // État sauvegardé : salle = indice de la salle en cours (NB = parcours terminé)
  var etat = { version:1, nb:NB, commence:false, salle:0, validees:[], debut:null, fin:null };

  function sauver(){ try{ stockage.sauver(etat); }catch(e){} }

  function majProgression(){
    zoneVoitures.innerHTML = "";
    for(var i = 0; i < NB; i++){
      var classe = etat.validees.indexOf(i) >= 0 ? "voiture faite" : (etat.commence && i === etat.salle ? "voiture actuelle" : "voiture");
      zoneVoitures.appendChild(h("span", { class:classe, title:"Voiture " + (i + 1) }));
    }
    var n = etat.salle >= NB ? NB : (etat.commence ? etat.salle + 1 : 0);
    texteProgression.textContent = etat.salle >= NB ? "Terminus 9/9" : (etat.commence ? "Voiture " + n + "/" + NB : "Quai · 0/" + NB);
  }

  function vider(){ racine.innerHTML = ""; window.scrollTo(0, 0); }

  function ecranAccueil(){
    vider(); majProgression();
    var enCours = etat.commence && etat.salle > 0 && etat.salle < NB;
    var termine = etat.salle >= NB;
    var memoire = stockage.mode === "scorm"
      ? "Votre progression est enregistrée dans ELEA : vous pouvez reprendre plus tard, même sur un autre ordinateur, en vous reconnectant avec votre compte."
      : "Votre progression est enregistrée dans ce navigateur, sur cet ordinateur : si vous rechargez la page, vous reprendrez où vous en étiez.";
    var actions = h("div", { class:"actions" });
    if(enCours){
      actions.appendChild(h("button", { class:"btn btn-principal", type:"button", onclick:function(){ ecranSalle(etat.salle); } }, "Reprendre à la voiture " + (etat.salle + 1)));
      actions.appendChild(h("button", { class:"btn btn-discret", type:"button", onclick:recommencer }, "Recommencer depuis le début"));
    } else if(termine){
      actions.appendChild(h("button", { class:"btn btn-principal", type:"button", onclick:ecranFin }, "Revoir l'arrivée"));
      actions.appendChild(h("button", { class:"btn btn-discret", type:"button", onclick:recommencer }, "Refaire le parcours"));
    } else {
      actions.appendChild(h("button", { class:"btn btn-principal", type:"button", onclick:function(){
        etat.commence = true; etat.salle = 0; etat.debut = etat.debut || Date.now(); sauver(); ecranSalle(0);
      } }, "Monter dans le train"));
    }
    racine.appendChild(h("section", { class:"carte" },
      h("span", { class:"etiquette" }, "Quai n° 9 · départ imminent"),
      h("h1", null, "Le dernier train avant les vacances"),
      h("p", { class:"intro" }, "Le dernier train de l'année est à quai, mais toutes ses portes sont verrouillées. Pour atteindre le terminus, il faut traverser les neuf voitures une par une, en résolvant l'énigme qui bloque chacune d'elles."),
      h("div", { class:"billet", "aria-label":"Votre billet" },
        h("span", null, "Départ"), h("span", null, "Lycée"),
        h("span", null, "Arrivée"), h("span", null, "Vacances"),
        h("span", null, "Voitures à traverser"), h("span", null, "9"),
        h("span", null, "Durée du trajet"), h("span", null, "environ 2 h")),
      h("h2", null, "Les règles du voyage"),
      h("ul", { class:"regles" },
        regle("1", "Le parcours est linéaire : une voiture ne s'ouvre que lorsque vous avez résolu celle d'avant."),
        regle("2", "Chaque voiture a un bouton « Indice » : deux indices progressifs, sans pénalité. Essayez d'abord sans !"),
        regle("3", "Aucune notion nouvelle : tout ce dont vous avez besoin a été vu cette année. Brouillon et calculatrice sont les bienvenus."),
        regle("4", "Seul ou en binôme : discutez, argumentez, vérifiez vos calculs avant de valider."),
        regle("5", memoire)),
      actions));
  }
  function regle(n, txt){ return h("li", null, h("span", { class:"puce" }, n), h("span", null, txt)); }

  function recommencer(){
    if(!confirm("Recommencer le parcours depuis la voiture 1 ? Votre progression actuelle sera effacée.")) return;
    etat = { version:1, nb:NB, commence:true, salle:0, validees:[], debut:Date.now(), fin:null };
    sauver();
    ecranSalle(0);
  }

  function ecranSalle(i){
    vider(); etat.salle = i; majProgression();
    var salle = SALLES[i];
    var zone = h("div");
    var retour = h("div", { class:"retour", role:"status", "aria-live":"polite" });
    var zoneIndices = h("div");
    var nbIndices = 0;
    var bIndice = h("button", { class:"btn btn-discret", type:"button" }, "Indice (1/2)");
    bIndice.addEventListener("click", function(){
      if(nbIndices >= salle.indices.length) return;
      zoneIndices.appendChild(h("div", { class:"indice" }, h("b", null, "Indice " + (nbIndices + 1) + " : "), salle.indices[nbIndices]));
      nbIndices++;
      if(nbIndices >= salle.indices.length){ bIndice.disabled = true; bIndice.textContent = "Plus d'indice"; }
      else bIndice.textContent = "Indice (" + (nbIndices + 1) + "/" + salle.indices.length + ")";
    });
    var bValider = h("button", { class:"btn btn-principal", type:"button" }, "Valider");
    var actions = h("div", { class:"actions" }, bValider, bIndice);
    var carte = h("section", { class:"carte" },
      h("span", { class:"etiquette" }, "Voiture " + (i + 1) + " / " + NB),
      h("h2", null, salle.titre),
      h("p", { class:"intro" }, salle.lieu),
      h("div", { class:"consigne", html:salle.consigne }),
      zone, actions, retour, zoneIndices);
    racine.appendChild(carte);
    var interaction = salle.construire(zone);

    bValider.addEventListener("click", function(){
      var r = interaction.verifier();
      retour.className = "retour";
      void retour.offsetWidth;                         // relance l'animation d'erreur
      retour.className = "retour " + (r.ok ? "ok" : "ko");
      retour.textContent = r.message;
      if(!r.ok) return;
      if(etat.validees.indexOf(i) < 0) etat.validees.push(i);
      etat.salle = i + 1;
      if(etat.salle >= NB) etat.fin = Date.now();
      sauver();
      majProgression();
      bValider.disabled = true;
      bIndice.disabled = true;
      var derniere = i + 1 >= NB;
      var suite = h("button", { class:"btn btn-vert", type:"button", onclick:function(){ derniere ? ecranFin() : ecranSalle(i + 1); } },
        derniere ? "Descendre au terminus" : "Passer dans la voiture " + (i + 2) + " →");
      carte.appendChild(h("div", { class:"porte-ouverte" }, h("span", { class:"signal" }),
        h("p", null, derniere ? "Toutes les voitures sont ouvertes !" : "Voie libre : la porte de la voiture " + (i + 2) + " est déverrouillée."), suite));
      suite.focus();
    });
  }

  function ecranFin(){
    vider(); etat.salle = NB; majProgression();
    var duree = etat.debut && etat.fin ? Math.round((etat.fin - etat.debut) / 60000) : null;
    racine.appendChild(h("section", { class:"carte" },
      h("span", { class:"etiquette" }, "Terminus"),
      h("h1", null, "Bravo, vous êtes arrivés !"),
      h("p", { class:"intro" }, "Les neuf voitures sont ouvertes : logique, codage, chaînes d'information et d'énergie, cycle de vie, rentabilité, régulation, engrenages et aires. Toute l'année défile derrière vous comme un paysage."),
      h("div", { class:"billet" },
        h("span", null, "Voitures traversées"), h("span", null, NB + " / " + NB),
        duree !== null && duree < 600 ? h("span", null, "Temps de trajet") : null,
        duree !== null && duree < 600 ? h("span", null, duree + " min") : null,
        h("span", null, "Destination"), h("span", null, "Vacances")),
      h("h2", null, "Bonnes vacances, rendez-vous à la rentrée !"),
      h("div", { class:"actions" }, h("button", { class:"btn btn-discret", type:"button", onclick:recommencer }, "Refaire le parcours"))));
  }

  function demarrer(sauve){
    if(sauve && typeof sauve === "object" && Array.isArray(sauve.validees)){
      etat.commence = !!sauve.commence;
      etat.salle = Math.max(0, Math.min(NB, sauve.salle | 0));
      etat.validees = sauve.validees.filter(function(n){ return n >= 0 && n < NB; });
      etat.debut = sauve.debut || null;
      etat.fin = sauve.fin || null;
    }
    ecranAccueil();
  }

  // Construction de la page
  function init(){
    texteProgression = h("span", { class:"progression-texte" });
    zoneVoitures = h("div", { class:"voitures", "aria-hidden":"true" });
    document.body.appendChild(h("header", { class:"tableau" },
      h("div", { class:"tableau-int" },
        h("span", { class:"titre-jeu" }, "Le dernier train", h("small", null, "révisions Terminale STI2D")),
        h("div", { class:"progression", role:"status", "aria-live":"polite" }, texteProgression, zoneVoitures))));
    racine = h("main");
    document.body.appendChild(racine);
    // enregistre aussi en quittant la page (fermeture d'onglet, rechargement…)
    window.addEventListener("pagehide", function(){ sauver(); if(stockage.fermer) try{ stockage.fermer(etat); }catch(e){} });
    Promise.resolve(stockage.charger()).then(demarrer, function(){ demarrer(null); });
  }

  // Accès pour les tests et le débogage (ne sert pas au jeu lui-même)
  window.EscapeJeu = { salles:SALLES, etat:function(){ return etat; } };

  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
