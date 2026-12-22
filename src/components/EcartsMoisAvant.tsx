import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { lireTout } from '../lib/pagination'
import { useOption } from '../lib/options'
import { formatDH, moisLabel } from '../lib/paie'
import type { LignePaie, PeriodePaie } from '../lib/types'

/**
 * LES ÉCARTS AVEC LE MOIS D'AVANT (option, BLOC 119).
 *
 * Avant de valider la paie, la liste des agents dont le net change
 * beaucoup par rapport au mois précédent : au moins 20 % ET au moins
 * 200 DH, dans un sens ou dans l'autre. Les arrivées du mois (pas de
 * ligne le mois d'avant) sont comptées à part. On ne fait que lire :
 * rien n'est recalculé, rien n'est bloqué.
 */
const SEUIL_POURCENT = 0.2
const SEUIL_DH = 200

export default function EcartsMoisAvant({ periode, lignes }: { periode: PeriodePaie; lignes: LignePaie[] }) {
  const actif = useOption('opt_ecarts_paie')
  const [ouvert, setOuvert] = useState(false)
  const avant = periode.mois === 1
    ? { annee: periode.annee - 1, mois: 12 } : { annee: periode.annee, mois: periode.mois - 1 }

  const precedentes = useQuery({
    queryKey: ['ecarts-mois-avant', periode.company_id, avant.annee, avant.mois],
    enabled: actif,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Map<string, number> | null> => {
      const { data: p, error } = await supabase.from('periodes_paie').select('id')
        .eq('company_id', periode.company_id).eq('annee', avant.annee).eq('mois', avant.mois)
        .maybeSingle()
      if (error) throw error
      if (!p) return null
      const lp = await lireTout<{ employee_id: string; net_a_payer: number }>((de, a) => supabase
        .from('lignes_paie').select('employee_id, net_a_payer').eq('periode_id', (p as { id: string }).id)
        .order('employee_id').range(de, a))
      const m = new Map<string, number>()
      for (const l of lp) m.set(l.employee_id, (m.get(l.employee_id) ?? 0) + Number(l.net_a_payer ?? 0))
      return m
    },
  })

  const { ecarts, arrivees } = useMemo(() => {
    const ancien = precedentes.data
    if (!ancien) return { ecarts: [], arrivees: 0 }
    const maintenant = new Map<string, { nom: string; site: string | null; net: number }>()
    for (const l of lignes) {
      const x = maintenant.get(l.employee_id)
      maintenant.set(l.employee_id, {
        nom: l.nom_prenom, site: l.site_nom ?? null, net: (x?.net ?? 0) + Number(l.net_a_payer ?? 0),
      })
    }
    let arrivees = 0
    const ecarts: { id: string; nom: string; site: string | null; avant: number; apres: number; diff: number }[] = []
    for (const [id, v] of maintenant) {
      const a = ancien.get(id)
      if (a == null) { arrivees++; continue }
      const diff = v.net - a
      const base = Math.max(Math.abs(a), 1)
      if (Math.abs(diff) >= SEUIL_DH && Math.abs(diff) / base >= SEUIL_POURCENT) {
        ecarts.push({ id, nom: v.nom, site: v.site, avant: a, apres: v.net, diff })
      }
    }
    ecarts.sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff))
    return { ecarts, arrivees }
  }, [precedentes.data, lignes])

  if (!actif || precedentes.isLoading) return null
  if (precedentes.error) return null
  const libAvant = moisLabel(avant.annee, avant.mois)
  if (precedentes.data == null) {
    return (
      <p className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
        Écarts avec le mois d’avant : pas de paie en {libAvant} pour comparer.
      </p>
    )
  }

  return (
    <div className={`mt-4 rounded-2xl border p-4 ${ecarts.length ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className={`text-sm font-semibold ${ecarts.length ? 'text-amber-900' : 'text-emerald-900'}`}>
            {ecarts.length
              ? `${ecarts.length} agent${ecarts.length > 1 ? 's' : ''} dont le net change beaucoup par rapport à ${libAvant}`
              : `Aucun net ne change beaucoup par rapport à ${libAvant}`}
          </p>
          <p className="text-xs text-slate-600">
            Écart d’au moins 20 % et d’au moins {SEUIL_DH} DH. À regarder avant de valider.
            {arrivees > 0 ? ` ${arrivees} arrivée${arrivees > 1 ? 's' : ''} ce mois-ci (pas de paie le mois d’avant).` : ''}
          </p>
        </div>
        {ecarts.length > 0 && (
          <button onClick={() => setOuvert((v) => !v)}
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-semibold text-amber-800 hover:bg-amber-100">
            {ouvert ? 'Masquer' : 'Voir la liste'}
          </button>
        )}
      </div>
      {ouvert && ecarts.length > 0 && (
        <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-amber-200 bg-white">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Agent</th>
                <th className="px-3 py-2 text-right">{libAvant}</th>
                <th className="px-3 py-2 text-right">Ce mois</th>
                <th className="px-3 py-2 text-right">Écart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ecarts.map((e) => (
                <tr key={e.id}>
                  <td className="px-3 py-2">
                    <span className="block font-medium text-slate-900">{e.nom}</span>
                    {e.site && <span className="block text-xs text-slate-500">{e.site}</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{formatDH(e.avant)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-900">{formatDH(e.apres)}</td>
                  <td className={`px-3 py-2 text-right font-semibold tabular-nums ${e.diff < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {e.diff > 0 ? '+' : ''}{formatDH(e.diff)}
                    <span className="ml-1 text-xs font-normal text-slate-500">
                      ({e.diff > 0 ? '+' : ''}{Math.round((e.diff / Math.max(Math.abs(e.avant), 1)) * 100)} %)
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
