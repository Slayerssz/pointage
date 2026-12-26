/**
 * LA MISE À JOUR OBLIGATOIRE (23 déc. 2026).
 *
 * Demande d'AYOUB, qui remplace la règle du 22 décembre (« proposée,
 * jamais imposée ») : quiconque a une version plus ancienne DOIT passer à
 * la nouvelle. Dès qu'une nouvelle version de Pointage est en ligne :
 *   1. le travail en cours est enregistré tout de suite (l'événement
 *      « pointage-avant-maj » : la fiche employé ouverte garde sa saisie,
 *      voir lib/brouillon.ts ; les cases du pointage, elles, partent en
 *      base à chaque clic et n'ont rien à garder) ;
 *   2. une fenêtre au milieu de l'écran, qu'on ne peut pas fermer,
 *      annonce « Mise à jour obligatoire » ; le bouton « Mettre à jour »
 *      redémarre Pointage sur la nouvelle version.
 * Il n'y a plus de « Plus tard ».
 *
 * Le service worker reste en « prompt » (vite.config.ts) : la nouvelle
 * version attend en coulisse le clic, le temps que la saisie soit gardée.
 *
 * L'application de bureau ouvre ce même site : elle reçoit donc la même
 * fenêtre pour toutes les nouveautés du site. Son enveloppe a son propre
 * avis pour ses rares mises à jour (src-tauri/src/bandeau.js).
 */
import { registerSW } from 'virtual:pwa-register'

export type EtatMiseAJour = 'rien' | 'disponible' | 'en-cours'

/** Toutes les 5 minutes, et à chaque retour sur la fenêtre. */
export const INTERVALLE_VERIFICATION = 5 * 60 * 1000

/** Lancé juste avant la fenêtre : chaque écran garde sa saisie tout de suite. */
export const EVENEMENT_AVANT_MAJ = 'pointage-avant-maj'

let etat: EtatMiseAJour = 'rien'
const abonnes = new Set<() => void>()
let appliquer: ((recharger?: boolean) => Promise<void>) | null = null

function prevenir() { abonnes.forEach((f) => f()) }

export function lireEtat(): EtatMiseAJour { return etat }
export function abonner(f: () => void) { abonnes.add(f); return () => { abonnes.delete(f) } }

/** Une nouvelle version est arrivée : on garde le travail, PUIS on affiche la fenêtre. */
export function signalerDisponible() {
  if (etat !== 'rien') return
  try { window.dispatchEvent(new Event(EVENEMENT_AVANT_MAJ)) } catch { /* ignorer */ }
  etat = 'disponible'
  prevenir()
}

/** « Mettre à jour » : la nouvelle version prend la main, la page se recharge. */
export async function mettreAJour() {
  etat = 'en-cours'
  prevenir()
  // CACHE NETTOYÉ À CHAQUE MISE À JOUR (option, liste 6) : la mémoire de session,
  // la copie des écrans (liste 7) et les anciens caches partent ; la nouvelle
  // version et les dictionnaires de l'O.C.R. restent.
  if (localStorage.getItem('pointage-cache-nettoye') === 'oui') {
    try {
      sessionStorage.clear()
      localStorage.removeItem('pointage-dernieres-donnees')
      const noms = typeof caches === 'undefined' ? [] : await caches.keys()
      await Promise.all(noms.filter((n) => !n.startsWith('workbox-precache') && n !== 'ocr-dictionnaires')
        .map((n) => caches.delete(n)))
    } catch { /* rien de grave : on met à jour quand même */ }
  }
  // Filet : si le service worker ne recharge pas dans les 4 s, on recharge.
  window.setTimeout(() => window.location.reload(), 4000)
  try { if (appliquer) await appliquer(true); else window.location.reload() } catch { window.location.reload() }
}

/** Lancée une fois, au démarrage (main.tsx). */
export function demarrerVeille() {
  appliquer = registerSW({
    immediate: true,
    onNeedRefresh() { signalerDisponible() },
    onRegisteredSW(_url, enregistrement) {
      if (!enregistrement) return
      const verifier = () => {
        // Une vérification de réseau seulement : rien ne change à l'écran
        // tant qu'il n'y a pas de nouvelle version.
        enregistrement.update().catch(() => { /* hors ligne : on réessaiera */ })
      }
      window.setInterval(verifier, INTERVALLE_VERIFICATION)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') verifier()
      })
    },
  })
}

// Essais à l'écran (serveur de développement uniquement, jamais en ligne).
if (import.meta.env.DEV) {
  (window as unknown as { __essaiMiseAJour?: () => void }).__essaiMiseAJour = signalerDisponible
}
