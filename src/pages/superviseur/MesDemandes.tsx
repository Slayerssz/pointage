import { useMots } from '../../lib/langue'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMesPermissions } from '../../lib/superviseur'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { useEffect } from 'react'
import { useOption } from '../../lib/options'
import { useAuth } from '../../contexts/AuthContext'
import { confirmer } from '../../components/Confirmation'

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
  acceptee: 'bg-sky-100 text-sky-800',
  livree: 'bg-emerald-100 text-emerald-800',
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
  const t = useMots()
  const traduit = t('st_' + statut)
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
      TEINTE[statut] ?? 'bg-slate-100 text-slate-700'}`}>
      {traduit !== 'st_' + statut ? traduit : (MOT[statut] ?? statut)}
    </span>
  )
}

interface DemandeCongeAvance {
  id: string; genre: 'conge' | 'avance'; agent: string; site: string
  du: string; au: string | null; montant: number | null; statut: string
  motif: string | null; motif_decision: string | null; demande_le: string
}
interface DemandeMateriel {
  id: string; site: string; libelle: string; quantite: number; statut: string
  motif: string | null; motif_decision: string | null; demande_le: string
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

  /* BLOC 101 — congés, avances, matériel. Une base qui n'a pas encore
     le bloc répond « fonction absente » : on ne montre alors rien de
     plus, et l'écran d'avant reste intact. */
  const qc = useQueryClient()
  const { data: permissions } = useMesPermissions()
  const congesAvances = useQuery({
    queryKey: ['mes-demandes-conge-avance'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_demandes_conge_avance')
      if (error) return [] as DemandeCongeAvance[]
      return (data ?? []) as DemandeCongeAvance[]
    },
  })
  const materiel = useQuery({
    queryKey: ['mes-demandes-materiel'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('mes_demandes_materiel')
      if (error) return [] as DemandeMateriel[]
      return (data ?? []) as DemandeMateriel[]
    },
  })
  const retirer = useMutation({
    mutationFn: async ({ genre, id }: { genre: string; id: string }) => {
      const { error } = await supabase.rpc('annuler_ma_demande', { p_genre: genre, p_id: id })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['mes-demandes-conge-avance'] })
      qc.invalidateQueries({ queryKey: ['mes-demandes-materiel'] })
    },
  })
  /* ANNULER UNE DEMANDE (option, liste 4) : la sortie demandée et le
     salaire proposé se retirent aussi, tant que le bureau n'a rien dit. */
  const optAnnuler = useOption('opt_annuler_demande')
  const retirerAutre = useMutation({
    mutationFn: async ({ genre, id }: { genre: 'sortie' | 'salaire'; id: string }) => {
      if (!await confirmer(t('annulerDemandeQ'), { arabe: t.rtl, danger: true })) return
      const { error } = await supabase.rpc('retirer_ma_demande', { p_genre: genre, p_id: id })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['mes-demandes-sortie'] })
      qc.invalidateQueries({ queryKey: ['mes-propositions-salaire'] })
    },
  })
  /* RÉPONSE VISIBLE (option) : passer ici, c'est avoir vu les réponses. */
  const optReponse = useOption('opt_reponse_visible')
  const { profile } = useAuth()
  useEffect(() => {
    if (!optReponse || !congesAvances.data) return
    localStorage.setItem(`reponses-vues:${profile?.user_id ?? ''}`, JSON.stringify(Object.fromEntries(
      congesAvances.data.filter((d) => d.statut !== 'en_attente').map((d) => [d.id, d.statut]))))
  }, [optReponse, congesAvances.data, profile?.user_id])
  const peutDemander = Boolean(permissions?.demander_conge || permissions?.demander_avance
    || permissions?.demander_materiel)

  const erreur = sorties.error ?? salaires.error ?? retirer.error ?? retirerAutre.error
  const rien = (sorties.data?.length ?? 0) === 0 && (salaires.data?.length ?? 0) === 0
    && (congesAvances.data?.length ?? 0) === 0 && (materiel.data?.length ?? 0) === 0

  return (
    <div className="pb-6">
      <h1 className="text-lg font-semibold text-slate-900">{t('mesDemandes')}</h1>
      <p className="mt-1 text-sm text-slate-500">
        {t('cequeVousAvezDemande')}
      </p>

      {peutDemander && (
        <div className="mt-4 grid gap-2">
          {peutDemander && (
            <Link to="nouvelle"
                  className="block rounded-xl bg-emerald-600 px-4 py-3 text-center text-base font-semibold text-white">
              {t('nouvelleDemande')}
            </Link>
          )}
        </div>
      )}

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

      {(congesAvances.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('congesDemandes')}
          </h2>
          <ul className="mt-2 space-y-2">
            {congesAvances.data!.map((d) => (
              <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{d.agent}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {t(d.genre === 'conge' ? 'demandeConge' : 'demandeAvance')} · {d.site}
                      {' · '}{jour(d.du)}{d.au ? ` → ${jour(d.au)}` : ''}
                      {d.montant != null ? ` · ${Number(d.montant).toLocaleString('fr-FR')} ${t('dirhams')}` : ''}
                    </p>
                  </div>
                  <Etat statut={d.statut} />
                </div>
                {d.motif && <p className="mt-2 text-xs italic text-slate-600">« {d.motif} »</p>}
                <Reponse statut={d.statut} motif={d.motif_decision} />
                {d.statut === 'en_attente' && (
                  <button onClick={() => retirer.mutate({ genre: d.genre, id: d.id })}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(materiel.data?.length ?? 0) > 0 && (
        <section className="mt-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {t('materielDemande')}
          </h2>
          <ul className="mt-2 space-y-2">
            {materiel.data!.map((d) => (
              <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{d.quantite} × {d.libelle}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{d.site} · {jour(d.demande_le)}</p>
                  </div>
                  <Etat statut={d.statut} />
                </div>
                <Reponse statut={d.statut} motif={d.motif_decision} />
                {d.statut === 'en_attente' && (
                  <button onClick={() => retirer.mutate({ genre: 'materiel', id: d.id })}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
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
                {optAnnuler && d.statut === 'en_attente' && (
                  <button onClick={() => retirerAutre.mutate({ genre: 'sortie', id: d.id })}
                          disabled={retirerAutre.isPending}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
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
                {optAnnuler && p.statut === 'en_attente' && (
                  <button onClick={() => retirerAutre.mutate({ genre: 'salaire', id: p.id })}
                          disabled={retirerAutre.isPending}
                          className="mt-2 text-xs font-medium text-red-700 underline">
                    {t('annulerDemande')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
