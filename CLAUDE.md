# CLAUDE.md — Cantin Esthétique Auto

**Au début de chaque session, lire CLAUDE.md, PROGRESS.md, DECISIONS.md. À la fin, les mettre à jour.**
Source de vérité : `docs/PROMPT.pdf`. S'il contredit ce fichier, le prompt gagne (le signaler). Architecture : `ARCHITECTURE.md`.

## Contexte
Application de bureau Mac + Windows, un seul utilisateur, hors ligne, pour une entreprise d'esthétique automobile au Québec. Interface et documents clients en français ; code en anglais. Données locales (SQLite), synchronisées entre postes par instantanés complets via un dossier OneDrive/Dropbox. Risque n° 1 : perte de données.

## Stack (ne pas changer sans demander)
Electron + electron-vite + React + TypeScript strict · SQLite (better-sqlite3) + Drizzle (migrations) · Zod (toute entrée et tout message IPC) · Tailwind, HTML natif d'abord · PDF : `printToPDF` · Clés : `safeStorage` · Emballage : electron-builder · Tests : Vitest + Playwright.

## Philosophie
Le meilleur code est celui qu'on n'écrit pas. Ordre : doit-il exister ? Electron/navigateur ? bibliothèque standard ? dépendance installée ? une ligne ? Aucune abstraction « au cas où » sauf les points d'extension d'ARCHITECTURE.md §9. Corriger à la racine. Réponses courtes.

## Interdictions
- Rien hors de l'étape en cours ni hors périmètre ; pas de refactorisation hors sujet.
- Aucune dépendance sans dire laquelle, pourquoi, et l'alternative native.
- Aucune suppression de fichier, donnée ou table sans confirmation explicite.
- N'inventer aucune API : lire la doc ou demander.
- Aucune clé, mot de passe ou donnée réelle dans le code, les tests ou Git.
- Jamais la vraie base en dev/test (dossier `-dev`, `CEA_DATA_DIR` temporaire en test).
- Ne jamais modifier une migration appliquée : en créer une nouvelle.
- Pas de try/catch vide, test désactivé, `any`, `@ts-ignore`.
- SQL uniquement dans `src/main/db`. Réseau uniquement dans `src/integrations`, et seulement sur demande.
- Aucun taux de taxe, numéro TPS/TVQ ou chemin en dur.
- Ne jamais dire « terminé » sans avoir lancé les tests et l'application.

## Règles de données
Montants en cents (entiers, `src/shared/money.ts`). UUID partout. `createdAt`, `updatedAt`, `archivedAt` ; jamais de `DELETE`. Dates UTC, affichage `America/Toronto`. Pièces jointes nommées par SHA-256, jamais modifiées. Facture envoyée immuable (correction = note de crédit). Numérotation sans trou attribuée à l'envoi. Taxes désactivées par défaut.

## Méthode
Étapes a → k (ARCHITECTURE.md §8), une branche par étape, arrêt pour validation après chacune. Chaque étape livre ses tests et les commandes pour lancer app et tests. « Terminé » = critères d'acceptation passent, aucun chemin propre à un système, textes en français, données sauvegardables/restaurables/synchronisables. Fin d'étape : fait, comment tester (3–5 actions), reste, hypothèses.

## Git
Un commit par changement cohérent, message clair, jamais de force push, jamais de données réelles ou de clés. Fusion dans la branche principale seulement après tests verts et validation.
