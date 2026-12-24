import { useState } from 'react'
import type { SheetData } from 'write-excel-file/browser'

/**
 * L'ASSISTANT — LES TABLEAUX ET LES PETITS GRAPHIQUES DANS LA CONVERSATION.
 *
 * Un tableau : une ligne par agent le plus souvent, la première colonne
 * porte le nom. `ids` donne l'agent de chaque ligne : avec l'option
 * « Noms cliquables », le nom ouvre sa fiche. `total` : la dernière
 * ligne est celle des totaux.
 */
export interface Tableau {
  colonnes: string[]
  lignes: (string | number)[][]
  ids?: (string | null)[]
  total?: boolean
  /** Une simple liste de noms : en lignes à puces quand l'option « Tableaux » est éteinte. */
  liste?: boolean
  /** Le titre du fichier Excel. */
  titre?: string
}

export interface Barre { libelle: string; valeur: number }

export function TableauAssistant({ tableau, excel, onAgent, triable }: {
  tableau: Tableau
  excel: boolean
  onAgent?: (id: string) => void
  /** Idée 164 : un clic sur une colonne trie, un champ filtre. */
  triable?: boolean
}) {
  const [tri, setTri] = useState<{ col: number; monte: boolean } | null>(null)
  const [filtre, setFiltre] = useState('')
  const aTotal = Boolean(tableau.total) && tableau.lignes.length > 0
  const corps = tableau.lignes.map((l, k) => ({ l, k })).slice(0, aTotal ? -1 : undefined)
  const f = filtre.trim().toLowerCase()
  const vues = corps.filter((x) => !f || x.l.some((v) => String(v).toLowerCase().includes(f)))
  if (tri) {
    const nombre = (v: string | number) => (typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.').replace(/[^\d.-]/g, '')))
    vues.sort((a, b) => {
      const x = a.l[tri.col], y = b.l[tri.col]
      const nx = nombre(x), ny = nombre(y)
      const c = !Number.isNaN(nx) && !Number.isNaN(ny) && String(x).trim() !== '' && String(y).trim() !== ''
        ? nx - ny : String(x).localeCompare(String(y), 'fr')
      return tri.monte ? c : -c
    })
  }
  const lignes = aTotal ? [...vues, { l: tableau.lignes[tableau.lignes.length - 1], k: tableau.lignes.length - 1 }] : vues
  const nom = (k: number, v: string | number) => {
    const id = tableau.ids?.[k]
    if (!id || !onAgent) return v
    return (
      <button type="button" onClick={() => onAgent(id)}
        className="text-left text-emerald-700 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-900">
        {v}
      </button>
    )
  }
  return (
    <div className="mt-2">
      {triable && tableau.lignes.length > 5 && (
        <input value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Filtrer le tableau…"
          className="mb-1.5 w-full rounded-lg border border-slate-200 px-2 py-1 text-[12px]" />
      )}
      <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
        <table data-testid="assistant-tableau" className="w-full border-collapse text-[12px]">
          <thead className="sticky top-0 bg-slate-100 text-slate-600">
            <tr>
              {tableau.colonnes.map((c, i) => (
                <th key={i} className={`px-2 py-1 font-semibold ${i === 0 ? 'text-left' : 'text-right'} ${triable ? 'cursor-pointer select-none hover:text-slate-900' : ''}`}
                  onClick={triable ? () => setTri((t) => ({ col: i, monte: t?.col === i ? !t.monte : true })) : undefined}>
                  {c}{tri?.col === i ? (tri.monte ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map(({ l, k }) => {
              const total = aTotal && k === tableau.lignes.length - 1
              return (
                <tr key={k} className={total ? 'border-t border-slate-300 bg-slate-50 font-semibold' : 'border-t border-slate-100'}>
                  {l.map((v, i) => (
                    <td key={i} className={`px-2 py-1 ${i === 0 ? 'text-left' : 'text-right tabular-nums'}`}>
                      {i === 0 && !total ? nom(k, v) : v}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {excel && (
        <button type="button" onClick={() => void exporterExcel(tableau)}
          className="mt-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[12px] font-medium text-emerald-700 hover:bg-emerald-100">
          Exporter en Excel
        </button>
      )}
    </div>
  )
}

/** Des barres côte à côte, sans bibliothèque : un dessin SVG de quelques lignes. */
export function GraphiqueBarres({ barres }: { barres: Barre[] }) {
  const max = Math.max(1, ...barres.map((b) => b.valeur))
  const largeur = 300
  const hauteur = 22 * barres.length + 4
  return (
    <svg viewBox={`0 0 ${largeur} ${hauteur}`} className="mt-2 w-full" role="img"
      aria-label={barres.map((b) => `${b.libelle} : ${b.valeur}`).join(', ')}>
      {barres.map((b, k) => {
        const w = Math.round((b.valeur / max) * (largeur - 130))
        return (
          <g key={k} transform={`translate(0 ${k * 22 + 2})`}>
            <text x="0" y="14" fontSize="11" fill="#475569">{b.libelle}</text>
            <rect x="96" y="3" width={Math.max(2, w)} height="14" rx="3" fill={k === barres.length - 1 ? '#059669' : '#94a3b8'} />
            <text x={100 + Math.max(2, w)} y="14" fontSize="11" fill="#0f172a">{b.valeur}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** Le tableau en fichier Excel. La bibliothèque n'est chargée qu'au clic. */
export async function exporterExcel(t: Tableau) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const titre = t.titre ?? 'Assistant'
  const rows: SheetData = [
    [{ value: titre, fontWeight: 'bold', columnSpan: t.colonnes.length }],
    [],
    t.colonnes.map((c) => ({ value: c, fontWeight: 'bold' as const })),
    ...t.lignes.map((l, k) => {
      const gras = t.total && k === t.lignes.length - 1
      return l.map((v) => (typeof v === 'number'
        ? { value: v, type: Number, ...(gras ? { fontWeight: 'bold' as const } : {}) }
        : { value: String(v), ...(gras ? { fontWeight: 'bold' as const } : {}) }))
    }),
  ]
  const fichier = titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '')
  await writeXlsxFile(rows, {
    columns: t.colonnes.map((_, i) => ({ width: i === 0 ? 32 : 14 })),
  }).toFile(`${fichier || 'assistant'}.xlsx`)
}
