import { useOption } from '../../lib/options'
import { TelephonesSuperviseurs } from '../../components/EspaceSuperviseurPlus'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { useAujourdhui, LIBELLE_STATUT, COULEUR_STATUT } from '../../lib/superviseur'
import { ErrorNote, Spinner } from '../../components/ui'
import type { StatutFiche } from '../../lib/superviseur'

/**
 * L'ESPACE SUPERVISEUR, VU D'EN HAUT.
 *
 * Deux choses sur un seul écran, parce qu'elles répondent à la même
 * question : QUE FAIT-ON LE JOUR OÙ UN SUPERVISEUR NE SOUMET RIEN ?
 *
 * En haut, les réglages qui décident de la réponse. En bas, le tableau
 * du jour, qui dit si le cas est en train de se produire. Séparer les
 * deux obligerait à ouvrir un écran pour comprendre l'autre.
 *
 * Le tableau ne montre QUE les sites autonomes : les sites
 * traditionnels se lisent déjà partout ailleurs, et les mêler ici
 * brouillerait les deux moitiés du logiciel.
 */
interface Reglage {
  cle: string
  libelle: string
  aide: string
  defaut: string
  genre: string
  valeur: string
  maj_le: string | null
}

interface LigneTableau {
  site_id: string
  site: string
  superviseur: string | null
  superviseur_nom: string
  statut: StatutFiche
  agents: number
  pointes: number
  soumise_le: string | null
  verifiee_le: string | null
  en_retard: boolean
}

function heure(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

export default function ReglagesSuperviseurs() {
  // TÉLÉPHONES DES SUPERVISEURS (option, liste 5).
  const optTelephones = useOption('opt_telephones_superviseurs')
  const { companyId } = useParams()
  const qc = useQueryClient()
  const { data: jour } = useAujourdhui()

  const reglages = useQuery({
    queryKey: ['superviseur-reglages'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('superviseur_reglages_tableau')
      if (error) throw error
      return (data ?? []) as Reglage[]
    },
  })

  const tableau = useQuery({
    queryKey: ['tableau-superviseurs', companyId, jour],
    enabled: Boolean(companyId),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('tableau_superviseurs', {
        p_company: companyId, p_jour: jour ?? null,
      })
      if (error) throw error
      return (data ?? []) as LigneTableau[]
    },
  })

  const regler = useMutation({
    mutationFn: async ({ cle, valeur }: { cle: string; valeur: string }) => {
      const { error } = await supabase.rpc('regler_superviseur', {
        p_cle: cle, p_valeur: valeur,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['superviseur-reglages'] })
      qc.invalidateQueries({ queryKey: ['tableau-superviseurs'] })
    },
  })

  const lignes = tableau.data ?? []
  const retard = lignes.filter((l) => l.en_retard)

  return (
    <div className="mx-auto w-full max-w-none">
      <p className="mb-5 text-sm text-slate-500">
        Les règles communes à tous les superviseurs, et l’état des sites autonomes
        aujourd’hui. Les sites traditionnels ne figurent pas ici : rien n’y change.
      </p>

      <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-1 text-sm font-semibold text-slate-900">Réglages</h2>
        <p className="mb-3 text-xs text-slate-500">
          Ils valent pour tous les superviseurs. Les permissions, elles, se règlent
          compte par compte dans « Superviseurs ».
        </p>

        {reglages.isLoading && <Spinner label="Chargement…" />}
        {reglages.error && <ErrorNote>{messageErreur(reglages.error as Error)}</ErrorNote>}
        {regler.error && (
          <div className="mb-3"><ErrorNote>{messageErreur(regler.error as Error)}</ErrorNote></div>
        )}

        <ul className="space-y-4">
          {(reglages.data ?? []).map((r) => (
            <li key={r.cle} className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-800">{r.libelle}</p>
                <p className="mt-0.5 text-xs text-slate-500">{r.aide}</p>
              </div>
              {r.genre === 'heure' ? (
                /* À LA SÉLECTION, pas au départ du curseur : avec
                   « onBlur », une heure choisie puis quittée par un
                   clic ailleurs dans la page pouvait ne jamais
                   s'enregistrer, et l'alerte des fiches manquantes
                   serait restée muette sans que personne le sache. */
                <input
                  type="time"
                  value={r.valeur}
                  onChange={(e) => {
                    if (e.target.value && e.target.value !== r.valeur) {
                      regler.mutate({ cle: r.cle, valeur: e.target.value })
                    }
                  }}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              ) : (
                <select
                  value={r.valeur}
                  onChange={(e) => regler.mutate({ cle: r.cle, valeur: e.target.value })}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  <option value="non">Non</option>
                  <option value="oui">Oui</option>
                </select>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Les sites autonomes aujourd’hui
          </h2>
          {retard.length > 0 && (
            <p className="text-sm font-medium text-red-700">
              {retard.length} site(s) sans fiche passé l’heure limite.
            </p>
          )}
        </div>

        {tableau.isLoading && <Spinner label="Chargement…" />}
        {tableau.error && <ErrorNote>{messageErreur(tableau.error as Error)}</ErrorNote>}

        {!tableau.isLoading && !tableau.error && lignes.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            Aucun site n’est confié à un superviseur dans cette société. Rien n’a changé
            pour les sites traditionnels.
          </p>
        )}

        {lignes.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-semibold">Site</th>
                  <th className="px-3 py-2 font-semibold">Superviseur</th>
                  <th className="px-3 py-2 font-semibold">Pointés</th>
                  <th className="px-3 py-2 font-semibold">État</th>
                  <th className="px-3 py-2 font-semibold">Soumise</th>
                  <th className="px-3 py-2 font-semibold">Vérifiée</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <tr
                    key={l.site_id}
                    className={`border-b border-slate-100 last:border-0 ${
                      l.en_retard ? 'bg-red-50' : ''}`}
                  >
                    <td className="px-3 py-2 font-medium text-slate-900">{l.site}</td>
                    <td className="px-3 py-2 text-slate-600">{l.superviseur_nom}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-700">
                      {l.pointes} / {l.agents}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        COULEUR_STATUT[l.statut] ?? 'bg-slate-100 text-slate-700'}`}>
                        {LIBELLE_STATUT[l.statut] ?? l.statut}
                      </span>
                      {l.en_retard && (
                        <span className="ml-2 text-xs font-semibold text-red-700">
                          en retard
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {heure(l.soumise_le)}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">
                      {heure(l.verifiee_le)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {optTelephones && <TelephonesSuperviseurs />}
    </div>
  )
}
