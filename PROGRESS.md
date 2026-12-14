# PROGRESS

## Terminé
- **a. Architecture** (2026-12-10) : validée avec un changement : tailles et forfaits modifiables (DECISIONS 18).
- **b. Squelette** (2026-12-10) : Electron + Vite + React + Tailwind ; SQLite + migrations Drizzle + sauvegarde avant migration ; réglages (entreprise, préfixe, délai de paiement, seuil, nombre de sauvegardes) ; sauvegardes (dossier, maintenant, quotidienne au démarrage/toutes les heures, rotation, restauration, alerte 7 jours) ; export CSV + JSON ; bus d'événements + EventLog ; registre de modules ; planificateur ; menu ; Cmd/Ctrl+K (vide) ; hook pre-commit. Validée sur Mac.

- **c. Synchronisation niveau 1** (2026-12-10) : dossier de synchro dans Réglages ; envoi à la fermeture et bouton « Synchroniser maintenant » ; à l'ouverture : import proposé (après sauvegarde), écran de conflit (garder l'une ou l'autre, l'autre devient une sauvegarde datée), dossier incomplet, schéma plus récent, avertissement « ouvert sur un autre poste ». Validée.

- **d. Clients et véhicules** (2026-12-10) : liste paginée et recherchable, fiche client (créer, modifier, archiver/désarchiver), véhicules (plusieurs par client, taille, archivage), traitements de longue durée, photos avant/après, Cmd/Ctrl+K (clients et plaques), Cmd/Ctrl+N, `npm run seed`. 39 tests Vitest + 3 parcours Playwright. Validée.

- **e. Services** (2026-12-11) : catalogue et suppléments (nom, catégorie, durée, prix de base, imposable), prix par taille facultatifs, forfaits modifiables (services + quantités), tailles de véhicule (ajouter, renommer, enlever, remettre), archivage partout, Cmd/Ctrl+N contextuel, seed (6 services, 2 forfaits). 48 tests Vitest + 4 parcours Playwright. Validée.

- **f. Soumissions et factures** (2026-12-11) : soumissions, factures, notes de crédit ; lignes (catalogue au prix de la taille, forfait, ligne libre), rabais $ ou %, imposable ; brouillon → finaliser (numéro sans trou, immuable, verrou dans la base) ; soumission acceptée → facture en un clic ; note de crédit (totale = facture annulée, ou partielle) ; taxes TPS/TVQ désactivées par défaut, activables avec date, numéros et taux datés ; PDF français (logo, coordonnées, véhicule, taxes, conditions) ; « Envoyer » (courriel prérempli + PDF dans son dossier) ; relances J-3/J0/J+7 (notification + message à copier) ; en retard calculé ; historique et solde sur la fiche client ; Cmd/Ctrl+K trouve les numéros. 76 tests Vitest + 5 parcours Playwright. Validée (calculs de taxes à la main non confirmés explicitement).

- **g. Paiements** (2026-12-11) : écran Paiements (liste + formulaire) et section paiements sur chaque facture, soumission et note de crédit ; paiement partiel/complet (statuts Partiellement payée / Payée), dépassement du solde refusé, acompte sur soumission (déduit à la finalisation de la facture), remboursement sur note de crédit ; modes comptant, Interac, carte, virement, chèque ; double clic sans doublon. 84 tests Vitest + 6 parcours Playwright. Validée.

- **h. Rendez-vous** (2026-12-11) : calendrier jour/semaine/mois (FullCalendar, heure de Montréal) ; créer en cliquant sur un créneau, déplacer en glissant ; client, véhicule, services et forfaits, début, durée (somme par défaut), statut, notes ; avertissement de chevauchement et de date passée (confirmer quand même) ; notification la veille + « Copier le message de rappel » ; « Créer la facture » quand terminé ; acompte sur un rendez-vous, déduit de sa facture ; export .ics ; historique des services et « Nouveau rendez-vous » sur la fiche véhicule ; « Nouveau rendez-vous » sur la fiche client. 94 tests Vitest + 7 parcours Playwright. Validée.

- **i. Dépenses** (2026-12-11) : écran Dépenses : ajouter (date, fournisseur, catégorie, montant taxes incluses, TPS/TVQ si inscrit, mode, note, reçu image ou PDF copié localement), liste par année, totaux par catégorie et par mois, catégories modifiables (préremplies : produits, matériel, véhicule et essence, assurance, publicité, logiciels, autres). 99 tests Vitest + 8 parcours Playwright. Validée.

- **j. Tableau de bord et exports** (2026-12-11) : page d'accueil avec revenus du mois, encaissé, dépenses, profit estimé, impayées, en retard ; seuil de petit fournisseur (5 trimestres, 80 % / dépassement, note sur les autres activités) ; rendez-vous d'aujourd'hui et des 7 prochains jours ; à faire (à relancer, brouillons, rendez-vous terminés sans facture) ; graphique des revenus sur 12 mois ; services les plus vendus ; export CSV pour le comptable (factures, paiements, dépenses, résumé TPS/TVQ si inscrit). 102 tests Vitest + 9 parcours Playwright. Validée.

