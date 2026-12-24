import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ongletsDuRole, type Onglet } from '../components/Layout'
import { useAuth } from '../contexts/AuthContext'
import { usePeutPointer } from '../lib/queries'
import { useOption } from '../lib/options'
import { EVENEMENT_VISITE } from '../components/AidesEcran'
import ChangerMotDePasse from '../components/ChangerMotDePasse'
import {
  rangerSelonOrdre, useReglages,
  type Densite, type Langue, type Taille, type Theme,
} from '../lib/reglages'

/**
 * LES RÉGLAGES DU POSTE.
 *
 * Ouverts à tout le monde, et non à l'administrateur seul : ce ne sont
 * pas des règles de gestion mais le confort de celui qui regarde
 * l'écran. Le bureau a un grand moniteur, le poste de garde une
 * tablette dans la lumière du jour, et la même personne qui passe de
 * l'un à l'autre ne veut ni la même taille de texte ni le même fond.
 *
 * Ils tiennent donc AU POSTE, pas au compte, et s'appliquent à l'instant.
 */
/* « dansParametres » : logée comme fenêtre des Paramètres, la page
   laisse à la section son titre et sa largeur. Ouverte seule — par une
   ancienne adresse — rien ne change. */
export default function ReglagesPage({ dansParametres }: { dansParametres?: boolean }) {
  const optArabe = useOption('opt_arabe_complet')
  const optVisite = useOption('opt_visite_guidee')
  const { companyId } = useParams()
  const { profile } = useAuth()
  const { data: peutPointer } = usePeutPointer(companyId)
  const [reglages, poser, remettre] = useReglages()

  // Les entrées que ce compte voit : on ne range que celles-là.
  const entrees = useMemo(
    () => ongletsDuRole(companyId, profile?.role, Boolean(peutPointer)),
    [companyId, profile?.role, peutPointer],
  )
  const cleDe = (t: Onglet) => t.to.split('/').pop() ?? ''
  const rangees = useMemo(
    () => rangerSelonOrdre(entrees, cleDe, reglages.ordreMenu),
    [entrees, reglages.ordreMenu],
  )

  const [glisse, setGlisse] = useState<string | null>(null)

  const deplacer = (cle: string, vers: number) => {
    const cles = rangees.map(cleDe)
    const i = cles.indexOf(cle)
    const j = Math.max(0, Math.min(cles.length - 1, vers))
    if (i < 0 || i === j) return
    cles.splice(j, 0, ...cles.splice(i, 1))
    poser({ ordreMenu: cles })
  }

  const choix = <T extends string>(
    titre: string,
    aide: string,
    valeur: T,
    options: { v: T; libelle: string; sous?: string }[],
    onChoisir: (v: T) => void,
  ) => (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-sm font-semibold text-slate-900">{titre}</p>
      <p className="mb-3 text-xs text-slate-500">{aide}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.v}
            onClick={() => onChoisir(o.v)}
            className={`rounded-xl border px-3.5 py-2 text-left text-sm font-medium ${
              valeur === o.v
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {o.libelle}
            {o.sous && (
              <span className={`mt-0.5 block text-xs font-normal ${
                valeur === o.v ? 'text-slate-300' : 'text-slate-500'
              }`}>
                {o.sous}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <div className={dansParametres ? '' : 'mx-auto max-w-3xl'}>
      <div className="mb-5">
        {!dansParametres && (
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Réglages</h1>
        )}
        <p className="text-sm text-slate-500">
          Le confort de ce poste : le fond, la taille du texte, la densité des
          lignes, l’écran d’accueil et l’ordre du menu. Ces réglages restent sur
          <strong> cet appareil</strong> — un autre poste garde les siens.
        </p>
      </div>

      <div className="space-y-3">
        {choix<Theme>('Affichage', 'Le fond de l’application. Les documents imprimés '
          + 'restent blancs, quel que soit votre choix.',
          reglages.theme,
          [{ v: 'clair', libelle: 'Clair' }, { v: 'sombre', libelle: 'Sombre' }],
          (v) => poser({ theme: v }))}

        {choix<Taille>('Taille du texte', 'Partout dans le logiciel, écrans et '
          + 'tableaux compris.',
          reglages.taille,
          [
            { v: 'petit', libelle: 'Petit', sous: 'plus de lignes à l’écran' },
            { v: 'moyen', libelle: 'Moyen', sous: 'par défaut' },
            { v: 'grand', libelle: 'Grand', sous: 'de loin, ou sur tablette' },
          ],
          (v) => poser({ taille: v }))}

        {choix<Densite>('Densité des lignes', 'Des listes serrées ou aérées — '
          + 'utile sur un petit écran.',
          reglages.densite,
          [
            { v: 'confortable', libelle: 'Confortable', sous: 'par défaut' },
            { v: 'compact', libelle: 'Compact', sous: 'plus de monde d’un coup' },
          ],
          (v) => poser({ densite: v }))}

        {/* LES EXPLICATIONS SOUS LES CHAMPS. Elles aident celui qui
            découvre un écran et encombrent celui qui le connaît par
            cœur : c'est donc un réglage de poste, comme la taille du
            texte. La secrétaire qui saisit deux cents fiches les
            coupe, le nouveau les garde. */}
        {choix<'oui' | 'non'>('Explications sous les champs',
          'Les petites phrases qui disent à quoi sert un champ. Elles '
          + 'valent pour tout le logiciel, et ce réglage ne regarde que ce poste.',
          reglages.explications === false ? 'non' : 'oui',
          [
            { v: 'oui', libelle: 'Afficher', sous: 'par défaut' },
            { v: 'non', libelle: 'Masquer', sous: 'écran plus net' },
          ],
          (v) => poser({ explications: v === 'oui' }))}

        {choix<Langue>('Langue', optArabe
          ? 'L’arabe retourne la mise en page de droite à gauche et passe toute '
            + 'l’interface en arabe. Les noms, les montants et les documents ne changent pas.'
          : 'L’arabe retourne la mise en page de droite à '
          + 'gauche et met les intitulés des documents en arabe. Les textes de '
          + 'l’interface restent en français : leur traduction n’est pas faite.',
          reglages.langue,
          [
            { v: 'fr', libelle: 'Français' },
            { v: 'ar', libelle: 'العربية', sous: 'mise en page de droite à gauche' },
          ],
          (v) => poser({ langue: v }))}

        {/* ── L'écran d'accueil ── */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-semibold text-slate-900">Écran d’accueil</p>
          <p className="mb-3 text-xs text-slate-500">
            Celui sur lequel vous tombez en entrant dans une société.
          </p>
          <select
            value={reglages.ecranDepart}
            onChange={(e) => poser({ ecranDepart: e.target.value })}
            className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Le premier du menu (par défaut)</option>
            {rangees.map((t) => (
              <option key={t.to} value={cleDe(t)}>{t.label}</option>
            ))}
          </select>
        </div>

        {/* ── La visite guidée (option) ── */}
        {optVisite && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">Visite guidée</p>
              <p className="text-xs text-slate-500">Revoir la courte présentation des écrans.</p>
            </div>
            <button onClick={() => window.dispatchEvent(new Event(EVENEMENT_VISITE))}
              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              Revoir la visite
            </button>
          </div>
        )}

        {/* ── L'ordre du menu ── */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-semibold text-slate-900">Ordre du menu</p>
          <p className="mb-3 text-xs text-slate-500">
            Prenez une ligne et déposez-la où vous voulez, ou servez-vous des
            flèches. Ce que votre rôle ne vous donne pas n’apparaît pas ici et ne
            change pas.
          </p>

          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {rangees.map((t, i) => {
              const cle = cleDe(t)
              return (
                <li
                  key={t.to}
                  draggable
                  onDragStart={() => setGlisse(cle)}
                  onDragEnd={() => setGlisse(null)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (glisse && glisse !== cle) deplacer(glisse, i)
                    setGlisse(null)
                  }}
                  className={`flex cursor-grab items-center gap-3 bg-white px-3 py-2 ${
                    glisse === cle ? 'opacity-40' : ''
                  }`}
                >
                  <span className="shrink-0 text-slate-300" aria-hidden>⠿</span>
                  <span className="shrink-0 text-slate-500">{t.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-800">
                    {t.label}
                  </span>
                  <span className="shrink-0 tabular-nums text-xs text-slate-400">
                    {i + 1}
                  </span>
                  <button
                    onClick={() => deplacer(cle, i - 1)}
                    disabled={i === 0}
                    aria-label="Monter"
                    className="shrink-0 rounded-lg border border-slate-300 px-2 py-0.5 text-xs text-slate-600 disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    onClick={() => deplacer(cle, i + 1)}
                    disabled={i === rangees.length - 1}
                    aria-label="Descendre"
                    className="shrink-0 rounded-lg border border-slate-300 px-2 py-0.5 text-xs text-slate-600 disabled:opacity-30"
                  >
                    ↓
                  </button>
                </li>
              )
            })}
          </ul>

          <button
            onClick={() => poser({ ordreMenu: [] })}
            className="mt-3 rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Réinitialiser l’ordre par défaut
          </button>
        </div>

        {/* CHANGER SON MOT DE PASSE (option, liste 4). Éteinte, rien. */}
        <ChangerMotDePasse />

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="mb-2 text-sm font-semibold text-slate-900">Tout remettre à zéro</p>
          <button
            onClick={() => {
              if (window.confirm('Remettre tous les réglages de ce poste à leur valeur '
                + 'par défaut ?')) remettre()
            }}
            className="rounded-lg border border-red-300 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            Réglages par défaut
          </button>
        </div>
      </div>
    </div>
  )
}
