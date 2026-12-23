import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { estAdministrateur } from '../lib/roles'
import { useAuth } from '../contexts/AuthContext'
import type { Employee, Site } from '../lib/types'
import { ErrorNote } from './ui'

/**
 * LES ANNEXES, SOUS LA GRILLE.
 *
 * Elles ne figurent plus dans la liste générale des sites : on les tient
 * là où elles servent, avec le monde qu'elles portent sous les yeux.
 *
 * Ajouter une annexe et y affecter quelqu'un restent au bureau.
 * Renommer et supprimer passent à l'administrateur : les deux touchent
 * l'historique de tout le monde — un nom change sur des états de paie
 * déjà sortis, une suppression déplace les journées d'un site à l'autre.
 */
export default function BandeAnnexes({
  principalId,
  annexes,
  choisie,
  onChoisir,
  employes,
  optionTous = false,
  tousId = null,
}: {
  /** Le site principal ouvert. Nul pour une annexe sans rattachement. */
  principalId: string | null
  annexes: Site[]
  /** L'annexe dont on ne montre que le monde ; nulle = toutes. */
  choisie: string | null
  onChoisir: (siteId: string | null) => void
  /** Le monde affiché : de quoi proposer qui affecter. */
  employes: Employee[]
  /** ANNEXE « TOUS » (option) : supprimer une annexe verse ses agents dans « Tous ». */
  optionTous?: boolean
  /** L'annexe « Tous » de ce site, s'il en a une. */
  tousId?: string | null
}) {
  const { profile } = useAuth()
  const estAdmin = estAdministrateur(profile?.role)
  const qc = useQueryClient()
  // Option « Tous » : une annexe d'un site principal part seule, ses
  // agents vont dans « Tous ». « Tous » se montre à part, sans ✎ ni ✕,
  // et seulement si elle porte quelqu'un.
  const versTous = optionTous && Boolean(principalId)
  const tous = versTous && tousId ? annexes.find((a) => a.id === tousId) ?? null : null
  const rangees = tous ? annexes.filter((a) => a.id !== tous.id) : annexes
  const nomAnnexe = (a: Site) => (tous && a.id === tous.id ? 'Tous' : a.name)

  const [ajout, setAjout] = useState(false)
  const [nouveau, setNouveau] = useState('')
  const [renomme, setRenomme] = useState<Site | null>(null)
  const [nomRenomme, setNomRenomme] = useState('')
  const [supprime, setSupprime] = useState<Site | null>(null)
  const [cible, setCible] = useState('')
  const [glisse, setGlisse] = useState<string | null>(null)
  const [affecte, setAffecte] = useState<string | null>(null)
  const [versAnnexe, setVersAnnexe] = useState('')

  const rafraichir = () => {
    for (const cle of ['sites', 'sites-principaux', 'effectifs-sites',
                       'employes-des-annexes', 'pointages-des-annexes',
                       'employees', 'site-employes-tous']) {
      qc.invalidateQueries({ queryKey: [cle] })
    }
  }

  /**
   * L'ORDRE ENREGISTRÉ, TEL QU'ON VIENT DE LE POSER.
   *
   * On envoie la liste entière plutôt qu'un rang : c'est la seule façon
   * de ne pas laisser deux annexes au même numéro quand deux personnes
   * rangent en même temps.
   */
  const ranger = useMutation({
    mutationFn: async ({ pris, vers }: { pris: string; vers: number }) => {
      const ids = rangees.map((x) => x.id)
      const i = ids.indexOf(pris)
      const j = Math.max(0, Math.min(ids.length - 1, vers))
      if (i < 0 || i === j) return
      ids.splice(j, 0, ...ids.splice(i, 1))
      const { error } = await supabase.rpc('ranger_annexes', { p_ids: ids })
      if (error) throw error
    },
    onSuccess: rafraichir,
  })

  const creer = useMutation({
    mutationFn: async (nom: string) => {
      if (!principalId) throw new Error('Ce site n’a pas de site principal.')
      const { error } = await supabase.rpc('creer_annexe', {
        p_principal: principalId, p_nom: nom,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichir(); setAjout(false); setNouveau('') },
  })

  const renommer = useMutation({
    mutationFn: async (v: { id: string; nom: string }) => {
      const { error } = await supabase.rpc('maj_site', { p_site: v.id, p_nom: v.nom })
      if (error) throw error
    },
    onSuccess: () => { rafraichir(); setRenomme(null) },
  })

  const supprimer = useMutation({
    mutationFn: async (v: { id: string; cible: string | null }) => {
      const { error } = versTous
        ? await supabase.rpc('supprimer_annexe_vers_tous', { p_site: v.id })
        : await supabase.rpc('supprimer_site', { p_site: v.id, p_site_cible: v.cible || null })
      if (error) throw error
    },
    onSuccess: () => { rafraichir(); setSupprime(null); setCible(''); onChoisir(null) },
  })

  const affecter = useMutation({
    mutationFn: async (v: { employee: string; site: string }) => {
      const { error } = await supabase.rpc('affecter_employe_annexe', {
        p_employee: v.employee, p_site: v.site,
      })
      if (error) throw error
    },
    onSuccess: () => { rafraichir(); setAffecte(null); setVersAnnexe('') },
  })

  const erreur = creer.error ?? renommer.error ?? supprimer.error ?? affecter.error
  const compte = (siteId: string) => employes.filter((e) => e.site_id === siteId).length

  return (
    <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">
          Annexes
        </span>

        <button
          onClick={() => onChoisir(null)}
          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
            choisie === null
              ? 'bg-slate-900 text-white'
              : 'border border-slate-300 text-slate-600 hover:bg-slate-50'
          }`}
        >
          Toutes ({employes.length})
        </button>

        {tous && compte(tous.id) > 0 && (
          <button
            onClick={() => onChoisir(tous.id)}
            title="Les agents du site qui ne sont dans aucune autre annexe"
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              choisie === tous.id
                ? 'bg-slate-900 text-white'
                : 'border border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Tous ({compte(tous.id)})
          </button>
        )}

        {rangees.map((a, i) => (
          /* ── ON RANGE LES ANNEXES À LA MAIN ──
             Quarante annexes par ordre alphabétique ne disent rien de la
             tournée : le bureau pointe l'ANP, puis le port, puis la
             commune, dans cet ordre-là. On prend l'étiquette et on la
             dépose où elle va. L'ordre est celui de la SOCIÉTÉ, pas d'un
             compte : deux personnes qui regardent le même site doivent
             voir la même liste, sans quoi le téléphone donne deux
             vérités. */
          <span
            key={a.id}
            className={`flex items-center ${glisse === a.id ? 'opacity-40' : ''}`}
            draggable
            onDragStart={() => setGlisse(a.id)}
            onDragEnd={() => setGlisse(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (glisse && glisse !== a.id) {
                ranger.mutate({ pris: glisse, vers: rangees.findIndex((x) => x.id === a.id) })
              }
              setGlisse(null)
            }}
          >
            <button
              onClick={() => onChoisir(a.id)}
              title={`${a.name} — glissez l’étiquette pour la ranger ailleurs`}
              className={`rounded-l-lg px-2.5 py-1 text-xs font-medium transition ${
                choisie === a.id
                  ? 'bg-slate-900 text-white'
                  : 'border border-r-0 border-slate-300 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {a.name} ({compte(a.id)})
            </button>
            {/* ── LES FLÈCHES, PARCE QUE LE DOIGT NE GLISSE PAS ──
                Le glisser-déposer du navigateur (HTML5) ne répond qu'à
                la souris : sur la tablette d'un poste de garde, il ne
                se passe rien. Deux flèches font le même travail, et
                servent aussi quand la main tremble. */}
            {rangees.length > 1 && (
              <span className="flex">
                <button
                  onClick={() => ranger.mutate({ pris: a.id, vers: i - 1 })}
                  disabled={i === 0 || ranger.isPending}
                  title="Déplacer vers la gauche"
                  aria-label={`Déplacer ${a.name} vers la gauche`}
                  className="border border-r-0 border-slate-300 px-1 py-1 text-xs text-slate-400 hover:bg-slate-50 disabled:opacity-30"
                >
                  ‹
                </button>
                <button
                  onClick={() => ranger.mutate({ pris: a.id, vers: i + 1 })}
                  disabled={i === rangees.length - 1 || ranger.isPending}
                  title="Déplacer vers la droite"
                  aria-label={`Déplacer ${a.name} vers la droite`}
                  className="border border-r-0 border-slate-300 px-1 py-1 text-xs text-slate-400 hover:bg-slate-50 disabled:opacity-30"
                >
                  ›
                </button>
              </span>
            )}

            {estAdmin ? (
              <span className="flex">
                <button
                  onClick={() => { setRenomme(a); setNomRenomme(a.name) }}
                  title="Renommer"
                  className="border border-r-0 border-slate-300 px-1.5 py-1 text-xs text-slate-500 hover:bg-slate-50"
                >
                  ✎
                </button>
                <button
                  onClick={() => { setSupprime(a); setCible('') }}
                  title="Supprimer"
                  className="rounded-r-lg border border-slate-300 px-1.5 py-1 text-xs text-red-500 hover:bg-red-50"
                >
                  ✕
                </button>
              </span>
            ) : (
              <span className="w-0" />
            )}
          </span>
        ))}

        {principalId && (
          <button
            onClick={() => setAjout(true)}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            + Annexe
          </button>
        )}

        {annexes.length > 1 && employes.length > 0 && (
          <button
            onClick={() => setAffecte('')}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Affecter quelqu’un
          </button>
        )}
      </div>

      {erreur && (
        <div className="mt-2">
          <ErrorNote>{(erreur as Error).message}</ErrorNote>
        </div>
      )}

      {/* ── Ajouter ── */}
      {ajout && (
        <Fenetre titre="Nouvelle annexe" onFermer={() => setAjout(false)}>
          <input
            autoFocus
            value={nouveau}
            onChange={(e) => setNouveau(e.target.value)}
            placeholder="ex. QUAI NORD"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <Boutons
            onAnnuler={() => setAjout(false)}
            onValider={() => creer.mutate(nouveau)}
            valide={Boolean(nouveau.trim())}
            enCours={creer.isPending}
            libelle="Créer"
          />
        </Fenetre>
      )}

      {/* ── Renommer ── */}
      {renomme && (
        <Fenetre titre={`Renommer « ${renomme.name} »`} onFermer={() => setRenomme(null)}>
          <input
            autoFocus
            value={nomRenomme}
            onChange={(e) => setNomRenomme(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <p className="mt-2 text-xs text-slate-500">
            Ce nom paraît sur les états de paie déjà sortis : les anciens porteront
            désormais le nouveau.
          </p>
          <Boutons
            onAnnuler={() => setRenomme(null)}
            onValider={() => renommer.mutate({ id: renomme.id, nom: nomRenomme })}
            valide={Boolean(nomRenomme.trim()) && nomRenomme !== renomme.name}
            enCours={renommer.isPending}
            libelle="Renommer"
          />
        </Fenetre>
      )}

      {/* ── Supprimer ── */}
      {supprime && (
        <Fenetre titre={`Supprimer « ${supprime.name} »`} onFermer={() => setSupprime(null)}>
          {versTous ? (
            <p className="text-sm text-slate-600">
              {compte(supprime.id) > 0
                ? <>Ses <strong>{compte(supprime.id)} agent(s)</strong> passent dans « Tous », avec
                    leurs journées. </>
                : 'Cette annexe est vide. '}
              Le pointage et la paie ne changent pas. L’annexe reste 30 jours dans la corbeille.
            </p>
          ) : compte(supprime.id) > 0 ? (
            <>
              <p className="mb-2 text-sm text-slate-600">
                {compte(supprime.id)} personne(s) y travaillent. Où les déplacer ?
                Leurs journées suivront.
              </p>
              <select
                value={cible}
                onChange={(e) => setCible(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">— Choisir une annexe —</option>
                {annexes.filter((a) => a.id !== supprime.id).map((a) => (
                  <option key={a.id} value={a.id}>{nomAnnexe(a)}</option>
                ))}
              </select>
            </>
          ) : (
            <p className="text-sm text-slate-600">
              Cette annexe est vide. Elle sera supprimée.
            </p>
          )}
          <Boutons
            onAnnuler={() => setSupprime(null)}
            onValider={() => supprimer.mutate({ id: supprime.id, cible })}
            valide={versTous || compte(supprime.id) === 0 || Boolean(cible)}
            enCours={supprimer.isPending}
            libelle="Supprimer"
            danger
          />
        </Fenetre>
      )}

      {/* ── Affecter ── */}
      {affecte !== null && (
        <Fenetre titre="Affecter quelqu’un à une annexe" onFermer={() => setAffecte(null)}>
          <select
            value={affecte}
            onChange={(e) => setAffecte(e.target.value)}
            className="mb-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">— Choisir la personne —</option>
            {employes.map((e) => (
              <option key={e.id} value={e.id}>
                {e.matricule != null ? `${e.matricule} — ` : ''}{e.nom_prenom}
              </option>
            ))}
          </select>
          <select
            value={versAnnexe}
            onChange={(e) => setVersAnnexe(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">— Vers quelle annexe —</option>
            {annexes.map((a) => (
              <option key={a.id} value={a.id}>{nomAnnexe(a)}</option>
            ))}
          </select>
          <p className="mt-2 text-xs text-slate-500">
            Ses journées du mois ouvert suivent. Les mois déjà clos restent où ils
            ont été payés.
          </p>
          <Boutons
            onAnnuler={() => setAffecte(null)}
            onValider={() => affecter.mutate({ employee: affecte, site: versAnnexe })}
            valide={Boolean(affecte && versAnnexe)}
            enCours={affecter.isPending}
            libelle="Affecter"
          />
        </Fenetre>
      )}
    </div>
  )
}

function Fenetre({
  titre, onFermer, children,
}: { titre: string; onFermer: () => void; children: React.ReactNode }) {
  return (
    <div className="modale fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"
         onClick={onFermer}>
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-3 text-base font-semibold text-slate-900">{titre}</h2>
        {children}
      </div>
    </div>
  )
}

function Boutons({
  onAnnuler, onValider, valide, enCours, libelle, danger,
}: {
  onAnnuler: () => void
  onValider: () => void
  valide: boolean
  enCours: boolean
  libelle: string
  danger?: boolean
}) {
  return (
    <div className="mt-4 flex justify-end gap-2">
      <button
        onClick={onAnnuler}
        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        Annuler
      </button>
      <button
        onClick={onValider}
        disabled={!valide || enCours}
        className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 ${
          danger ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'
        }`}
      >
        {enCours ? '…' : libelle}
      </button>
    </div>
  )
}
