import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useSites } from '../../lib/queries'
import { formatDateFr } from '../../lib/dates'
import { messageErreur } from '../../lib/erreurBase'
import { Chip, EmptyState, ErrorNote, Spinner } from '../../components/ui'
import {
  anneeParDefaut, DEBUT_COMPTEUR_CONGES, PLAFOND_CONGES, toneSolde,
  type DemandeConge, type SoldeConge,
} from '../../lib/demandesRh'

/**
 * LE SUIVI DES CONGÉS — par société.
 *
 * Dix-huit jours par an, acquis à raison d'un jour et demi par mois.
 * Le compteur ne démarre qu'au 1er janvier 2027 : rien de ce qui a été
 * posé avant n'est compté, et rien n'est bloqué avant cette date.
 *
 * « Pris » : les jours « C » inscrits au pointage. « Prévus » : les
 * congés enregistrés dont l'engagement signé n'est pas encore déposé.
 * Les deux comptent pour le plafond — la base refuse le dix-neuvième
 * jour, d'où qu'il vienne : la grille, la fiche de l'agent, une demande.
 */
export default function SuiviCongesPage() {
  const { companyId } = useParams()
  const [annee, setAnnee] = useState(anneeParDefaut())
  const [recherche, setRecherche] = useState('')
  const [siteId, setSiteId] = useState('')
  const [seulementAlertes, setSeulementAlertes] = useState(false)
  const { data: sites } = useSites(companyId)

  const soldes = useQuery({
    queryKey: ['soldes-conges', companyId, annee],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<SoldeConge[]> => {
      const { data, error } = await supabase.rpc('soldes_conges', {
        p_company: companyId, p_annee: annee, p_site: null,
      })
      if (error) throw error
      return (data ?? []) as SoldeConge[]
    },
  })

  const demandes = useQuery({
    queryKey: ['demandes-conge', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<DemandeConge[]> => {
      const { data, error } = await supabase.rpc('demandes_conge_liste', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as DemandeConge[]
    },
  })

  const lignes = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return (soldes.data ?? []).filter((s) =>
      (!siteId || s.site_id === siteId)
      && (!q || s.nom_prenom.toLowerCase().includes(q) || String(s.matricule ?? '').includes(q))
      && (!seulementAlertes || Number(s.reste) <= 3))
  }, [soldes.data, recherche, siteId, seulementAlertes])

  const auPlafond = (soldes.data ?? []).filter((s) => Number(s.reste) <= 0)
  const proches = (soldes.data ?? []).filter((s) => Number(s.reste) > 0 && Number(s.reste) <= 3)
  const enAttente = (demandes.data ?? []).filter((d) => d.statut === 'en_attente')
  const avantCompteur = new Date().toISOString().slice(0, 10) < DEBUT_COMPTEUR_CONGES

  const annees = [2027, 2028, 2029, 2030].filter((a) => a <= Math.max(annee, new Date().getFullYear() + 1))

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Suivi des congés</h1>
          <p className="mt-1 text-sm text-slate-500">
            {PLAFOND_CONGES} jours par an, 1,5 jour acquis par mois. Au-delà de{' '}
            {PLAFOND_CONGES} jours, la base refuse le congé.
          </p>
        </div>
        <Link to="../demandes" relative="path"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Demandes de congé et d’avance
          {enAttente.length > 0 && (
            <span className="ms-2 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white">
              {enAttente.length}
            </span>
          )}
        </Link>
      </div>

      {avantCompteur && (
        <p className="mb-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          Le compteur démarre le <strong>1er janvier 2027</strong>. Les congés pris avant
          cette date ne sont pas comptés, et rien n’est bloqué d’ici là.
        </p>
      )}

      {(auPlafond.length > 0 || proches.length > 0) && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {auPlafond.length > 0 && (
            <p><strong>{auPlafond.length}</strong> agent(s) ont atteint les {PLAFOND_CONGES} jours :
              tout nouveau congé payé leur sera refusé en {annee}.</p>
          )}
          {proches.length > 0 && (
            <p><strong>{proches.length}</strong> agent(s) n’ont plus que 3 jours ou moins.</p>
          )}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          value={recherche} onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un agent ou un matricule…"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        <select value={siteId} onChange={(e) => setSiteId(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
          <option value="">Tous les sites</option>
          {(sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={annee} onChange={(e) => setAnnee(Number(e.target.value))}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
          {annees.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-slate-700">
          <input type="checkbox" checked={seulementAlertes}
                 onChange={(e) => setSeulementAlertes(e.target.checked)} />
          Seulement les alertes
        </label>
      </div>

      {soldes.isLoading && <Spinner label="Chargement…" />}
      {soldes.error && <ErrorNote>{messageErreur(soldes.error as Error)}</ErrorNote>}
      {!soldes.isLoading && !soldes.error && lignes.length === 0 && (
        <EmptyState>Aucun agent ne correspond.</EmptyState>
      )}

      {lignes.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Mat.</th>
                <th className="px-3 py-2">Agent</th>
                <th className="px-3 py-2">Site</th>
                <th className="px-3 py-2 text-right">Acquis</th>
                <th className="px-3 py-2 text-right">Pris</th>
                <th className="px-3 py-2 text-right">Prévus</th>
                <th className="px-3 py-2 text-right">Reste</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 [content-visibility:auto]">
              {lignes.map((s) => (
                <tr key={s.employee_id}>
                  <td className="px-3 py-2 tabular-nums text-slate-500">{s.matricule ?? '—'}</td>
                  <td className="px-3 py-2 font-medium text-slate-900">
                    {s.nom_prenom}
                    {s.demandes_en_attente > 0 && (
                      <span className="ms-2"><Chip tone="amber">demande en attente</Chip></span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{s.site_nom ?? '—'}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {Number(s.acquis).toLocaleString('fr-FR')}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.pris}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">{s.prevus}</td>
                  <td className="px-3 py-2 text-right">
                    <Chip tone={toneSolde(Number(s.reste))}>{Number(s.reste)} j</Chip>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Link
                      to={`../documents?doc=engagement_conges&agent=${s.employee_id}`}
                      relative="path"
                      className="whitespace-nowrap text-xs font-medium text-slate-700 underline"
                    >
                      Engagement
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {enAttente.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">
            Demandes de congé en attente
          </h2>
          <ul className="space-y-2">
            {enAttente.map((d) => (
              <li key={d.id} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
                <span className="font-medium text-slate-900">{d.agent}</span>
                <span className="text-slate-500">
                  {' '}· {d.site} · du {formatDateFr(d.date_debut)} au {formatDateFr(d.date_fin)}
                  {' '}· demandée par {d.demande_par}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            L’administrateur les approuve ou les refuse dans « Demandes ».
          </p>
        </section>
      )}
    </div>
  )
}
