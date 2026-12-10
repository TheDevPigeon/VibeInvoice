# DECISIONS

Chaque choix important, avec sa raison. Format : date — décision — raison.

## 2026-12-10 — Étape a (architecture)

1. **Contradiction : schéma dans le module ou dans `/src/main/db` ?** Le prompt dit « chaque module contient son schéma » et « rien d'autre que `/src/main/db` ne connaît SQLite ». Choix : `schema.ts` + `repo.ts` dans `src/main/db/<module>/` ; le module garde service, IPC, interface, tests et `module.ts`. Raison : la couche de stockage unique est la règle la plus forte (elle conditionne le niveau 3 de synchro).
2. **Contradiction : textes dans le module ou dans un seul fichier ?** Choix : un seul fichier `src/core/texts/fr.ts`, une section par module. Raison : point d'extension n° 4 explicite (une autre langue = un autre fichier).
3. **Tables ajoutées** à la liste du modèle : `vehicle_treatments`, `packages`, `package_items` (+ `vehicle_sizes`, voir 18). Raison : exigées par « traitements de longue durée » et « forfaits ». Les suppléments sont des services avec `isAddon = true` (pas de table).
4. **Arrondi des taxes : sur le total imposable du document, par taxe, demi vers le haut.** TVQ calculée sur la même base que la TPS (non composée). Raison : une seule opération d'arrondi par taxe, total facile à vérifier à la main.
5. **Taux en cent-millièmes** (9,975 % = 9975). Raison : entiers exacts, aucun nombre décimal.
6. **Numéro attribué à l'envoi, pas à la création du brouillon.** Raison : un brouillon abandonné ne laisse aucun trou.
7. **Identifiant de création généré par l'interface** (`crypto.randomUUID`) + `ON CONFLICT DO NOTHING`. Raison : un double clic ne crée qu'un document, même si le bouton n'a pas encore été désactivé.
8. **Écouteurs d'événements exécutés dans la transaction de l'émetteur.** Raison : paiement et solde de la facture restent cohérents même en cas de plantage. Les scripts (phase 2) écouteront après validation, hors transaction.
9. **Réglages propres au poste dans `userData/device.json`** (dossiers de synchro, sauvegardes, PDF ; `deviceId` ; `baseVersion`). Raison : la base est copiée entre Mac et Windows, les chemins diffèrent.
10. **Détection des changements locaux par compteur** `sync.changeSeq` incrémenté à chaque transaction d'écriture. Raison : fiable et simple, contrairement à l'empreinte du fichier SQLite.
11. ~~Catégories de taille fixes~~ → remplacé le 2026-12-10, voir 18.
12. **Quantité des lignes : entier.** Raison : services vendus à l'unité. À revoir si tu factures à l'heure fractionnée.
13. **CSV : UTF-8 avec BOM, séparateur `;`.** Raison : Excel en français ouvre ces fichiers sans casser les accents ni les colonnes.
14. **Pas de routeur, de bibliothèque de dates, d'UUID, de PDF ni d'images** : hash + `switch`, `Intl`, `crypto`, `printToPDF`, `nativeImage`. Raison : natif.
15. **Hook pre-commit via `git config core.hooksPath .githooks`** au lieu de husky. Raison : aucune dépendance.
16. **À vérifier à l'étape b** : better-sqlite3 compilé pour Electron ne se charge pas dans Node ; les tests Vitest tourneront avec le binaire Electron (`ELECTRON_RUN_AS_NODE=1`). Si ça échoue, je te propose une solution avant d'avancer.
17. **Fuseau** : `America/Toronto` (identifiant IANA de l'heure de Montréal).

## 2026-12-10 — Retour sur l'étape a

18. **Tailles de véhicule modifiables** (table `vehicle_sizes`, préremplie compacte/berline/VUS/camion) et **forfaits modifiables** à tout moment dans l'écran Services. Raison : demandé. Pour éviter les bogues : « enlever » = archiver (rien ne casse), prix de base si la taille n'a pas de prix, et un forfait copie ses lignes dans le document (le modifier plus tard ne touche aucun document existant).
19. **Autres choix de l'étape a validés** par délégation (« choisis ce qui crée le moins de bogues »).
