import { Component, type ErrorInfo, type ReactNode } from 'react'
import { messageErreur } from '../lib/erreurBase'
import { mot, langueDuPoste } from '../lib/mots'

/**
 * LE GARDE-FOU.
 *
 * Une erreur de rendu non rattrapée vide l'écran : page blanche, et il
 * faut fermer l'application pour revenir. Ici, la panne reste dans sa
 * section : le reste du logiciel continue de fonctionner.
 *
 * MAIS UN GARDE-FOU QUI CACHE LA CAUSE NE SERT À RIEN. « Cette partie
 * n'a pas pu s'afficher » se lisait partout sans jamais dire pourquoi,
 * et l'on cherchait des heures une panne que la machine connaissait
 * déjà. Trois choses sont donc montrées ici :
 *
 *   — la cause EN FRANÇAIS, traduite comme ailleurs (une fonction
 *     absente nomme le bloc SQL qui reste à lancer) ;
 *   — le COMPOSANT qui a échoué, première ligne de la pile ;
 *   — le détail brut, à copier d'un bouton pour qu'on puisse l'envoyer.
 *
 * Une panne qu'on peut décrire est une panne qu'on peut réparer.
 */
interface Etat {
  erreur: unknown
  ou: string | null
  copie: boolean
}

/** Le premier composant nommé de la pile : « dans <AgentsAutomatises> ». */
function premierComposant(pile: string | null | undefined): string | null {
  if (!pile) return null
  const m = pile.split('\n').map((l) => l.trim()).find((l) => /^(at |in )\w/.test(l))
  return m ? m.replace(/^(at |in )/, '').split(' ')[0] : null
}

/** Ce qu'on peut tirer d'une chose lancée, même si ce n'est pas une Error. */
function detailBrut(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}\n${e.stack ?? ''}`
  if (typeof e === 'string') return e
  try { return JSON.stringify(e, null, 2) } catch { return String(e) }
}

/* UN MORCEAU DU LOGICIEL INTROUVABLE. Après une mise en ligne, un
   navigateur qui garde l'ancienne version demande des fichiers qui
   n'existent plus. Ce n'est pas une panne de l'écran : il suffit de
   repartir sur la version nouvelle. */
// eslint-disable-next-line react-refresh/only-export-components
export function estMorceauIntrouvable(e: unknown): boolean {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e ?? '')
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk|Failed to load module script|valid JavaScript MIME type/i.test(m)
}

/** Repart sur la version en ligne : sans l'ancien cache, sans l'ancien service. */
// eslint-disable-next-line react-refresh/only-export-components
export async function repartirSurLaVersionNouvelle() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.()
    await Promise.all((regs ?? []).map((r) => r.unregister()))
  } catch { /* rien à défaire */ }
  try {
    const cles = await globalThis.caches?.keys?.()
    await Promise.all((cles ?? []).map((k) => caches.delete(k)))
  } catch { /* rien à vider */ }
  window.location.reload()
}

export default class GardeFou extends Component<
  { children: ReactNode; nom?: string },
  Etat
> {
  state: Etat = { erreur: null, ou: null, copie: false }

  static getDerivedStateFromError(erreur: unknown): Partial<Etat> {
    return { erreur }
  }

  componentDidCatch(erreur: Error, infos: ErrorInfo) {
    // La console garde la pile entière : c'est elle qui dit la ligne.
    console.error('Panne dans', this.props.nom ?? 'une section', erreur, infos)
    // Une seule fois par session : si la version nouvelle échoue aussi,
    // on montre la panne au lieu de recharger sans fin.
    if (estMorceauIntrouvable(erreur) && !sessionStorage.getItem('repartir-version')) {
      sessionStorage.setItem('repartir-version', '1')
      void repartirSurLaVersionNouvelle()
      return
    }
    this.setState({ ou: premierComposant(infos?.componentStack) })
  }

  render() {
    if (!this.state.erreur) return this.props.children

    const brut = detailBrut(this.state.erreur)
    const lisible = messageErreur(this.state.erreur)
    /* UNE CLASSE NE PEUT PAS TENIR DE HOOK, et de toute façon on vient
       de tomber en panne : interroger la base pour savoir dans quelle
       langue s'excuser serait le plus sûr moyen de ne rien afficher.
       La langue vient donc du poste, qui la garde en clair. */
    const l = langueDuPoste()
    const t = (cle: string) => mot(cle, l)

    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6">
        <p className="text-sm font-semibold text-red-900">
          {this.props.nom
            ? `« ${this.props.nom} » n’a pas pu s’afficher.`
            : t('pannePartie')}
        </p>

        {/* LA CAUSE, en français, à la même enseigne que le reste. */}
        <p className="mt-2 text-sm text-red-900">{lisible}</p>

        {this.state.ou && (
          <p className="mt-1 text-xs text-red-700">
            {t('panneDans')} <span className="font-mono">{this.state.ou}</span>.
          </p>
        )}

        <p className="mt-3 text-sm text-red-800">{t('panneReste')}</p>

        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-medium text-red-800">
            {t('detailTechnique')}
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-white/70 px-3 py-2 text-left font-mono text-[11px] leading-snug break-words whitespace-pre-wrap text-red-900">
            {brut}
          </pre>
        </details>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={() => this.setState({ erreur: null, ou: null, copie: false })}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            {t('reessayer')}
          </button>
          {/* Le remède des pannes après mise en ligne, à portée de main. */}
          <button
            onClick={() => { void repartirSurLaVersionNouvelle() }}
            className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-800"
          >
            {t('rechargerPage')}
          </button>
          {/* De quoi envoyer la panne à quelqu'un qui peut la réparer. */}
          <button
            onClick={() => {
              navigator.clipboard?.writeText(
                `Panne dans ${this.props.nom ?? 'une section'}\n${lisible}\n\n${brut}`,
              ).then(() => this.setState({ copie: true }), () => {})
            }}
            className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-800"
          >
            {this.state.copie ? t('copie') : t('copierDetail')}
          </button>
        </div>
      </div>
    )
  }
}
