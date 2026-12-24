import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import EspaceSuperviseur from './pages/superviseur/EspaceSuperviseur'
import { estSuperviseur } from './lib/superviseur'
import { useReglages } from './lib/reglages'
import { Spinner } from './components/ui'
import GardeFou from './components/GardeFou'
import HoteConfirmation from './components/Confirmation'
import type { UserRole } from './lib/types'
import { aLeDroit, estAdministrateur } from './lib/roles'

/* LES ÉCRANS SE CHARGENT À LA DEMANDE. Le premier écran s'ouvrait après
   avoir téléchargé TOUT le logiciel — la paie, les documents, l'éditeur,
   l'OCR — même pour pointer un site. Chaque section arrive désormais
   quand on l'ouvre, et le navigateur la garde ensuite.

   APRÈS UNE MISE EN LIGNE, un onglet resté ouvert peut demander un
   morceau qui n'existe plus : on recharge la page une fois, et l'on
   repart sur la version nouvelle au lieu d'afficher une panne. */
function charger<T extends { default: React.ComponentType }>(importer: () => Promise<T>) {
  return lazy(async () => {
    try {
      const m = await importer()
      sessionStorage.removeItem('rechargement-module')
      return m
    } catch (e) {
      if (!sessionStorage.getItem('rechargement-module')) {
        sessionStorage.setItem('rechargement-module', '1')
        window.location.reload()
        return await new Promise<T>(() => {})
      }
      throw e
    }
  })
}
const CompanySelectPage = charger(() => import('./pages/CompanySelectPage'))
const AgentPointagePage = charger(() => import('./pages/agent/AgentPointagePage'))
const ValidationPage = charger(() => import('./pages/validator/ValidationPage'))
const EmployesPage = charger(() => import('./pages/validator/EmployesPage'))
const RemplacantsPage = charger(() => import('./pages/validator/RemplacantsPage'))
const FichesPointagePage = charger(() => import('./pages/validator/FichesPointagePage'))
const NotesPage = charger(() => import('./pages/NotesPage'))
const DocumentsRhPage = charger(() => import('./pages/rh/DocumentsRhPage'))
const SortiePage = charger(() => import('./pages/validator/SortiePage'))
const GestionPage = charger(() => import('./pages/admin/GestionPage'))
const SectionSuperviseurs = charger(() => import('./pages/admin/SectionSuperviseurs'))
const AccueilSuperviseur = charger(() => import('./pages/superviseur/AccueilSuperviseur'))
const FicheDuJour = charger(() => import('./pages/superviseur/FicheDuJour'))
const NotesSuperviseur = charger(() => import('./pages/superviseur/NotesSuperviseur'))
const MesDemandes = charger(() => import('./pages/superviseur/MesDemandes'))
const PlanningSite = charger(() => import('./pages/superviseur/PlanningSite'))
const HistoriqueSuperviseur = charger(() => import('./pages/superviseur/HistoriqueSuperviseur'))
const CompteSuperviseur = charger(() => import('./pages/superviseur/CompteSuperviseur'))
const ParametresPage = charger(() => import('./pages/admin/ParametresPage'))
const JournalPage = charger(() => import('./pages/admin/JournalPage'))
const FeriesPage = charger(() => import('./pages/admin/FeriesPage'))
const SitesPage = charger(() => import('./pages/validator/SitesPage'))
const SectionPaie = charger(() => import('./pages/paie/SectionPaie'))
const BulletinsPage = charger(() => import('./pages/paie/BulletinsPage'))
const SuiviCongesPage = charger(() => import('./pages/rh/SuiviCongesPage'))
const DemandesPage = charger(() => import('./pages/rh/DemandesPage'))
const NouvelleDemande = charger(() => import('./pages/superviseur/NouvelleDemande'))

