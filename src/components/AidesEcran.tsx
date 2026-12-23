import { useEffect, useLayoutEffect, useState } from 'react'
import { EVENEMENT_ENREGISTRE } from '../lib/supabase'
import { useOptions } from '../lib/options'

/**
 * TROIS PETITES AIDES DE L'ÉCRAN (troisième liste, BLOC 121) :
 *   - « Enregistré il y a 2 s » après chaque écriture ;
 *   - le panneau « Nouveautés », une fois après la mise à jour ;
 *   - la visite guidée, à la première connexion d'un compte.
 * Chacune a son interrupteur ; éteinte, elle ne montre rien.
 */

/* ───────────── « Enregistré » visible ───────────── */

function depuis(ms: number) {
  const s = Math.round(ms / 1000)
  if (s < 3) return 'à l’instant'
  if (s < 60) return `il y a ${s} s`
  return `il y a ${Math.floor(s / 60)} min`
}

export function EnregistreVisible({ actif }: { actif: boolean }) {
  const [quand, setQuand] = useState<number | null>(null)
  const [, setTic] = useState(0)
  useEffect(() => {
    if (!actif) return
    const noter = () => setQuand(Date.now())
    window.addEventListener(EVENEMENT_ENREGISTRE, noter)
    return () => window.removeEventListener(EVENEMENT_ENREGISTRE, noter)
  }, [actif])
  useEffect(() => {
    if (!actif || quand === null) return
    const t = setInterval(() => setTic((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [actif, quand])
  // Au bout de deux minutes, le petit texte s'en va.
  if (!actif || quand === null || Date.now() - quand > 120_000) return null
  return (
    <div data-testid="enregistre-visible"
      className="enregistre-visible pointer-events-none fixed right-4 top-16 z-30 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-emerald-700 shadow-sm ring-1 ring-emerald-200 md:top-3 print:hidden">
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor">
        <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0z" />
      </svg>
      Enregistré {depuis(Date.now() - quand)}
    </div>
  )
}

/* ───────────── Panneau « Nouveautés » ───────────── */

/** Change à chaque mise à jour qui apporte des nouveautés. */
const VERSION_NOUVEAUTES = '2026-12-23'

/** Les nouveautés, avec l'interrupteur qui les montre. */
const NOUVEAUTES: { option: string; titre: string; texte: string }[] = [
  { option: 'opt_synchro_instantanee', titre: 'Synchronisation instantanée', texte: 'Ce qu’un collègue enregistre apparaît aussitôt, sans recharger.' },
  { option: 'opt_assistant', titre: 'Assistant', texte: 'Le rond en bas à droite : posez une question ou demandez d’ouvrir un écran.' },
  { option: 'opt_selection_cases', titre: 'Plusieurs cases d’un coup', texte: 'Dans le pointage, Maj + clic choisit un bloc à remplir ou effacer.' },
  { option: 'opt_zoom_grille', titre: 'Zoom de la grille', texte: 'Ctrl + molette grossit ou réduit la grille de pointage.' },
  { option: 'opt_calendrier_mois', titre: 'Calendrier du mois', texte: 'Cliquez sur le mois pour le choisir sur un calendrier.' },
  { option: 'opt_colonnes_choix', titre: 'Choisir les colonnes', texte: 'Le bouton « Colonnes » dans Employés.' },
  { option: 'opt_colonnes_largeur', titre: 'Colonnes redimensionnables', texte: 'Tirez le bord d’un titre de colonne.' },
  { option: 'opt_rapport_a_corriger', titre: 'Rapport « À corriger »', texte: 'Les fiches à compléter, prêtes à imprimer.' },
  { option: 'opt_liste_cin', titre: 'C.I.N. qui expirent', texte: 'La liste imprimable dans Employés.' },
  { option: 'opt_photo_deposer', titre: 'Photo par glisser-déposer', texte: 'Déposez une photo sur la fiche de l’agent.' },
  { option: 'opt_deplacer_sites', titre: 'Déplacer entre sites', texte: 'Dans la vue kanban, glissez un agent vers une autre annexe.' },
  { option: 'opt_graphiques_interactifs', titre: 'Graphiques interactifs', texte: 'Dans Analytics, cliquez sur une barre pour voir les agents.' },
  { option: 'opt_masquer_montants', titre: 'Masquer les montants', texte: 'Le bouton œil dans La Paie.' },
  { option: 'opt_enregistre_visible', titre: '« Enregistré » visible', texte: 'Un petit texte en haut confirme chaque enregistrement.' },
  { option: 'opt_alerte_quitter', titre: 'Alerte avant de quitter', texte: 'Un message si la fiche employé n’est pas enregistrée.' },
  { option: 'opt_chargement_moderne', titre: 'Chargement moderne', texte: 'Une animation pendant qu’une page se charge.' },
  { option: 'opt_noms_menu', titre: 'Noms au survol du menu', texte: 'Menu réduit : le nom de chaque section au survol.' },
  { option: 'opt_fete_cloture', titre: 'Fête de clôture', texte: 'Une petite fête quand un mois est validé.' },
]

/** Bouton du menu qui rouvre le panneau, et le panneau lui-même. */
export function Nouveautes({ actif, userId, replie }: { actif: boolean; userId?: string; replie: boolean }) {
  const { data: options } = useOptions()
  const cle = `pointage-nouveautes:${userId ?? ''}`
  const [ouvert, setOuvert] = useState(false)
  useEffect(() => {
    if (actif && userId && localStorage.getItem(cle) !== VERSION_NOUVEAUTES) setOuvert(true)
  }, [actif, userId, cle])
  if (!actif) return null
  const fermer = () => { localStorage.setItem(cle, VERSION_NOUVEAUTES); setOuvert(false) }
  const liste = NOUVEAUTES.filter((n) => options?.[n.option] === 'oui')
  return (
    <>
      <button onClick={() => setOuvert(true)} title={replie ? 'Nouveautés' : undefined}
        data-testid="bouton-nouveautes"
        className={`mb-1 flex w-full items-center gap-2 rounded-xl py-2 text-sm font-medium text-slate-400 hover:bg-slate-800 hover:text-white ${replie ? 'justify-center px-2' : 'px-3'}`}>
        <span aria-hidden>✨</span>{!replie && <span>Nouveautés</span>}
      </button>
      {ouvert && liste.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden" onClick={fermer}>
          <div data-testid="panneau-nouveautes" onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Mise à jour du 23 décembre 2026</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">Nouveautés</h2>
            <ul className="mt-4 space-y-3">
              {liste.map((n) => (
                <li key={n.option} className="flex gap-3">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                  <p className="text-sm text-slate-700"><strong className="text-slate-900">{n.titre}.</strong> {n.texte}</p>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex justify-end">
              <button onClick={fermer} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/* ───────────── Visite guidée ───────────── */

/** Événement qui relance la visite (bouton des Réglages du poste). */
export const EVENEMENT_VISITE = 'pointage-visite'
export const cleVisite = (userId?: string) => `pointage-visite-faite:${userId ?? ''}`

/** Chaque étape montre une entrée du menu (par la fin de son adresse). */
const ETAPES: { cible?: string; titre: string; texte: string }[] = [
  { titre: 'Bienvenue dans Pointage', texte: 'Une visite de quelques secondes pour trouver les écrans. Vous pouvez la passer à tout moment.' },
  { cible: '/employes', titre: 'Employés', texte: 'Le registre des agents : ajouter, modifier, imprimer les fiches et les listes.' },
  { cible: '/validation', titre: 'Pointage', texte: 'La grille du mois par site : une lettre par jour et par agent.' },
  { cible: '/pointage', titre: 'Pointage', texte: 'La grille du mois par site : une lettre par jour et par agent.' },
  { cible: '/paie', titre: 'La Paie', texte: 'Le calcul du mois, les états, les virements et la validation des paiements.' },
  { cible: '/documents', titre: 'Documents RH', texte: 'Attestations, démissions, avertissements… remplis depuis la fiche de l’agent.' },
  { cible: '/parametres', titre: 'Paramètres', texte: 'Les réglages du logiciel et les options à allumer ou éteindre.' },
  { cible: '[data-testid="assistant-bouton"]', titre: 'L’assistant', texte: 'Posez une question (« où travaille Benali ? ») ou demandez d’ouvrir un écran.' },
  { titre: 'C’est tout', texte: 'La visite se relance depuis Réglages du poste. Bon travail !' },
]

function elementDe(cible: string): Element | null {
  const el = cible.startsWith('[')
    ? document.querySelector(cible)
    : document.querySelector(`aside a[href$="${cible}"]`)
  return el && el.getClientRects().length > 0 ? el : null
}

export function VisiteGuidee({ actif, userId }: { actif: boolean; userId?: string }) {
  const [etape, setEtape] = useState<number | null>(null)
  const [boite, setBoite] = useState<DOMRect | null>(null)

  useEffect(() => {
    if (!actif || !userId) return
    if (!localStorage.getItem(cleVisite(userId))) setEtape(0)
    const relancer = () => setEtape(0)
    window.addEventListener(EVENEMENT_VISITE, relancer)
    return () => window.removeEventListener(EVENEMENT_VISITE, relancer)
  }, [actif, userId])

  // Les étapes dont l'entrée n'est pas dans le menu de ce compte sont sautées.
  const visibles = ETAPES.filter((e) => !e.cible || (etape !== null && elementDe(e.cible)))
  const courante = etape !== null ? visibles[Math.min(etape, visibles.length - 1)] : null

  useLayoutEffect(() => {
    setBoite(courante?.cible ? elementDe(courante.cible)?.getBoundingClientRect() ?? null : null)
  }, [courante])

  if (!actif || etape === null || !courante) return null
  const finir = () => { localStorage.setItem(cleVisite(userId), '1'); setEtape(null) }
  const derniere = etape >= visibles.length - 1
  const carte = boite
    ? { top: Math.min(Math.max(8, boite.top - 20), window.innerHeight - 220),
        left: Math.min(boite.right + 16, window.innerWidth - 336) }
    : null

  return (
    <div className="fixed inset-0 z-[60] print:hidden" data-testid="visite-guidee">
      <div className="absolute inset-0 bg-slate-900/55" onClick={finir} />
      {boite && (
        <div className="visite-anneau pointer-events-none absolute rounded-xl"
          style={{ top: boite.top - 4, left: boite.left - 4, width: boite.width + 8, height: boite.height + 8 }} />
      )}
      <div className={`absolute w-80 rounded-2xl bg-white p-5 shadow-2xl ${carte ? '' : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2'}`}
        style={carte ?? undefined}>
        <p className="text-xs font-medium text-slate-400">{etape + 1} / {visibles.length}</p>
        <h3 className="mt-1 text-base font-semibold text-slate-900">{courante.titre}</h3>
        <p className="mt-1.5 text-sm text-slate-600">{courante.texte}</p>
        <div className="mt-4 flex items-center justify-between">
          <button onClick={finir} className="text-sm text-slate-500 hover:text-slate-800">Passer</button>
          <div className="flex gap-2">
            {etape > 0 && (
              <button onClick={() => setEtape(etape - 1)} className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100">
                Retour
              </button>
            )}
            <button onClick={() => (derniere ? finir() : setEtape(etape + 1))}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">
              {derniere ? 'Terminer' : 'Suivant'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ───────────── Noms au survol du menu ───────────── */

/** L'infobulle du menu réduit. Le menu défile, et couperait une bulle
 *  posée à l'intérieur : elle se place donc par-dessus, à hauteur de
 *  l'entrée survolée. */
export function BulleMenu({ bulle }: { bulle: { texte: string; top: number } | null }) {
  if (!bulle) return null
  return (
    <div data-testid="bulle-menu" role="tooltip"
      className="bulle-menu pointer-events-none fixed left-[5rem] z-40 -translate-y-1/2 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg print:hidden"
      style={{ top: bulle.top }}>
      {bulle.texte}
    </div>
  )
}
