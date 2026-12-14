# Cantin Esthétique Auto — Gestion d'entreprise (Desktop)

Application de bureau locale et hors ligne (**Mac** et **Windows**) conçue sur mesure pour la gestion d'une entreprise d'esthétique automobile haut de gamme. L'interface et l'ensemble des documents destinés aux clients (soumissions, factures, notes de crédit, rappels) sont en **français**.

---

## Aperçu du projet

Inspirée de **QuickBooks** pour la rigueur comptable et de **Shopify** pour la simplicité du catalogue, cette application est pensée spécifiquement pour une entreprise de services :

* **100 % locale et hors ligne :** Toutes les données résident dans une base SQLite locale sur votre poste. Aucun serveur ni abonnement requis.
* **Multi-postes sans conflit :** Synchronisation par instantanés complets (`snapshot.db`) via un dossier partagé (OneDrive, Dropbox) entre Mac et Windows, avec détection et résolution manuelle des conflits.
* **Intégrité financière garantie :** Factures envoyées immuables, numérotation séquentielle sans trou (`AAAA-0001`), corrections par notes de crédit et gestion complète de la TPS/TVQ (désactivée par défaut avec suivi du seuil de petit fournisseur de 30 000 $).
* **Architecture modulaire extensible :** Noyau découplé avec bus d'événements de domaine, registre de modules et points d'extension prévus pour un futur moteur de scripts sécurisé (QuickJS WASM) et des adaptateurs d'API optionnels.

---

## Fonctionnalités (MVP — Phase 1)

