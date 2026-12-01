import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useRemplacants } from '../lib/queries'
import { formatDateFr } from '../lib/dates'
import type { DayPointage, SiteEmployee } from '../lib/queries'
import type { Site } from '../lib/types'
import { ErrorNote } from './ui'

/**
 * LE MENU D'UNE CASE.
 *
 * Pointer, c'est répéter le même geste trois cents fois par mois. Une
 * fenêtre qui s'ouvre, se lit et se referme à chaque case était un
 * écran de trop : on choisit ici d'un seul clic, sur place.
 *
 * REMPLACEMENT ne s'offre que sur un repos, un congé ou une maladie :
 * on ne remplace pas quelqu'un qui est venu. Il ouvre alors la liste
 * des remplaçants — la même pour toutes les sociétés — et la journée
 * part dans le tableau de paie du joker, au tarif figé à cet instant.
 *
 * SORTIE est à part, en bas et en rouge : il ne marque pas une journée,
 * il met fin à un contrat. La case cliquée devient le premier jour
 * d'absence, les journées d'après sont retirées, et le départ s'ouvre
 * dans la section Sorties.
 */

/**
 * Ce qu'une case peut devenir d'un seul clic, dans l'ordre où le bureau
 * s'en sert. « Deux gardes » et « Repos travaillé » sont les deux
 * journées qui comptent double à la paie — elles avaient disparu du
 * menu, leur calcul n'a jamais bougé.
 *
 * La demi-garde et la garde et demie restent hors du choix : les
 * pointages qui les portent gardent leur valeur, on n'en crée plus.
 */
const CHOIX = [
  { code: 'X', libelle: 'Présent', couleur: 'text-emerald-700', fond: 'hover:bg-emerald-50' },
  { code: 'XX', libelle: 'Deux gardes', couleur: 'text-emerald-800', fond: 'hover:bg-emerald-50' },
  { code: 'RT', libelle: 'Repos travaillé', couleur: 'text-teal-700', fond: 'hover:bg-teal-50' },
  { code: 'R', libelle: 'Repos', couleur: 'text-blue-700', fond: 'hover:bg-blue-50' },
  { code: 'M', libelle: 'Malade', couleur: 'text-violet-700', fond: 'hover:bg-violet-50' },
  { code: 'C', libelle: 'Congé', couleur: 'text-sky-700', fond: 'hover:bg-sky-50' },
  { code: 'AJ', libelle: 'Absent', couleur: 'text-rose-700', fond: 'hover:bg-rose-50' },
] as const

/**
 * UN REMPLACEMENT SE POSE PARTOUT, SAUF SUR UNE JOURNÉE TRAVAILLÉE.
 *
 * La liste d'avant n'autorisait que le repos, le congé et la maladie :
 * sur un ABSENT — le cas le plus fréquent, celui où le poste est
 * justement vide — l'option restait grise. On prend donc le problème
 * par l'autre bout : on ne remplace pas quelqu'un qui est venu, et
 * c'est la seule interdiction.
 */
const JOURNEES_TRAVAILLEES = ['X', 'X05', 'X15', 'XX', 'RT', 'XF']

