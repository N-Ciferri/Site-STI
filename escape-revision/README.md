# Le dernier train : escape game de révision (Terminale STI2D)

Escape game de révision en « pointer-cliquer », dans l'esprit des escape games Genially, à jouer seul ou en binôme sur un ordinateur (environ 1 h 15 à 1 h 45).
Scénario : les élèves se réveillent dans un train de nuit lancé vers une voie fermée. Il faut traverser les voitures jusqu'à la cabine de conduite pour tirer le frein d'urgence.

Chaque voiture est une scène illustrée. On y fouille le décor, on ramasse des objets (inventaire) pour les utiliser ailleurs, et on ouvre des cadenas, un coffre, des armoires… Les portes restent ouvertes : on peut revenir en arrière chercher un objet oublié.
Certaines énigmes ne demandent que de l'observation, d'autres une notion de l'année :

| Voiture | Énigmes | Notion |
|---|---|---|
| 1 · Couchettes | cadenas à 3 couleurs (chiffres cachés dans le décor), tournevis, boîtier de la porte à recâbler | logique combinatoire : S = (A OU B) ET (NON C) |
| 2 · Bar | ticket de caisse en hexadécimal → cadenas à lettres du réfrigérateur ; fusible à remettre dans l'armoire | hexadécimal → décimal → ASCII ; chaîne d'énergie |
| 3 · Bureau du contrôleur | documents à recouper → code du coffre ; programme Python épinglé au mur → code du tiroir (badge) ; lecteur de badge à reconstruire | retour sur investissement ; algorithmique (boucle, condition) ; chaîne d'information |
| 4 · Fourgon | scène dans le noir, à explorer à la lampe torche ; étiquettes de bagages → cadenas de la caisse de pièces ; roues dentées à choisir pour le treuil | engrenages : N sortie = N entrée × (Z menant ÷ Z mené) |
| 5 · Couchettes | sonde à rapporter de la voiture 4, thermostat à régler, simulation de la nuit ; planche à choisir pour réparer la passerelle vers la locomotive | régulation tout ou rien à hystérésis, boucle fermée ; RDM : flexion d'une poutre sur deux appuis, σ = M ÷ (I/v) ≤ Rpe |
| 6 · Cabine | calibre du disjoncteur du compresseur de frein ; mot de passe reconstitué avec les 5 fragments de note cachés dans les voitures | I = P ÷ U, protection d'un circuit (courant consommé ≤ calibre ≤ courant admissible du câble) ; énigme finale |

