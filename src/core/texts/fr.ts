// Every user-facing string. Another language = another file with the same shape.
export const fr = {
  app: { name: 'Cantin Esthétique Auto' },
  nav: { settings: 'Réglages' },
  search: {
    title: 'Recherche',
    placeholder: 'Clients, plaques, factures…',
    soon: 'La recherche arrive avec le module Clients.',
  },
  common: {
    save: 'Enregistrer',
    saving: 'Enregistrement…',
    saved: 'Enregistré.',
    none: 'Aucun',
    loading: 'Chargement…',
  },
  settings: {
    title: 'Réglages',
    company: 'Entreprise',
    companyName: 'Nom',
    address: 'Adresse',
    phone: 'Téléphone',
    email: 'Courriel',
    invoicing: 'Facturation',
    invoicePrefix: 'Préfixe de numérotation (ex. CEA- donne CEA-2026-0001)',
    paymentTermsDays: 'Délai de paiement par défaut (jours, 0 = payable à la réception)',
    threshold: 'Seuil de petit fournisseur ($)',
    thresholdInvalid: 'Montant invalide. Exemple : 30 000,00',
  },
  backup: {
    title: 'Sauvegardes',
    folder: 'Dossier de sauvegarde',
    folderHint: 'Idéalement un dossier OneDrive ou Dropbox, distinct du dossier de synchronisation.',
    choose: 'Choisir…',
    keep: 'Nombre de sauvegardes à garder',
    now: 'Sauvegarder maintenant',
    done: 'Sauvegarde terminée.',
    list: 'Sauvegardes disponibles',
    empty: 'Aucune sauvegarde. Choisis un dossier puis clique sur « Sauvegarder maintenant ».',
    restore: 'Restaurer',
    restoreConfirm:
      'Restaurer cette sauvegarde ? Les données actuelles seront d’abord sauvegardées, puis l’application redémarrera.',
    noFolder: 'Aucun dossier de sauvegarde choisi. Va dans Réglages → Sauvegardes.',
    stale: 'Aucune sauvegarde depuis plus de 7 jours. Va dans Réglages → Sauvegardes.',
    failed: 'La dernière sauvegarde automatique a échoué :',
    folderMissing: 'Le dossier de sauvegarde est introuvable. Branche le disque ou choisis un autre dossier.',
    notFound: 'Cette sauvegarde est introuvable.',
    corrupt: 'Cette sauvegarde est endommagée. Choisis-en une autre.',
  },
  sync: {
    title: 'Synchronisation entre ordinateurs',
    folder: 'Dossier de synchronisation',
    folderHint:
      'Un dossier OneDrive ou Dropbox présent sur tous tes ordinateurs, distinct du dossier de sauvegarde. Ta base reste sur cet ordinateur ; seule une copie y est déposée.',
    choose: 'Choisir…',
    now: 'Synchroniser maintenant',
    pushed: 'Synchronisation terminée.',
    missingDir: 'Le dossier de synchronisation est introuvable. Vérifie que OneDrive ou Dropbox est ouvert.',
    incomplete: 'Synchronisation en cours, réessaie dans quelques instants.',
    retry: 'Réessayer',
    newerSchema:
      'Mets l’application à jour sur ce poste : la copie synchronisée vient d’une version plus récente.',
    remoteNewer:
      'Une version plus récente existe dans le dossier de synchronisation. Importe-la ou règle le conflit avant de synchroniser.',
    importAvailable: (name: string, at: string) =>
      `Une version plus récente est disponible (${name}, ${at}).`,
    import: 'Importer',
    importConfirm:
      'Importer la version synchronisée ? Tes données actuelles seront d’abord sauvegardées, puis l’application redémarrera.',
    conflictTitle: 'Conflit de synchronisation',
    conflictText:
      'Les deux ordinateurs ont été modifiés depuis la dernière synchronisation. Choisis la version à garder : l’autre sera conservée comme sauvegarde datée.',
    thisDevice: 'Cet ordinateur',
    remote: 'Version synchronisée',
    device: 'Poste',
    date: 'Dernière modification',
    totals: {
      customers: 'Clients',
      invoices: 'Factures',
      payments: 'Paiements',
      appointments: 'Rendez-vous',
    },
    keep: 'Garder cette version',
    keepConfirm: 'Garder cette version ? L’autre sera conservée comme sauvegarde datée.',
    openedElsewhere: (name: string, at: string) =>
      `L’application semble ouverte sur ${name} depuis ${at}. Si c’est le cas, ferme-la là-bas avant de travailler ici.`,
    closeFailed: 'La synchronisation à la fermeture a échoué. Tes données sont intactes sur cet ordinateur.',
  },
  export: { title: 'Exporter toutes les données (CSV et JSON)', done: 'Export terminé dans :' },
  errors: {
    diskFull: 'Le disque est plein. Libère de l’espace puis réessaie. Aucune donnée n’a été perdue.',
    noAccess: 'Accès refusé à ce dossier. Choisis un autre dossier.',
    invalidInput: 'Données invalides. Vérifie le formulaire.',
    unexpected: 'Erreur inattendue. Réessaie ; si ça continue, redémarre l’application.',
  },
} as const
export const t = fr
