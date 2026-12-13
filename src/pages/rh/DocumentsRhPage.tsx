import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useSociete } from '../../lib/queries'
import { lireTout } from '../../lib/pagination'
import { formatDateFr } from '../../lib/dates'
import { DOCUMENTS_RH, type DocumentRh } from '../../lib/documentsRh'
import { RedactionDocument } from '../../components/ContratRedaction'
import { EmptyState, ErrorNote, Spinner } from '../../components/ui'
import type { Employee } from '../../lib/types'

/**
 * LES DOCUMENTS RH.
 *
 * Deux gestes : le document, puis la personne. Le reste est déjà au
 * dossier — nom et prénom, C.I.N., domicile — et s'écrit tout seul sur
 * la page ; ce qui manque au dossier reste en pointillés, à compléter à
 * la main plutôt qu'inventé.
 *
 * LES AGENTS SORTIS SONT LÀ. C'est même pour eux qu'on sort le plus de
 * papiers : une démission, un reçu pour solde de tout compte. Les
 * exclure aurait rendu la section inutile la moitié du temps.
 *
 * L'impression n'est pas refaite ici : c'est celle des contrats
 * (« RedactionDocument »), avec son aperçu page à page, son papier à
 * en-tête et son PDF. Un document RH n'est qu'un contrat plus court.
 */
export default function DocumentsRhPage() {
  const { companyId } = useParams()
  const { data: company } = useSociete(companyId)
  const [doc, setDoc] = useState<DocumentRh | null>(null)
  // Le choix du document : une recherche et un filtre de langue. Quatre
  // modèles tiennent à l'œil ; vingt, non — et c'est là qu'on va.
  const [rechercheDoc, setRechercheDoc] = useState('')
  const [langue, setLangue] = useState<'' | 'fr' | 'ar'>('')
  const [recherche, setRecherche] = useState('')
  const [avecSortis, setAvecSortis] = useState(true)
  const [choisi, setChoisi] = useState<Employee | null>(null)

  const employes = useQuery({
    queryKey: ['employes-documents-rh', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<Employee[]> => await lireTout<Employee>((de, a) => supabase
      .from('employees')
      .select('*')
      .eq('company_id', companyId!)
      .is('archive_le', null)
      .order('nom_prenom')
      .order('id', { ascending: true })
      .range(de, a)),
  })

  /**
   * Les documents proposés : la recherche porte sur le libellé ET sur
   * ce à quoi il sert — on cherche « démission » aussi bien que
   * « استقالة », et « solde » retrouve le reçu.
   */
  const qd = rechercheDoc.trim().toLowerCase()
  const documents = useMemo(() => DOCUMENTS_RH.filter((d) =>
    (!langue || d.langue === langue)
    && (!qd || d.libelle.toLowerCase().includes(qd)
      || d.aQuoi.toLowerCase().includes(qd)
      || d.cle.includes(qd))), [qd, langue])

  const q = recherche.trim().toLowerCase()
  const liste = useMemo(() => (employes.data ?? [])
    .filter((e) => avecSortis || !e.date_sortie)
    .filter((e) => !q
      || e.nom_prenom.toLowerCase().includes(q)
      || String(e.matricule ?? '').includes(q)
      || (e.cin ?? '').toLowerCase().includes(q))
    .slice(0, 80), [employes.data, avecSortis, q])

  const sortis = (employes.data ?? []).filter((e) => e.date_sortie).length

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Documents RH</h1>
        <p className="text-sm text-slate-500">
          Choisissez le document, puis la personne. Le nom, le C.I.N. et le domicile
          se remplissent depuis sa fiche ; ce qui manque au dossier reste en
          pointillés. Les agents sortis sont dans la liste — c’est pour eux qu’on
          sort le plus de papiers.
        </p>
      </div>

      {/* ── Le document ── */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={rechercheDoc}
          onChange={(e) => setRechercheDoc(e.target.value)}
          placeholder="Chercher un document…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <div className="flex overflow-hidden rounded-lg border border-slate-300">
          {([['', 'Toutes langues'], ['fr', 'Français'], ['ar', 'العربية']] as const)
            .map(([v, libelle]) => (
              <button
                key={v || 'tout'}
                onClick={() => setLangue(v)}
                className={`px-3 py-2 text-sm font-medium ${
                  langue === v
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {libelle}
              </button>
            ))}
        </div>
        <span className="ml-auto text-sm text-slate-500">
          {documents.length} document(s)
        </span>
      </div>

      {documents.length === 0 && (
        <div className="mb-6">
          <EmptyState>Aucun document ne correspond à cette recherche.</EmptyState>
        </div>
      )}

      <ul className="mb-6 grid gap-2 sm:grid-cols-2">
        {documents.map((d) => {
          const actif = doc?.cle === d.cle
          return (
            <li key={d.cle}>
              <button
                onClick={() => setDoc(actif ? null : d)}
                className={`h-full w-full rounded-xl border p-3.5 text-left transition ${
                  actif
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white hover:border-slate-400'
                }`}
              >
                <span className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{d.libelle}</span>
                    <span className={`mt-0.5 block text-xs ${
                      actif ? 'text-slate-300' : 'text-slate-500'
                    }`}>
                      {d.aQuoi}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    actif ? 'bg-white/20' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {d.langue === 'ar' ? 'AR' : 'FR'}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {!doc && (
        <EmptyState>Choisissez d’abord le document à établir.</EmptyState>
      )}

      {/* ── La personne ── */}
      {doc && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Chercher un nom, un matricule, un C.I.N.…"
              className="w-full max-w-sm rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              onClick={() => setAvecSortis(!avecSortis)}
              title="Une démission ou un solde de tout compte concerne quelqu’un qui part"
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                avecSortis
                  ? 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {avecSortis
                ? `Avec les sortis (${sortis})`
                : 'Sans les sortis'}
            </button>
          </div>

          {employes.isLoading && <Spinner label="Chargement du personnel…" />}
          {employes.error && (
            <ErrorNote>{(employes.error as Error).message}</ErrorNote>
          )}
          {!employes.isLoading && liste.length === 0 && (
            <EmptyState>
              {q ? 'Personne de ce nom.' : 'Aucune fiche dans cette société.'}
            </EmptyState>
          )}

          {liste.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {liste.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                    {e.matricule ?? '—'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">
                      {e.nom_prenom}
                      {e.date_sortie && (
                        <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-700">
                          sorti le {formatDateFr(e.date_sortie)}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-slate-500">
                      {[e.cin ? `C.I.N. ${e.cin}` : 'C.I.N. manquant',
                        e.qualification, e.ville].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <button
                    onClick={() => setChoisi(e)}
                    className="shrink-0 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Établir le document
                  </button>
                </li>
              ))}
            </ul>
          )}
          {liste.length === 80 && (
            <p className="mt-2 text-xs text-slate-400">
              Les 80 premiers. Affinez la recherche pour voir les suivants.
            </p>
          )}
        </>
      )}

      {doc && choisi && (
        <RedactionDocument
          modele={doc.modele(company?.name ?? '')}
          employee={choisi}
          entreprise={company?.name ?? ''}
          intitule={doc.libelle}
          prefixeFichier={doc.cle}
          /* Les documents RH sont demandés préremplis, l'arabe compris :
             le nom, le C.I.N. et le domicile viennent du dossier. */
          preremplirEnArabe
          onClose={() => setChoisi(null)}
        />
      )}
    </div>
  )
}
