import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { useParamUrl } from '../../lib/urlEtat'
import GardeFou from '../../components/GardeFou'
import SortiesPage from './SortiesPage'
import AgentsSortisPage from './AgentsSortisPage'
import DemandesSortiePage from './DemandesSortiePage'

/**
 * SORTIE — LES DEUX MOITIÉS D'UN MÊME DÉPART.
 *
 * Deux entrées de menu disaient la même chose à deux endroits :
 * « Sorties », où l'on prépare le départ et le solde de tout compte, et
 * « Agents sortis », où l'on suit ce qu'il reste à récupérer. On les
 * cherchait l'une en croyant ouvrir l'autre.
 *
 * Une seule entrée désormais, et deux fenêtres à l'intérieur, comme les
 * onglets des Paramètres. Rien n'est perdu : chaque fenêtre est l'écran
 * d'avant, entier.
 *
 * La fenêtre ouverte vit dans l'adresse (« ?vue=sortis ») : les anciens
 * liens et les boutons « retour » retombent sur la bonne, et l'on
 * partage un lien qui ouvre ce qu'on regardait.
 */
const VUES = [
  { cle: 'sorties', titre: 'Sorties',
    aide: 'Préparer un départ, son solde de tout compte et ses documents.' },
  { cle: 'sortis', titre: 'Agents sortis',
    aide: 'Ce qu’il reste à récupérer de ceux qui sont partis.' },
  { cle: 'demandes', titre: 'Demandes des superviseurs',
    aide: 'Les départs signalés depuis le terrain, à confirmer ou à refuser.' },
] as const

type Vue = (typeof VUES)[number]['cle']

export default function SortiePage() {
  const { profile } = useAuth()
  const [vue, setVue] = useParamUrl('vue', 'sorties')
  const courante: Vue = vue === 'sortis' ? 'sortis'
    : vue === 'demandes' ? 'demandes' : 'sorties'

  // « Sorties » prépare des départs et imprime des soldes : le bureau et
  // l'administrateur. « Agents sortis » ne fait que cocher.
  const peutPreparer = estAdministrateur(profile?.role)
    || profile?.role === 'validator' || profile?.role === 'paie'

  return (
    <div className="mx-auto w-full max-w-none">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Sortie</h1>
        <p className="text-sm text-slate-500">
          Tout ce qui concerne un départ, au même endroit : la sortie elle-même, et
          ce qu’il reste à récupérer ensuite.
        </p>
      </div>

      <div className="mb-5 grid gap-2 sm:grid-cols-3">
        {VUES.map((v) => {
          const actif = courante === v.cle
          const ferme = (v.cle === 'sorties' || v.cle === 'demandes') && !peutPreparer
          return (
            <button
              key={v.cle}
              onClick={() => !ferme && setVue(v.cle)}
              disabled={ferme}
              title={ferme ? 'Réservé au bureau et à l’administrateur' : undefined}
              className={`rounded-xl border p-3.5 text-left transition disabled:opacity-40 ${
                actif
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white hover:border-slate-400'
              }`}
            >
              <span className="block text-sm font-semibold">{v.titre}</span>
              <span className={`mt-0.5 block text-xs ${
                actif ? 'text-slate-300' : 'text-slate-500'
              }`}>
                {v.aide}
              </span>
            </button>
          )
        })}
      </div>

      {/* Chaque fenêtre dans son filet, et remis à zéro quand on change :
          une panne dans l'une n'emporte pas l'autre. */}
      <GardeFou
        nom={courante === 'sortis' ? 'Agents sortis'
          : courante === 'demandes' ? 'Demandes des superviseurs' : 'Sorties'}
        key={courante}
      >
        {courante === 'sortis' || !peutPreparer ? <AgentsSortisPage dansSortie />
          : courante === 'demandes' ? <DemandesSortiePage />
          : <SortiesPage dansSortie />}
      </GardeFou>
    </div>
  )
}
