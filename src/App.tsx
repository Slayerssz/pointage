import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import CompanySelectPage from './pages/CompanySelectPage'
import AgentPointagePage from './pages/agent/AgentPointagePage'
import ValidationPage from './pages/validator/ValidationPage'
import EmployesPage from './pages/validator/EmployesPage'
import RemplacantsPage from './pages/validator/RemplacantsPage'
import FichesPointagePage from './pages/validator/FichesPointagePage'
import NotesPage from './pages/NotesPage'
import DocumentsRhPage from './pages/rh/DocumentsRhPage'
import SortiePage from './pages/validator/SortiePage'
import GestionPage from './pages/admin/GestionPage'
import SectionSuperviseurs from './pages/admin/SectionSuperviseurs'
import EspaceSuperviseur from './pages/superviseur/EspaceSuperviseur'
import { estSuperviseur } from './lib/superviseur'
import AccueilSuperviseur from './pages/superviseur/AccueilSuperviseur'
import FicheDuJour from './pages/superviseur/FicheDuJour'
import NotesSuperviseur from './pages/superviseur/NotesSuperviseur'
import MesDemandes from './pages/superviseur/MesDemandes'
import PlanningSite from './pages/superviseur/PlanningSite'
import HistoriqueSuperviseur from './pages/superviseur/HistoriqueSuperviseur'
import CompteSuperviseur from './pages/superviseur/CompteSuperviseur'
import { useReglages } from './lib/reglages'
import ParametresPage from './pages/admin/ParametresPage'
import JournalPage from './pages/admin/JournalPage'
import FeriesPage from './pages/admin/FeriesPage'
import SitesPage from './pages/validator/SitesPage'
import SectionPaie from './pages/paie/SectionPaie'
import BulletinsPage from './pages/paie/BulletinsPage'
import { Spinner } from './components/ui'
import GardeFou from './components/GardeFou'
import type { UserRole } from './lib/types'
import { aLeDroit, estAdministrateur } from './lib/roles'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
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
  const target = voulu && permis ? voulu : parDefaut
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
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