Mécaniques : objets cliquables dans les scènes, gros plans, glisser-déposer (ou clic sur la pièce puis sur l'emplacement), molettes de cadenas, clavier de coffre, objets d'inventaire à utiliser sur le décor, chronomètre. Au-dessus de la scène, un bandeau regroupe le bouton « ← Retour » (il ferme le gros plan ou la fiche ouverte, sinon il ramène dans la voiture précédente) et l'inventaire. Les messages du jeu s'affichent dans une bulle semi-transparente par-dessus la scène, près de l'endroit cliqué ; elle disparaît au clic suivant. Pour la passerelle, le disjoncteur et le treuil, l'élève doit noter le résultat de son calcul (σ, courant I, rapport de réduction) avant de valider : les messages d'erreur ne donnent pas la réponse, pour qu'on ne puisse pas trouver au hasard. Même principe pour le lecteur de badge (un seul message d'erreur) et le thermostat (plus de repères 19 / 21 °C sur la courbe). Quand on ouvre la valise, le réfrigérateur, le coffre ou le tiroir, on voit l'intérieur : un clic sur un objet visible ramasse tout le contenu.
Trois erreurs d'affilée sur une énigme bloquent le jeu 20 secondes (« signal rouge »). Deux indices par étape : le premier n'est proposé qu'après 3 minutes passées sur l'étape, le second après 6 minutes, et chacun ajoute 2 minutes au chronomètre.
Tout fonctionne hors ligne : les illustrations sont intégrées dans le fichier (aucune image ni bibliothèque à télécharger), aucun son. Les chiffres, inscriptions et changements d'état (porte ouverte, coffre ouvert, dégel…) sont dessinés par-dessus les illustrations, et la plupart des gros plans des énigmes sont dessinés en SVG (quatre d'entre eux ont un fond illustré).

## Les deux versions

| Version | Fichier | Sauvegarde de la progression |
|---|---|---|
| **Page du site** | `pages/le-dernier-train.html` (le jeu dans le menu, l'en-tête et le pied de page du site ; gabarit `src/page-site.html`) | dans le navigateur (localStorage) |
| **Paquetage SCORM 1.2** | `escape-revision/dist/le-dernier-train-scorm.zip` | dans ELEA (Moodle), sinon dans le navigateur |

Les deux versions sont construites à partir des **mêmes sources** (dossier `src/`) : les scènes, les énigmes et la vérification des réponses sont écrits une seule fois, dans `src/jeu.js`.

### Ce que permet chaque version pour reprendre une partie

- **Page autonome :** si l'élève recharge la page ou la rouvre plus tard **sur le même ordinateur et le même navigateur**, il reprend là où il s'était arrêté, avec son inventaire.
  Changer de poste (ou de navigateur, navigation privée, poste réinitialisé) ne reprend pas tout seul : il faut passer par le **code de sauvegarde** ci-dessous.
- **SCORM dans ELEA :** la progression est enregistrée **par Moodle, dans le compte de l'élève**. L'élève peut reprendre **sur n'importe quel poste**, à condition de **se reconnecter à ELEA avec son propre compte** et de rouvrir l'activité. La reprise est exacte, à l'énigme près.

### Code de sauvegarde (dans les deux versions)

Pendant le jeu, le bouton **« Sauvegarder »** (en haut) affiche un code de 8 caractères (par exemple `LB4N-RZJ7`) et propose de **télécharger un petit fichier texte** `le-dernier-train-sauvegarde.txt` qui le contient.
Sur n'importe quel poste, l'écran d'accueil propose **« Charger une sauvegarde »** : on choisit le fichier, ou on tape le code.

- Le code ramène **au début de la voiture la plus avancée atteinte**, avec **tout ce qui s'obtient dans les voitures précédentes** (objets, fragments de note, portes ouvertes). Les énigmes déjà faites dans cette voiture-là sont à refaire.
- Il contient aussi le **temps de jeu** (à la minute) et le **nombre d'indices lus** : recharger un code ne remet pas le chronomètre à zéro.
- Le code est brouillé et vérifié : un code modifié ou mal recopié est refusé. Deux sauvegardes au même endroit donnent des codes différents.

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
   - **Achèvement d'activité** : « Statut requis : terminé » (le jeu envoie « completed » quand le frein d'urgence est tiré).
5. Enregistrer. Aucune note n'est transmise : seule la complétion (en cours / terminé) remonte dans ELEA.

Détail technique : le paquetage contient `imsmanifest.xml` (un seul SCO, `index.html`) et `index.html` (le jeu, avec CSS, JS et images intégrés).
Le jeu cherche l'API SCORM 1.2 (`window.API`) dans les fenêtres parentes, appelle `LMSInitialize`, relit `cmi.suspend_data`, puis à chaque progression (objet ramassé, énigme résolue) et en quittant la page écrit `cmi.suspend_data`, `cmi.core.lesson_status` (« incomplete » puis « completed ») et appelle `LMSCommit`. Hors de Moodle, il utilise le navigateur, sans erreur.

## 3. Modifier le jeu

1. Modifier les fichiers du dossier `escape-revision/src/` :
   - `jeu.js` : dessins, textes, indices, valeurs numériques et réponses de chaque voiture (chercher « SOLUTION ») ;
   - `jeu.css` : apparence ;
   - `img/` : les illustrations des scènes (`voiture1.webp` à `voiture5.webp`, `cabine.webp`, `quai.webp`, `arrivee.webp`, et les fonds des gros plans : `gp-valise`, `gp-logique`, `gp-frigo`, `gp-armoire`, `gp-coffre`, `gp-tiroir`, `gp-caisse`, `gp-treuil`, `gp-thermostat`, `gp-passerelle`, `gp-disjoncteur`, `gp-frein`, `gp-badge`, et l'intérieur des contenants ouverts : `gp-valise-ouverte`, `gp-frigo-ouvert`, `gp-coffre-ouvert`, `gp-tiroir-ouvert`, tous en `.webp`), au format WebP 1600 × 900 (16:9). Pour en remplacer une, garder le même nom et le même cadrage : les zones cliquables de chaque voiture sont placées sur les objets de l'image (coordonnées dans `jeu.js`, sur une scène de 1000 × 560). Les illustrations ne contiennent aucun texte ni chiffre : ceux qui servent aux énigmes sont ajoutés par `jeu.js` ;
   - `scorm.js`, `stockage-local.js` : sauvegarde (normalement rien à changer).
2. Reconstruire les deux versions : `python3 escape-revision/build.py`
   (Python 3, sans aucune installation). Les images de `src/img/` sont intégrées dans le fichier. Cela régénère la page du site, le dossier `dist/scorm/` et le zip.
3. Réimporter le nouveau zip dans ELEA si besoin (dans les réglages de l'activité SCORM existante).

Ne pas modifier directement `pages/le-dernier-train.html` ni `dist/` : ils sont écrasés à chaque construction.

## Solution complète (pour l'enseignant)

| Voiture | Étapes |
|---|---|
| 1 | Ramasser la page de cours (table ASCII) sur la couchette. Valise : rouge 4 (plaque), bleu 7 (oreiller), vert 2 (bouteille) → **472** → tournevis + fragment ● E. Tournevis sur le boîtier de la porte. Boîtier : **OU** (case 1), **NON** (case 2), **ET** (case 3), puis A = 1, B = 0, C = 0. |
| 2 | Ticket de caisse : 47 4C 41 43 45 = 71 76 65 67 69 → **GLACE** → fusible + fragment ★ N. Armoire : fusible dans le porte-fusible ; alimentation → **Alimenter**, batterie → **Stocker**, variateur → **Distribuer**, moteur → **Convertir**, réducteur → **Transmettre**. |
| 3 | 4 200 ÷ (1 100 − 400) = 6 ans ; installation janvier 2026 → coffre **2032** → lampe torche, fragment ■ F. Programme du pense-bête : 100 + 1 − 2 + 9 − 4 + 25 → tiroir **129** → badge. Lecteur : capteur **lecteur RFID**, actionneur **électroaimant**, puis badge sur la zone de lecture. |
| 4 | Étiquettes rouges : petite valise rose 8, valise à roulettes bleue 3, grosse valise marron 5 → caisse **835** (du plus petit au plus grand). Plaques : moteur 1 500 tr/min, tambour 600 tr/min → rapport **r = 0,4** à noter dans le champ, puis roues **20 et 50** (ou 30 et 75). Valise éventrée → sonde. Marque à la craie → fragment ▲ R. |
| 5 | Sonde dans le schéma, seuils **19 °C et 21 °C**, **boucle fermée**, lancer le chauffage. Vitre dégelée → fragment ◆ I. Porte → passerelle : M = 1 000 × 1 200 ÷ 4 = 300 000 N·mm ; planche **200 × 35** : I/v ≈ 40 833 mm³, σ ≈ **7,3** MPa ≤ 10 MPa (σ à noter dans le champ, à 0,3 MPa près) (200 × 18 : 27,8 ; 300 × 22 : 12,4 ; 200 × 27 : 12,3 MPa). |
| 6 | Compresseur : I = 3 200 ÷ 230 ≈ **13,9** A (à noter dans le champ, à 0,15 A près), câble 1,5 mm² limité à 16 A → disjoncteur **16 A**. Ordre des symboles ■ ▲ ● ◆ ★ → **FREIN**. |

Les réponses sont vérifiées dans le navigateur : un élève qui sait lire le code source de la page pourrait les trouver. Pour une séance de révision, cela ne pose en général pas de problème.
