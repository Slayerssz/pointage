import { useParamUrl } from '../../lib/urlEtat'
import GardeFou from '../../components/GardeFou'
import PaiePage from './PaiePage'
import PaiementsPage from './PaiementsPage'

/**
 * LA PAIE, ET CE QUI VIENT APRÈS ELLE.
 *
 * « Validation de paiement » était une entrée de menu à part. Or on
 * s'en sert le mois fini, depuis le même mois et les mêmes filtres
 * qu'on vient de quitter : il fallait ressortir, rouvrir, resélectionner
 * le mois. Deux fenêtres dans la même section, et le mois ne se
 * resaisit plus — les deux écrans lisent déjà « m » dans l'adresse.
 *
 * CE QUI SE PARTAGE, ET CE QUI NE SE PARTAGE PAS. Le mois, la
 * recherche et le filtre d'annexe portent sur les mêmes champs des deux
 * côtés : ils se suivent d'une fenêtre à l'autre. Le mode de règlement,
 * lui, ne se calcule pas de la même façon ici et là — les faire
 * partager un nom aurait vidé la liste sans rien dire. Chacun garde
 * donc le sien.
 */
const VUES = [
  { cle: 'paie', titre: 'La Paie',
    aide: 'Le mois, ses lignes, ses contrôles et ses impressions.' },
  { cle: 'paiements', titre: 'Validation de paiement',
    aide: 'Une fois payé : qui a réellement reçu son dû. À cocher au fur et à mesure.' },
] as const

type Vue = (typeof VUES)[number]['cle']

export default function SectionPaie() {
  const [vue, setVue] = useParamUrl('vue', 'paie')
  const courante: Vue = vue === 'paiements' ? 'paiements' : 'paie'

  return (
    <div className="mx-auto w-full max-w-none">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Paie</h1>
        <p className="text-sm text-slate-500">
          Le mois qu’on calcule, et le mois qu’on a payé. Le mois choisi vous suit
          d’une fenêtre à l’autre.
        </p>
      </div>

      <div className="mb-5 grid gap-2 sm:grid-cols-2">
        {VUES.map((v) => {
          const actif = courante === v.cle
          return (
            <button
              key={v.cle}
              onClick={() => setVue(v.cle)}
              className={`rounded-xl border p-3.5 text-left transition ${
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

      <GardeFou nom={courante === 'paiements' ? 'Validation de paiement' : 'La Paie'}
                key={courante}>
        {courante === 'paiements' ? <PaiementsPage dansSection />
          : <PaiePage dansSection />}
      </GardeFou>
    </div>
  )
}
