# ARCHITECTURE — Cantin Esthétique Auto

Source de vérité : `docs/PROMPT.pdf`. Ce document décrit **comment** on le construit. Toute modification d'architecture met ce fichier à jour.

---

## 1. Vue d'ensemble

```
┌──────────────────────────── Processus principal (Node) ────────────────────────────┐
│  core (bus, registre, planificateur, réglages, sauvegardes, textes)                 │
│  modules/<nom>/service.ts + ipc.ts   ──►  main/db (dépôts Drizzle) ──► SQLite local │
│  main/files (pièces jointes, PDF, sauvegardes, synchro)                             │
└───────────────▲─────────────────────────────────────────────────────────────────────┘
                │ IPC : un seul canal `invoke(canal, entrée)` validé par Zod
┌───────────────┴──── preload (contextBridge, ~30 lignes) ───┐
└───────────────▲────────────────────────────────────────────┘
┌───────────────┴──── Interface React (renderer, sandbox) ───────────────────────────┐
│  coque : menu latéral, Cmd/Ctrl+K, Cmd/Ctrl+N ; modules/<nom>/ui/*                 │
└────────────────────────────────────────────────────────────────────────────────────┘
```

L'interface ne touche jamais la base ni le disque. Tout passe par `window.api.invoke`.

---

## 2. Arborescence

```text
/src
├── main/
│   ├── index.ts              # crée la fenêtre, durcissement, cycle de vie (ouverture/fermeture → synchro)
│   ├── device.ts             # device.json (réglages propres au poste)
│   ├── ipc.ts                # routeur IPC : canal → { schéma Zod, handler }
│   ├── files/                # fs.ts (écriture atomique, erreurs disque), sync.ts (synchro niveau 1), puis attachments, pdf, ics
│   └── db/
│       ├── client.ts         # ouverture SQLite (WAL), tx(), compteur de changements
│       ├── migrate.ts        # sauvegarde automatique puis migrations Drizzle
│       ├── backup.ts         # sauvegarde (API backup de SQLite), liste, rotation, restauration
│       ├── export.ts         # export complet CSV + JSON
│       ├── migrations/       # générées par drizzle-kit, jamais modifiées après application
│       └── <module>/         # schema.ts + repo.ts par module (seul endroit qui connaît SQLite)
├── preload/index.ts          # expose { invoke, onEvent } — rien d'autre
├── renderer/
│   ├── main.tsx, App.tsx     # coque, menu, navigation par hash (#/clients/123)
│   ├── index.html            # filtres SVG de réfraction du thème liquid glass
│   ├── styles.css            # thème (variables clair/sombre, verre, boutons, infobulles data-tip, feuille .paper)
│   ├── icons.tsx             # icônes du menu
│   └── pages/                # écrans hors module : Réglages, Corrections (une correction guidée à la fois)
├── core/
│   ├── bus.ts                # bus d'événements de domaine + écriture EventLog
│   ├── registry.ts           # registre de modules (déclarations statiques ; accepte un manifeste plus tard)
│   ├── scheduler.ts          # tâches : au démarrage (rattrapage) puis toutes les heures
│   ├── settings.ts           # schéma Zod et valeurs par défaut des réglages
│   ├── contract.ts           # canaux IPC du noyau (entrée/sortie, schémas Zod)
│   └── texts/fr.ts           # TOUS les textes de l'interface, par espace de noms de module
├── modules/
│   └── <nom>/                # customers, services, invoicing, payments, appointments, expenses, dashboard
│       ├── module.ts         # déclaration : id, menu, événements émis/écoutés, tâches planifiées
│       ├── contract.ts       # schémas Zod des messages IPC (partagés main ↔ renderer)
│       ├── service.ts        # logique métier, API publique du module (main)
│       ├── ipc.ts            # handlers IPC (main)
│       ├── ui/               # pages React (renderer) ; invoicing/pdf.ts = gabarit unique du PDF et de l'aperçu
│       └── *.test.ts         # tests Vitest du module
├── integrations/             # vide dans le MVP (adaptateurs optionnels plus tard)
├── shared/                   # pur, sans E/S : money.ts, tax.ts, dates.ts, ids.ts, attachmentUrl.ts
└── android/                  # build Android : boot.ts, native.ts (pont Java), shims/ (electron, node:fs…, better-sqlite3)
/android                      # coquille Android (Java, Gradle) : WebView, Bridge.java, SQLite d'Android, PDF, sélecteurs
/android.vite.config.ts       # bundle Android : main + écrans dans une page, modules Node remplacés par src/android/shims
/tests/e2e                    # Playwright (_electron) ; android.e2e.ts = bundle Android sur un faux pont
/tests/android                # mockBridge.ts : Bridge.java imité en Node pour les tests
/scripts/seed.ts              # jeu de données fictives (npm run seed)
/.githooks/pre-commit         # prettier --check + eslint (git config core.hooksPath .githooks)
```