- **Audit** (2026-12-11) : restauration et import sûrs même en cas d'erreur (vérification avant fermeture, redémarrage sinon) ; tableau de bord qui ne relit plus tout l'historique des rendez-vous ; empreinte de synchro mise en cache ; un seul sélecteur de dossier (DECISIONS 85–88).

- **k. Emballage** (2026-12-11) : `electron-builder.yml` + `npm run dist` (`.dmg` sur Mac, `.exe` sur Windows) ; migrations dans les ressources ; SQLite non recompilé ; pas de mise à jour automatique ; désinstaller garde les données. Application emballée testée sous Linux. `.dmg` construit et lancé sur ton Mac après le correctif du nom sans accent (DECISIONS 96). Validée sur Mac ; Windows non vérifié.

- **Loi 25** (2026-12-11) : « Exporter ses données » (dossier JSON + photos) et « Anonymiser » (données personnelles retirées, factures émises intactes) sur la fiche client. 104 tests Vitest + 10 parcours Playwright. Validée sur Mac.

- **Refonte de l'interface** (2026-12-13) : thème liquid glass (réfraction SVG, clair et sombre), barre latérale avec icônes, police du système, statuts en pastilles de couleur, infobulles sur les boutons et champs peu évidents ; factures et soumissions sur le modèle québécois (bandeau, « Facturé à », numéro et dates, lignes, notes, conditions, total, payé, solde dû) dans l'éditeur, l'aperçu et le PDF (DECISIONS 102–109). 104 tests Vitest + 10 parcours Playwright. À valider sur Mac.

- **Corrections** (2026-12-13) : page guidée (une correction à la fois, sauvegarde juste avant) pour annuler un paiement ou une dépense saisis par erreur (archivés, plus comptés) ou corriger une facture envoyée par note de crédit (DECISIONS 110–114). Logo vérifié dans le bandeau de la facture finalisée. Finitions : infobulles du menu au premier plan, alerte de sauvegarde à jour après le choix du dossier, case TOTAL du PDF sans ligne parasite. 108 tests Vitest + 11 parcours Playwright. À valider sur Mac.

- **Verre rapide** (2026-12-13) : le liquid glass ne recalcule plus le flou à chaque image ; chaque surface garde une copie fixe et déjà déformée du fond (DECISIONS 115). Même apparence. Puis : verre peint avec sa surface (plus de calque qui relance la lentille à chaque image), fond des dialogues sans flou, écrans minifiés, paquet allégé (45 Mo → 4 Mo pour notre part, langues et SQLite du seul système visé), plus aucun téléchargement de dictionnaires (DECISIONS 116–117). Fluidité et taille du `.dmg` à confirmer sur Mac.

- **Android (APK)** (2026-12-14) : APK pour téléphone Android (S24 Ultra), même code que le bureau dans une WebView, SQLite d'Android, synchro niveau 1 par un dossier Syncthing (serveur maison), PDF, photos (appareil photo ou fichiers), courriel avec PDF joint, écrans adaptés au téléphone, aucun accès Internet (DECISIONS 118–128). 108 tests Vitest + 12 parcours Playwright. À valider sur le téléphone.
- **Passe de style « unslop »** (2026-12-14) : verre liquide gardé, fond gris à reflets de lampe, un seul accent bleu, boutons et titres plus sobres, statuts en point de couleur (DECISIONS 129).
- **Téléchargements** (2026-12-14) : GitHub construit `.dmg`, `.exe` et `.apk` à chaque nouveau numéro de version poussé sur `main` (DECISIONS 130).

## En cours
- Rien. Les étapes a → k, la Loi 25, la refonte de l'interface, les corrections et l'APK Android sont livrés. Reste à vérifier : le `.exe` sur Windows, l'APK sur le téléphone. Prochain chantier : le serveur Linux (Raspberry Pi ou vieille tour).

## Reste
Rien du plan a → k. Questions ouvertes ci-dessous.

## Non vérifié
- APK jamais lancé sur un vrai téléphone ni un émulateur : le Java est compilé, le reste testé dans Chromium avec un faux pont.
- Lancement réel sur Mac et Windows : testé seulement sous Linux (conteneur). À vérifier sur tes postes.
- `.dmg` et `.exe` jamais construits ici (le `.dmg` exige un Mac ; le `.exe` depuis Linux exige Wine).

## Questions ouvertes
- Loi 25 : faite (export + anonymisation). Les limites (photos gardées sur disque, anciennes sauvegardes) sont à faire valider par un conseiller (DECISIONS 97–101).
