import { useSyncExternalStore } from 'react'
import { abonner, lireEtat, mettreAJour } from '../lib/miseAJourSite'

/**
 * La fenêtre « Mise à jour obligatoire », au milieu de l'écran (voir
 * lib/miseAJourSite.ts). Rien ne s'affiche tant qu'il n'y a pas de
 * nouvelle version. Quand elle est là, elle couvre tout et ne se ferme
 * pas : le seul bouton redémarre Pointage sur la nouvelle version. La
 * saisie en cours a été gardée juste avant qu'elle apparaisse.
 *
 * Son id n'est plus « pointage-maj-site » : l'avis de l'enveloppe de
 * bureau (bandeau.js) se posait au-dessus de cet id, ce qui n'a plus de
 * sens pour une fenêtre plein écran ; il reste donc dans son coin.
 */
export default function AvisMiseAJour() {
  const etat = useSyncExternalStore(abonner, lireEtat, lireEtat)
  if (etat === 'rien') return null
  const enCours = etat === 'en-cours'
  return (
    <div
      id="pointage-maj-obligatoire"
      dir="ltr"
      className="fixed inset-0 z-[2147483001] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pointage-maj-titre"
        className="avis-maj w-[400px] max-w-full rounded-2xl border border-emerald-400/40 bg-slate-900 p-6 text-center text-slate-100 shadow-2xl ring-1 ring-black/20"
      >
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"
            className={enCours ? 'animate-spin' : undefined}>
            <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v4h-4" fill="none" stroke="#34d399"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <p id="pointage-maj-titre" className="mt-4 text-[17px] font-semibold leading-snug">
          {enCours ? 'Mise à jour en cours…' : 'Mise à jour obligatoire'}
        </p>
        <p className="mt-2 text-[13.5px] leading-snug text-slate-400">
          {enCours
            ? 'Pointage redémarre dans un instant.'
            : 'Une nouvelle version de Pointage est en ligne. Votre travail a été enregistré. Cliquez sur « Mettre à jour » : Pointage redémarre avec la nouvelle version.'}
        </p>
        {!enCours && (
          <button type="button" autoFocus onClick={() => { void mettreAJour() }}
            className="mt-5 w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400">
            Mettre à jour
          </button>
        )}
      </div>
    </div>
  )
}
