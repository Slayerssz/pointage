import { MOIS_FR } from '../lib/dates'

/**
 * FÊTE DE CLÔTURE DU MOIS (option).
 *
 * Quelques confettis et un message, deux secondes et demie, puis plus
 * rien. Posé à la main dans la page, sans React ni dépendance : on
 * l'appelle juste après une clôture réussie, et il s'efface seul.
 * Qui a demandé moins d'animations (réglage du système) n'a que le
 * message.
 */
const COULEURS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6']

/** « Mois de décembre 2026 », « Mois d’août 2026 ». */
export function nomDuMois(annee: number, mois: number): string {
  const nom = MOIS_FR[mois - 1].toLowerCase()
  return `${/^[aeiou]/.test(nom) ? 'Mois d’' : 'Mois de '}${nom} ${annee}`
}

export function lancerFete(message: string) {
  const fond = document.createElement('div')
  fond.className = 'fete-cloture'
  fond.dataset.testid = 'fete-cloture'
  fond.setAttribute('role', 'status')

  const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!calme) {
    for (let i = 0; i < 90; i++) {
      const c = document.createElement('span')
      c.className = 'fete-confetti'
      c.style.left = `${Math.random() * 100}%`
      c.style.background = COULEURS[i % COULEURS.length]
      c.style.animationDelay = `${Math.random() * 0.5}s`
      c.style.transform = `rotate(${Math.random() * 360}deg)`
      fond.appendChild(c)
    }
  }

  const texte = document.createElement('div')
  texte.className = 'fete-message'
  texte.textContent = message
  fond.appendChild(texte)

  document.body.appendChild(fond)
  window.setTimeout(() => fond.remove(), 2600)
}

// Essai en développement seulement : window.__essaiFete() dans la console.
if (import.meta.env.DEV) {
  (window as unknown as { __essaiFete: (m?: string) => void }).__essaiFete =
    (m?: string) => lancerFete(m ?? `${nomDuMois(2026, 12)} clôturé 🎉`)
}
