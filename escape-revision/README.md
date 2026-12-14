# Le dernier train : escape game de révision (Terminale STI2D)

Parcours de révision ludique d'environ 2 h, en individuel ou en binôme sur poste informatique.
Neuf « voitures » à traverser dans l'ordre, chacune bloquée par une énigme sur une notion de l'année :

| Voiture | Notion | Mécanique |
|---|---|---|
| 1 | Logique combinatoire : S = (A OU B) ET (NON C) | interrupteurs cliquables, schéma en direct |
| 2 | Hexadécimal → décimal → ASCII | saisie + cadenas à lettre |
| 3 | Chaîne d'information : capteurs, actionneurs | association cliquable + glisser-déposer |
| 4 | Chaîne d'énergie : Alimenter, Distribuer, Convertir, Transmettre, Stocker | glisser-déposer sur un schéma |
| 5 | Analyse de cycle de vie | liste à remettre dans l'ordre |
| 6 | Retour sur investissement | cadenas à molettes |
| 7 | Régulation tout ou rien à hystérésis, boucle fermée | curseur, courbe en direct, questions |
| 8 | Engrenages : N sortie = N entrée × (Z menant ÷ Z mené) | engrenages animés + saisie |
| 9 | Aire d'un trapèze puis puissance = aire × puissance surfacique | choix de formule + saisies |

Chaque voiture a deux indices progressifs, un retour immédiat (message vert ou rouge) et une seule bonne réponse.
Tout fonctionne hors ligne : aucun fichier extérieur, aucun son.

## Les deux versions

| Version | Fichier | Sauvegarde de la progression |
|---|---|---|
| **Page autonome** | `pages/le-dernier-train.html` (un seul fichier) | dans le navigateur (localStorage) |
| **Paquetage SCORM 1.2** | `escape-revision/dist/le-dernier-train-scorm.zip` | dans ELEA (Moodle), sinon dans le navigateur |

Les deux versions sont construites à partir des **mêmes sources** (dossier `src/`) : le contenu des salles et la vérification des réponses sont écrits une seule fois, dans `src/jeu.js`.

### Ce que permet chaque version pour reprendre une partie

- **Page autonome :** si l'élève recharge la page ou la rouvre plus tard **sur le même ordinateur et le même navigateur**, il reprend à la voiture où il s'était arrêté.
  En revanche, **changer de poste ne permet pas de reprendre** (ni changer de navigateur, ni la navigation privée, ni un poste réinitialisé) : la sauvegarde reste dans le navigateur de l'ordinateur utilisé.
- **SCORM dans ELEA :** la progression est enregistrée **par Moodle, dans le compte de l'élève**. L'élève peut reprendre **sur n'importe quel poste**, à condition de **se reconnecter à ELEA avec son propre compte** et de rouvrir l'activité.
  C'est la seule façon de reprendre d'un poste à l'autre.

## 1. Mettre en ligne et partager la page autonome

La page est déjà sur le site, dans la catégorie Terminale :
**https://n-ciferri.github.io/Site-STI/pages/le-dernier-train.html**

- Pour en faire un lien depuis une autre page du site : `<a href="pages/le-dernier-train.html">Le dernier train</a>` (depuis l'accueil) ou `<a href="le-dernier-train.html">` (depuis une page du dossier `pages/`).
- Comme c'est un fichier unique, on peut aussi le copier ailleurs (clé USB, autre site, ENT) et l'ouvrir d'un double clic : il fonctionne sans connexion.
  Lien de téléchargement direct : https://github.com/N-Ciferri/Site-STI/raw/main/pages/le-dernier-train.html

## 2. Importer le paquetage SCORM dans ELEA

1. Récupérer le fichier zip : **https://n-ciferri.github.io/Site-STI/escape-revision/dist/le-dernier-train-scorm.zip**
   Si le site est indisponible, le même fichier se télécharge directement depuis le dépôt :
   https://github.com/N-Ciferri/Site-STI/raw/main/escape-revision/dist/le-dernier-train-scorm.zip
   **Ne pas le décompresser.**
2. Dans le cours ELEA, activer le mode édition, puis **Ajouter une activité ou une ressource > Paquetage SCORM**.
3. Donner un nom à l'activité et déposer le fichier zip dans la zone **Paquetage**.
4. Réglages conseillés (leur nom exact peut varier selon la version de Moodle) :
   - **Affichage** : « Page actuelle » ou « Nouvelle fenêtre », au choix ;
   - **Tentatives** : laisser les tentatives illimitées et **ne pas forcer de nouvelle tentative**, pour que l'élève retrouve sa progression ;
   - **Achèvement d'activité** : « Statut requis : terminé » (le jeu envoie « completed » quand la voiture 9 est validée).
5. Enregistrer. Aucune note n'est transmise : seule la complétion (en cours / terminé) remonte dans ELEA.

Détail technique : le paquetage contient `imsmanifest.xml` (un seul SCO, `index.html`) et `index.html` (le jeu, CSS et JS intégrés).
Le jeu cherche l'API SCORM 1.2 (`window.API`) dans les fenêtres parentes, appelle `LMSInitialize`, relit `cmi.suspend_data`, puis à chaque voiture validée et en quittant la page écrit `cmi.suspend_data`, `cmi.core.lesson_status` (« incomplete » puis « completed ») et appelle `LMSCommit`. Hors de Moodle, il utilise le navigateur, sans erreur.

## 3. Modifier le jeu

1. Modifier les fichiers du dossier `escape-revision/src/` :
   - `jeu.js` : textes, indices, valeurs numériques et réponses de chaque voiture (chercher « SOLUTION ») ;
   - `jeu.css` : apparence ;
   - `scorm.js`, `stockage-local.js` : sauvegarde (normalement rien à changer).
2. Reconstruire les deux versions : `python3 escape-revision/build.py`
   (Python 3, sans aucune installation). Cela régénère la page autonome, le dossier `dist/scorm/` et le zip.
3. Réimporter le nouveau zip dans ELEA si besoin (dans les réglages de l'activité SCORM existante).

Ne pas modifier directement `pages/le-dernier-train.html` ni `dist/` : ils sont écrasés à chaque construction.

## Réponses (pour l'enseignant)

| Voiture | Réponse |
|---|---|
| 1 | A = 1, B = 0, C = 0 |
| 2 | 4E = 78 → « N » |
| 3 | interrupteur → appui, LDR → luminosité, PIR → présence, température → température, RFID → identifiant ; LED → lumière, buzzer → son, servomoteur → angle précis, moteur → rotation continue, électroaimant → attirer ; chaîne : RFID → microcontrôleur → électroaimant |
| 4 | Alimenter → Distribuer → Convertir → Transmettre, Stocker en dérivation |
| 5 | extraction → production → distribution → utilisation → fin de vie |
| 6 | 4 200 ÷ 700 = 6 ans = **72** mois |
| 7 | chauffage **éteint** ; **boucle fermée** |
| 8 | 1 500 × 20 ÷ 50 = **600** tr/min |
| 9 | trapèze ; aire = (3 + 2) × 1,2 ÷ 2 = **3** m² ; P = 3 × 150 = **450** W |

Les réponses sont vérifiées dans le navigateur : un élève qui sait lire le code source de la page pourrait les trouver. Pour une séance de révision, cela ne pose en général pas de problème.
