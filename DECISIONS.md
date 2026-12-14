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

## 2026-12-11 — Étape f (soumissions et factures)

48. **Soumissions, factures et notes de crédit dans une seule table `invoices`** (colonne `kind`) au lieu de `quotes` + `invoices`. Raison : mêmes colonnes, mêmes lignes, même numérotation, même immuabilité → un seul code, un seul éditeur, moins de bogues. Les entités Quote/Invoice du prompt existent toujours (`kind`). Numéros : `S-AAAA-0001`, `{préfixe}AAAA-0001`, `NC-AAAA-0001`.
49. **Immuabilité garantie par la base elle-même** (déclencheurs SQLite), en plus du service. Raison : règle n° 1 de la facturation ; aucun code futur (ni script) ne peut la contourner.
50. **Taux de taxes dans les réglages** (`settings.tax.rates`, chacun avec sa date) au lieu d'une table `tax_rates`. Raison : saisis dans l'écran Réglages, validés par Zod, copiés dans chaque facture à la finalisation. Aucun taux par défaut : tu les entres en activant l'inscription.
51. **Rabais en % dans la même unité que les taux** (millièmes de %). Raison : une seule fonction d'arrondi, `percentOf`.
52. **« Finaliser » = numéro + date + échéance + instantanés**, document immuable. « Envoyer » et « Ouvrir le PDF » s'utilisent ensuite. Un brouillon n'a pas de PDF (pas de numéro).
53. **Note de crédit partielle** permise (lignes modifiables). Écart d'arrondi : jusqu'à 1 ¢ par taxe au-delà du reste, pour qu'un crédit en deux fois puisse fermer la facture. Le solde dû ne descend jamais sous 0.
54. **Pas de relance le jour d'émission.** Raison : « payable à la réception » (défaut) notifierait chaque facture dès sa finalisation.
55. **Logo** : stocké comme pièce jointe (empreinte SHA-256), réglage `logo` = nom du fichier (`''` = aucun : une valeur de réglage n'est jamais NULL). **Dossier des PDF** : propre au poste (`device.json`), demandé au premier PDF.
56. **Bogue corrigé (présent depuis l'étape d)** : Tailwind ne lisait que `src/renderer` ; les classes des écrans de modules manquaient (formulaires en 2 colonnes, couleurs). Ajout de `@source '../modules'`.
57. **Reporté** : liste « à relancer » du tableau de bord (j), historique des services du véhicule (h), validité d'une soumission (non demandée).

## Étape g — Paiements

58. **Solde mis à jour par appel direct** (`invoicing.addPaid`) et non par un écouteur `PaymentReceived` : le refus (« dépasse le solde ») doit arriver avant d'écrire le paiement. Écart avec ARCHITECTURE corrigé.
59. **Un seul formulaire, trois usages** : le document choisi décide (facture → paiement, soumission → acompte, note de crédit → remboursement). Évite trois écrans.
60. **Remboursement = montant négatif** lié à la note de crédit ; il baisse le « payé » de la facture. Une facture annulée reste annulée.
61. **Acompte** : refusé sur une soumission brouillon, refusée ou déjà convertie (le paiement va alors sur la facture). Appliqué à la finalisation de la facture ; s'il dépasse le total, la finalisation est refusée.
62. **Pas de correction ni d’annulation d’un paiement** (remplacé par 110–112 : page Corrections).
63. **Seed** : paiements fictifs (2 factures payées, 2 partiellement), d'autres laissées « Envoyée ».

## Étape h — Rendez-vous

64. **Calendrier : FullCalendar 7** (`@fullcalendar/react`) + `temporal-polyfill`. Raison : la spec exige un composant existant ; c'est le plus répandu, MIT, et la v7 gère le fuseau `America/Toronto` sans autre extension. Alternative native : aucune (pas de calendrier jour/semaine/mois dans le navigateur).
65. **Heure de Montréal partout** (`timeZone: 'America/Toronto'`), quel que soit le fuseau de l'ordinateur. Une heure qui n'existe pas (02 h 30 au printemps) est avancée d'une heure.
66. **Avertissements, pas des refus** : chevauchement et date passée demandent une confirmation (boîte de dialogue), à la création, à la modification de l'heure et au glisser-déposer. Changer seulement le statut ou les notes ne redemande rien.
67. **Pas d'archivage d'un rendez-vous** : le statut « Annulé » le libère (non demandé dans le tableau des écrans).
68. **Lignes d'un rendez-vous** : services et forfaits du catalogue (prix de la taille du véhicule) ; seule la quantité se modifie. Les prix et rabais s'ajustent sur la facture créée. Durée par défaut = somme des durées (60 min sans service).
69. **« Créer la facture »** ouvre le brouillon prérempli ; l'appel direct `invoicing.save(…, appointmentId)` remplace l'écouteur prévu dans ARCHITECTURE (plus simple, même transaction).
70. **Export .ics** : ouvre le fichier avec l'agenda par défaut (un clic pour l'ajouter), sans fenêtre « Enregistrer sous ».
71. **Historique des services du véhicule** = ses rendez-vous (date, services, statut), sur la fiche véhicule, avec « Nouveau rendez-vous ».
72. **Bogue corrigé avant livraison** : la barre oblique inverse n'était pas échappée dans le .ics ; test ajouté.

## Étape i — Dépenses

73. **Catégories dans une table** (`expense_categories`) comme les tailles, et non dans `settings` : une dépense garde sa catégorie même renommée ou enlevée. Écart avec ARCHITECTURE §réglages corrigé.
74. **Éditeur de liste partagé** (`src/renderer/NamesEditor.tsx`) pour les tailles et les catégories : même écran, même comportement, moins de code.
75. **Ajouter seulement** (remplacé par 110–111 : une dépense erronée s’annule dans Corrections, puis se saisit de nouveau).
76. **Totaux par année** (sélecteur d'année) : par catégorie (du plus grand au plus petit) et par mois (12 mois, zéros compris).
77. **Mode de paiement** : même liste que les paiements (comptant, Interac, carte, virement, chèque).

## Étape j — Tableau de bord et exports

78. **Pas de bibliothèque de graphiques** : 12 barres en HTML/CSS suffisent (une série). La spec limite à « une seule bibliothèque » ; zéro est plus simple et sans risque. Une bibliothèque reste possible plus tard si d'autres graphiques sont demandés.
79. **Revenus avant taxes**, à la date d'émission ; une note de crédit les réduit à sa propre date. Même définition pour le seuil de petit fournisseur.
80. **Seuil** : le plus élevé des totaux de 4 trimestres consécutifs (les 4 précédents, ou les 3 derniers + celui en cours). Avertissement dès 80 % ; « Tu dois t'inscrire… » au-delà de 100 %. À faire confirmer par un comptable.
81. **Rendez-vous de la semaine** = les 7 jours suivant aujourd'hui (sans ambiguïté sur le premier jour de la semaine).
82. **Services les plus vendus** : lignes du catalogue des factures finalisées des 12 derniers mois, classées par montant (les notes de crédit n'y sont pas soustraites).
83. **Export** : la période par défaut va du 1er du mois à aujourd'hui ; fichiers écrits dans un dossier choisi, puis montrés dans le Finder/l'Explorateur.
84. **Tableau de bord = page d'accueil** (premier du menu, comme dans la spec).

## Audit (après l'étape j)

85. **Restaurer / importer** : la sauvegarde choisie est vérifiée avant de fermer la base ; si une erreur survient après la fermeture, le message s'affiche et l'application redémarre (le fichier de données n'est remplacé qu'à la toute fin, donc intact).
86. **Tableau de bord** : les rendez-vous terminés sans facture sont filtrés dans la requête, pas en relisant tout l'historique.
87. **Synchronisation** : l'empreinte du snapshot n'est recalculée que si sa taille ou sa date change ; l'import la recalcule toujours.
88. **Reçu choisi puis non enregistré** : le fichier reste dans `attachments/` (raccourci noté dans le code ; nettoyage seulement si le dossier grossit, et avec ta confirmation).

## Étape k — Emballage

89. **Configuration** dans `electron-builder.yml` ; `npm run dist` construit l'installateur du système courant : `.dmg` sur Mac, `.exe` (NSIS) sur Windows. Construire le `.exe` depuis Linux exige Wine : non fait.
90. **Pas de recompilation de SQLite** (`npmRebuild: false`) : better-sqlite3 fournit des binaires Node-API pour Mac, Windows et Linux qui fonctionnent tels quels dans Electron (déjà le cas en développement). Évite d'exiger Xcode ou Visual Studio.
91. **Aucune publication, aucune mise à jour automatique** (`publish: null`) : sinon electron-builder détecte GitHub et ajoute un fichier de mise à jour.
92. **Sans certificat** : signature ad hoc sur Mac (sinon refusée sur puces Apple), aucune sur Windows. Premier lancement : clic droit → Ouvrir (Mac), « Exécuter quand même » (Windows). Un certificat se branche plus tard sans changer le code.
93. **Désinstaller ne supprime jamais les données** (`deleteAppDataOnUninstall: false`, écrit explicitement).
94. **Migrations** copiées dans les ressources de l'installateur (`migrations/`), lues au démarrage via `process.resourcesPath`.
95. **Icône** : celle d'Electron par défaut. Pour la tienne : déposer `build/icon.icns` (Mac) et `build/icon.ico` (Windows), emplacements par défaut d'electron-builder.
96. **Nom de fichier sans accent** (`Cantin Esthetique Auto.app`) : sur Mac, Electron retrouve ses programmes auxiliaires par ce nom, et le « é » faisait planter l'app au lancement (« trace trap »). Le nom affiché dans la fenêtre et le dossier de données gardent l'accent (ils viennent de `package.json`) ; le raccourci Windows aussi.

## Loi 25 — export et anonymisation d'un client

97. **Deux boutons sur la fiche client** : « Exporter ses données » et « Anonymiser ». C'est l'action prévue par la spec (Sécurité : « export et suppression ou anonymisation d'un client sur demande »), reportée à l'étape d puis faite maintenant.
98. **Export** : un dossier `client-AAAA-MM-JJ-xxxxxxxx` avec `donnees-client.json` (client, véhicules, traitements, photos, rendez-vous, documents, paiements) et une copie des photos.
99. **Anonymiser plutôt que supprimer** : nom remplacé par « Client anonymisé » ; courriel, téléphone, adresse et notes vidés ; plaques, NIV et notes des véhicules vidés ; notes des traitements, des rendez-vous et des brouillons vidées ; photos archivées ; client et véhicules archivés. Marque, modèle et année restent (non identifiants seuls). Irréversible, confirmé par une question.
100. **Factures émises intactes** : elles gardent leur copie figée du nom et de l'adresse (obligation comptable ; la spec dit « sans supprimer les factures »). Les paiements aussi.
101. **Limites** : les fichiers photo restent dans le dossier de données (pièces jointes jamais réécrites, seulement masquées) ; les anciennes sauvegardes et le dossier de synchro gardent les données jusqu'à leur remplacement. À faire valider par un comptable ou un conseiller (Loi 25), comme le demande la spec.

## Refonte de l'interface et modèle de facture

102. **Thème « liquid glass »** sans dépendance : surfaces translucides (`backdrop-filter: blur() saturate()`) et réfraction des bords par des filtres SVG déclarés dans `index.html` (`feImage` + `feDisplacementMap`, une carte de déplacement par type de surface : feuille, barre latérale, fenêtre). Chromium (Electron) accepte `url(#filtre)` dans `backdrop-filter`. Clair et sombre suivent le système ; « Réduire la transparence » donne des surfaces opaques. *Remplacée par 115 pour le flou en direct.*
103. **Police du système** (SF Pro sur Mac, Segoe UI sur Windows) : nette, aucune police à embarquer ni à télécharger.
104. **Infobulles** : attribut `data-tip` + CSS (`::after`), après une courte pause et au clavier. Aucun composant JS. Textes dans `fr.ts` (`documents.tips`, `tips`, `nav.tips`).
105. **Bouton principal en bleu** (`.primary`, et tout bouton d'envoi de formulaire) ; action irréversible en rouge (`.danger`).
106. **Modèle de facture** (inspiré du modèle québécois fourni) : bandeau foncé avec entreprise et type, coordonnées, « Facturé à », numéro et dates, lignes Description / Qté / Prix / Montant, notes, conditions, sous-total, taxes, total, montant payé, solde dû. Un seul gabarit (`invoicing/pdf.ts`) sert au PDF et à l'affichage d'un document finalisé dans l'application (cadre `iframe` isolé, sans script) : ce que tu vois est ce que le client reçoit.
107. **« PDF éditable » = brouillon modifiable dans l'application** sur une feuille au même format ; le PDF envoyé n'a pas de champs à remplir. Raison : une facture envoyée est immuable (spec) ; une correction passe par une note de crédit.
108. **Pas de TVH** sur le modèle (Ontario) : seules TPS et TVQ, et seulement si tu es inscrit. Le numéro d'inscription s'imprime sous « Conditions ».
109. **Calendrier** : FullCalendar garde son thème « classic », recoloré par ses propres variables CSS (`--fc-classic-*`).

## Corrections

110. **Page « Corrections »** (demandée) : corriger une erreur dans les chiffres, une seule à la fois, en étapes fixes : quoi (paiement, dépense, facture envoyée) → lequel → ce qui va changer (avant → après) → case « J’ai vérifié » → appliquer. Exige un dossier de sauvegarde : une sauvegarde est faite juste avant chaque correction (restaurable dans Réglages).
111. **Annuler, jamais effacer** : un paiement ou une dépense annulé est archivé (`archivedAt`) et sort des listes, des soldes et des totaux ; il reste dans la base et dans les exports complets. Événements `PaymentCancelled` et `ExpenseCancelled` dans le journal. Remplace les questions 62 et 75.
112. **Paiement annulé** : le montant payé de la facture est recalculé (statut Envoyée / Partiellement payée / Payée) ; annuler un remboursement remet l’argent sur la facture. Un paiement déjà remboursé s’annule seulement après son remboursement. Un acompte annulé avant la finalisation n’est jamais compté.
113. **Facture envoyée** : toujours immuable ; la page Corrections crée la note de crédit en brouillon (même mécanisme que sur la facture). Rien ne change dans les chiffres avant sa finalisation.
114. **Pas de bouton « Annuler » dans les listes** : les corrections vivent seulement dans leur page, pour éviter un clic par erreur.
115. **Verre rapide** : plus de `backdrop-filter` (flou et réfraction de l'arrière-plan recalculés à chaque image, sur le processeur : l'application ramait). Derrière une surface, il n'y a que le fond d'écran fixe ; chaque surface peint donc sa propre portion du fond, déformée par sa lentille SVG et peinte avec la surface (pas de calque à part, qui relancerait la lentille à chaque image) : calculée une fois, puis gardée. Le fond assombri derrière une fenêtre de dialogue n'est plus flouté. Même rendu, rien n'est recalculé au défilement ni au survol. Le contenu de la fenêtre principale défile à l'intérieur de la surface.
116. **Application plus légère** : seul SQLite (binaire natif) reste dans les dépendances livrées ; le reste (React, Drizzle, Zod, calendrier…) est déjà compilé dans le code de l'app. Code des écrans minifié (1,75 Mo → 0,78 Mo). Seul le binaire SQLite du système visé est inclus (better-sqlite3 en fournit huit). Textes internes d'Electron en français et anglais seulement (`electronLanguages`). Installateurs en compression maximale. Notre part du paquet : 45 Mo → environ 4 Mo. Le reste (≈ 100 Mo) est Electron lui-même (Chromium) : on ne descend pas plus bas sans changer de technologie.
117. **Correcteur d'orthographe d'Electron désactivé hors Mac** : sous Windows (et Linux), il téléchargeait ses dictionnaires chez Google, contraire au fonctionnement hors ligne. Sur Mac, celui du système reste actif (aucun téléchargement).

## Android (APK)

118. **Hors périmètre de la spec, fait à ta demande** : la spec met l'application mobile hors du MVP et dit qu'Android demande le serveur central (niveau 3). Tu as demandé un APK « complet et synchronisé » : il utilise la synchro niveau 1 telle quelle, par un dossier que Syncthing garde synchronisé entre tes postes, ton téléphone et ton serveur maison (Raspberry Pi ou vieux PC Linux). Toujours un seul poste à la fois (verrou).
119. **Même code** : le code « main » du bureau tourne dans la WebView d'Android. Au build (`android.vite.config.ts`), `electron`, `node:fs|path|os|crypto|url` et `better-sqlite3` sont remplacés par de petits équivalents (`src/android/shims`) qui appellent un pont Java synchrone (`Bridge.java`). SQLite natif d'Android : même fichier, mêmes migrations. Aucune dépendance JS ajoutée ; ni AndroidX ni Kotlin. Écartés : Capacitor ou React Native (dépendances, réécriture de la couche fichiers et SQLite).
120. **Outils de build Android** (hors npm) : JDK 17+, SDK Android (plateforme 36), Gradle 8.14. La stack du bureau ne change pas.
121. **Dossiers** : données dans le stockage privé de l'app. Dossiers de synchro et de sauvegarde choisis avec le sélecteur d'Android puis lus comme de vrais chemins : il faut « Accès à tous les fichiers » (`MANAGE_EXTERNAL_STORAGE`). Accepté pour un APK installé à la main ; le Play Store le refuserait (non prévu). Seulement un dossier du téléphone (pas Google Drive ni OneDrive).
122. **Aucun accès Internet** : l'APK n'a pas la permission `INTERNET`. Les écrans sont servis depuis l'APK (`appassets.androidplatform.net`, interceptés par l'app) ; tout autre chemin répond 404.
123. **Cycle de vie** : un téléphone ne « quitte » pas. Quand l'app passe en arrière-plan : envoi vers le dossier de synchro et verrou libéré ; au retour : verrou repris et état de synchro relu.
124. **PDF** : la WebView imprime dans un fichier par une petite classe placée dans le paquet `android.print` (les rappels d'impression n'ont pas de constructeur public). Si un futur Android l'empêche : fenêtre d'impression du système (« Enregistrer en PDF ») et un message.
125. **« Envoyer »** sur le téléphone : l'app de courriel s'ouvre avec le PDF joint (sur le bureau : courriel prérempli + PDF montré dans son dossier).
126. **Clé de signature** : générée hors de Git, remise à toi avec son mot de passe. Chaque mise à jour doit être signée par la même clé, sinon Android la refuse (désinstaller efface les données du téléphone : synchroniser avant). Sans `CEA_KEYSTORE`, le build est signé avec une clé de débogage (tests seulement).
127. **Écran de téléphone** (moins de 768 px) : menu en haut qui défile sur le côté, marges réduites, listes sur une ligne qui défilent sur le côté, aperçu d'un document réduit comme une page PDF. Le bureau ne change pas.
128. **Tests** : pas d'émulateur ici (pas de virtualisation). Le bundle Android est testé dans Chromium (Electron) avec un faux pont en Node (`tests/android/mockBridge.ts`, à garder en phase avec `Bridge.java`). Le Java est seulement compilé : à vérifier sur ton S24 Ultra.


## Style (passe « unslop »)

129. **Verre liquide gardé, décor retiré** (ta demande : « garde le liquid glass absolument »). Le fond n'a plus de taches violet, ciel, rose et vert : c'est une carrosserie grise sous deux lampes d'inspection (deux reflets en diagonale), et le verre courbe ces reflets sur ses bords. Un seul accent, le bleu de la facture (`#2563eb`), pour l'action principale, la sélection et le mois courant du graphique. Ont aussi changé :
    - le logo est plat ;
    - les boutons sont plats, sans halo, et ont le même arrondi que les champs ;
    - il n'y a plus de saut au survol ;
    - les en-têtes de tableau sont en casse normale ;
    - les titres sont en poids 500 ;
    - les statuts sont un point de couleur suivi du mot ;
    - l'icône Services est un vaporisateur.

    La facture (papier) ne change pas, puisque c'est le modèle demandé.

## Distribution

130. **Installateurs construits par GitHub Actions** à chaque nouveau numéro de version poussé sur `main`, et joints à la Release `v<version>`. Le `.dmg` exige un Mac, que nous n'avons pas ici ; c'est aussi la seule façon d'avoir les trois fichiers au même endroit.
    - **Pas de mise à jour automatique**, comme le veut la spec : l'app ne contacte jamais GitHub. On télécharge à la main.
    - **Le dépôt est public** : les installateurs le sont donc aussi. Ils ne contiennent ni données ni clé.
    - **La clé de signature Android** vit seulement dans les secrets du dépôt, que tu ajoutes toi-même. Elle n'est jamais dans Git.
    - **Actions tierces** : `actions/checkout`, `actions/setup-node` et `actions/setup-java` (GitHub), `gradle/actions/setup-gradle` (Gradle). Elles ne servent qu'à la construction et ne vont pas dans l'app.
