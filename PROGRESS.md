# PROGRESS

## Terminé
- **a. Architecture** (2026-12-10) : validée avec un changement : tailles et forfaits modifiables (DECISIONS 18).
- **b. Squelette** (2026-12-10) : Electron + Vite + React + Tailwind ; SQLite + migrations Drizzle + sauvegarde avant migration ; réglages (entreprise, préfixe, délai de paiement, seuil, nombre de sauvegardes) ; sauvegardes (dossier, maintenant, quotidienne au démarrage/toutes les heures, rotation, restauration, alerte 7 jours) ; export CSV + JSON ; bus d'événements + EventLog ; registre de modules ; planificateur ; menu ; Cmd/Ctrl+K (vide) ; hook pre-commit. 14 tests Vitest + 1 parcours Playwright. En attente de validation.

## En cours
- Rien. Prochaine étape après validation : **c. Synchronisation niveau 1**.

## Reste
c. Synchronisation niveau 1 · d. Clients et véhicules (+ `npm run seed`) · e. Services · f. Soumissions et factures (+ taxes et logo dans les réglages) · g. Paiements · h. Rendez-vous · i. Dépenses · j. Tableau de bord et exports · k. Emballage (copier `src/main/db/migrations` dans les ressources de l'installateur)

## Non vérifié
- Lancement réel sur Mac et Windows : testé seulement sous Linux (conteneur). À vérifier sur tes postes.

## Questions ouvertes
- Loi 25 : une facture émise garde un instantané du nom et de l'adresse du client. L'anonymisation d'un client ne peut donc pas effacer ses factures émises. À faire valider par ton comptable (prévu à l'étape d).
