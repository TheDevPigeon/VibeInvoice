# DECISIONS

Chaque choix important, avec sa raison. Format : date — décision — raison.

## 2026-12-10 — Étape a (architecture)

1. **Contradiction : schéma dans le module ou dans `/src/main/db` ?** Le prompt dit « chaque module contient son schéma » et « rien d'autre que `/src/main/db` ne connaît SQLite ». Choix : `schema.ts` + `repo.ts` dans `src/main/db/<module>/` ; le module garde service, IPC, interface, tests et `module.ts`. Raison : la couche de stockage unique est la règle la plus forte (elle conditionne le niveau 3 de synchro).
2. **Contradiction : textes dans le module ou dans un seul fichier ?** Choix : un seul fichier `src/core/texts/fr.ts`, une section par module. Raison : point d'extension n° 4 explicite (une autre langue = un autre fichier).
3. **Tables ajoutées** à la liste du modèle : `vehicle_treatments`, `packages` (+ `vehicle_sizes`, voir 18 ; lignes du forfait en JSON, voir 42). Raison : exigées par « traitements de longue durée » et « forfaits ». Les suppléments sont des services avec `isAddon = true` (pas de table).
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
16. ~~Tests via le binaire Electron~~ → résolu à l'étape b, voir 20.
17. **Fuseau** : `America/Toronto` (identifiant IANA de l'heure de Montréal).

## 2026-12-10 — Retour sur l'étape a

18. **Tailles de véhicule modifiables** (table `vehicle_sizes`, préremplie compacte/berline/VUS/camion) et **forfaits modifiables** à tout moment dans l'écran Services. Raison : demandé. Pour éviter les bogues : « enlever » = archiver (rien ne casse), prix de base si la taille n'a pas de prix, et un forfait copie ses lignes dans le document (le modifier plus tard ne touche aucun document existant).
19. **Autres choix de l'étape a validés** par délégation (« choisis ce qui crée le moins de bogues »).

## 2026-12-10 — Étape b (squelette)

20. **better-sqlite3 13** fournit des binaires précompilés (N-API) qui se chargent tels quels dans Node et dans Electron : aucune recompilation, Vitest tourne directement. Pas d'`electron-rebuild`.
21. **TypeScript 6.0** (et non 7) : typescript-eslint ne supporte pas encore TypeScript 7.
22. ~~Sauvegardes avant migration dans `pre-migration-backups/`~~ → renommé `safety-backups/` à l'étape c (sert aussi avant un import de synchro), voir 28.
23. **Une seule instance** de l'application à la fois (`requestSingleInstanceLock`) : deux fenêtres ne peuvent pas écrire la même base.
24. **Le rattrapage au démarrage fait la sauvegarde quotidienne** si la dernière a plus de 24 h ; en cas d'échec, notification système + bandeau.
25. **Délai de paiement par défaut : 0 jour** (« payable à la réception »), modifiable dans les réglages.
26. **`postinstall: install-electron`** : depuis Electron 45, `npm install` ne télécharge plus le programme Electron (téléchargement « paresseux » au premier appel direct), et electron-vite 6 ne déclenche pas ce téléchargement → erreur « Electron uninstall » sur un poste neuf. `npm run dev`, `npm start` et `npm run test:e2e` commencent par `install-electron` (instantané s'il est déjà là). Pas de `postinstall` : les versions récentes de npm peuvent ne pas lancer les scripts d'installation.

## 2026-12-10 — Étape c (synchronisation niveau 1)

27. **Le manifeste liste aussi les pièces jointes.** Raison : sans ça, un poste pourrait importer une base dont les photos ne sont pas encore arrivées. Pièce absente = « synchronisation en cours ».
28. **Sauvegardes automatiques** (avant migration, avant import) : dans le dossier de sauvegarde, sinon `userData/safety-backups/`. Raison : il y a toujours une copie, même sans dossier choisi.
29. **Noms de sauvegarde avec millisecondes** et nom libre garanti. Raison : bogue trouvé par les tests — deux sauvegardes dans la même seconde s'écrasaient (ex. sauvegarde de sécurité puis import).
30. **Fichier temporaire supprimé avant chaque sauvegarde/instantané.** Raison : bogue trouvé par les tests — un `.tmp` laissé par un plantage bloquait toutes les sauvegardes suivantes.
31. **Changer de dossier de synchro** remet la version à 0 ; une base locale déjà utilisée compte comme « modifiée ». Raison : rien n'est jamais remplacé sans que tu choisisses (conflit), et un poste neuf importe directement.
32. **Le verrou `lock.json` est indicatif** : s'il ne peut pas être écrit, l'application démarre quand même (erreur journalisée).

## 2026-12-10 — Étape d (clients et véhicules)

33. **La table `vehicle_sizes` appartient au module Clients** (attribut du véhicule), préremplie par la migration. L'écran pour modifier les tailles viendra avec Services (étape e), qui passera par le service public des Clients.
34. **Enregistrer = « insérer ou mettre à jour » avec l'identifiant choisi par l'interface.** Un double clic ne crée qu'un client, un véhicule, un traitement.
35. **Aucune suppression** : clients, véhicules, traitements et photos s'archivent (et se désarchivent pour les clients et véhicules). Un client avec factures ne peut donc jamais être supprimé.
36. **Recherche sans accents ni majuscules** via une colonne `searchText` ; les plaques et téléphones sont aussi indexés sans espaces ni tirets ; `%` et `_` sont des caractères ordinaires. Liste paginée par 25.
37. **Photos** : vérifiées toutes d'abord (une seule mauvaise → rien n'est ajouté), redimensionnées au-delà de 2560 px, servies par un protocole en lecture seule `cea-file`.
38. **Cmd/Ctrl+N ouvre « Nouveau client »** pour l'instant ; il deviendra contextuel quand d'autres écrans de création existeront.
39. **Messages de validation en français** grâce à la traduction intégrée de Zod (`frCA`), sans dépendance.
40. **`npm run seed`** lance l'application de développement avec `--seed` : 30 clients, 45 véhicules, 8 traitements fictifs, seulement si la base n'a aucun client et jamais dans l'application installée.
41. **Reporté** : « total facturé » et « solde dû » sur la fiche client et l'historique des services du véhicule arrivent avec les factures (f) et les rendez-vous (h).

## 2026-12-11 — Étape e (services)

42. **Lignes d'un forfait dans une colonne JSON** (`packages.items`) au lieu d'une table `package_items`. Raison : toujours lues et écrites ensemble ; une table de moins. Validées par Zod et vérifiées à l'enregistrement (chaque service doit exister).
43. **Une taille archivée garde ses prix.** Corrige ma propre contradiction (ARCHITECTURE disait à la fois « prix intacts » et « prix de base ») : un véhicule d'une taille enlevée est toujours facturé au prix de cette taille ; sans prix défini → prix de base.
44. **Prix par taille facultatif** : champ vide = prix de base ; vider un prix l'archive (jamais supprimé).
45. **Cmd/Ctrl+N contextuel** : nouveau service sur Services, nouveau forfait sur un forfait, sinon nouveau client.
46. **Les tailles se gèrent dans l'écran Services** (ajouter, renommer, enlever, remettre), via le service public du module Clients.
47. **Loi 25 (export/anonymisation d'un client) : plus tard**, à ta demande.
