import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { ErrorNote, Spinner } from '../../components/ui'

/**
 * LE REGISTRE DES CONNEXIONS.
 *
 * Qui est entré, depuis quel poste, quand. C'est la seule question
 * qu'on pose quand quelque chose cloche, et rien n'y répondait.
 *
 * CE N'EST PAS UNE SURVEILLANCE. On garde le compte, le poste, le
 * navigateur et l'heure — rien de ce qui est fait ensuite, et aucune
 * empreinte de machine : le numéro du poste est tiré au sort au
 * premier passage.
 *
 * ET CELA NE BLOQUE PERSONNE. Le drapeau « plusieurs postes » est une
 * information, pas une sanction : un compte prêté se remarque, et
 * l'administrateur décide.
 */
interface Connexion {
  id: number
  user_id: string
  username: string | null
  nom_complet: string | null
  empreinte: string | null
  poste_nom: string | null
  ip: string | null
  navigateur: string | null
  ouverte_le: string
  derniere_activite: string
  plusieurs_postes: boolean
}

interface Multi { user_id: string; nom_complet: string; postes: number; detail: string }

function quand(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR',
    { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export default function ConnexionsPage() {
  const qc = useQueryClient()
  const [jours, setJours] = useState(30)
  const [multiSeuls, setMultiSeuls] = useState(false)

  const liste = useQuery({
    queryKey: ['connexions', jours],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('liste_connexions', { p_jours: jours })
      if (error) throw error
      return (data ?? []) as Connexion[]
    },
  })

  const multi = useQuery({
    queryKey: ['comptes-plusieurs-postes', jours],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('comptes_plusieurs_postes', { p_jours: jours })
      if (error) throw error
      return (data ?? []) as Multi[]
    },
  })

  const nommer = useMutation({
    mutationFn: async ({ poste, nom }: { poste: string; nom: string }) => {
      const { error } = await supabase.rpc('nommer_poste', { p_poste: poste, p_nom: nom })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['connexions'] }),
  })

  const lignes = (liste.data ?? []).filter((c) => !multiSeuls || c.plusieurs_postes)

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="mb-5">
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Connexions</h1>
        <p className="text-sm text-slate-500">
          Qui est entré, depuis quel poste et quand. Le numéro d’un poste est tiré au
          sort au premier passage : il ne dit rien de la machine, il sert à reconnaître
          « le même poste que la dernière fois ».
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={jours}
          onChange={(e) => setJours(Number(e.target.value))}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {[7, 30, 90, 365].map((j) => (
            <option key={j} value={j}>{j} derniers jours</option>
          ))}
        </select>
        <button
          onClick={() => setMultiSeuls((v) => !v)}
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
            multiSeuls ? 'border-amber-500 bg-amber-50 text-amber-900'
              : 'border-slate-300 bg-white text-slate-700'}`}
        >
          Comptes utilisés sur plusieurs postes
          {(multi.data?.length ?? 0) > 0 && ` (${multi.data!.length})`}
        </button>
      </div>

      {(multi.data?.length ?? 0) > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-900">
            {multi.data!.length} compte(s) vus depuis plusieurs postes
          </p>
          <p className="mt-0.5 text-xs text-amber-800">
            C’est une information, pas une sanction : rien n’empêche ces comptes
            d’entrer.
          </p>
          <ul className="mt-2 space-y-1 text-sm text-amber-900">
            {multi.data!.map((m) => (
              <li key={m.user_id}>
                <strong>{m.nom_complet}</strong> — {m.postes} postes
                <span className="text-amber-700"> · {m.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}
      {nommer.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(nommer.error as Error)}</ErrorNote></div>
      )}

      {!liste.isLoading && lignes.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Aucune connexion sur cette période.
        </p>
      )}

      {lignes.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 font-semibold">Compte</th>
                <th className="px-3 py-2 font-semibold">Poste</th>
                <th className="px-3 py-2 font-semibold">I.P.</th>
                <th className="px-3 py-2 font-semibold">Navigateur</th>
                <th className="px-3 py-2 font-semibold">Entrée</th>
                <th className="px-3 py-2 font-semibold">Dernière activité</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-3 py-2">
                    <span className="font-medium text-slate-900">
                      {c.nom_complet ?? c.username}
                    </span>
                    {c.plusieurs_postes && (
                      <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        plusieurs postes
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {/* Le nom d'un poste s'écrit ici : « poste de
                        l'accueil » se retient, pas un numéro. */}
                    <input
                      defaultValue={c.poste_nom ?? ''}
                      placeholder={c.empreinte ? c.empreinte.slice(0, 8) : '—'}
                      onBlur={(e) => {
                        if (c.empreinte && e.target.value !== (c.poste_nom ?? '')) {
                          nommer.mutate({ poste: c.empreinte, nom: e.target.value })
                        }
                      }}
                      className="w-40 rounded border border-transparent px-1.5 py-1 text-sm hover:border-slate-300 focus:border-slate-400"
                    />
                    {c.empreinte && (
                      <span className="ml-1 font-mono text-[10px] text-slate-400">
                        {c.empreinte.slice(0, 8)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 tabular-nums text-slate-600">{c.ip ?? '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{c.navigateur ?? '—'}</td>
                  <td className="px-3 py-2 tabular-nums text-slate-600">{quand(c.ouverte_le)}</td>
                  <td className="px-3 py-2 tabular-nums text-slate-600">
                    {quand(c.derniere_activite)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
