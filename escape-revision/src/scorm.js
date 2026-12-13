/* ==========================================================================
   Liaison SCORM 1.2 (Moodle / ELEA)

   - Recherche de l'API SCORM 1.2 (objet window.API) en remontant les fenêtres
     parentes (window.parent), puis la fenêtre qui a ouvert la page (window.opener).
   - À l'ouverture : LMSInitialize, puis lecture de cmi.suspend_data (progression
     enregistrée en JSON : voiture en cours + voitures validées).
   - À chaque voiture validée et en quittant la page : écriture de cmi.suspend_data,
     de cmi.core.lesson_status (« incomplete » puis « completed » à la fin), LMSCommit.
   - Aucune note n'est envoyée : seulement la complétion.
   - Si aucune API n'est trouvée (page ouverte hors de Moodle), on utilise
     automatiquement la sauvegarde locale (localStorage), sans erreur.

   Ce fichier doit être chargé APRÈS stockage-local.js et AVANT jeu.js.
   ========================================================================== */
(function(){
  "use strict";

  // Recherche standard de l'API SCORM 1.2 dans une fenêtre et ses parents
  function chercherAPI(fenetre){
    var essais = 0;
    try{
      while(fenetre && !fenetre.API && fenetre.parent && fenetre.parent !== fenetre && essais < 10){
        essais++;
        fenetre = fenetre.parent;
      }
      return fenetre && fenetre.API ? fenetre.API : null;
    }catch(e){
      return null;   // fenêtre d'un autre domaine : inaccessible
    }
  }
  function trouverAPI(){
    var api = chercherAPI(window);
    try{ if(!api && window.opener) api = chercherAPI(window.opener); }catch(e){}
    try{ if(!api && window.top && window.top.opener) api = chercherAPI(window.top.opener); }catch(e){}
    return api;
  }

  var api = trouverAPI();
  if(!api){
    window.EscapeStockage = window.EscapeStockageLocal;   // hors Moodle : sauvegarde locale
    return;
  }

  var initialise = false, termine = false;
  try{ initialise = String(api.LMSInitialize("")) === "true"; }catch(e){ initialise = false; }
  if(!initialise){
    window.EscapeStockage = window.EscapeStockageLocal;   // l'API ne répond pas : sauvegarde locale
    return;
  }

  function lire(cle){ try{ return String(api.LMSGetValue(cle) || ""); }catch(e){ return ""; } }
  function ecrire(cle, valeur){ try{ api.LMSSetValue(cle, valeur); }catch(e){} }

  // Première ouverture : le statut passe de « not attempted » à « incomplete »
  var statut = lire("cmi.core.lesson_status");
  if(statut === "" || statut === "not attempted") ecrire("cmi.core.lesson_status", "incomplete");

  window.EscapeStockage = {
    mode:"scorm",
    charger:function(){
      var t = lire("cmi.suspend_data");
      try{ return Promise.resolve(t ? JSON.parse(t) : null); }catch(e){ return Promise.resolve(null); }
    },
    sauver:function(etat){
      if(termine) return;
      ecrire("cmi.suspend_data", JSON.stringify(etat));
      var nb = etat.nb || 9;
      var fini = etat.salle >= nb && etat.validees.length >= nb;
      // une fois « completed », on ne redescend pas à « incomplete » (même si l'élève refait le parcours)
      var actuel = lire("cmi.core.lesson_status");
      ecrire("cmi.core.lesson_status", fini || actuel === "completed" ? "completed" : "incomplete");
      ecrire("cmi.core.exit", "suspend");   // demande à Moodle de garder la progression pour la prochaine ouverture
      try{ api.LMSCommit(""); }catch(e){}
    },
    fermer:function(etat){
      if(termine) return;
      this.sauver(etat);
      termine = true;
      try{ api.LMSFinish(""); }catch(e){}
    }
  };
})();