export default function MenuCase({
  employee,
  site,
  date,
  pointage,
  remplacant,
  sorti = false,
  onFerme,
}: {
  employee: SiteEmployee
  site: Site
  date: string
  pointage: DayPointage | null
  /** Le remplaçant déjà posé sur cette case, s'il y en a un. */
  remplacant: { nom: string; montant: number } | null
  /** La personne était déjà partie ce jour-là. */
  sorti?: boolean
  onFerme: () => void
}) {
  const qc = useQueryClient()
  const [vue, setVue] = useState<'menu' | 'remplacement' | 'sortie' | 'annulation'>('menu')
  const [recherche, setRecherche] = useState('')
  const remplacants = useRemplacants(vue === 'remplacement')

  /**
   * Poser une lettre ne change QUE le pointage : ni la fiche, ni la
   * liste des sorties, ni la paie. On ne rechargeait pourtant les dix
   * listes à chaque clic — et l'on clique trois cents fois par mois.
   */
  const rafraichirPointage = () => {
    for (const cle of ['pointages-des-annexes', 'site-week-pointages', 'site-pointages']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  /** Un remplacement touche en plus le tableau de paie du remplaçant. */
  const rafraichirRemplacement = () => {
    rafraichirPointage()
    for (const cle of ['remplacements-du-mois', 'paie-remplacants']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  /** Une sortie, ou son annulation, remue tout le reste. */
  const rafraichirTout = () => {
    rafraichirRemplacement()
    for (const cle of ['employees', 'employes-des-annexes', 'employees-sortis',
                       'sorties', 'sorties-archive', 'lignes-paie']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  // Un seul appel, qu'il y ait déjà quelque chose sur la case ou non :
  // la fonction pose la lettre demandée et remplace ce qui s'y trouvait.
  // Deviner ici menait au refus « il a déjà un pointage ce jour-là »
  // quand l'écran ne voyait pas la journée — celle, par exemple, qu'un
  // agent venait d'envoyer en photo le matin même.
  const poser = useMutation({
    mutationFn: async (type: string) => {
      const { error } = await supabase.rpc('marquer_present', {
        p_employee_id: employee.id, p_date: date, p_type: type,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirPointage(); onFerme() },
  })

  const effacer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('supprimer_pointage', { p_pointage_id: pointage!.id })
      if (error) throw error
    },
    onSuccess: () => { rafraichirPointage(); onFerme() },
  })

  const remplacer = useMutation({
    mutationFn: async (remplacantId: string) => {
      const { error } = await supabase.rpc('poser_remplacement', {
        p_remplacant: remplacantId, p_employee: employee.id, p_date: date,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirRemplacement(); onFerme() },
  })

  const retirerRemplacement = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('retirer_remplacement', {
        p_employee: employee.id, p_date: date,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirRemplacement(); onFerme() },
  })

  const annulerSortie = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('annuler_sortie_employe', {
        p_employee: employee.id,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirTout(); onFerme() },
  })

  const sortir = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('sortir_employe_depuis', {
        p_employee: employee.id, p_date: date,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichirTout(); onFerme() },
  })

  const erreur = poser.error ?? effacer.error ?? remplacer.error
    ?? retirerRemplacement.error ?? sortir.error ?? annulerSortie.error
  // Ce que la case porte déjà : une journée en attente de validation
  // porte elle aussi une lettre, et la pastille doit la montrer —
  // sinon le bureau repose la même lettre en croyant la case vide.
  const actuel = pointage && pointage.status !== 'refused' ? pointage.type_garde : null
  const estConge = Boolean(pointage?.conge_id)
  // Le poste d'un parti doit être tenu, celui d'un absent aussi, et
  // celui d'une case encore vide tout autant : on ne refuse que la
  // journée effectivement travaillée.
  const remplacable = sorti || !JOURNEES_TRAVAILLEES.includes(String(actuel))

  const q = recherche.trim().toLowerCase()
  const liste = (remplacants.data ?? []).filter(
    (r) => r.actif && (!q || r.nom_prenom.toLowerCase().includes(q)
      || String(r.matricule ?? '').includes(q)),
  )

  return (
    <div className="modale fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-4"
         onClick={onFerme}>
      <div
        className="w-full max-w-xs overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-100 px-4 py-2.5">
          <p className="truncate text-sm font-semibold text-slate-900">{employee.nom_prenom}</p>
          <p className="text-xs text-slate-500">{site.name} · {formatDateFr(date)}</p>
        </div>

        {estConge && (
          <p className="border-b border-sky-100 bg-sky-50 px-4 py-2 text-xs text-sky-800">
            Ce jour fait partie d’un congé enregistré : il se modifie depuis la fiche.
          </p>
        )}

        {erreur && (
          <div className="px-3 pt-2">
            <ErrorNote>{(erreur as Error).message}</ErrorNote>
          </div>
        )}

        {/* ── Le menu ────────────────────────────────────────────── */}
        {sorti && vue === 'menu' && (
          <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            Parti le {employee.date_sortie ? formatDateFr(employee.date_sortie) : '—'} : ce
            jour n’est plus à lui. On peut y poser un remplaçant, ou annuler la sortie.
          </p>
        )}

        {vue === 'menu' && (
          <>
            <ul className="py-1">
              {!sorti && CHOIX.map((c) => (
                <li key={c.code}>
                  <button
                    disabled={estConge || poser.isPending}
                    onClick={() => poser.mutate(c.code)}
                    className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm font-medium disabled:opacity-40 ${c.couleur} ${c.fond}`}
                  >
                    {c.libelle}
                    {actuel === c.code && <span className="text-xs">●</span>}
                  </button>
                </li>
              ))}

              <li className="my-1 border-t border-slate-100" />

              {/* Remplacement : seulement sur une absence, et dit
                  pourquoi quand il ne s'offre pas. */}
              <li>
                {remplacant ? (
                  <button
                    onClick={() => retirerRemplacement.mutate()}
                    disabled={retirerRemplacement.isPending}
                    className="flex w-full items-center justify-between px-4 py-2 text-left text-sm font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-40"
                  >
                    <span className="min-w-0 truncate">
                      Remplacé par {remplacant.nom}
                    </span>
                    <span className="shrink-0 text-xs">retirer</span>
                  </button>
                ) : (
                  <button
                    onClick={() => setVue('remplacement')}
                    disabled={!remplacable}
                    title={remplacable
                      ? 'Choisir un remplaçant'
                      : 'Cette personne a travaillé ce jour-là : il n’y a personne à remplacer.'}
                    className="w-full px-4 py-2 text-left text-sm font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-40"
                  >
                    Remplacement…
                  </button>
                )}
              </li>

              {!sorti && pointage?.status === 'validated' && !estConge
                && !pointage.photo_path && (
                <li>
                  <button
                    onClick={() => effacer.mutate()}
                    disabled={effacer.isPending}
                    className="w-full px-4 py-2 text-left text-sm font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                  >
                    Effacer la journée
                  </button>
                </li>
              )}

              <li className="my-1 border-t border-slate-100" />
              {employee.date_sortie ? (
                <li>
                  <button
                    onClick={() => setVue('annulation')}
                    className="w-full px-4 py-2 text-left text-sm font-semibold text-amber-700 hover:bg-amber-50"
                  >
                    Annuler la sortie…
                  </button>
                </li>
              ) : (
                <li>
                  <button
                    onClick={() => setVue('sortie')}
                    className="w-full px-4 py-2 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
                  >
                    Sortie…
                  </button>
                </li>
              )}
            </ul>
          </>
        )}

        {/* ── Choisir un remplaçant ──────────────────────────────── */}
        {vue === 'remplacement' && (
          <div className="p-3">
            <input
              autoFocus
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Chercher un remplaçant…"
              className="mb-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <ul className="max-h-60 overflow-y-auto rounded-lg border border-slate-200">
              {remplacants.isLoading && (
                <li className="px-3 py-2 text-sm text-slate-500">Chargement…</li>
              )}
              {!remplacants.isLoading && liste.length === 0 && (
                <li className="px-3 py-2 text-sm text-slate-500">
                  {q ? 'Personne de ce nom.' : 'Aucun remplaçant enregistré.'}
                </li>
              )}
              {liste.map((r) => (
                <li key={r.id} className="border-b border-slate-100 last:border-0">
                  <button
                    onClick={() => remplacer.mutate(r.id)}
                    disabled={remplacer.isPending}
                    className="w-full px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-40"
                  >
                    <span className="block truncate text-sm font-medium text-slate-800">
                      {r.nom_prenom}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {r.matricule != null ? `Mat. ${r.matricule}` : '—'}
                      {r.tarif_journalier != null
                        ? ` · ${r.tarif_journalier} DH / jour`
                        : ' · 100 DH / jour'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button
              onClick={() => setVue('menu')}
              className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Retour
            </button>
          </div>
        )}

        {/* ── Annuler la sortie ──────────────────────────────────── */}
        {vue === 'annulation' && (
          <div className="p-4">
            <p className="text-sm text-slate-700">
              Remettre <strong>{employee.nom_prenom}</strong> en poste, et effacer sa
              sortie du{' '}
              <strong>
                {employee.date_sortie ? formatDateFr(employee.date_sortie) : '—'}
              </strong>{' '}
              ?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Les journées retirées au moment de la sortie reviennent telles qu’elles
              étaient, sauf celles repointées depuis. Son départ quitte la section
              Sorties. Une sortie déjà validée, elle, ne s’annule plus.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setVue('menu')}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                onClick={() => annulerSortie.mutate()}
                disabled={annulerSortie.isPending}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-40"
              >
                {annulerSortie.isPending ? '…' : 'Le remettre en poste'}
              </button>
            </div>
          </div>
        )}

        {/* ── Confirmer la sortie ────────────────────────────────── */}
        {vue === 'sortie' && (
          <div className="p-4">
            <p className="text-sm text-slate-700">
              <strong>{employee.nom_prenom}</strong> ne travaille plus à partir du{' '}
              <strong>{formatDateFr(date)}</strong>.
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Son dernier jour payé est la veille : c’est cette date que porteront sa
              fiche, la paie et la section Sorties. À partir de la case cliquée, les
              journées sont retirées — gardées de côté, l’annulation les rend.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setVue('menu')}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Annuler
              </button>
              <button
                onClick={() => sortir.mutate()}
                disabled={sortir.isPending}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
              >
                {sortir.isPending ? '…' : 'Le sortir'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