/** Ce qu'on voit le temps qu'une section arrive : une fraction de seconde. */
const Attente = () => (
  <div className="flex min-h-[40vh] items-center justify-center">
    <Spinner />
  </div>
)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      /* UNE PANNE PASSAGÈRE SE RÉESSAIE, UN REFUS NON. Un réseau qui
         hoquette ou un jeton qui se renouvelle donnait un message rouge
         d'une seconde ; on réessaie deux fois avant de rien dire. Un
         refus de la base (droits, règle) se montre tout de suite. */
      retry: (n, e) => {
        const code = String((e as { code?: string } | null)?.code ?? '')
        if (code === 'P0001' || /^(23|42)/.test(code) || code === 'PGRST202') return false
        return n < 2
      },
      refetchOnWindowFocus: false,
    },
  },
})

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, profile, loading } = useAuth()
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Chargement…" />
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  if (!profile) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center text-sm text-slate-600">
        <p className="font-medium text-red-600">Profil introuvable.</p>
        <p className="mt-2">
          Votre compte existe mais aucun profil (rôle) ne lui est associé. Contactez
          l'administrateur.
        </p>
      </div>
    )
  }
  return <>{children}</>
}

/** Les rôles de chaque écran : les mêmes que les gardes des routes ci-dessous. */
const ROLES_DES_ECRANS: Record<string, UserRole[]> = {
  pointage: ['agent', 'admin'],
  validation: ['validator', 'admin', 'rh'],
  journal: ['owner', 'dev'],
  employes: ['validator', 'admin', 'rh'],
  sortie: ['validator', 'paie', 'rh', 'admin'],
  remplacants: ['validator', 'admin'],
  sites: ['validator', 'admin'],
  fiches: ['validator', 'admin', 'rh'],
  'espace-superviseur': ['validator', 'rh', 'paie', 'admin'],
  conges: ['validator', 'admin', 'rh', 'paie'],
  demandes: ['validator', 'admin', 'rh'],
  parametres: ['admin'],
  paie: ['paie', 'admin', 'validator'],
  bulletins: ['paie', 'admin', 'validator'],
  gestion: ['admin'],
  feries: ['admin'],
}

/** Redirige l'index de l'entreprise vers l'onglet par défaut du rôle. */
function CompanyIndexRedirect() {
  const { profile } = useAuth()
  const { companyId } = useParams()
  // L'ÉCRAN D'ACCUEIL CHOISI SUR CE POSTE PASSE DEVANT.
  // Celui qui ne fait que pointer n'a rien à faire sur Employés chaque
  // matin ; celui qui tient la caisse veut La Paie. Le défaut par rôle
  // ne sert plus que si personne n'a choisi.
  const [reglages] = useReglages()
  const parDefaut =
    estAdministrateur(profile?.role) || profile?.role === 'validator' || profile?.role === 'rh'
      ? 'employes'
      : profile?.role === 'paie'
        ? 'paie'
        : 'pointage'
  const voulu = (reglages.ecranDepart ?? '').trim()
  const permis = aLeDroit(profile?.role, ['validator', 'superviseur', 'paie', 'rh',
                                          'admin', 'owner', 'dev'])
  /* L'ÉCRAN CHOISI DOIT ÊTRE OUVERT AU COMPTE QUI ENTRE. Le réglage tient
     au POSTE, pas au compte : quelqu'un choisit « Pointage », se
     déconnecte, et la personne suivante, qui n'a pas le Pointage, était
     renvoyée ici… qui la renvoyait là-bas. Une boucle, et un écran figé.
     Un écran que le rôle n'ouvre pas laisse la place au défaut. */
  const ouvert = (ecran: string) => {
    const roles = ROLES_DES_ECRANS[ecran.split(/[?/]/)[0]]
    return !roles || aLeDroit(profile?.role, roles)
  }
  const target = voulu && permis && ouvert(voulu) ? voulu : parDefaut
  return <Navigate to={`/c/${companyId}/${target}`} replace />
}

/**
 * Le superviseur, ramené chez lui.
 *
 * Son espace est une autre application : une barre en bas, une
 * colonne, de grandes cibles. Lui servir la coquille du bureau — même
 * vide — c'est le perdre. Et c'est l'autre moitié de la règle qui
 * interdit déjà à un non-superviseur d'ouvrir son espace.
 */