| Module | Fonctionnalités principales |
| :--- | :--- |
| **Clients & Véhicules** | Fiches clients (archivage logique), plusieurs véhicules par client, suivi de l'état, photos avant/après, historique des services et traitements longue durée (garantie, entretien suggéré). |
| **Services & Forfaits** | Catalogue avec tarification par catégorie de taille de véhicule (compacte, berline, VUS, camion), suppléments et forfaits préremplis. |
| **Soumissions & Factures** | Conversion en un clic, rabais ($ ou %), immuabilité des factures envoyées, notes de crédit, PDF en français au format de facture québécois (même rendu dans l'application), relances et calcul optionnel TPS/TVQ. |
| **Paiements** | Encaissements manuels (Interac, carte, comptant, virement, chèque), paiements partiels, acomptes liés aux rendez-vous et remboursements. |
| **Rendez-vous** | Calendrier (jour, semaine, mois), détection des conflits d'horaire, rappels système, création de facture en un clic et export `.ics`. |
| **Dépenses** | Suivi par catégorie et par mois, pièces jointes (reçus image/PDF) et ventilation TPS/TVQ lorsque inscrit. |
| **Tableau de bord** | Revenus, encaissements, profit estimé, liste « à faire », graphique sur 12 mois, suivi du seuil de 30 000 $ et exports CSV comptables. |
| **Corrections** | Une erreur à la fois, en étapes guidées (quoi, lequel, avant → après, confirmation), sauvegarde juste avant : paiement ou dépense annulé (archivé, jamais effacé), facture corrigée par note de crédit. |
| **Sauvegardes & Sync** | Sauvegardes automatiques quotidiennes (et avant chaque migration), restauration en un clic, export complet (CSV/JSON) et synchronisation par instantanés. |

---

## Stack technique

* **Framework Desktop :** Electron (contextIsolation activé, pont IPC typé) + Vite
* **Interface :** React + TypeScript strict + Tailwind CSS (thème « liquid glass » clair et sombre, infobulles)
* **Base de données & ORM :** SQLite (`better-sqlite3`) + Drizzle ORM (migrations versionnées)
* **Validation :** Zod (entrées utilisateur et messages IPC)
* **Sécurité :** `electron.safeStorage` pour le chiffrement des clés d'API optionnelles
* **PDF & Emballage :** `webContents.printToPDF` natif, `electron-builder` (`.dmg` et `.exe`)
* **Tests :** Vitest (logique métier, taxes, numérotation, sync) & Playwright (parcours critiques)

---

## Architecture du dépôt

```text
/src
├── /main           # Processus principal Electron (base de données, fichiers, PDF, sauvegardes)
│   └── /db         # Couche unique d'accès SQLite, dépôts (repositories) et migrations
├── /preload        # Pont IPC minimal et typé
├── /renderer       # Interface React (coque, navigation, raccourcis Cmd/Ctrl+K)
├── /core           # Noyau stable (bus d'événements, registre de modules, planificateur)
├── /modules        # Modules métier autonomes (clients, services, invoicing, payments, etc.)
├── /integrations   # Adaptateurs d'API externes optionnels (courriel, calendrier, IA...)
└── /shared         # Utilitaires purs (calculs financiers en cents, dates UTC/Montréal, taxes)
```

---

## Démarrage rapide

### Prérequis
* **Node.js** (version LTS recommandée)
* **npm** (ou pnpm)
* Outils de compilation natifs pour `better-sqlite3` (Xcode Command Line Tools sur macOS, Visual Studio Build Tools sur Windows)

### Installation

```bash
# Cloner le dépôt
git clone https://github.com/<votre-utilisateur>/<nom-du-depot>.git
cd <nom-du-depot>

# Installer les dépendances
npm install
```

### Commandes de développement et de test

```bash
# Lancer l'application en mode développement (utilise un dossier de données isolé)
npm run dev

# Générer un jeu de données fictives de démonstration
npm run seed

# Lancer les tests unitaires et d'intégration (Vitest)
npm test

# Lancer les tests de bout en bout (Playwright)
npm run test:e2e

# Vérifier le typage, le lint et le formatage
npm run lint
npm run typecheck
```

### Télécharger les installateurs

Page **Releases** du dépôt GitHub : `.dmg` (Mac Apple silicon, et `-x64` pour un Mac Intel), `.exe` (Windows), `.apk` (Android). Le dépôt est public, donc ces fichiers aussi (aucune donnée ni clé dedans).

Publier une version : monter `version` dans `package.json` (et `versionName` dans `android/app/build.gradle.kts`), puis pousser sur `main`. GitHub crée la Release `v<version>` et construit les trois fichiers sur ses machines (`.github/workflows/release.yml`) en une quinzaine de minutes. Un push sans nouveau numéro ne publie rien. Si une construction échoue : onglet Actions → l'exécution → « Re-run failed jobs ».

Pour l'APK, GitHub a besoin de la clé de signature, une seule fois : dépôt → Settings → Secrets and variables → Actions → New repository secret :
- `CEA_KEYSTORE_B64` : la clé en base64 (`base64 -i cea-release.jks | pbcopy` sur le Mac, puis coller) ;
- `CEA_KEYSTORE_PASSWORD` : son mot de passe.

Sans ces deux secrets, la version sort sans APK (jamais avec une autre clé) : une fois ajoutés, relancer le travail « android » de cette exécution (Actions → « Re-run jobs »).

### Empaquetage à la main (Mac et Windows)

À lancer sur le Mac pour le `.dmg`, sur Windows pour le `.exe` (chaque système construit le sien). Le fichier arrive dans `dist/`.

```bash
npm run dist
```

- **Mac** : ouvrir le `.dmg`, glisser l'app dans Applications. Premier lancement : clic droit sur l'app → Ouvrir → Ouvrir (pas de certificat Apple).
- **Windows** : lancer le `.exe`. Si SmartScreen avertit : « Informations complémentaires » → « Exécuter quand même ».
- Désinstaller ne supprime jamais les données. Pas de mise à jour automatique : réinstaller la nouvelle version par-dessus.

### Android (APK, S24 Ultra)

Prérequis en plus : JDK 17 ou plus récent, SDK Android (plateforme 36 ; `sdk.dir=…` dans `android/local.properties`), Gradle 8.14. La clé de signature et son mot de passe restent hors de Git :

```bash
CEA_KEYSTORE=/chemin/vers/cea-release.jks CEA_KEYSTORE_PASSWORD=… npm run android
```

L'APK arrive dans `android/app/build/outputs/apk/release/app-release.apk`. Toujours la même clé : sinon le téléphone refuse la mise à jour.

**Installer sur le téléphone**
1. Copier l'APK sur le téléphone (dossier Syncthing, câble USB ou courriel) et l'ouvrir.
2. Samsung : si l'installation est bloquée, Paramètres → Sécurité et confidentialité → Blocage automatique → désactivé ; puis autoriser « Installer des applis inconnues » pour l'app qui ouvre l'APK.
3. Ouvrir Cantin Esthétique Auto → Réglages → Synchronisation → Choisir… La première fois, Android ouvre « Accès à tous les fichiers » : l'activer, revenir, puis choisir le dossier gardé par Syncthing. Même chose pour le dossier de sauvegarde.
4. Mise à jour : ouvrir le nouvel APK par-dessus ; les données restent. Ne pas désinstaller (ça efface les données du téléphone).

**Serveur maison (Raspberry Pi ou vieux PC Linux) avec Syncthing**

Le serveur, toujours allumé, garde une copie du dossier de synchro et du dossier de sauvegarde ; chaque poste se synchronise avec lui, même quand les autres sont éteints. L'app ne parle jamais au serveur : Syncthing déplace les fichiers.

```bash
sudo apt install syncthing
```

```bash
sudo systemctl enable --now syncthing@$USER
```

Interface du serveur, depuis le Mac (elle n'écoute que sur le serveur lui-même) :

```bash
ssh -L 8384:localhost:8384 utilisateur@adresse-du-serveur
```

puis ouvrir http://localhost:8384 dans le navigateur du Mac.

1. Installer Syncthing sur le Mac et le PC (syncthing.net) et Syncthing-Fork sur le téléphone (F-Droid ou Google Play).
2. Sur le serveur, créer deux dossiers partagés : `CEA-synchro` et `CEA-sauvegardes`. Ajouter le Mac, le PC et le téléphone comme appareils (identifiants affichés dans chaque Syncthing) et leur partager les deux dossiers.
3. Dans l'app, sur chaque poste et sur le téléphone : Réglages → Synchronisation → le dossier `CEA-synchro` ; Sauvegardes → le dossier `CEA-sauvegardes`.
4. Un seul poste à la fois : fermer l'app (ou la mettre en arrière-plan sur le téléphone) et attendre que Syncthing ait fini avant de l'ouvrir ailleurs.

---

## Sécurité et protection des données

* **Isolation des données :** En développement et durant les tests, l'application utilise exclusivement des répertoires temporaires et des données fictives. Aucune donnée réelle ni clé d'API n'est versionnée dans Git.
* **Montants exacts :** Tous les montants financiers sont stockés et calculés en entiers (cents, CAD) afin d'éviter toute erreur d'arrondi flottant.
* **Fuseau horaire :** Les horodatages sont enregistrés en UTC et affichés à l'heure de Montréal (`America/Toronto`).
* **Conformité & Confidentialité :** Fonctionnalités prévues pour l'export et l'anonymisation des renseignements personnels d'un client sur demande tout en préservant l'intégrité comptable des factures.

---

## Feuille de route

- [x] **Phase 0 :** Spécification et architecture (`ARCHITECTURE.md`)
- [ ] **Phase 1 (MVP) :** Squelette Electron/SQLite, synchronisation par instantanés, et les 8 modules principaux
- [ ] **Phase 2 :** Module **Scripts** (variables calculées, automatisations sur événements, extensions déclaratives exécutées dans un bac à sable isolé QuickJS WASM)
- [ ] **Phase 3 :** Adaptateurs optionnels (envoi de courriels/SMS, liens de paiement, synchronisation serveur central et compagnon Android)

---

## Licence

Projet privé — Tous droits réservés.
