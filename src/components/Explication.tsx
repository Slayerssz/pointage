import { useReglages } from '../lib/reglages'

/**
 * L'EXPLICATION SOUS UN CHAMP.
 *
 * Un seul composant pour toutes : celle d'aujourd'hui et celles qu'on
 * écrira demain. Sans cela, l'interrupteur des Réglages n'en
 * éteindrait que la moitié, et personne ne saurait lesquelles.
 *
 * Coupées, elles disparaissent — on ne laisse pas une place vide qui
 * ferait sauter les champs d'une ligne à l'autre.
 */
export default function Explication({ children, ton = 'aide' }: {
  children: React.ReactNode
  /** « aide » en gris, « attention » en orange pour ce qui surprend. */
  ton?: 'aide' | 'attention'
}) {
  const [reglages] = useReglages()
  if (reglages.explications === false) return null
  if (!children) return null
  return (
    <span className={`mt-1 block text-xs ${
      ton === 'attention' ? 'text-amber-700' : 'text-slate-500'}`}>
      {children}
    </span>
  )
}
