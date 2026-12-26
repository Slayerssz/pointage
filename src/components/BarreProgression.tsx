import { useEffect, useState, useSyncExternalStore } from 'react'
import { useIsMutating } from '@tanstack/react-query'
import { abonnerTravaux, travauxEnCours } from '../lib/travailEnCours'

/**
 * BARRE DE PROGRESSION (option, liste 6, idée 389) : un trait vert en haut
 * de l'écran pendant un enregistrement, la clôture, un export ou un PDF.
 * Elle ne paraît qu'après 0,2 s, pour ne pas clignoter à chaque clic.
 */
export default function BarreProgression() {
  const enregistrements = useIsMutating()
  const travaux = useSyncExternalStore(abonnerTravaux, travauxEnCours)
  const actif = enregistrements + travaux > 0
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!actif) { setVisible(false); return }
    const t = window.setTimeout(() => setVisible(true), 200)
    return () => window.clearTimeout(t)
  }, [actif])
  if (!visible) return null
  return (
    <div data-testid="barre-progression" role="progressbar" aria-label="Travail en cours"
         className="pointer-events-none fixed inset-x-0 top-0 z-[200]">
      <div className="h-1 overflow-hidden bg-emerald-100">
        <div className="barre-progression-trait h-full w-2/5 rounded-full bg-emerald-600" />
      </div>
      <span className="absolute right-3 top-2 rounded-full bg-slate-900/85 px-2.5 py-0.5 text-[11px] font-medium text-white shadow">
        {travaux > 0 ? 'Préparation…' : 'Enregistrement…'}
      </span>
    </div>
  )
}
