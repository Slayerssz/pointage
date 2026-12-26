/**
 * ÉCRAN PRÉPARÉ AU SURVOL DU MENU (option, liste 7, idée 414).
 *
 * Chaque écran arrive à la demande (App.tsx). Quand la souris passe sur
 * une ligne du menu, on demande déjà son code : au clic, il est là. Les
 * mêmes « import() » qu'App.tsx — le navigateur ne charge chaque morceau
 * qu'une fois, qu'il vienne d'ici ou de là.
 */
const ECRANS: Record<string, () => Promise<unknown>> = {
  pointage: () => import('../pages/agent/AgentPointagePage'),
  validation: () => import('../pages/validator/ValidationPage'),
  employes: () => import('../pages/validator/EmployesPage'),
  remplacants: () => import('../pages/validator/RemplacantsPage'),
  fiches: () => import('../pages/validator/FichesPointagePage'),
  sortie: () => import('../pages/validator/SortiePage'),
  sites: () => import('../pages/validator/SitesPage'),
  'espace-superviseur': () => import('../pages/admin/SectionSuperviseurs'),
  notes: () => import('../pages/NotesPage'),
  documents: () => import('../pages/rh/DocumentsRhPage'),
  parametres: () => import('../pages/admin/ParametresPage'),
  journal: () => import('../pages/admin/JournalPage'),
  feries: () => import('../pages/admin/FeriesPage'),
  paie: () => import('../pages/paie/SectionPaie'),
  bulletins: () => import('../pages/paie/BulletinsPage'),
  gestion: () => import('../pages/admin/GestionPage'),
  conges: () => import('../pages/rh/SuiviCongesPage'),
  demandes: () => import('../pages/rh/DemandesPage'),
}

const deja = new Set<string>()

/** Prépare l'écran d'un lien du menu (« /c/…/employes »). Sans effet s'il est déjà prêt. */
export function prechargerEcran(lien: string) {
  const segment = lien.split('?')[0].split('/').filter(Boolean).pop() ?? ''
  const importer = ECRANS[segment]
  if (!importer || deja.has(segment)) return
  deja.add(segment)
  importer().catch(() => deja.delete(segment))
}