function HorsDuBureau({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth()
  if (profile && estSuperviseur(profile.role)) {
    return <Navigate to="/superviseur/accueil" replace />
  }
  return <>{children}</>
}

function RequireRole({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  const { profile } = useAuth()
  const { companyId } = useParams()
  if (!aLeDroit(profile?.role, roles)) {
    return <Navigate to={`/c/${companyId}`} replace />
  }
  return <>{children}</>
}

/**
 * OÙ L'ON ATTERRIT EN ENTRANT.
 *
 * Le superviseur n'a rien à faire dans le choix d'une société : son
 * espace lui montre déjà les sites qu'on lui a confiés, et la société
 * vient avec eux. Tous les autres gardent l'écran d'avant, au mot près.
 */
function AccueilSelonLeRole() {
  const { profile } = useAuth()
  if (profile && estSuperviseur(profile.role)) {
    return <Navigate to="/superviseur/accueil" replace />
  }
  return <CompanySelectPage />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<Attente />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <AccueilSelonLeRole />
                </RequireAuth>
              }
            />
            {/* ── L'ESPACE SUPERVISEUR ──
                Un groupe de routes à part, avec sa propre mise en page,
                faite pour un téléphone. Les écrans de bureau ne savent
                rien de celui-ci, et celui-ci ne touche à aucun d'eux :
                les deux tournent en même temps sans se gêner. */}
            <Route
              path="/superviseur"
              element={
                <RequireAuth>
                  <EspaceSuperviseur />
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="accueil" replace />} />
              <Route path="accueil" element={<AccueilSuperviseur />} />
              <Route path="fiche/:siteId" element={<FicheDuJour />} />
              <Route path="planning/:siteId" element={<PlanningSite />} />
              <Route path="demandes" element={<MesDemandes />} />
              <Route path="demandes/nouvelle" element={<NouvelleDemande />} />
              <Route path="historique" element={<HistoriqueSuperviseur />} />
              <Route path="notes" element={<NotesSuperviseur />} />
              <Route path="compte" element={<CompteSuperviseur />} />
            </Route>

            <Route
              path="/c/:companyId"
              element={
                <RequireAuth>
                  {/* LE SUPERVISEUR N'ENTRE PAS DANS LES ÉCRANS DE
                      BUREAU. Les gardes de rôle vidaient bien la page,
                      mais le laissaient dans la coquille du bureau :
                      un menu, un en-tête, et rien dedans — sans un
                      chemin de retour vers son espace. On le renvoie
                      chez lui avant même de monter la mise en page. */}
                  <HorsDuBureau>
                    {/* Une panne de rendu reste dans sa section : plus
                        d'écran blanc qui oblige à fermer l'application. */}
                    <GardeFou nom="l’application">
                      <Layout />
                    </GardeFou>
                  </HorsDuBureau>
                </RequireAuth>
              }
            >
              <Route index element={<CompanyIndexRedirect />} />
              <Route
                path="pointage"
                element={
                  <RequireRole roles={['agent', 'admin']}>
                    <AgentPointagePage />
                  </RequireRole>
                }
              />
              <Route
                path="validation"
                element={
                  <RequireRole roles={['validator', 'admin', 'rh']}>
                    <ValidationPage />
                  </RequireRole>
                }
              />
              <Route
                path="journal"
                element={
                  <RequireRole roles={['owner', 'dev']}>
                    <JournalPage />
                  </RequireRole>
                }
              />
              <Route
                path="employes"
                element={
                  <RequireRole roles={['validator', 'admin', 'rh']}>
                    <EmployesPage />
                  </RequireRole>
                }
              />
              {/* UNE SEULE SECTION « SORTIE », deux fenêtres dedans.
                  Les deux anciennes adresses y mènent, chacune sur sa
                  fenêtre : un lien d'il y a six mois, un bouton
                  « retour » d'un autre écran, un signet — tout retombe
                  au bon endroit plutôt que sur une page morte. */}
              <Route
                path="sortie"
                element={
                  <RequireRole roles={['validator', 'paie', 'rh', 'admin']}>
                    <SortiePage />
                  </RequireRole>
                }
              />
              <Route
                path="sorties"
                element={<Navigate to="../sortie?vue=sorties" replace />}
              />
              <Route
                path="remplacants"
                element={
                  <RequireRole roles={['validator', 'admin']}>
                    <RemplacantsPage />
                  </RequireRole>
                }
              />
              <Route
                path="sites"
                element={
                  <RequireRole roles={['validator', 'admin']}>
                    <SitesPage />
                  </RequireRole>
                }
              />
              {/* Les feuilles vierges du mois : le bureau et le
                  personnel les sortent, l'agent n'a rien à y faire. */}
              <Route
                path="fiches"
                element={
                  <RequireRole roles={['validator', 'admin', 'rh']}>
                    <FichesPointagePage />
                  </RequireRole>
                }
              />
              {/* La dernière étape du mois : qui a vraiment été payé.
                  Le bureau coche, l'administrateur arrête. */}
              <Route path="paiements"
                     element={<Navigate to="../paie?vue=paiements" replace />} />
              <Route
                path="sortis"
                element={<Navigate to="../sortie?vue=sortis" replace />}
              />
              {/* L'espace superviseur, vu du bureau : qui l'on a
                  confié à qui, et les fiches à vérifier. */}
              <Route path="superviseurs"
                     element={<Navigate to="../espace-superviseur?vue=comptes" replace />} />
              {/* ESPACE SUPERVISEUR — tout ce qui regarde le terrain.
                  Chaque carte a son public ; un compte sans aucune
                  carte ne voit pas même l'entrée de menu. */}
              <Route
                path="espace-superviseur"
                element={
                  <RequireRole roles={['validator', 'rh', 'paie', 'admin']}>
                    <SectionSuperviseurs />
                  </RequireRole>
                }
              />
              <Route path="fiches-superviseurs"
                     element={<Navigate to="../espace-superviseur?vue=fiches" replace />} />
              <Route path="propositions-salaire"
                     element={<Navigate to="../espace-superviseur?vue=propositions" replace />} />
              {/* Les réglages du poste : ouverts à tout le monde. Ce
                  n'est pas de la gestion, c'est du confort. */}
              {/* « Réglages » est une fenêtre des Paramètres : l'ancienne
                  adresse y mène. */}
              <Route path="reglages"
                     element={<Navigate to="../parametres?vue=reglages" replace />} />
              {/* BLOC 101 — les congés comptés et les demandes. Les
                  demandes de tenues des superviseurs se traitent dans
                  l'Espace superviseur. L'ancienne adresse y mène. */}
              <Route path="tenues"
                     element={<Navigate to="../espace-superviseur?vue=tenues" replace />} />
              <Route
                path="conges"
                element={
                  <RequireRole roles={['validator', 'admin', 'rh', 'paie']}>
                    <SuiviCongesPage />
                  </RequireRole>
                }
              />
              <Route
                path="demandes"
                element={
                  <RequireRole roles={['validator', 'admin', 'rh']}>
                    <DemandesPage />
                  </RequireRole>
                }
              />
              {/* Les notes : chacun les siennes, quel que soit son rôle. */}
              <Route path="notes" element={<NotesPage />} />
              {/* Les documents RH : visibles de tous. Une attestation se
                  demande à n'importe quel guichet du bureau. */}
              <Route path="documents" element={<DocumentsRhPage />} />
              {/* Les paramètres : l'administrateur seul, ici comme en base. */}
              <Route
                path="parametres"
                element={
                  <RequireRole roles={['admin']}>
                    <ParametresPage />
                  </RequireRole>
                }
              />
              <Route
                path="paie"
                element={
                  <RequireRole roles={['paie', 'admin', 'validator']}>
                    <SectionPaie />
                  </RequireRole>
                }
              />
              <Route
                path="bulletins"
                element={
                  <RequireRole roles={['paie', 'admin', 'validator']}>
                    <BulletinsPage />
                  </RequireRole>
                }
              />
              {/* GESTION — les trois écrans d'administration en une
                  section à fenêtres, comme « Sortie ». Les anciennes
                  adresses mènent chacune à sa carte. */}
              <Route
                path="gestion"
                element={
                  <RequireRole roles={['admin']}>
                    <GestionPage />
                  </RequireRole>
                }
              />
              <Route path="analytics"
                     element={<Navigate to="../gestion?vue=analytics" replace />} />
              <Route path="entreprises"
                     element={<Navigate to="../gestion?vue=entreprises" replace />} />
              <Route
                path="feries"
                element={
                  <RequireRole roles={['admin']}>
                    <FeriesPage />
                  </RequireRole>
                }
              />
              <Route path="utilisateurs"
                     element={<Navigate to="../gestion?vue=utilisateurs" replace />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
          {/* Les confirmations au style du logiciel (option) : posé une fois. */}
          <HoteConfirmation />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