Ajouter un module (modèle : `src/modules/customers/`) :
1. `src/main/db/<nom>/schema.ts` + `repo.ts`, puis `npm run db:generate` (nouvelle migration).
2. `src/modules/<nom>/` : `module.ts` (déclaration + événements), `contract.ts` (canaux IPC + schémas Zod), `service.ts` (API publique), `main.ts` (`registerIpc`), `ui/index.tsx` (pages par chemin), tests.
3. Une ligne dans chaque liste : `src/modules/index.ts` (registre), `src/main/index.ts` (`setup<Nom>`), `moduleRoutes` dans `src/renderer/App.tsx`.

Le noyau (`src/core`) n'importe aucun module.

---

## 3. Règles techniques

| Sujet | Règle |
|---|---|
| Identifiants | `crypto.randomUUID()` (natif). **Générés par l'interface** pour les créations : un double clic renvoie le même id → `INSERT … ON CONFLICT DO NOTHING` → un seul document. |
| Montants | Entiers en cents CAD. Fonctions de `shared/money.ts` uniquement. |
| Taux | Entier en millièmes de pour cent : TPS 5 % = `5000`, TVQ 9,975 % = `9975`, rabais 10 % = `10000`. Taxe ou rabais = `round(montant × taux / 100 000)` (`shared/tax.ts`). Taux saisis dans les Réglages avec leur date (`settings.tax.rates`), jamais en dur. |
| Arrondi | Demi vers le haut, **par taxe sur le total imposable du document** (pas par ligne). TVQ non composée (calculée sur la même base que la TPS). |
| Dates | Horodatages : ISO UTC (`2026-12-10T15:00:00.000Z`). Dates civiles (échéance, dépense) : `YYYY-MM-DD` dans le fuseau `America/Toronto` (heure de Montréal). Conversion via `Intl` (natif) dans `shared/dates.ts`. |
| Archivage | `archivedAt` partout, jamais de `DELETE`. |
| Transactions | better-sqlite3 est synchrone : chaque action métier = une transaction `tx()`. Les écouteurs d'événements natifs s'exécutent **dans** cette transaction (tout ou rien). |
| Écritures fichiers | Fichier temporaire → `fsync` → `rename` (atomique). Erreur `ENOSPC`/dossier absent → message clair, fichier temporaire supprimé, rien d'écrasé. |
| Électron | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, CSP stricte, navigation et `window.open` bloqués, aucune page distante. |
| Chemins | `app.getPath('userData')` + `path.join`. Dev : `…/cantin-esthetique-auto-dev`. Tests : dossier temporaire passé par `CEA_DATA_DIR`. |
| Pièces jointes à l'écran | Servies par le protocole en lecture seule `cea-file://attachments/<sha256>.<ext>` (nom vérifié), jamais par `file://`. Photos : JPEG/PNG ≤ 2560 px gardées telles quelles ; plus grandes ou autres formats → JPEG 2560 px (`nativeImage`) ; illisibles ou > 50 Mo → refusées avec un message. |
| Validation | Zod avec messages en français (`z.config(z.locales.frCA())`). |

