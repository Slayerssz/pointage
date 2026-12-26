/**
 * BARRE DE PROGRESSION (option, liste 6, idée 389).
 *
 * Un export, un PDF ou une sauvegarde du mois prend quelques secondes ;
 * on les compte ici, et la barre en haut de l'écran (Layout) paraît tant
 * qu'il en reste un. Les enregistrements (clôture comprise) sont comptés
 * par React Query lui-même.
 */
let enCours = 0
const abonnes = new Set<() => void>()
const prevenir = () => abonnes.forEach((f) => f())

export function suivre<T>(travail: Promise<T>): Promise<T> {
  enCours += 1
  prevenir()
  return travail.finally(() => { enCours -= 1; prevenir() })
}
export const travauxEnCours = () => enCours
export function abonnerTravaux(f: () => void) { abonnes.add(f); return () => { abonnes.delete(f) } }
