import { useMemo, useRef, useState } from 'react'
import { VILLES_MAROC } from '../lib/maroc'

/**
 * LE CHOIX DE LA VILLE.
 *
 * C'était une `<datalist>` : elle ne montre rien tant qu'on ne tape
 * pas, et plusieurs navigateurs ne l'ouvrent pas du tout. On avait
 * donc une liste qui n'en était pas une — et le champ retombait en
 * texte libre, avec ses « Tanger », « tanger » et « TANGER ».
 *
 * Ici, une VRAIE liste : une ville par ligne, par ordre alphabétique,
 * qu'on parcourt à l'œil ou qu'on filtre en tapant. Cliquer l'assigne.
 *
 * LA VILLE DÉJÀ ENREGISTRÉE NE SE PERD PAS. Si elle ne figure pas dans
 * la liste, elle reste affichée et proposée en tête, marquée comme
 * telle : on ne vide pas la fiche de quelqu'un parce que son village
 * manque à notre liste.
 */
export default function ChoixVille({ value, onChange, className }: {
  value: string
  onChange: (v: string) => void
  className?: string
}) {
  const [ouvert, setOuvert] = useState(false)
  const [filtre, setFiltre] = useState('')
  const boite = useRef<HTMLDivElement>(null)

  const horsListe = Boolean(value) && !VILLES_MAROC.includes(value)

  const villes = useMemo(() => {
    const q = filtre.trim().toLowerCase()
    const sansAccent = (s: string) =>
      s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    const base = q
      ? VILLES_MAROC.filter((v) => sansAccent(v).includes(sansAccent(q)))
      : VILLES_MAROC
    // La ville enregistrée hors liste reste atteignable, en tête.
    return horsListe && (!q || sansAccent(value).includes(sansAccent(q)))
      ? [value, ...base] : base
  }, [filtre, horsListe, value])

  return (
    <div className="relative" ref={boite}>
      <button
        type="button"
        onClick={() => { setOuvert((v) => !v); setFiltre('') }}
        className={`${className ?? ''} flex items-center justify-between text-left`}
      >
        <span className={value ? 'truncate text-slate-900' : 'truncate text-slate-400'}>
          {value || 'Choisir une ville…'}
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
             className="ml-2 h-4 w-4 shrink-0 text-slate-400">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {horsListe && !ouvert && (
        <p className="mt-1 text-xs text-amber-700">
          « {value} » ne figure pas dans la liste. Elle est gardée telle quelle.
        </p>
      )}

      {ouvert && (
        <>
          {/* Un clic à côté referme : sur un écran de bureau on ouvre
              dix listes par heure, et aucune ne doit rester collée. */}
          {/* LE preventDefault EST INDISPENSABLE. Dans la fiche, la liste
              est rangée dans un <label> : sans lui, le navigateur renvoyait
              ce clic au bouton du champ, qui rouvrait aussitôt la liste —
              on ne pouvait plus en sortir qu'en choisissant une ville. */}
          <div className="fixed inset-0 z-30"
               onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOuvert(false) }} />
          <div className="absolute left-0 right-0 z-40 mt-1 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-lg"
               onClick={(e) => {
                 // Un clic dans le cadre, hors d'un bouton ou du champ de
                 // recherche, ne doit pas non plus repasser par le label.
                 if (!(e.target as HTMLElement).closest('button, input')) e.preventDefault()
               }}>
            <div className="border-b border-slate-200 p-2">
              <input
                autoFocus
                value={filtre}
                onChange={(e) => setFiltre(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setOuvert(false) } }}
                placeholder="Chercher une ville…"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              />
            </div>
            <ul className="max-h-64 overflow-auto py-1">
              {villes.length === 0 && (
                <li className="px-3 py-2 text-sm text-slate-500">
                  Aucune ville ne correspond.
                </li>
              )}
              {villes.map((v) => (
                <li key={v}>
                  <button
                    type="button"
                    onClick={() => { onChange(v); setOuvert(false) }}
                    className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100 ${
                      v === value ? 'bg-slate-900 text-white hover:bg-slate-900' : 'text-slate-800'
                    }`}
                  >
                    {v}
                    {v === value && horsListe && (
                      <span className="ml-2 text-xs opacity-70">(hors liste)</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {value && (
              <div className="border-t border-slate-200 p-1">
                <button
                  type="button"
                  onClick={() => { onChange(''); setOuvert(false) }}
                  className="w-full px-3 py-1.5 text-left text-xs text-slate-500 hover:bg-slate-50"
                >
                  Effacer la ville
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
