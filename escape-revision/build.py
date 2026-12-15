#!/usr/bin/env python3
"""Construit les deux livrables de l'escape game « Le dernier train » à partir de src/.

    python3 escape-revision/build.py

Produit :
  1. pages/le-dernier-train.html
       page du site (menu, en-tête et pied de page du site autour du jeu, gabarit src/page-site.html),
       CSS, JS et images du jeu intégrés, sauvegarde en localStorage ;
  2. escape-revision/dist/scorm/            (index.html + imsmanifest.xml)
     escape-revision/dist/le-dernier-train-scorm.zip
       paquetage SCORM 1.2 à importer dans ELEA / Moodle (repli localStorage hors Moodle).

Le contenu du jeu (src/jeu.js) est le même dans les deux livrables : seule la sauvegarde change.
Aucune dépendance : bibliothèque standard de Python uniquement.
"""
import base64
import json
import pathlib
import zipfile

ICI = pathlib.Path(__file__).resolve().parent
SRC = ICI / "src"
DIST = ICI / "dist"
SITE = ICI.parent

TITRE = "Le dernier train · révisions Terminale STI2D"


def lire(nom):
    return (SRC / nom).read_text(encoding="utf-8")


def script(code):
    # un « </script> » dans le code fermerait la balise trop tôt
    assert "</script" not in code.lower(), "« </script> » interdit dans les fichiers JS"
    return "<script>\n" + code.rstrip() + "\n</script>"


def images():
    # décors (src/img/*.webp) intégrés dans la page : le fichier reste autonome et fonctionne hors ligne
    donnees = {f.stem: "data:image/webp;base64," + base64.b64encode(f.read_bytes()).decode("ascii")
               for f in sorted((SRC / "img").glob("*.webp"))}
    return "window.EscapeImages = " + json.dumps(donnees) + ";"


def page(scripts, modele="page.html"):
    modele = lire(modele)
    css = lire("jeu.css")
    codes = [images()] + [lire(n) for n in scripts]
    return modele.replace("/*CSS*/", css.rstrip()).replace("/*SCRIPTS*/", "\n".join(script(c) for c in codes))


MANIFEST = """<?xml version="1.0" encoding="UTF-8"?>
<!-- Paquetage SCORM 1.2 : un seul SCO (index.html). Généré par escape-revision/build.py -->
<manifest identifier="le-dernier-train-sti2d" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="org-dernier-train">
    <organization identifier="org-dernier-train">
      <title>{titre}</title>
      <item identifier="item-dernier-train" identifierref="res-dernier-train" isvisible="true">
        <title>{titre}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="res-dernier-train" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html"/>
    </resource>
  </resources>
</manifest>
""".format(titre=TITRE.replace("&", "&amp;"))


def main():
    # 1. page autonome : sauvegarde locale uniquement
    autonome = page(["stockage-local.js", "jeu.js"], "page-site.html")
    sortie1 = SITE / "pages" / "le-dernier-train.html"
    sortie1.write_text(autonome, encoding="utf-8")

    # 2. paquetage SCORM : liaison SCORM (+ repli local) avant le jeu
    scorm = page(["stockage-local.js", "scorm.js", "jeu.js"])
    dossier = DIST / "scorm"
    dossier.mkdir(parents=True, exist_ok=True)
    (dossier / "index.html").write_text(scorm, encoding="utf-8")
    (dossier / "imsmanifest.xml").write_text(MANIFEST, encoding="utf-8")

    zip_chemin = DIST / "le-dernier-train-scorm.zip"
    with zipfile.ZipFile(zip_chemin, "w", zipfile.ZIP_DEFLATED) as z:
        for nom in ("imsmanifest.xml", "index.html"):   # le manifeste doit être à la racine du zip
            info = zipfile.ZipInfo(nom, date_time=(2026, 12, 1, 0, 0, 0))   # date fixe : zip identique à chaque construction
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, (dossier / nom).read_bytes())

    for f in (sortie1, dossier / "index.html", dossier / "imsmanifest.xml", zip_chemin):
        print("{:>8} octets  {}".format(f.stat().st_size, f.relative_to(SITE)))


if __name__ == "__main__":
    main()
