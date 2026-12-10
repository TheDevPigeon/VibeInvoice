# PROGRESS

## Terminé
- **a. Architecture** (2026-12-10) : validée avec un changement : tailles et forfaits modifiables (DECISIONS 18).
- **b. Squelette** (2026-12-10) : Electron + Vite + React + Tailwind ; SQLite + migrations Drizzle + sauvegarde avant migration ; réglages (entreprise, préfixe, délai de paiement, seuil, nombre de sauvegardes) ; sauvegardes (dossier, maintenant, quotidienne au démarrage/toutes les heures, rotation, restauration, alerte 7 jours) ; export CSV + JSON ; bus d'événements + EventLog ; registre de modules ; planificateur ; menu ; Cmd/Ctrl+K (vide) ; hook pre-commit. Validée sur Mac.

- **c. Synchronisation niveau 1** (2026-12-10) : dossier de synchro dans Réglages ; envoi à la fermeture et bouton « Synchroniser maintenant » ; à l'ouverture : import proposé (après sauvegarde), écran de conflit (garder l'une ou l'autre, l'autre devient une sauvegarde datée), dossier incomplet, schéma plus récent, avertissement « ouvert sur un autre poste ». 26 tests Vitest (dont 10 à deux postes simulés) + 2 parcours Playwright. En attente de validation.

## En cours
- Rien. Prochaine étape après validation : **d. Clients et véhicules**.

## Reste
d. Clients et véhicules (+ `npm run seed`) · e. Services · f. Soumissions et factures (+ taxes et logo dans les réglages) · g. Paiements · h. Rendez-vous · i. Dépenses · j. Tableau de bord et exports · k. Emballage (copier `src/main/db/migrations` dans les ressources de l'installateur)

## Non vérifié
- Lancement réel sur Mac et Windows : testé seulement sous Linux (conteneur). À vérifier sur tes postes.

## Questions ouvertes
- Loi 25 : une facture émise garde un instantané du nom et de l'adresse du client. L'anonymisation d'un client ne peut donc pas effacer ses factures émises. À faire valider par ton comptable (prévu à l'étape d).
