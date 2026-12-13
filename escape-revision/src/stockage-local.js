/* ==========================================================================
   Sauvegarde locale (page autonome, et repli du paquetage SCORM hors Moodle)

   La progression (voiture atteinte, voitures validées) est enregistrée dans le
   localStorage du navigateur.

   LIMITE IMPORTANTE : le localStorage appartient à UN navigateur sur UN ordinateur.
   Si l'élève change de poste, de navigateur, utilise une navigation privée ou si
   le poste est réinitialisé, la progression ne le suit PAS : il repart de la
   voiture 1. Seule la version SCORM importée dans ELEA (Moodle) permet de
   reprendre sur n'importe quel poste, en se reconnectant avec son compte.
   ========================================================================== */
window.EscapeStockageLocal = (function(){
  "use strict";
  var CLE = "escape-dernier-train-sti2d-v1";
  return {
    mode:"local",
    charger:function(){
      try{
        var t = window.localStorage.getItem(CLE);
        return Promise.resolve(t ? JSON.parse(t) : null);
      }catch(e){
        return Promise.resolve(null);   // stockage indisponible (navigation privée stricte…) : on joue sans sauvegarde
      }
    },
    sauver:function(etat){
      try{ window.localStorage.setItem(CLE, JSON.stringify(etat)); }catch(e){}
    },
    fermer:function(){}
  };
})();
window.EscapeStockage = window.EscapeStockage || window.EscapeStockageLocal;