### Ce qui vit dans la base vs sur le poste

La base est copiée d'un poste à l'autre : **tout ce qui dépend du poste reste hors base**, dans `userData/device.json` :

```json
{ "deviceId": "uuid", "deviceName": "MacBook", "syncDir": "…", "backupDir": "…", "pdfDir": "…",
  "baseVersion": 12, "syncedChangeSeq": 4031 }
```

Dans la base (`settings`) : entreprise, logo, taxes, seuil, conditions de paiement, préfixe, N sauvegardes à garder. Les catégories de dépenses sont une table (`expense_categories`).

---

## 4. Modèle de données (MVP)

Toutes les tables : `id` (UUID texte), `createdAt`, `updatedAt`, `archivedAt` (nullable). `metadata` (JSON, défaut `{}`) sur customers, vehicles, appointments, invoices, payments.

| Table | Colonnes principales |
|---|---|
| `settings` | `key` (PK), `value` JSON validé par Zod. Contient aussi `sync.changeSeq` (compteur incrémenté à chaque transaction d'écriture). |
| `customers` | `name`, `companyName?`, `email?`, `phone?`, `address?`, `notes?`, `searchText` (minuscules sans accents, pour la recherche) |
| `vehicles` | `customerId`, `make`, `model`, `year?`, `color`, `plate`, `vin`, `sizeId`, `conditionNotes`, `searchText` (plaque aussi indexée sans espaces) |
| `vehicle_sizes` ¹ | `name`, `position` (liste modifiable, préremplie : compacte, berline, VUS, camion ; « enlever » = archiver) |
| `vehicle_treatments` ¹ | `vehicleId`, `appointmentId?`, `product`, `appliedOn`, `warrantyMonths?`, `nextMaintenanceOn?`, `notes?` |
| `attachments` | `sha256`, `relativePath` (`attachments/<sha256>.<ext>`), `mimeType`, `sizeBytes`, `originalName`, `ownerType` (`vehicle`\|`appointment`\|`expense`\|`company`), `ownerId`, `label?` (`before`\|`after`\|`receipt`\|`logo`) |
| `services` | `name`, `description?`, `category?`, `durationMin`, `basePriceCents`, `taxable`, `isAddon` (supplément) |
| `service_prices` | `serviceId`, `sizeId`, `priceCents` — unique (`serviceId`, `sizeId`) |
| `packages` ¹ | forfait : `name`, `description?`, `items` JSON `[{serviceId, quantity}]` (ordre = position) |
| `appointments` | `customerId`, `vehicleId`, `startsAt` (UTC), `durationMin`, `status` (`planned`\|`in_progress`\|`done`\|`cancelled`\|`no_show`), `notes?`, `invoiceId?` |
| `appointment_services` | `appointmentId`, `serviceId?`, `description`, `quantity`, `unitPriceCents`, `durationMin`, `taxable`, `position` |
| `invoices` | soumissions, factures et notes de crédit (une table, voir DECISIONS 48) : `kind` (`quote`\|`invoice`\|`credit_note`), `status` (`draft`\|`sent`\|`accepted`\|`declined`\|`partially_paid`\|`paid`\|`cancelled`), `numberYear`/`numberSeq`/`number` (attribués à la finalisation, unique par type et année), `customerId`, `vehicleId?`, `quoteId?`, `creditedInvoiceId?`, `issuedOn?`, `dueOn?`, `subtotalCents`, `discountCents`, `taxableBaseCents`, `tpsCents`, `tvqCents`, `totalCents`, `paidCents`, `creditedCents`, `taxSnapshot` JSON, `billingSnapshot` JSON, `notes` |
| `invoice_lines` | `invoiceId`, `position`, `serviceId?`, `description`, `quantity` (entier), `unitPriceCents`, `discountType?` (`amount`\|`percent`), `discountValue` (cents, ou millièmes de % : 10 % = 10000), `taxable`, `lineTotalCents`. Brouillon modifié → anciennes lignes archivées. |
| `payments` | `invoiceId?`, `appointmentId?` (étape h), `quoteId?` (acompte), `creditNoteId?` (remboursement), `receivedOn`, `amountCents` (négatif = remboursement), `method` (`cash`\|`interac`\|`card`\|`transfer`\|`cheque`), `reference?`, `note?` |
| `expenses` | `spentOn`, `vendor`, `categoryId`, `totalCents` (taxes incluses), `tpsCents?`, `tvqCents?`, `method`, `receiptAttachmentId?`, `note?` |
| `expense_categories` | `name`, `position` (liste modifiable, préremplie) |
| `event_log` | `type`, `module`, `payload` JSON, `occurredAt` |

¹ Absentes de la liste du prompt mais exigées par ses règles ou par toi (tailles modifiables, traitements de longue durée, forfaits). Voir DECISIONS.md.

### Tailles et forfaits modifiables à tout moment

- Tailles et forfaits se créent, se modifient et s'archivent dans l'écran Services, sans redémarrer.
- **Enlever = archiver** : une taille ou un forfait archivé n'est plus proposé, mais les véhicules, prix et documents qui l'utilisent restent intacts.
- Prix d'un service pour un véhicule : le prix de sa taille s'il est défini (même si la taille est archivée), sinon le prix de base.
- Un forfait **copie** ses lignes dans le rendez-vous ou la facture ; tu les ajustes librement sur le document. Modifier le forfait ensuite ne change jamais un document existant.

### Règles de facturation

- **Numéro** attribué au passage `draft → sent`, dans la transaction : `MAX(numéro de l'année) + 1`, index unique (`kind`, `number`). Un brouillon n'a pas de numéro → l'archiver ne crée aucun trou. Un seul écrivain (un processus, un poste) → pas de trou même après plantage (transaction annulée = numéro jamais pris). Format `{préfixe}{AAAA}-{0001}` ; notes de crédit `NC-{AAAA}-{0001}` ; soumissions `S-{AAAA}-{0001}`.
- **Immuabilité** : des déclencheurs SQLite (migration 0003) refusent toute modification d'un document finalisé (sauf `status`, `paidCents`, `creditedCents`, archivage), de ses lignes, et toute suppression. Le service le refuse aussi avec un message clair. Tests dédiés.
- **Instantanés** : à l'envoi, `billingSnapshot` (entreprise, client, véhicule) et `taxSnapshot` (inscrit oui/non, taux, numéros) sont figés. Changer un taux ou s'inscrire ne modifie jamais une facture émise.
- **Taxes** : appliquées seulement si `tax.registered` **et** `issuedOn ≥ tax.effectiveFrom` ; taux = dernier taux de chaque taxe en vigueur à `issuedOn`. Une note de crédit reprend les taxes de la facture qu'elle crédite.
- **Note de crédit** : créée depuis une facture finalisée (lignes copiées, modifiables pour un crédit partiel). Total ≤ reste à créditer (+ 1 ¢ par taxe d'écart d'arrondi). Crédit total → facture `cancelled`.
- **Statut payé** : le service payments appelle `invoicing.addPaid` (même transaction) ; `0 < paid < total` → `partially_paid`, `paid + crédité ≥ total` → `paid` ; `cancelled` reste `cancelled`. Paiement > solde : refusé.
- **Rendez-vous** (`src/modules/appointments`) : `startsAt` en UTC, saisi et affiché à l'heure de Montréal (`montrealToUtc`/`utcToMontreal`, Temporal) : un changement d'heure ne déplace jamais un rendez-vous. Chevauchement (avec un rendez-vous ni annulé ni absent) ou date passée → avertissements, rien n'est écrit tant qu'ils ne sont pas confirmés ; vérifiés seulement si l'heure ou la durée change. « Créer la facture » (rendez-vous terminé) : brouillon prérempli, `invoiceId` lié, deux clics = la même facture. Acompte sur un rendez-vous planifié ou en cours, sans facture : suit la facture créée (`InvoiceCreated.appointmentId`). Rappel : notification la veille (tâche horaire, une fois par rendez-vous via `event_log`) et message à copier. `.ics` : écrit dans `tmp/` puis ouvert avec l'agenda par défaut (heures UTC, texte échappé, lignes pliées à 75 octets).
- **Dépenses** (`src/modules/expenses`) : montant total taxes incluses ; TPS/TVQ demandées et gardées seulement si inscrit. Reçu : copié dans `attachments/` dès qu'il est choisi (image redimensionnée comme une photo, PDF vérifié par son en-tête, 50 Mo max), lié à la dépense à l'enregistrement (`attachments`, `ownerType` `expense`) ; le nom renvoyé par l'écran est revérifié (empreinte + existence). Totaux par catégorie et par mois calculés à partir des lignes de l'année. Catégories : liste modifiable (ajouter, renommer, enlever = archiver), préremplie par la migration 0006.
- **Tableau de bord** (`src/modules/dashboard`, page d'accueil) : lit les services publics (`invoicing.issuedBetween`, `invoicing.topServices`, `invoicing.list`, `payments.between`, `expenses.between`, `appointments.list`), n'écrit rien. Définitions : *revenus* = factures finalisées émises dans la période moins les notes de crédit, avant taxes ; *encaissé* = paiements reçus (acomptes compris, remboursements soustraits) ; *dépenses* = total moins TPS/TVQ saisies ; *profit estimé* = revenus − dépenses ; *impayées* = factures envoyées ou partiellement payées (solde) ; *à relancer* = étape de relance en cours. *Seuil de petit fournisseur* (si non inscrit) : ventes avant taxes des 5 trimestres civils (en cours + 4 précédents) ; indicateur = le plus élevé des deux totaux de 4 trimestres consécutifs ; avertissement à 80 %, dépassement au-delà de 100 %. Exports comptables : CSV (BOM UTF-8, `;`, virgule décimale, notes de crédit en négatif) des factures, paiements et dépenses de la période, + résumé TPS/TVQ perçues et payées si inscrit.
- **Paiements** (`src/modules/payments`) : un seul formulaire ; le type dépend du document choisi. Facture finalisée → paiement. Soumission finalisée non refusée ni convertie, ou rendez-vous → acompte (≤ total − acomptes déjà reçus), rattaché à la facture issue de la soumission (`InvoiceCreated`) et déduit à sa finalisation (`InvoiceSent` ; acomptes > total → finalisation refusée, aucun numéro pris). Note de crédit finalisée → remboursement (≤ reste de la note et ≤ payé sur la facture), stocké en négatif. L'identifiant vient de l'écran : un double clic n'enregistre qu'un paiement.
- **En retard** : calculé (`status ∈ {sent, partially_paid}` et `dueOn < aujourd'hui Montréal`), jamais stocké.
- **Annulée** : une facture envoyée est annulée par une note de crédit du montant total.
- **Relances** : J-3, J0, J+7 (jamais le jour d'émission). Notification envoyée une seule fois par (facture, étape) : vérifié via `event_log` (`InvoiceReminderNotified`). Rien n'est écrit s'il n'y a rien à notifier (sinon la synchro verrait un faux changement).
- **PDF** : HTML échappé (`modules/invoicing/pdf.ts`) imprimé par une fenêtre cachée (`printToPDF`, JavaScript désactivé) dans le dossier PDF du poste (`device.json`). « Envoyer » = PDF + `mailto:` + dossier ouvert ; désactivé sans courriel.

---

## 5. Événements de domaine

Livrés de façon synchrone dans la transaction de l'émetteur et écrits dans `event_log`.

| Événement | Émis par | Écouté par |
|---|---|---|
| `CustomerCreated`, `CustomerUpdated`, `CustomerArchived` | customers | — |
| `CustomerAnonymized` | customers | appointments (vide les notes), invoicing (vide les notes des brouillons) |
| `VehicleCreated`, `VehicleUpdated`, `AttachmentAdded` | customers | — |
| `QuoteSent`, `QuoteAccepted` | invoicing | — |
| `InvoiceCreated` { quoteId?, appointmentId? } | invoicing | payments (rattache les acomptes de la soumission ou du rendez-vous) |
| `CreditNoteIssued`, `InvoiceReminderNotified` | invoicing | — |
| `InvoiceSent` | invoicing | payments (applique les acomptes) |
| `PaymentReceived`, `PaymentRefunded` | payments | — (le solde est mis à jour par appel direct à `invoicing.addPaid`) |
| `InvoicePaid` | invoicing | — |
| `AppointmentScheduled`, `AppointmentRescheduled`, `AppointmentStatusChanged`, `AppointmentCompleted`, `AppointmentReminderNotified` | appointments | — |
| `ExpenseRecorded` | expenses | — |
| `SettingsChanged`, `TaxRegistrationActivated` | core | — |
| `BackupCompleted`, `BackupFailed`, `SyncPushed`, `SyncImported`, `SyncConflictDetected` | core | — |

Le tableau de bord n'écoute rien dans le MVP : il appelle les fonctions de lecture publiques des services (`invoicing.issuedBetween`, `payments.between`, `expenses.between`, etc.).

### Tâches planifiées (au démarrage, puis toutes les heures)

| Tâche | Module |
|---|---|
| Sauvegarde quotidienne si la dernière a plus de 24 h ; alerte si aucune depuis 7 jours | core |
| Relances de factures (J-3, J0, J+7) → notification système | invoicing |
| Rappels de rendez-vous de demain → notification système | appointments |

---

## 6. Sauvegardes

- Dossier choisi (`device.json.backupDir`), distinct du dossier de synchronisation.
- Les sauvegardes automatiques (avant migration, avant import de synchro) vont dans le dossier de sauvegarde, ou dans `userData/safety-backups/` si aucun n'est choisi.
- Une sauvegarde = `cea-AAAAMMJJ-HHmmss-mmm.db` (millisecondes : deux sauvegardes ne s'écrasent jamais) (API `db.backup()` de better-sqlite3, vérifiée par `PRAGMA integrity_check`) + copie des pièces jointes manquantes dans `backupDir/attachments/` (immuables, nommées par empreinte → jamais recopiées).
- Garder les N dernières (réglage). Avant chaque migration et avant chaque import de synchro : sauvegarde automatique.
- Restauration : sauvegarde de l'état courant → copie de la sauvegarde choisie → redémarrage de l'application.
- Export complet : un CSV par table (UTF-8 avec BOM, séparateur `;`) + un `export.json`.
- Les clés d'API (safeStorage) ne sont jamais dans la base, donc jamais dans les sauvegardes.

---

## 7. Synchronisation entre postes (niveau 1)

Dossier de synchro : `snapshot.db`, `manifest.json`, `lock.json`, `attachments/`. La base active reste dans `userData` ; `-wal`/`-shm` ne quittent jamais ce dossier.

**Changements locaux** = `settings['sync.changeSeq'] ≠ device.json.syncedChangeSeq` (le compteur est incrémenté par `tx()` à chaque écriture).

**Pousser** (fermeture, bouton « Synchroniser maintenant ») — seulement s'il y a des changements locaux :
1. Copier les pièces jointes absentes.
2. `db.backup()` vers `snapshot.db.tmp`.
3. `integrity_check` + SHA-256 → `rename` en `snapshot.db`.
4. Écrire `manifest.json` **en dernier** (`version = baseVersion + 1`, `deviceId`, date, empreinte, `schemaVersion`, comptes par table, **liste des pièces jointes**).
5. Mettre à jour `baseVersion` et `syncedChangeSeq` (lus dans l'instantané). À la fermeture : supprimer `lock.json` s'il est à nous.

**Ouvrir** : écrire `lock.json` (avertir s'il vient d'un autre poste), lire `manifest.json` :

| Cas | Action |
|---|---|
| Manifeste illisible, empreinte de `snapshot.db` ≠ manifeste ou pièce jointe absente | Ne rien importer : « Synchronisation en cours, réessaie dans quelques instants ». |
| `schemaVersion` distant > local | Refuser : « Mets l'application à jour sur ce poste ». |
| `version = baseVersion` | Rien. |
| `version > baseVersion`, aucun changement local | Proposer l'import → sauvegarde locale → copie → redémarrage. |
| `version > baseVersion` **et** changements locaux | **Conflit** : écran avec poste, date, totaux (clients, factures, paiements, rendez-vous) des deux côtés. La version écartée est gardée comme sauvegarde datée. |
| `version < baseVersion` (impossible sauf dossier restauré) ou local plus récent | Poussé à la fermeture. |

Changer de dossier de synchro remet `baseVersion` à 0 ; si la base locale a déjà des données, elles comptent comme changements (jamais remplacées sans choix : conflit).

Le code de synchro (`src/main/files/sync.ts`) prend des chemins en paramètre : les tests simulent deux postes (deux dossiers de données) et un dossier de synchro.

---

## 8. Plan par étapes

Chaque étape : une branche, ses tests, arrêt pour validation.

| Étape | Livrable | Tests principaux |
|---|---|---|
| **a** | ARCHITECTURE.md, CLAUDE.md, PROGRESS.md, DECISIONS.md | — |
| **b** | Squelette Electron + Vite + React + Tailwind ; SQLite + migrations + sauvegarde pré-migration ; réglages ; sauvegardes (auto, N dernières, restauration, export) ; bus + EventLog ; registre ; planificateur ; menu ; Cmd/Ctrl+K vide ; `npm run dev/test/lint/typecheck` ; hook pre-commit | sauvegarde → restauration identique ; disque plein/dossier absent ; écriture atomique ; bus dans la transaction ; l'app se lance (Playwright) |
| **c** | Synchronisation niveau 1 + écran de conflit + `lock.json` | les 6 tests obligatoires du prompt avec deux postes simulés |
| **d** | Clients et véhicules : fiches, recherche, pagination, photos (redimensionnées par `nativeImage`), traitements, archivage | client avec factures non supprimable ; recherche nom partiel/plaque ; photo persistante après redémarrage |
| **e** | Services, tailles modifiables, prix par taille, suppléments, forfaits modifiables | bon prix selon la taille / prix de base ; taille archivée → garde son prix ; forfait préremplit ; modifier un forfait ne change pas un document existant |
| **f** | Soumissions, factures, notes de crédit, taxes, numérotation, PDF (`printToPDF`), « Envoyer » (`mailto:` + dossier du PDF), relances | calculs à la main validés par toi ; immuabilité ; numérotation sans trou ; conversion soumission → facture ; taux changés sans effet sur l'émis |
| **g** | Paiements, acomptes, remboursements | partiel/payé ; dépassement refusé ; acompte appliqué |
| **h** | Rendez-vous : calendrier (composant existant), conflits, rappels, « Créer la facture », export `.ics` | chevauchement ; facture préremplie ; `.ics` valide ; changement d'heure |
| **i** | Dépenses, catégories, reçus, totaux | reçu persistant ; totaux par catégorie/mois |
| **j** | Tableau de bord, seuil de petit fournisseur, exports CSV comptables | chiffres = somme des données ; seuil 80 %/100 % ; CSV avec accents |
| **k** | Emballage electron-builder (`.dmg`, `.exe`) | installation et lancement sur les deux systèmes (manuel) |

Commandes prévues : `npm run dev`, `npm test`, `npm run test:e2e`, `npm run lint`, `npm run typecheck`, `npm run seed`, `npm run dist` (installateur du système courant, config dans `electron-builder.yml`).

### Dépendances prévues (chacune justifiée à son étape)

Étape b : `electron`, `electron-vite` (Vite pour main + preload + renderer), `react`, `react-dom`, `typescript`, `better-sqlite3`, `drizzle-orm`, `drizzle-kit`, `zod`, `tailwindcss` + `@tailwindcss/vite`, `vitest`, `@playwright/test`, `eslint` + `typescript-eslint`, `prettier`, `electron-builder`.
Étape h : `@fullcalendar/react` 7 (calendrier jour/semaine/mois, MIT ; v7 regroupe les vues et le glisser-déposer dans un seul paquet) et `temporal-polyfill` (exigé par FullCalendar 7 ; sert aussi à convertir l'heure de Montréal en UTC, changements d'heure compris). Étape j : aucune — le graphique des 12 mois est fait de barres HTML/CSS (une série, une couleur, valeurs exactes au survol et dans un tableau), plus léger qu'une bibliothèque.
Pas de routeur (hash + `switch`), pas de bibliothèque de dates (`Intl`), pas d'UUID (`crypto`), pas de PDF (`printToPDF`), pas d'images (`nativeImage`), pas de husky (`core.hooksPath`).

---

## 9. Points d'extension

1. **Registre de modules** (`core/registry.ts`) : `register(déclaration)` ; même forme pour `module.ts` et, plus tard, un manifeste stocké en base.
2. **Bus + EventLog** (`core/bus.ts`).
3. **Adaptateurs** (`src/integrations/<nom>/`) : une interface minimale, clé dans safeStorage ; l'interface affiche quelles données quittent l'ordinateur.
4. **Textes** (`core/texts/fr.ts`) : un objet par espace de noms ; une autre langue = un autre fichier de même forme.
5. **metadata** JSON sur 5 tables.
6. **SDK `ctx`** : phase 2 (non codé). Les services publics des modules en sont la base.
7. **Interface déclarative** : phase 2 (non codé).
8. **Couche de stockage unique** (`main/db/*/repo.ts`) : remplaçable par un client serveur.

### Modules futurs → point d'extension utilisé

| Module futur | Point d'extension |
|---|---|
| Inventaire de produits | Nouveau module (registre) + écoute `InvoiceSent` pour décrémenter le stock. |
| Rappels d'entretien automatiques | Tâche planifiée d'un module qui lit `vehicle_treatments.nextMaintenanceOn` via le service customers. |
| Envoi de courriels et de textos | Adaptateur `integrations/email` / `integrations/sms` appelé sur `InvoiceSent` et rappels. |
| Paiements en ligne | Adaptateur `integrations/payments` (lien par API, statut vérifié par tâche planifiée, jamais de webhook) qui appelle `payments.record` (émet `PaymentReceived`). |
| Synchronisation du calendrier | Adaptateur `integrations/calendar` à l'écoute des événements `Appointment*`. |
| Rapprochement bancaire | Nouveau module qui lit paiements et dépenses via leurs services publics. |
| Formulaire de réservation en ligne | Petit serveur externe + adaptateur qui crée des rendez-vous via le service appointments. |
| Application Android + serveur central (synchro niveau 3) | Remplacement de la couche de stockage (`main/db`) par un client serveur ; UUID, `updatedAt`, `archivedAt` déjà en place. |
| Scripts (phase 2) | Registre dynamique + SDK `ctx` + bus + interface déclarative ; exécution QuickJS WASM dans un worker. |
