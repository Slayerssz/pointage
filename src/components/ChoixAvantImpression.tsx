import { useMemo, useState } from 'react'
import { formatDH } from '../lib/montants'
import { useFermerSurEchap } from '../lib/impression'

/**
 * QUI PART SUR LA LISTE — DEMANDÉ AVANT D'IMPRIMER.
 *
 * On sortait la liste des virements d'un site et il fallait ensuite la
 * refaire : celui-là est parti le 12, celle-là a un R.I.B. faux, cet
 * autre sera payé en espèces ce mois-ci. On rayait au stylo, ou l'on
 * revenait filtrer et réimprimer.
 *
 * Désormais la question se pose avant : voici les agents du site, tous
 * cochés. On décoche les deux qui ne doivent pas y figurer, on valide,
 * et la liste sort — sur le papier à en-tête, dans la mise en page
 * habituelle, inchangée. Ce choix ne touche ni la paie ni le pointage :
 * il ne décide que de ce qui est sur CETTE feuille.
 *
 * Sert aussi aux reçus d'espèces des remplaçants (23 déc. 2026, demande
 * d'AYOUB) : d'où le type réduit aux seuls champs lus ici.
 */
export interface LigneAChoisir {
  id: string
  nom_prenom: string
  matricule?: number | string | null
  rib?: string | null
  mode_reglement?: string | null
  site_nom?: string | null
  site_principal_nom?: string | null
  net_a_payer: number | string
}

export default function ChoixAvantImpression<L extends LigneAChoisir>({
  titre,
  lignes,
  onClose,
  onValider,
}: {
  /** « Liste des virements — ANP » */
  titre: string
  lignes: L[]
  onClose: () => void
  onValider: (choisies: L[]) => void
}) {
  useFermerSurEchap(onClose)
  // Tout coché : le cas courant est « toute la liste », et décocher deux
  // noms est plus rapide que d'en cocher soixante.
  const [exclus, setExclus] = useState<Set<string>>(new Set())

  const retenues = useMemo(
    () => lignes.filter((l) => !exclus.has(l.id)),
    [lignes, exclus],
  )
  const total = retenues.reduce((s, l) => s + Number(l.net_a_payer), 0)

  const basculer = (id: string) => setExclus((p) => {
    const n = new Set(p)
    if (n.has(id)) n.delete(id); else n.add(id)
    return n
  })

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl">
        <header className="shrink-0 border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">{titre}</h2>
          <p className="mt-1 text-sm text-slate-500">
            Décochez qui ne doit pas figurer sur cette feuille. Rien n’est
            modifié dans la paie : ce choix ne vaut que pour l’impression.
          </p>
        </header>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-2.5">
          <button
            onClick={() => setExclus(new Set())}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Tout cocher
          </button>
          <button
            onClick={() => setExclus(new Set(lignes.map((l) => l.id)))}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Tout décocher
          </button>
          <span className="ml-auto text-sm text-slate-600">
            <strong className="tabular-nums">{retenues.length}</strong>
            {' '}sur {lignes.length} · <strong className="tabular-nums">{formatDH(total)}</strong>
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 px-3 py-2" />
                <th className="px-3 py-2 font-medium">Employé</th>
                <th className="px-3 py-2 font-medium">Annexe</th>
                <th className="px-3 py-2 text-right font-medium">Net à payer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lignes.map((l) => {
                const coche = !exclus.has(l.id)
                return (
                  <tr
                    key={l.id}
                    onClick={() => basculer(l.id)}
                    className={`cursor-pointer ${coche ? 'bg-white' : 'bg-slate-50 text-slate-400'}`}
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={coche}
                        onChange={() => basculer(l.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="size-4"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <span className="block font-medium">{l.nom_prenom}</span>
                      <span className="block text-xs text-slate-400">
                        {l.matricule ?? '—'}
                        {/* Le R.I.B. manquant se voit ICI : c'est le moment
                            où l'on décide si la ligne part ou non. */}
                        {!String(l.rib ?? '').trim() && l.mode_reglement !== 'Espèces' && (
                          <span className="ml-2 font-medium text-amber-600">sans R.I.B.</span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      <span className="block">{l.site_nom ?? '—'}</span>
                      {l.site_principal_nom && (
                        <span className="block text-slate-400">{l.site_principal_nom}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatDH(Number(l.net_a_payer))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            onClick={() => onValider(retenues)}
            disabled={retenues.length === 0}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            Imprimer {retenues.length} ligne{retenues.length > 1 ? 's' : ''}
          </button>
        </footer>
      </div>
    </div>
  )
}
