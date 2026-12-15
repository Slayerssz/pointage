import { useMots } from '../../lib/langue'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'

/**
 * CE QU'IL A DEMANDÉ, ET CE QU'ON LUI A RÉPONDU.
 *
 * Le superviseur demande ; le bureau décide. Sans cet écran, il
 * demande dans le vide : il ne sait pas si la sortie qu'il a réclamée
 * mardi a été accordée, ni pourquoi le salaire qu'il proposait a été
 * refusé. Le motif du refus est ici, écrit par celui qui a tranché —
 * c'est la moitié de la conversation qui manquait.
 */
interface DemandeSortie {
  id: string
  agent: string
  site: string
  date_sortie: string
  statut: string
  motif: string | null
  motif_decision: string | null
  demande_le: string
  decide_le: string | null
}

interface PropositionSalaire {
  id: string
  qui: string
  montant: number
  du: string | null
  statut: string
  motif: string | null
  motif_decision: string | null
  propose_le: string
}

const TEINTE: Record<string, string> = {
  en_attente: 'bg-amber-100 text-amber-800',
  confirmee: 'bg-emerald-100 text-emerald-800',
  approuvee: 'bg-emerald-100 text-emerald-800',
  refusee: 'bg-red-100 text-red-800',
}

const MOT: Record<string, string> = {
  en_attente: 'En attente',
  confirmee: 'Acceptée',
  approuvee: 'Approuvée',
  refusee: 'Refusée',
}

function jour(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('fr-FR')
}

function Etat({ statut }: { statut: string }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
      TEINTE[statut] ?? 'bg-slate-100 text-slate-700'}`}>
      {MOT[statut] ?? statut}
    </span>
  )
}

/** La réponse du bureau, quand il en a donné une. */
function Reponse({ statut, motif }: { statut: string; motif: string | null }) {
  if (statut === 'en_attente' || !motif) return null
  return (
    <p className={`mt-2 rounded-lg px-3 py-2 text-xs ${
      statut === 'refusee' ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>
      {motif}
    </p>
  )
}

export default function MesDemandes() {
  const t = useMots()
  const sorties = useQuery({
    queryKey: ['mes-demandes-sortie'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_demandes_sortie')
      if (error) throw error
      return (data ?? []) as DemandeSortie[]
    },
  })

  const salaires = useQuery({
    queryKey: ['mes-propositions-salaire'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_propositions_salaire')
      if (error) throw error
      return (data ?? []) as PropositionSalaire[]
    },
  })

  const erreur = sorties.error ?? salaires.error
  const rien = (sorties.data?.length ?? 0) === 0 && (salaires.data?.length ?? 0) === 0

  return (
    <div className="pb-6">
      <h1 className="text-lg font-semibold text-slate-900">{t('mesDemandes')}</h1>
      <p className="mt-1 text-sm text-slate-500">
        {t('cequeVousAvezDemande')}
      </p>

      {erreur && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {messageErreur(erreur)}
        </p>
      )}

      {(sorties.isLoading || salaires.isLoading) && (
        <p className="mt-6 text-sm text-slate-500">{t('chargement')}</p>
      )}

      {!sorties.isLoading && !salaires.isLoading && !erreur && rien && (
        <p className="mt-10 text-center text-sm text-slate-500">
          {t('rienDemande')}
        </p>
      )}

      {(sorties.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('sortiesDemandees')}
          </h2>
          <ul className="mt-2 space-y-2">
            {sorties.data!.map((d) => (
              <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{d.agent}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {d.site} · sortie au {jour(d.date_sortie)}
                    </p>
                  </div>
                  <Etat statut={d.statut} />
                </div>
                {d.motif && (
                  <p className="mt-2 text-xs italic text-slate-600">« {d.motif} »</p>
                )}
                <Reponse statut={d.statut} motif={d.motif_decision} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {(salaires.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('salairesProposes')}
          </h2>
          <ul className="mt-2 space-y-2">
            {salaires.data!.map((p) => (
              <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{p.qui}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {Number(p.montant).toLocaleString('fr-FR')} DH
                      {p.du ? ` · à partir du ${jour(p.du)}` : ''}
                    </p>
                  </div>
                  <Etat statut={p.statut} />
                </div>
                {p.motif && (
                  <p className="mt-2 text-xs italic text-slate-600">« {p.motif} »</p>
                )}
                <Reponse statut={p.statut} motif={p.motif_decision} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
