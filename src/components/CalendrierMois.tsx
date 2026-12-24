import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MOIS_FR } from '../lib/dates'
import { useOption } from '../lib/options'

/**
 * CHOISIR LE MOIS SUR UN PETIT CALENDRIER (option « Calendrier pour
 * choisir le mois »).
 *
 * Le bouton porte le mois affiché ; un clic ouvre l'année et ses douze
 * mois. Aller en mars de l'an dernier prenait vingt clics de flèche :
 * c'en est deux. Les mois au-delà de « max » restent grisés, comme la
 * flèche « mois suivant » qu'on garde à côté.
 */
export default function CalendrierMois({
  annee,
  mois,
  max,
  onChange,
  className,
  children,
}: {
  annee: number
  /** De 1 à 12. */
  mois: number
  /** Le dernier mois qu'on peut ouvrir (le mois en cours). */
  max?: { annee: number; mois: number }
  onChange: (annee: number, mois: number) => void
  className?: string
  /** Ce qui suit le nom du mois dans le bouton (la pastille de statut). */
  children?: ReactNode
}) {
  const [ouvert, setOuvert] = useState(false)
  // MOIS EN COURS MIS EN AVANT (option, liste 4) : il se retrouve d'un coup d'œil.
  const optMoisEnCours = useOption('opt_mois_en_cours')
  const maintenant = new Date()
  const [an, setAn] = useState(annee)
  const boite = useRef<HTMLDivElement>(null)

  // Un clic ailleurs, ou Échap, referme le calendrier.
  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: MouseEvent) => {
      if (!boite.current?.contains(e.target as Node)) setOuvert(false)
    }
    const touche = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('mousedown', dehors)
    document.addEventListener('keydown', touche)
    return () => {
      document.removeEventListener('mousedown', dehors)
      document.removeEventListener('keydown', touche)
    }
  }, [ouvert])

  const interdit = (a: number, m: number) =>
    Boolean(max) && (a > max!.annee || (a === max!.annee && m > max!.mois))

  return (
    <div ref={boite} className="relative" data-testid="calendrier-mois">
      <button
        type="button"
        onClick={() => { setAn(annee); setOuvert((v) => !v) }}
        title="Choisir le mois"
        className={className}
      >
        {MOIS_FR[mois - 1]} {annee}
        {children}
        <span className="ml-1.5 text-xs text-slate-400">▾</span>
      </button>

      {ouvert && (
        <div
          data-testid="calendrier-mois-popover"
          className="absolute left-1/2 z-50 mt-1 w-72 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setAn((a) => a - 1)}
              aria-label="Année précédente"
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
            >
              ‹
            </button>
            <span className="text-sm font-semibold text-slate-900">{an}</span>
            <button
              type="button"
              onClick={() => setAn((a) => a + 1)}
              disabled={Boolean(max) && an >= max!.annee}
              aria-label="Année suivante"
              className="rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-30"
            >
              ›
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MOIS_FR.map((nom, i) => {
              const m = i + 1
              const choisi = an === annee && m === mois
              const enCours = optMoisEnCours && an === maintenant.getFullYear() && m === maintenant.getMonth() + 1
              return (
                <button
                  key={nom}
                  type="button"
                  disabled={interdit(an, m)}
                  onClick={() => { onChange(an, m); setOuvert(false) }}
                  title={enCours ? 'Mois en cours' : undefined}
                  className={`rounded-lg px-1 py-2 text-xs font-medium ${
                    choisi
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 hover:bg-emerald-50 disabled:text-slate-300 disabled:hover:bg-transparent'
                  }${enCours ? ' ring-2 ring-amber-400 font-bold' : ''}${enCours && !choisi ? ' bg-amber-50 text-amber-900' : ''}`}
                >
                  {nom}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
