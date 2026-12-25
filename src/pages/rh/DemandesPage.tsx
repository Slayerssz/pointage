import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { lireTout } from '../../lib/pagination'
import { useAuth } from '../../contexts/AuthContext'
import { estAdministrateur } from '../../lib/roles'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import {
  LIBELLE_STATUT_DEMANDE, TEINTE_STATUT_DEMANDE,
  type DemandeAvance, type DemandeConge,
} from '../../lib/demandesRh'
import { useOption } from '../../lib/options'
import CandidatsBureau from '../../components/CandidatsBureau'

/**
 * LES DEMANDES — congés et avances.
 *
 * Les superviseurs les envoient de leur téléphone ; le bureau peut en
 * saisir aussi. L'ADMINISTRATEUR SEUL TRANCHE, et la base le refuse à
 * tout autre compte.
 *
 * Approuver un congé l'enregistre avec toutes les règles d'un congé
 * saisi à la main : mois ouvert, pas de chevauchement, 18 jours par an.
 * Approuver une avance l'inscrit en dette sur la fiche de l'agent et la
 * retient dans la colonne Dette du mois, si ce mois est encore ouvert.
 */
type Vue = 'conges' | 'avances'

const dh = (n: number) =>
  Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function Etat({ statut }: { statut: string }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
      TEINTE_STATUT_DEMANDE[statut] ?? 'bg-slate-100 text-slate-700'}`}>
      {LIBELLE_STATUT_DEMANDE[statut] ?? statut}
    </span>
  )
}

interface EmployeCourt { id: string; nom_prenom: string; matricule: number | null }

export default function DemandesPage() {
  const { companyId } = useParams()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const [params, setParams] = useSearchParams()
  const vue: Vue = params.get('vue') === 'avances' ? 'avances' : 'conges'
  const qc = useQueryClient()
  const [refusDe, setRefusDe] = useState<string | null>(null)
  const [nouvelle, setNouvelle] = useState(false)
  // CANDIDAT ENVOYÉ PAR LE SUPERVISEUR (option, liste 5).
  const optCandidat = useOption('opt_candidat_superviseur')

  const conges = useQuery({
    queryKey: ['demandes-conge', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<DemandeConge[]> => {
      const { data, error } = await supabase.rpc('demandes_conge_liste', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as DemandeConge[]
    },
  })
  const avances = useQuery({
    queryKey: ['demandes-avance', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<DemandeAvance[]> => {
      const { data, error } = await supabase.rpc('demandes_avance_liste', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as DemandeAvance[]
    },
  })

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['demandes-conge', companyId] })
    qc.invalidateQueries({ queryKey: ['demandes-avance', companyId] })
    qc.invalidateQueries({ queryKey: ['soldes-conges'] })
    qc.invalidateQueries({ queryKey: ['employees'] })
    qc.invalidateQueries({ queryKey: ['lignes-paie'] })
  }

  const decider = useMutation({
    mutationFn: async ({ genre, id, approuver, motif }:
      { genre: Vue; id: string; approuver: boolean; motif?: string }) => {
      const { data, error } = await supabase.rpc(
        genre === 'conges' ? 'decider_demande_conge' : 'decider_demande_avance',
        { p_id: id, p_approuver: approuver, p_motif: motif ?? null })
      if (error) throw error
      return data as string | null
    },
    onSuccess: () => { setRefusDe(null); rafraichir() },
  })

  const deduire = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('deduire_avance', { p_id: id })
      if (error) throw error
      if (data === 'a_deduire') {
        throw new Error('Pas encore possible : le mois n’a pas de ligne de paie ouverte pour cet agent, '
          + 'ou le net passerait sous zéro.')
      }
    },
    onSuccess: rafraichir,
  })

  const nbConges = (conges.data ?? []).filter((d) => d.statut === 'en_attente').length
  const nbAvances = (avances.data ?? []).filter((d) => d.statut === 'en_attente').length
  const liste = vue === 'conges' ? conges : avances
  const erreur = decider.error ?? deduire.error

  const carte = (v: Vue, titre: string, n: number) => (
    <button
      onClick={() => { setParams({ vue: v }, { replace: true }); setRefusDe(null) }}
      className={`flex-1 rounded-xl border px-4 py-3 text-left ${
        vue === v ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-800'}`}
    >
      <p className="text-sm font-semibold">{titre}</p>
      <p className={`text-xs ${vue === v ? 'text-slate-300' : 'text-slate-500'}`}>
        {n > 0 ? `${n} en attente` : 'Rien en attente'}
      </p>
    </button>
  )

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Demandes</h1>
          <p className="mt-1 text-sm text-slate-500">
            {estAdmin
              ? 'Vous seul approuvez ou refusez. Un refus se motive : le superviseur le lira.'
              : 'L’administrateur seul les approuve ou les refuse.'}
          </p>
        </div>
        <button onClick={() => setNouvelle((v) => !v)}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">
          {nouvelle ? 'Fermer' : 'Nouvelle demande'}
        </button>
      </div>

      {optCandidat && companyId && <CandidatsBureau companyId={companyId} />}

      <div className="mb-4 flex gap-2">
        {carte('conges', 'Congés', nbConges)}
        {carte('avances', 'Avances', nbAvances)}
      </div>

      {nouvelle && companyId && (
        <NouvelleDemandeBureau companyId={companyId} genre={vue}
                               onFaite={() => { setNouvelle(false); rafraichir() }} />
      )}

      {erreur && <div className="mb-3"><ErrorNote>{messageErreur(erreur as Error)}</ErrorNote></div>}
      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}
      {!liste.isLoading && !liste.error && (liste.data?.length ?? 0) === 0 && (
        <EmptyState>Aucune demande pour l’instant.</EmptyState>
      )}

      <ul className="space-y-2">
        {vue === 'conges' && (conges.data ?? []).map((d) => (
          <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{d.agent}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {d.site} · du {formatDateFr(d.date_debut)} au {formatDateFr(d.date_fin)}
                  {' '}({d.jours} j calendaires) · demandée par {d.demande_par} le{' '}
                  {formatDateFr(d.demande_le.slice(0, 10))}
                </p>
                {d.motif && <p className="mt-1 text-sm italic text-slate-600">« {d.motif} »</p>}
                {d.motif_decision && d.statut !== 'en_attente' && (
                  <p className="mt-1 text-xs text-slate-500">Réponse : {d.motif_decision}</p>
                )}
              </div>
              <Etat statut={d.statut} />
            </div>
            {d.statut === 'approuvee' && (
              <p className="mt-2 text-xs text-slate-600">
                Le congé est enregistré : il s’inscrit au pointage au dépôt de l’engagement signé.{' '}
                <Link className="font-medium underline" relative="path"
                      to={`../documents?doc=engagement_conges&agent=${d.employee_id}`}>
                  Imprimer l’engagement
                </Link>
              </p>
            )}
            {estAdmin && d.statut === 'en_attente' && (
              <Decision
                ouverte={refusDe === d.id}
                enCours={decider.isPending}
                onApprouver={() => decider.mutate({ genre: 'conges', id: d.id, approuver: true })}
                onOuvrirRefus={() => setRefusDe(d.id)}
                onFermerRefus={() => setRefusDe(null)}
                onRefuser={(motif) => decider.mutate({ genre: 'conges', id: d.id, approuver: false, motif })}
              />
            )}
          </li>
        ))}

        {vue === 'avances' && (avances.data ?? []).map((d) => (
          <li key={d.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">
                  {d.agent} <span className="tabular-nums text-slate-700">· {dh(d.montant)} DH</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {d.site} · avance du {formatDateFr(d.date_avance)} · demandée par {d.demande_par}
                  {' '}· dette actuelle {dh(d.dette_actuelle)} DH
                </p>
                {d.motif && <p className="mt-1 text-sm italic text-slate-600">« {d.motif} »</p>}
                {d.motif_decision && d.statut !== 'en_attente' && (
                  <p className="mt-1 text-xs text-slate-500">Réponse : {d.motif_decision}</p>
                )}
              </div>
              <Etat statut={d.statut} />
            </div>
            {d.statut === 'approuvee' && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                {d.deduction === 'deduite'
                  ? <span className="font-medium text-emerald-700">Retenue dans la colonne Dette du mois.</span>
                  : <span className="font-medium text-amber-700">
                      À déduire : le mois n’a pas encore de ligne de paie ouverte pour cet agent.
                    </span>}
                {d.deduction === 'a_deduire' && estAdmin && (
                  <button onClick={() => deduire.mutate(d.id)} disabled={deduire.isPending}
                          className="rounded-lg border border-slate-300 px-2 py-1 font-medium text-slate-700">
                    Déduire maintenant
                  </button>
                )}
                <Link className="font-medium underline" relative="path"
                      to={`../documents?doc=reconnaissance_dette_2&agent=${d.employee_id}`}>
                  Reconnaissance de dette
                </Link>
              </div>
            )}
            {estAdmin && d.statut === 'en_attente' && (
              <Decision
                ouverte={refusDe === d.id}
                enCours={decider.isPending}
                onApprouver={() => decider.mutate({ genre: 'avances', id: d.id, approuver: true })}
                onOuvrirRefus={() => setRefusDe(d.id)}
                onFermerRefus={() => setRefusDe(null)}
                onRefuser={(motif) => decider.mutate({ genre: 'avances', id: d.id, approuver: false, motif })}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Decision({ ouverte, enCours, onApprouver, onOuvrirRefus, onFermerRefus, onRefuser }: {
  ouverte: boolean; enCours: boolean
  onApprouver: () => void; onOuvrirRefus: () => void; onFermerRefus: () => void
  onRefuser: (motif: string) => void
}) {
  const [motif, setMotif] = useState('')
  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      {!ouverte ? (
        <div className="flex flex-wrap gap-2">
          <button onClick={onApprouver} disabled={enCours}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            Approuver
          </button>
          <button onClick={onOuvrirRefus}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700">
            Refuser
          </button>
        </div>
      ) : (
        <form className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => { e.preventDefault(); onRefuser(motif) }}>
          <input value={motif} onChange={(e) => setMotif(e.target.value)} required autoFocus
                 placeholder="Pourquoi ? (le superviseur le lira)"
                 className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          <button disabled={enCours}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            Refuser
          </button>
          <button type="button" onClick={onFermerRefus} className="px-2 py-1.5 text-sm text-slate-600">
            Annuler
          </button>
        </form>
      )}
    </div>
  )
}

/** Le bureau saisit une demande, comme le ferait un superviseur. */
function NouvelleDemandeBureau({ companyId, genre, onFaite }: {
  companyId: string; genre: Vue; onFaite: () => void
}) {
  const [recherche, setRecherche] = useState('')
  const [agent, setAgent] = useState('')
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [montant, setMontant] = useState('')
  const [motif, setMotif] = useState('')

  const employes = useQuery({
    queryKey: ['employes-demandes', companyId],
    queryFn: async (): Promise<EmployeCourt[]> => await lireTout<EmployeCourt>((de, a) => supabase
      .from('employees')
      .select('id, nom_prenom, matricule')
      .eq('company_id', companyId)
      .is('archive_le', null)
      .is('date_sortie', null)
      .order('nom_prenom')
      .order('id')
      .range(de, a)),
  })
  const proposes = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return (employes.data ?? []).filter((e) =>
      !q || e.nom_prenom.toLowerCase().includes(q) || String(e.matricule ?? '').includes(q)).slice(0, 50)
  }, [employes.data, recherche])

  const envoyer = useMutation({
    mutationFn: async () => {
      if (!agent) throw new Error('Choisissez un agent.')
      const { error } = genre === 'conges'
        ? await supabase.rpc('demander_conge', {
            p_employee: agent, p_debut: debut, p_fin: fin, p_motif: motif || null })
        : await supabase.rpc('demander_avance', {
            p_employee: agent, p_montant: Number(montant.replace(',', '.')),
            p_motif: motif || null, p_date: null })
      if (error) throw error
    },
    onSuccess: onFaite,
  })

  return (
    <form className="mb-4 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2"
          onSubmit={(e) => { e.preventDefault(); envoyer.mutate() }}>
      <p className="text-sm font-semibold text-slate-800 sm:col-span-2">
        {genre === 'conges' ? 'Nouvelle demande de congé' : 'Nouvelle demande d’avance'}
      </p>
      <input value={recherche} onChange={(e) => setRecherche(e.target.value)}
             placeholder="Chercher l’agent…"
             className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
      <select value={agent} onChange={(e) => setAgent(e.target.value)} required
              className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
        <option value="">— Agent —</option>
        {proposes.map((e) => (
          <option key={e.id} value={e.id}>{e.nom_prenom}{e.matricule ? ` (${e.matricule})` : ''}</option>
        ))}
      </select>
      {genre === 'conges' ? (
        <>
          <label className="text-xs text-slate-600">Du
            <input type="date" value={debut} onChange={(e) => setDebut(e.target.value)} required
                   className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
          <label className="text-xs text-slate-600">Au
            <input type="date" value={fin} onChange={(e) => setFin(e.target.value)} required
                   className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
          </label>
        </>
      ) : (
        <label className="text-xs text-slate-600 sm:col-span-2">Montant (DH)
          <input value={montant} onChange={(e) => setMontant(e.target.value)} required inputMode="decimal"
                 className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        </label>
      )}
      <input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Motif (facultatif)"
             className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm sm:col-span-2" />
      <div className="flex items-center gap-2 sm:col-span-2">
        <button disabled={envoyer.isPending}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
          Envoyer la demande
        </button>
        {envoyer.error && <span className="text-sm text-red-700">{messageErreur(envoyer.error as Error)}</span>}
      </div>
    </form>
  )
}
