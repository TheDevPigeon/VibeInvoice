# PROGRESS

## Terminé
- **a. Architecture** (2026-12-10) : validée avec un changement : tailles et forfaits modifiables (DECISIONS 18).
- **b. Squelette** (2026-12-10) : Electron + Vite + React + Tailwind ; SQLite + migrations Drizzle + sauvegarde avant migration ; réglages (entreprise, préfixe, délai de paiement, seuil, nombre de sauvegardes) ; sauvegardes (dossier, maintenant, quotidienne au démarrage/toutes les heures, rotation, restauration, alerte 7 jours) ; export CSV + JSON ; bus d'événements + EventLog ; registre de modules ; planificateur ; menu ; Cmd/Ctrl+K (vide) ; hook pre-commit. Validée sur Mac.

- **c. Synchronisation niveau 1** (2026-12-10) : dossier de synchro dans Réglages ; envoi à la fermeture et bouton « Synchroniser maintenant » ; à l'ouverture : import proposé (après sauvegarde), écran de conflit (garder l'une ou l'autre, l'autre devient une sauvegarde datée), dossier incomplet, schéma plus récent, avertissement « ouvert sur un autre poste ». Validée.

- **d. Clients et véhicules** (2026-12-10) : liste paginée et recherchable, fiche client (créer, modifier, archiver/désarchiver), véhicules (plusieurs par client, taille, archivage), traitements de longue durée, photos avant/après, Cmd/Ctrl+K (clients et plaques), Cmd/Ctrl+N, `npm run seed`. 39 tests Vitest + 3 parcours Playwright. Validée.

- **e. Services** (2026-12-11) : catalogue et suppléments (nom, catégorie, durée, prix de base, imposable), prix par taille facultatifs, forfaits modifiables (services + quantités), tailles de véhicule (ajouter, renommer, enlever, remettre), archivage partout, Cmd/Ctrl+N contextuel, seed (6 services, 2 forfaits). 48 tests Vitest + 4 parcours Playwright. Validée.

- **f. Soumissions et factures** (2026-12-11) : soumissions, factures, notes de crédit ; lignes (catalogue au prix de la taille, forfait, ligne libre), rabais $ ou %, imposable ; brouillon → finaliser (numéro sans trou, immuable, verrou dans la base) ; soumission acceptée → facture en un clic ; note de crédit (totale = facture annulée, ou partielle) ; taxes TPS/TVQ désactivées par défaut, activables avec date, numéros et taux datés ; PDF français (logo, coordonnées, véhicule, taxes, conditions) ; « Envoyer » (courriel prérempli + PDF dans son dossier) ; relances J-3/J0/J+7 (notification + message à copier) ; en retard calculé ; historique et solde sur la fiche client ; Cmd/Ctrl+K trouve les numéros. 76 tests Vitest + 5 parcours Playwright. Validée (calculs de taxes à la main non confirmés explicitement).

- **g. Paiements** (2026-12-11) : écran Paiements (liste + formulaire) et section paiements sur chaque facture, soumission et note de crédit ; paiement partiel/complet (statuts Partiellement payée / Payée), dépassement du solde refusé, acompte sur soumission (déduit à la finalisation de la facture), remboursement sur note de crédit ; modes comptant, Interac, carte, virement, chèque ; double clic sans doublon. 84 tests Vitest + 6 parcours Playwright. En attente de validation.

## En cours
- Rien. Prochaine étape après validation : **h. Rendez-vous**.

## Reste
h. Rendez-vous · i. Dépenses · j. Tableau de bord et exports · k. Emballage (copier `src/main/db/migrations` dans les ressources de l'installateur)

## Non vérifié
- Lancement réel sur Mac et Windows : testé seulement sous Linux (conteneur). À vérifier sur tes postes.

## Questions ouvertes
- Corriger ou annuler un paiement mal saisi : à ajouter ? (DECISIONS 62)
- Loi 25 (export et anonymisation d'un client) : reportée à plus tard (DECISIONS 47).
