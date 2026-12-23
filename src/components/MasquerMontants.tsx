import { useEffect, useState } from 'react'
import { useOption } from '../lib/options'

/**
 * MASQUER LES MONTANTS (option).
 *
 * Quelqu'un passe derrière l'écran : un clic sur l'œil floute les
 * salaires et montants marqués `data-montant`. Rien ne change dans la
 * paie, et l'impression n'est jamais floutée (CSS « screen » seulement).
 *
 * Le choix tient le temps de l'onglet (sessionStorage). Le bouton
 * disparu — option éteinte ou écran quitté — le flou s'en va avec lui :
 * on ne laisse jamais un écran flouté sans le moyen de le défaire.
 */
const CLE = 'pointage:montants-caches'
const CLASSE = 'montants-caches'

export default function OeilMontants() {
  const actif = useOption('opt_masquer_montants')
  return actif ? <Oeil /> : null
}

function Oeil() {
  const [caches, setCaches] = useState(() => sessionStorage.getItem(CLE) === 'oui')

  useEffect(() => {
    document.documentElement.classList.toggle(CLASSE, caches)
    sessionStorage.setItem(CLE, caches ? 'oui' : 'non')
    return () => document.documentElement.classList.remove(CLASSE)
  }, [caches])

  return (
    <button
      type="button"
      data-testid="oeil-montants"
      onClick={() => setCaches(!caches)}
      title={caches ? 'Afficher les montants' : 'Masquer les montants à l’écran'}
      aria-label={caches ? 'Afficher les montants' : 'Masquer les montants'}
      aria-pressed={caches}
      className={`rounded-lg border px-2.5 py-2 text-sm ${
        caches ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
           strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {caches && <path d="M3 3l18 18" />}
      </svg>
    </button>
  )
}
