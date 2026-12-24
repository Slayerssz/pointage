import { useEffect } from 'react'

/**
 * AGENT PRÉCÉDENT / SUIVANT (option, liste 4).
 *
 * Deux flèches dans la fiche : on passe à l'agent d'à côté dans la liste
 * affichée sans fermer. Les touches ← et → font de même, sauf pendant
 * qu'on écrit dans un champ. « bloque » : la fiche a des changements non
 * enregistrés, on ne la quitte pas sans les enregistrer.
 */
export default function FlechesAgent({ onPrecedent, onSuivant, bloque }: {
  onPrecedent?: () => void
  onSuivant?: () => void
  bloque?: boolean
}) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (bloque || el?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === 'ArrowLeft' && onPrecedent) { e.preventDefault(); onPrecedent() }
      if (e.key === 'ArrowRight' && onSuivant) { e.preventDefault(); onSuivant() }
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [onPrecedent, onSuivant, bloque])

  const bouton = 'grid h-8 w-8 place-items-center rounded-lg border border-slate-300 bg-white text-lg leading-none text-slate-600 hover:bg-slate-50 disabled:opacity-30'
  const titre = bloque ? 'Enregistrez d’abord les changements' : undefined
  return (
    <span className="flex shrink-0 gap-1" data-testid="fleches-agent">
      <button type="button" className={bouton} disabled={!onPrecedent || bloque} onClick={onPrecedent}
              title={titre ?? 'Agent précédent'} aria-label="Agent précédent">‹</button>
      <button type="button" className={bouton} disabled={!onSuivant || bloque} onClick={onSuivant}
              title={titre ?? 'Agent suivant'} aria-label="Agent suivant">›</button>
    </span>
  )
}
