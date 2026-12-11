# PROGRESS

## Terminé
- **a. Architecture** (2026-12-10) : validée avec un changement : tailles et forfaits modifiables (DECISIONS 18).
- **b. Squelette** (2026-12-10) : Electron + Vite + React + Tailwind ; SQLite + migrations Drizzle + sauvegarde avant migration ; réglages (entreprise, préfixe, délai de paiement, seuil, nombre de sauvegardes) ; sauvegardes (dossier, maintenant, quotidienne au démarrage/toutes les heures, rotation, restauration, alerte 7 jours) ; export CSV + JSON ; bus d'événements + EventLog ; registre de modules ; planificateur ; menu ; Cmd/Ctrl+K (vide) ; hook pre-commit. Validée sur Mac.

- **c. Synchronisation niveau 1** (2026-12-10) : dossier de synchro dans Réglages ; envoi à la fermeture et bouton « Synchroniser maintenant » ; à l'ouverture : import proposé (après sauvegarde), écran de conflit (garder l'une ou l'autre, l'autre devient une sauvegarde datée), dossier incomplet, schéma plus récent, avertissement « ouvert sur un autre poste ». Validée.

- **d. Clients et véhicules** (2026-12-10) : liste paginée et recherchable, fiche client (créer, modifier, archiver/désarchiver), véhicules (plusieurs par client, taille, archivage), traitements de longue durée, photos avant/après, Cmd/Ctrl+K (clients et plaques), Cmd/Ctrl+N, `npm run seed`. 39 tests Vitest + 3 parcours Playwright. Validée.

- **e. Services** (2026-12-11) : catalogue et suppléments (nom, catégorie, durée, prix de base, imposable), prix par taille facultatifs, forfaits modifiables (services + quantités), tailles de véhicule (ajouter, renommer, enlever, remettre), archivage partout, Cmd/Ctrl+N contextuel, seed (6 services, 2 forfaits). 48 tests Vitest + 4 parcours Playwright. En attente de validation.

## En cours
- Rien. Prochaine étape après validation : **f. Soumissions et factures** (+ taxes et logo dans les réglages, PDF).

## Reste
f. Soumissions et factures (+ taxes et logo dans les réglages) · g. Paiements · h. Rendez-vous · i. Dépenses · j. Tableau de bord et exports · k. Emballage (copier `src/main/db/migrations` dans les ressources de l'installateur)

## Non vérifié
- Lancement réel sur Mac et Windows : testé seulement sous Linux (conteneur). À vérifier sur tes postes.

## Questions ouvertes
- Aucune. Loi 25 (export et anonymisation d'un client) : reportée à plus tard (DECISIONS 47).
