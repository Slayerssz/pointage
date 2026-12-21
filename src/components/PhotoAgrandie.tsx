import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * LA PHOTO D'UN AGENT, EN GRAND, D'UN SEUL CLIC.
 *
 * Une vignette ronde de 48 pixels ne suffit pas pour reconnaître un
 * visage : le superviseur qui doute de qui se tient devant lui, ou
 * l'administrateur qui contrôle une fiche, touche la photo et la voit
 * au milieu de l'écran. Il ferme d'un clic à côté, sur la croix, ou
 * avec Échap.
 *
 * Sans photo (les initiales), rien ne se passe : il n'y a rien à
 * agrandir. Le composant ne fait que montrer l'adresse que l'écran a
 * déjà obtenue — il ne lit rien de plus que ce que l'utilisateur voit.
 *
 * La fenêtre est posée sur <body> : elle passe ainsi au-dessus d'une
 * autre fenêtre (l'aperçu d'un employé), et un clic dedans n'atteint
 * pas la ligne du tableau qui contient la vignette.
 */
export default function PhotoAgrandie({
  url,
  nom,
  fermerLabel = 'Fermer',
  children,
}: {
  /** L'adresse de la photo ; vide = pas de photo, la vignette reste inerte. */
  url: string | null | undefined
  /** Le nom affiché sous la photo agrandie. */
  nom: string
  /** « Fermer », traduit dans l'espace superviseur. */
  fermerLabel?: string
  /** La vignette elle-même (image ronde ou carrée). */
  children: ReactNode
}) {
  const [ouverte, setOuverte] = useState(false)

  if (!url) return <>{children}</>

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOuverte(true)
        }}
        aria-label={`Agrandir la photo de ${nom}`}
        title="Agrandir la photo"
        className="shrink-0 cursor-zoom-in rounded-[inherit] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
      >
        {children}
      </button>
      {ouverte && (
        <Fenetre url={url} nom={nom} fermerLabel={fermerLabel} onClose={() => setOuverte(false)} />
      )}
    </>
  )
}

function Fenetre({
  url,
  nom,
  fermerLabel,
  onClose,
}: {
  url: string
  nom: string
  fermerLabel: string
  onClose: () => void
}) {
  // Échap ferme la photo, et seulement elle : écouté avant les autres
  // (phase de capture), il ne ferme pas aussi l'aperçu de l'employé.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={nom}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-black/75 p-4"
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
        aria-label={fermerLabel}
        title={fermerLabel}
        className="absolute end-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-2xl leading-none text-slate-700 shadow hover:bg-white"
      >
        ×
      </button>
      <img
        src={url}
        alt={nom}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80vh] max-w-[92vw] rounded-2xl bg-white object-contain shadow-2xl"
      />
      <p
        onClick={(e) => e.stopPropagation()}
        className="max-w-[92vw] truncate rounded-lg bg-black/40 px-3 py-1 text-base font-medium text-white"
      >
        {nom}
      </p>
    </div>,
    document.body,
  )
}
