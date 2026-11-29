import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { estAdministrateur } from '../lib/roles'
import { formatDateFr } from '../lib/dates'
import { EmptyState, ErrorNote, Spinner } from '../components/ui'

/**
 * LES NOTES.
 *
 * Un carnet par personne : ce qu'on a à faire, ce qu'on a dit au
 * client, ce qu'il faudra vérifier lundi. Chacun écrit les siennes et
 * ne voit que les siennes.
 *
 * L'administrateur, lui, les voit toutes, avec le nom de l'auteur et la
 * date — il en répond. Il peut en effacer une, mais pas la récrire : une
 * note porte un nom, et ce nom doit rester celui de qui l'a écrite.
 *
 * Tout cela est tenu par la base : un compte ordinaire qui demanderait
 * les notes d'un autre n'en recevrait aucune.
 */

interface Note {
  id: string
  auteur: string
  auteur_nom: string | null
  company_id: string | null
  societe: string | null
  titre: string | null
  texte: string
  cree_le: string
  modifie_le: string | null
  est_la_mienne: boolean
}

export default function NotesPage() {
  const { companyId } = useParams()
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const qc = useQueryClient()

  const [recherche, setRecherche] = useState('')
  const [auteurFiltre, setAuteurFiltre] = useState('')
  const [enEdition, setEnEdition] = useState<Note | 'nouvelle' | null>(null)

  const notes = useQuery({
    queryKey: ['notes', auteurFiltre, recherche],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('lire_notes', {
        p_auteur: auteurFiltre || null,
        p_recherche: recherche.trim() || null,
      })
      if (error) throw error
      return data as Note[]
    },
  })

  const auteurs = useQuery({
    queryKey: ['auteurs-notes'],
    enabled: estAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('auteurs_de_notes')
      if (error) throw error
      return data as { auteur: string; nom: string | null; combien: number }[]
    },
  })

  const supprimer = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('supprimer_note', { p_id: id })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notes'] })
      qc.invalidateQueries({ queryKey: ['auteurs-notes'] })
    },
  })

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Notes</h1>
        <p className="text-sm text-slate-500">
          {estAdmin
            ? 'Les vôtres, et celles de tout le monde — avec l’auteur et la date.'
            : 'Votre carnet. Personne d’autre ne les lit, hormis l’administrateur.'}
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher dans les notes…"
          className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {estAdmin && (
          <select
            value={auteurFiltre}
            onChange={(e) => setAuteurFiltre(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Tous les auteurs</option>
            {(auteurs.data ?? []).map((a) => (
              <option key={a.auteur} value={a.auteur}>
                {a.nom ?? 'sans nom'} ({a.combien})
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => setEnEdition('nouvelle')}
          className="ml-auto rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          + Note
        </button>
      </div>

      {notes.isLoading && <Spinner label="Chargement…" />}
      {notes.error && <ErrorNote>{(notes.error as Error).message}</ErrorNote>}
      {supprimer.error && <ErrorNote>{(supprimer.error as Error).message}</ErrorNote>}

      {!notes.isLoading && (notes.data ?? []).length === 0 && (
        <EmptyState>
          {recherche ? 'Aucune note ne contient cela.' : 'Aucune note pour le moment.'}
        </EmptyState>
      )}

      <ul className="space-y-3">
        {(notes.data ?? []).map((n) => (
          <li key={n.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-1 flex flex-wrap items-baseline gap-x-3">
              <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">
                {n.titre || 'Sans titre'}
              </h2>
              <span className="text-xs text-slate-400">
                {formatDateFr(n.cree_le.slice(0, 10))}
                {n.modifie_le && ' · modifiée'}
              </span>
            </div>
            {estAdmin && !n.est_la_mienne && (
              <p className="mb-1 text-xs font-medium text-sky-700">
                par {n.auteur_nom ?? 'un compte supprimé'}
              </p>
            )}
            <p className="text-sm whitespace-pre-wrap text-slate-700">{n.texte}</p>
            <div className="mt-2 flex gap-2">
              {n.est_la_mienne && (
                <button
                  onClick={() => setEnEdition(n)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Modifier
                </button>
              )}
              {(n.est_la_mienne || estAdmin) && (
                <button
                  onClick={() => supprimer.mutate(n.id)}
                  disabled={supprimer.isPending}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                >
                  Supprimer
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {enEdition && (
        <FormulaireNote
          note={enEdition === 'nouvelle' ? null : enEdition}
          companyId={companyId}
          onClose={() => setEnEdition(null)}
          onEnregistre={() => {
            qc.invalidateQueries({ queryKey: ['notes'] })
            qc.invalidateQueries({ queryKey: ['auteurs-notes'] })
            setEnEdition(null)
          }}
        />
      )}
    </div>
  )
}

function FormulaireNote({
  note, companyId, onClose, onEnregistre,
}: {
  note: Note | null
  companyId: string | undefined
  onClose: () => void
  onEnregistre: () => void
}) {
  const [titre, setTitre] = useState(note?.titre ?? '')
  const [texte, setTexte] = useState(note?.texte ?? '')

  const enregistrer = useMutation({
    mutationFn: async () => {
      if (!texte.trim()) throw new Error('Une note vide ne s’enregistre pas.')
      const { error } = await supabase.rpc('enregistrer_note', {
        p_id: note?.id ?? null,
        p_titre: titre,
        p_texte: texte,
        p_company: note?.company_id ?? companyId ?? null,
      })
      if (error) throw error
    },
    onSuccess: onEnregistre,
  })

  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
         onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-lg font-semibold text-slate-900">
          {note ? 'Modifier la note' : 'Nouvelle note'}
        </h2>

        <label className="mb-1 block text-sm font-medium text-slate-700">Titre</label>
        <input
          autoFocus
          value={titre}
          onChange={(e) => setTitre(e.target.value)}
          placeholder="facultatif"
          className="mb-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        <label className="mb-1 block text-sm font-medium text-slate-700">Note</label>
        <textarea
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          rows={7}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />

        {enregistrer.error && (
          <div className="mt-3">
            <ErrorNote>{(enregistrer.error as Error).message}</ErrorNote>
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Annuler
          </button>
          <button
            onClick={() => enregistrer.mutate()}
            disabled={!texte.trim() || enregistrer.isPending}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {enregistrer.isPending ? '…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  )
}
