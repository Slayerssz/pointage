/**
 * LA MISE À JOUR PROPOSÉE, JAMAIS IMPOSÉE (22 décembre 2026).
 *
 * Demande d'AYOUB : quand une nouvelle version de Pointage est mise en
 * ligne, personne ne doit être rechargé de force — une mise à jour qui
 * tombe au milieu d'un pointage fait faire des erreurs. À la place, un
 * avis apparaît en bas à gauche (« Une mise à jour est disponible ») avec
 * un bouton « Mettre à jour » ; l'utilisateur clique quand il a fini sa
 * saisie. L'avis n'existe QUE s'il y a vraiment une nouvelle version.
 *
 * Avant ce changement, le service worker était en « autoUpdate » : la page
 * se rechargeait toute seule dès qu'une nouvelle version était en ligne.
 * Il est désormais en « prompt » (vite.config.ts) : la nouvelle version
 * attend en coulisse jusqu'au clic.
 *
 * L'application de bureau ouvre ce même site : elle reçoit donc le même
 * avis pour toutes les nouveautés du site. Son enveloppe a son propre
 * avis, au même endroit, pour ses rares mises à jour (src-tauri/src/bandeau.js).
 */
import { registerSW } from 'virtual:pwa-register'

export type EtatMiseAJour = 'rien' | 'disponible' | 'en-cours'

/** Toutes les 5 minutes, et à chaque retour sur la fenêtre. */
export const INTERVALLE_VERIFICATION = 5 * 60 * 1000

let etat: EtatMiseAJour = 'rien'
let masque = false
let masqueDepuis = 0
/** Après « Plus tard », l'avis revient au bout de 30 minutes. */
export const DELAI_PLUS_TARD = 30 * 60 * 1000
const abonnes = new Set<() => void>()
let appliquer: ((recharger?: boolean) => Promise<void>) | null = null

function prevenir() { abonnes.forEach((f) => f()) }

export function lireEtat(): EtatMiseAJour { return masque && etat === 'disponible' ? 'rien' : etat }
export function abonner(f: () => void) { abonnes.add(f); return () => { abonnes.delete(f) } }

/** Pour l'avis et les essais : une nouvelle version est arrivée. */
export function signalerDisponible() {
  if (etat === 'en-cours') return
  etat = 'disponible'
  masque = false
  prevenir()
}

/** « Plus tard » : l'avis se cache, et revient 30 minutes plus tard. */
export function plusTard() { masque = true; masqueDepuis = Date.now(); prevenir() }

/** Fait revenir l'avis caché par « Plus tard » une fois le délai passé. */
export function revoirApresPlusTard(maintenant = Date.now()) {
  if (masque && maintenant - masqueDepuis >= DELAI_PLUS_TARD) { masque = false; prevenir() }
}

/** « Mettre à jour » : la nouvelle version prend la main, la page se recharge. */
export async function mettreAJour() {
  etat = 'en-cours'
  prevenir()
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
        revoirApresPlusTard()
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
