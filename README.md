# STI2D · Saint-Joseph Vannes

Site statique hébergé avec **GitHub Pages** : une page d'accueil (`index.html`) qui renvoie vers plusieurs pages HTML.

## Structure

```
index.html          → page d'accueil (liste des pages par catégorie)
style.css           → styles propres à l'accueil
assets/theme.css    → charte graphique commune (couleurs, polices, menu, boutons)
assets/fonts/       → polices Archivo et DM Mono (hébergées dans le site)
assets/blockly/     → éditeur de blocs Blockly (copie locale, licence Apache 2.0)
pages/pyodide/      → Python dans le navigateur (copie locale de Pyodide)
pages/py-runtime.js → moteur Python commun (exécution, erreurs en français, mode test)
pages/              → les pages HTML (activités et outils)
.nojekyll           → indique à GitHub Pages de servir les fichiers tels quels
```

Couleurs des catégories (définies dans `assets/theme.css`) : 1re en corail, Terminale en turquoise, Outils en bleu lavande.
Dans une page, la catégorie se choisit avec la classe de la balise `<html>` : `cat-1re`, `cat-term` ou `cat-outils`.

## Ajouter une page

1. Placez votre fichier `.html` dans `pages/`.
2. Dans `index.html`, dans la bonne catégorie (1re IT/I2D, Terminale 2I2D ou Outils), copiez un bloc `<a class="carte">…</a>` et adaptez `href`, le titre et la description.
3. (Optionnel) Ajoutez en haut de votre page un lien de retour :
   `<a class="retour" href="../index.html">← Retour à l'accueil</a>`

## Mise en ligne

Dans le dépôt GitHub : **Settings → Pages → Build and deployment**
- Source : *Deploy from a branch*
- Branche : `main`, dossier `/ (root)`

Le site sera ensuite accessible à l'adresse `https://<votre-nom>.github.io/Site-STI/`.

## TP Nombre mystère : vue Python des blocs

Par défaut, la page `pages/nombre-mystere.html` affiche à côté des blocs l'organigramme et le pseudo-code, mais **pas le Python** (qui donnerait la réponse de l'activité 4).
Pour l'afficher (correction, palier +), ajouter `?python=1` à l'adresse :
`https://n-ciferri.github.io/Site-STI/pages/nombre-mystere.html?python=1`

## Mise à jour des fichiers JavaScript / CSS

Les pages chargent leurs scripts et feuilles de style avec un numéro de version (par exemple `py-runtime.js?v=20261028`).
Après une modification d'un fichier `.js` ou `.css`, changer ce numéro dans les pages concernées : les navigateurs des élèves prendront alors la nouvelle version au lieu de celle gardée en cache.

## Escape game « Le dernier train »

Sources dans `escape-revision/src/`, construction avec `python3 escape-revision/build.py`.
Produit la page autonome `pages/le-dernier-train.html` et le paquetage SCORM `escape-revision/dist/le-dernier-train-scorm.zip` (pour ELEA).
Mode d'emploi complet : `escape-revision/README.md`.
