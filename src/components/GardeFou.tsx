import { Component, type ErrorInfo, type ReactNode } from 'react'

/**
 * LE GARDE-FOU.
 *
 * Une erreur de rendu non rattrapée vide l'écran : page blanche, et il
 * faut fermer l'application pour revenir. C'est ce qui arrivait en
 * ouvrant les agents programmés.
 *
 * Ici, la panne reste dans sa section : on affiche ce qui s'est passé,
 * on propose de réessayer, et le reste du logiciel continue de
 * fonctionner. Le message exact est gardé à l'écran — sans lui, on ne
 * peut rien réparer.
 */
interface Etat {
  erreur: Error | null
}

export default class GardeFou extends Component<
  { children: ReactNode; nom?: string },
  Etat
> {
  state: Etat = { erreur: null }

  static getDerivedStateFromError(erreur: Error): Etat {
    return { erreur }
  }

  componentDidCatch(erreur: Error, infos: ErrorInfo) {
    // La console garde la pile : c'est elle qui dit la ligne fautive.
    console.error('Panne dans', this.props.nom ?? 'une section', erreur, infos)
  }

  render() {
    if (!this.state.erreur) return this.props.children

    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <p className="text-sm font-semibold text-red-900">
          Cette partie n’a pas pu s’afficher.
        </p>
        <p className="mx-auto mt-2 max-w-md text-sm text-red-800">
          Le reste du logiciel fonctionne : vous pouvez changer de section sans
          fermer l’application.
        </p>
        <p className="mx-auto mt-3 max-w-md rounded-lg bg-white/70 px-3 py-2 text-left font-mono text-xs break-words text-red-900">
          {this.state.erreur.message}
        </p>
        <button
          onClick={() => this.setState({ erreur: null })}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
        >
          Réessayer
        </button>
      </div>
    )
  }
}
