import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { messageErreur } from '../../lib/erreurBase'
import { supabase } from '../../lib/supabase'
import { formatDateFr } from '../../lib/dates'
import { useParamUrl } from '../../lib/urlEtat'
import { Compteur, EmptyState, ErrorNote, Spinner } from '../../components/ui'

/**
 * LES AGENTS SORTIS, ET CE QU'ILS DOIVENT ENCORE RENDRE.
 *
 * Quelqu'un part : trois choses restent en suspens, et aucune n'est
 * dans la paie. A-t-il rapporté ses habits ? A-t-il légalisé son solde
 * de compte ? Sa démission ? Tant que ce n'est pas écrit quelque part,
 * on le demande de mémoire six mois plus tard.
 *
 * TOUT CECI EST INFORMATIF. Rien n'empêche de valider les paiements du
 * mois : un agent peut très bien être payé et n'avoir pas rendu sa
 * tenue. Ce sont deux sujets, et les mêler aurait bloqué une paie pour
 * une chemise.
 *
 * UNE SEULE VÉRITÉ. Les notes typées portent deux cases du même nom ;
 * elles écrivent ici et relisent d'ici. Deux endroits auraient fini par
 * se contredire.
 */
interface AgentSorti {
  employee_id: string
  matricule: number | null
  nom_prenom: string
  site_nom: string | null
  site_principal_nom: string | null
  date_sortie: string
  motif: string | null
  habits_rendus: boolean
  solde_legalise: boolean
  demission_legalisee: boolean
  maj_par_nom: string | null
  maj_le: string | null
}

