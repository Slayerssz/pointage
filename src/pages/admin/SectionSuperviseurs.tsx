import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { estAdministrateur } from '../../lib/roles'
import { useParamUrl } from '../../lib/urlEtat'
import GardeFou from '../../components/GardeFou'
import FichesSuperviseursPage from '../validator/FichesSuperviseursPage'
import PropositionsSalairePage from '../rh/PropositionsSalairePage'
import SuperviseursPage from './SuperviseursPage'
import ReglagesSuperviseurs from './ReglagesSuperviseurs'
import DemandesTenues from './DemandesTenues'

/**
 * ESPACE SUPERVISEUR — TOUT CE QUI REGARDE LE TERRAIN, D'UN SEUL CÔTÉ.
 *
 * Quatre écrans dispersés dans le menu alors qu'ils racontent la même
 * chose : ce que les superviseurs envoient, ce qu'ils demandent, qui
 * ils sont, et sous quelles règles ils travaillent.
 *
 * CHAQUE CARTE A SON PUBLIC. Un utilisateur qui vérifie les fiches ne
 * décide pas des salaires et ne crée pas de comptes : il ne voit que
 * la première. Et un compte qui n'a droit à aucune carte ne voit même
 * pas l'entrée de menu — il n'a pas à savoir que la section existe.
 *
 * Les demandes de sortie, elles, restent dans « Sortie » : c'est un
 * départ avant d'être une affaire de superviseur, et c'est là qu'on
 * les cherche.
 */
export interface CarteSuperviseur {
  cle: string
  titre: string
  aide: string
  admin: boolean
}

export const CARTES: CarteSuperviseur[] = [
  { cle: 'fiches', titre: 'Fiches superviseurs',
    aide: 'Les fiches soumises depuis le terrain : relire, corriger, valider.',
    admin: false },
  { cle: 'propositions', titre: 'Propositions de salaires',
    aide: 'Les montants proposés depuis le terrain, à approuver ou refuser.',
    admin: true },
  { cle: 'tenues', titre: 'Demandes de tenues',
    aide: 'Les tenues demandées par les superviseurs, à accepter, refuser ou livrer.',
    admin: false },
  { cle: 'comptes', titre: 'Superviseurs',
    aide: 'Les comptes, les lieux qu’on leur confie et leurs permissions.',
    admin: true },
  { cle: 'reglages', titre: 'Réglages',
    aide: 'L’heure limite, la reprise en main, et l’état des sites du jour.',
    admin: true },
]

/** Les cartes qu'un rôle a le droit d'ouvrir. Vide = pas d'entrée de menu. */
export function cartesDuRole(
  role: string | null | undefined,
  salairesOuverts = true,
): CarteSuperviseur[] {
  /* LA CARTE DES SALAIRES SUIT SA PERMISSION. Fermée (son état par
     défaut depuis le BLOC 85), la fonction n'existe plus nulle part :
     ni le bouton du téléphone, ni la carte du bureau, ni le serveur.
     Rouverte dans les Paramètres, tout reparaît. */
  const visibles = salairesOuverts
    ? CARTES : CARTES.filter((c) => c.cle !== 'propositions')
  return cartesPour(role, visibles)
}

function cartesPour(
  role: string | null | undefined,
  CARTES: CarteSuperviseur[],
): CarteSuperviseur[] {
  if (estAdministrateur(role as never)) return CARTES
  // Les utilisateurs qui vérifient les fiches, et eux seuls.
  if (role === 'validator' || role === 'rh' || role === 'paie') {
    return CARTES.filter((c) => !c.admin)
  }
  return []
}

export default function SectionSuperviseurs() {
  const { profile } = useAuth()
  const salaires = useQuery({
    queryKey: ['permission-proposer-salaire'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('superviseur_peut',
        { p_permission: 'proposer_salaire', p_superviseur: null })
      if (error) throw error
      return Boolean(data)
    },
  })
  const [vue, setVue] = useParamUrl('vue', 'fiches')

  const cartes = cartesDuRole(profile?.role, salaires.data !== false)
  if (cartes.length === 0) {
    return (
      <div className="mx-auto max-w-md px-5 py-20 text-center">
        <p className="text-sm font-medium text-slate-700">
          Cette section n’est pas ouverte à votre compte.
        </p>
      </div>
    )
  }

  const courante = cartes.some((c) => c.cle === vue) ? vue : cartes[0].cle
  const titre = cartes.find((c) => c.cle === courante)!.titre

  return (
    <div className="mx-auto w-full max-w-none">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Espace superviseur</h1>
        <p className="text-sm text-slate-500">
          Ce que les superviseurs envoient depuis le terrain, ce qu’ils demandent,
          et sous quelles règles ils travaillent.
        </p>
      </div>

      <div className={`mb-5 grid gap-2 ${
        cartes.length > 2 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2'}`}>
        {cartes.map((c) => {
          const actif = courante === c.cle
          return (
            <button
              key={c.cle}
              onClick={() => setVue(c.cle)}
              className={`rounded-xl border p-3.5 text-left transition ${
                actif
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white hover:border-slate-400'
              }`}
            >
              <span className="block text-sm font-semibold">{c.titre}</span>
              <span className={`mt-0.5 block text-xs ${
                actif ? 'text-slate-300' : 'text-slate-500'
              }`}>
                {c.aide}
              </span>
            </button>
          )
        })}
      </div>

      <GardeFou nom={titre} key={courante}>
        {courante === 'fiches' && <FichesSuperviseursPage dansSection />}
        {courante === 'propositions' && <PropositionsSalairePage dansSection />}
        {courante === 'tenues' && <DemandesTenues />}
        {courante === 'comptes' && <SuperviseursPage dansSection />}
        {courante === 'reglages' && <ReglagesSuperviseurs />}
      </GardeFou>
    </div>
  )
}
