import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/erreurBase'
import { ErrorNote, Spinner } from '../../components/ui'

/**
 * LES RÉGLAGES DU LOGICIEL LUI-MÊME.
 *
 * Pas la paie, pas les permissions : ce qui commande le programme. Ils
 * vivent en base et non dans le code, pour deux raisons.
 *
 * Une clé d'API écrite dans un fichier finit sur un dépôt public — le
 * nôtre l'est. Et un réglage qu'il faut redéployer pour changer n'est
 * pas un réglage : c'est une décision qu'on repousse.
 *
 * LA CLÉ NE SE RELIT PAS. L'écran dit seulement si elle est posée.
 * La renvoyer au navigateur servirait à la voler, pas à la régler.
 */
interface Reglage {
  cle: string
  libelle: string
  aide: string
  genre: string
  secret: boolean
  valeur: string | null
  renseigne: boolean
  maj_le: string | null
}

export default function ParametresProgramme() {
  const qc = useQueryClient()

  const liste = useQuery({
    queryKey: ['parametres-programme'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('parametres_programme_tableau')
      if (error) throw error
      return (data ?? []) as Reglage[]
    },
  })

  const regler = useMutation({
    mutationFn: async ({ cle, valeur }: { cle: string; valeur: string }) => {
      const { error } = await supabase.rpc('regler_programme', {
        p_cle: cle, p_valeur: valeur,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parametres-programme'] })
      qc.invalidateQueries({ queryKey: ['champs-obligatoires'] })
    },
  })

  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">
        Ce qui commande le programme : la carte du Pointage, et l’exigence de
        remplir entièrement la fiche d’un nouvel agent.
      </p>

      {liste.isLoading && <Spinner label="Chargement…" />}
      {liste.error && <ErrorNote>{messageErreur(liste.error as Error)}</ErrorNote>}
      {regler.error && (
        <div className="mb-3"><ErrorNote>{messageErreur(regler.error as Error)}</ErrorNote></div>
      )}

      <ul className="space-y-5">
        {(liste.data ?? []).map((r) => (
          <li key={r.cle} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">{r.libelle}</p>
                <p className="mt-1 text-xs text-slate-500">{r.aide}</p>
              </div>

              {r.genre === 'oui_non' ? (
                <select
                  value={r.valeur ?? 'non'}
                  onChange={(e) => regler.mutate({ cle: r.cle, valeur: e.target.value })}
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  <option value="non">Non</option>
                  <option value="oui">Oui</option>
                </select>
              ) : (
                <div className="w-full sm:w-80">
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const f = new FormData(e.currentTarget)
                      regler.mutate({ cle: r.cle, valeur: String(f.get('v') ?? '') })
                      e.currentTarget.reset()
                    }}
                  >
                    <input
                      name="v"
                      type={r.secret ? 'password' : 'text'}
                      placeholder={r.renseigne ? '•••••••• (déjà posée)' : 'Non renseignée'}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                    <button className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white">
                      Enregistrer
                    </button>
                  </form>
                  {r.secret && (
                    <p className="mt-1 text-xs text-slate-500">
                      {r.renseigne
                        ? 'Posée. Elle ne se relit pas : écrivez-en une nouvelle pour la remplacer.'
                        : 'Absente : la vue carte restera fermée et le dira.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