export default function AgentsSortisPage(
  { dansSortie = false }: { dansSortie?: boolean } = {},
) {
  const { companyId } = useParams()
  const qc = useQueryClient()
  const [recherche, setRecherche] = useParamUrl('q')
  // '', 'complet' (tout est fait), 'manque' (il manque quelque chose)
  const [filtreEtat, setFiltreEtat] = useParamUrl('etat')

  const liste = useQuery({
    queryKey: ['agents-sortis', companyId],
    enabled: Boolean(companyId),
    queryFn: async (): Promise<AgentSorti[]> => {
      const { data, error } = await supabase.rpc('agents_sortis', { p_company: companyId })
      if (error) throw error
      return (data ?? []) as AgentSorti[]
    },
  })

  const cocher = useMutation({
    mutationFn: async (
      { employee, quoi, valeur }: {
        employee: string
        quoi: 'habits' | 'solde' | 'demission'
        valeur: boolean
      },
    ) => {
      const { error } = await supabase.rpc('cocher_sortie', {
        p_employee: employee,
        p_habits: quoi === 'habits' ? valeur : null,
        p_solde: quoi === 'solde' ? valeur : null,
        p_demission: quoi === 'demission' ? valeur : null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agents-sortis', companyId] })
      // Les notes affichent les deux mêmes cases : elles les relisent.
      qc.invalidateQueries({ queryKey: ['notes'] })
    },
  })

  /* LES HABITS, COMPTÉS (BLOC 101). Ce qu'un sortant détient encore
     d'après le registre des tenues : la case « habits rapportés » ne
     se coche plus de mémoire. Sans le bloc en base, rien ne s'affiche
     et la case reste comme avant. */
  const detenus = useQuery({
    queryKey: ['tenues-detenues-sortis', companyId],
    enabled: Boolean(companyId),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('tenues_detenues', {
        p_company: companyId, p_site: null, p_employee: null })
      if (error) return new Map<string, string[]>()
      const m = new Map<string, string[]>()
      for (const d of (data ?? []) as { employee_id: string; article: string;
                                        taille: string | null; quantite: number }[]) {
        m.set(d.employee_id, [...(m.get(d.employee_id) ?? []),
          `${d.quantite} × ${d.article}${d.taille ? ` (${d.taille})` : ''}`])
      }
      return m
    },
  })
  const recupererTout = useMutation({
    mutationFn: async (employee: string) => {
      const { error } = await supabase.rpc('recuperer_tenues_agent', { p_employee: employee })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agents-sortis', companyId] })
      qc.invalidateQueries({ queryKey: ['tenues-detenues-sortis', companyId] })
      qc.invalidateQueries({ queryKey: ['stock-materiel', companyId] })
    },
  })

  const tout = (a: AgentSorti) =>
    a.habits_rendus && a.solde_legalise && a.demission_legalisee

  const q = recherche.trim().toLowerCase()
  const lignes = useMemo(() => (liste.data ?? []).filter((a) => {
    if (filtreEtat === 'complet' && !tout(a)) return false
    if (filtreEtat === 'manque' && tout(a)) return false
    return !q || a.nom_prenom.toLowerCase().includes(q)
      || String(a.matricule ?? '').includes(q)
      || (a.site_nom ?? '').toLowerCase().includes(q)
  }), [liste.data, filtreEtat, q])

  const incomplets = (liste.data ?? []).filter((a) => !tout(a)).length

  return (
    <div className={dansSortie ? '' : 'mx-auto max-w-5xl'}>
      {!dansSortie && (
        <div className="mb-5">
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Agents sortis</h1>
          <p className="text-sm text-slate-500">
            Ce qu’il reste à récupérer de ceux qui sont partis : la tenue, le solde de
            compte légalisé, la démission légalisée. Purement informatif — rien de tout
            cela n’empêche de valider les paiements du mois.
          </p>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-slate-300">
          {([
            ['', 'Tous'],
            ['manque', 'Il manque quelque chose'],
            ['complet', 'Tout est fait'],
          ] as const).map(([v, libelle]) => (
            <button
              key={v || 'tous'}
              onClick={() => setFiltreEtat(v)}
              className={`px-3 py-2 text-sm font-medium ${
                filtreEtat === v
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {libelle}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un nom, un site…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <span className="ml-auto text-sm text-slate-500">
          {incomplets > 0
            ? `${incomplets} dossier(s) incomplet(s) sur ${(liste.data ?? []).length}`
            : `${(liste.data ?? []).length} dossier(s), tous complets`}
        </span>
      </div>

      {lignes.length > 0 && (
        <div className="mb-2"><Compteur n={lignes.length} sur={(liste.data ?? []).length} singulier="agent sorti" pluriel="agents sortis" /></div>
      )}
      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{(liste.error as Error).message}</ErrorNote>}
      {cocher.error && (
        <div className="mb-3"><ErrorNote>{(cocher.error as Error).message}</ErrorNote></div>
      )}
      {recupererTout.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(recupererTout.error as Error)}</ErrorNote></div>
      )}
      {!liste.isLoading && lignes.length === 0 && (
        <EmptyState>
          {(liste.data ?? []).length === 0
            ? 'Personne n’est sorti de cette société.'
            : 'Aucun dossier ne correspond à ce filtre.'}
        </EmptyState>
      )}

      {lignes.length > 0 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {lignes.map((a) => (
            <li key={a.employee_id} className="px-4 py-3">
              <div className="flex flex-wrap items-start gap-3">
                <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600">
                  {a.matricule ?? '—'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">
                    {a.nom_prenom}
                    {tout(a) && (
                      <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-800">
                        dossier complet
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {[a.site_principal_nom, a.site_nom].filter(Boolean).join(' — ')
                      || 'sans site'}
                    {a.motif ? ` · ${a.motif}` : ''}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs text-slate-500">
                  <span className="block font-medium text-slate-700">
                    sorti le {formatDateFr(a.date_sortie)}
                  </span>
                  {a.maj_le && a.maj_par_nom && (
                    <span className="block">
                      coché par {a.maj_par_nom}
                    </span>
                  )}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
                <Case
                  coche={a.habits_rendus}
                  libelle="A rapporté ses habits"
                  onChange={(v) => cocher.mutate({
                    employee: a.employee_id, quoi: 'habits', valeur: v,
                  })}
                />
                {(detenus.data?.get(a.employee_id)?.length ?? 0) > 0 && (
                  <span className="flex flex-wrap items-center gap-2 text-xs text-amber-800">
                    Détient encore : {detenus.data!.get(a.employee_id)!.join(', ')}
                    <button
                      onClick={() => recupererTout.mutate(a.employee_id)}
                      disabled={recupererTout.isPending}
                      className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-medium"
                    >
                      Tout récupérer
                    </button>
                  </span>
                )}
                <Case
                  coche={a.solde_legalise}
                  libelle="A légalisé son solde de compte"
                  onChange={(v) => cocher.mutate({
                    employee: a.employee_id, quoi: 'solde', valeur: v,
                  })}
                />
                <Case
                  coche={a.demission_legalisee}
                  libelle="A légalisé sa démission"
                  onChange={(v) => cocher.mutate({
                    employee: a.employee_id, quoi: 'demission', valeur: v,
                  })}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Case({
  coche, libelle, onChange,
}: { coche: boolean; libelle: string; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2 text-sm ${
      coche ? 'text-emerald-800' : 'text-slate-600'
    }`}>
      <input
        type="checkbox"
        checked={coche}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4"
      />
      {libelle}
    </label>
  )
}
