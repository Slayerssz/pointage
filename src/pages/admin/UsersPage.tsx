import { useState } from 'react'
import AccesSocietes from '../../components/AccesSocietes'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/AuthContext'
import { formatDateFr } from '../../lib/dates'
import { Chip, EmptyState, ErrorNote, Spinner } from '../../components/ui'
import { messageErreur } from '../../lib/erreurBase'
import { useOption } from '../../lib/options'
import { confirmer } from '../../components/Confirmation'

/**
 * LA LISTE DES RÔLES VIENT DE LA BASE, et non plus de cet écran.
 *
 * Elle y était écrite à la main — un type, deux tableaux et sept
 * balises — et « superviseur », ajouté à l'énumération par le BLOC 76,
 * n'y avait jamais été reporté. On ne pouvait donc créer aucun
 * superviseur, et tout l'espace superviseur dormait faute d'un seul
 * compte. Une liste recopiée dans un écran se désynchronise de la base
 * au premier rôle ajouté ; celle-ci ne le peut plus.
 */
type Role = 'agent' | 'validator' | 'superviseur' | 'admin' | 'paie' | 'rh'
  | 'dev' | 'owner'

interface RoleAttribuable { role: Role; libelle: string; aide: string }

interface AdminUser {
  user_id: string
  username: string
  full_name: string | null
  role: Role
  actif: boolean
  supprimable: boolean
  nb_pointages: number
  created_at: string
}

/* Le libellé court des pastilles. « agent » n'est plus attribuable
   depuis le BLOC 82, mais reste ici pour que d'anciennes captures ou
   un compte oublié ne s'affichent pas vides. */
const ROLE_LABEL: Record<Role, string> = {
  agent: 'Ancien compte terrain',
  validator: 'Utilisateur',
  superviseur: 'Superviseur',
  paie: 'Responsable de paie',
  rh: 'Personnel (RH)',
  admin: 'Administrateur',
  dev: 'Développeur',
  owner: 'Propriétaire',
}
const ROLE_TONE: Record<Role, 'blue' | 'green' | 'amber' | 'slate'> = {
  agent: 'slate',
  validator: 'green',
  superviseur: 'blue',
  paie: 'slate',
  rh: 'blue',
  admin: 'amber',
  dev: 'amber',
  owner: 'amber',
}

const inputCls =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none'

/** Mot de passe lisible, facile à dicter au téléphone. */
function genererMotDePasse(): string {
  const mots = ['Atlas', 'Rabat', 'Cedre', 'Sahara', 'Tanger', 'Argan', 'Menara', 'Oasis']
  const mot = mots[Math.floor(Math.random() * mots.length)]
  const n = Math.floor(1000 + Math.random() * 9000)
  return `${mot}${n}`
}

export default function UsersPage() {
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const [adding, setAdding] = useState(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async (): Promise<AdminUser[]> => {
      const { data, error } = await supabase.rpc('admin_liste_utilisateurs')
      if (error) throw error
      return data as AdminUser[]
    },
  })

  const actifs = data?.filter((u) => u.actif) ?? []
  const inactifs = data?.filter((u) => !u.actif) ?? []

  /* LA CINQUIÈME LISTE (BLOC 134) : comptes bloqués après 5 essais, et
     comptes temporaires. Lus à part, chacun derrière son interrupteur. */
  const optBlocage = useOption('opt_blocage_essais')
  const optTemporaire = useOption('opt_compte_temporaire')
  const bloques = useQuery({
    queryKey: ['comptes-bloques'],
    enabled: optBlocage,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('comptes_bloques')
      if (error) return new Map<string, string>()
      return new Map(((data ?? []) as { user_id: string; bloque_le: string }[]).map((b) => [b.user_id, b.bloque_le]))
    },
  })
  const temporaires = useQuery({
    queryKey: ['comptes-temporaires'],
    enabled: optTemporaire,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('comptes_temporaires_liste')
      if (error) return new Map<string, string>()
      return new Map(((data ?? []) as { user_id: string; expire_le: string }[]).map((t) => [t.user_id, t.expire_le]))
    },
  })
  const optDesactiver = useOption('opt_desactiver_compte')
  const etats = { bloques: optBlocage ? bloques.data : undefined, temporaires: optTemporaire ? temporaires.data : undefined }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="mb-1 text-xl font-semibold text-slate-900">Utilisateurs</h1>
          <p className="text-sm text-slate-500">
            {data
              ? `${actifs.length} compte(s) actif(s)${inactifs.length ? ` · ${inactifs.length} désactivé(s)` : ''}`
              : 'Gérer les comptes et leurs accès'}
          </p>
        </div>
        <button
          onClick={() => setAdding(true)}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          + Ajouter un utilisateur
        </button>
      </div>

      {isLoading && <Spinner label="Chargement…" />}
      {error && <ErrorNote>Erreur : {error.message}</ErrorNote>}
      {data && data.length === 0 && <EmptyState>Aucun utilisateur.</EmptyState>}

      {actifs.length > 0 && <ListeComptes users={actifs} onEdit={setEditing} etats={etats} />}

      {inactifs.length > 0 && (
        <>
          <p className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Comptes désactivés
          </p>
          <ListeComptes users={inactifs} onEdit={setEditing} etats={etats} />
        </>
      )}

      {(adding || editing) && (
        <UserFormModal
          user={editing}
          bloqueLe={editing ? (etats.bloques?.get(editing.user_id) ?? null) : null}
          temporaire={optTemporaire ? (editing ? (temporaires.data?.get(editing.user_id) ?? '') : null) : null}
          optDesactiver={optDesactiver}
          onClose={() => {
            setAdding(false)
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

interface EtatsComptes { bloques?: Map<string, string>; temporaires?: Map<string, string> }

function ListeComptes({
  users,
  onEdit,
  etats,
}: {
  users: AdminUser[]
  onEdit: (u: AdminUser) => void
  etats: EtatsComptes
}) {
  const aujourdhui = new Date().toISOString().slice(0, 10)
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <ul className="divide-y divide-slate-100">
        {users.map((u) => (
          <li
            key={u.user_id}
            className={`flex items-center justify-between gap-3 px-4 py-3 ${u.actif ? '' : 'bg-slate-50'}`}
          >
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                <span className={u.actif ? '' : 'text-slate-500 line-through'}>{u.username}</span>
                <Chip tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Chip>
                {!u.actif && <Chip tone="red">Désactivé</Chip>}
                {etats.bloques?.has(u.user_id) && <Chip tone="red">Bloqué (5 essais)</Chip>}
                {etats.temporaires?.has(u.user_id) && (
                  <Chip tone="amber">
                    {etats.temporaires.get(u.user_id)! < aujourdhui ? 'Fermé le' : 'Temporaire, jusqu’au'}{' '}
                    {formatDateFr(etats.temporaires.get(u.user_id)!)}
                  </Chip>
                )}
              </p>
              <p className="truncate text-xs text-slate-500">
                {u.full_name || '—'} · créé le {formatDateFr(u.created_at.slice(0, 10))}
                {u.nb_pointages > 0 && ` · ${u.nb_pointages} pointage(s)`}
              </p>
            </div>
            <button
              onClick={() => onEdit(u)}
              className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Gérer
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function UserFormModal({ user, onClose, bloqueLe = null, temporaire = null, optDesactiver = false }: {
  user: AdminUser | null; onClose: () => void
  /** Bloqué après 5 essais (option) : depuis quand. */
  bloqueLe?: string | null
  /** Compte temporaire (option) : la date, '' sans date ; null quand l'option est éteinte. */
  temporaire?: string | null
  /** Désactiver un compte (option) : confirmation et sessions fermées. */
  optDesactiver?: boolean
}) {
  const queryClient = useQueryClient()
  const { profile } = useAuth()
  // Seuls le propriétaire et le développeur nomment à leur niveau.
  const [username, setUsername] = useState(user?.username ?? '')
  const [fullName, setFullName] = useState(user?.full_name ?? '')
  /* Par défaut l'utilisateur ordinaire, et non plus l'ancien compte
     terrain, qui n'est plus attribuable depuis le BLOC 82. */
  const [role, setRole] = useState<Role>(user?.role ?? 'validator')

  const rolesPossibles = useQuery({
    queryKey: ['roles-attribuables'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('roles_que_je_peux_donner')
      if (error) throw error
      return (data ?? []) as RoleAttribuable[]
    },
  })
  const [password, setPassword] = useState(user ? '' : genererMotDePasse())
  const [nouveauMdp, setNouveauMdp] = useState('')
  const [confirmeSuppression, setConfirmeSuppression] = useState(false)
  const [creeAvec, setCreeAvec] = useState<string | null>(null)
  // À la création, on choisit déjà ce que le compte pourra ouvrir.
  const [societesChoisies, setSocietesChoisies] = useState<string[]>([])

  const { data: societes } = useQuery({
    queryKey: ['societes-toutes'],
    enabled: !user,
    queryFn: async () => {
      const { data, error } = await supabase.from('companies').select('id, name').order('name')
      if (error) throw error
      return data as { id: string; name: string }[]
    },
  })

  const soiMeme = user?.user_id === profile?.user_id
  const invalider = () => queryClient.invalidateQueries({ queryKey: ['admin-users'] })

  const save = useMutation({
    mutationFn: async () => {
      if (user) {
        const { error } = await supabase.rpc('admin_modifier_utilisateur', {
          p_user_id: user.user_id,
          p_full_name: fullName,
          p_role: role,
          p_password: null,
        })
        if (error) throw error
      } else {
        if (!username.trim()) throw new Error("Le nom d'utilisateur est obligatoire.")
        if (password.length < 6) throw new Error('Mot de passe : 6 caractères minimum.')
        // Le compte et ses sociétés dans le même geste : créer d'abord
        // et rattacher ensuite laissait un instant où il voyait tout.
        const { error } = await supabase.rpc('admin_creer_utilisateur_avec_acces', {
          p_username: username,
          p_password: password,
          p_full_name: fullName,
          p_role: role,
          p_companies: role === 'admin' || societesChoisies.length === 0
            ? null : societesChoisies,
        })
        if (error) throw error
        setCreeAvec(password)
      }
    },
    onSuccess: () => {
      invalider()
      if (user) onClose()
    },
  })

  const reinitialiser = useMutation({
    mutationFn: async () => {
      if (nouveauMdp.length < 6) throw new Error('Mot de passe : 6 caractères minimum.')
      const { error } = await supabase.rpc('admin_reinitialiser_mot_de_passe', {
        p_user_id: user!.user_id,
        p_nouveau: nouveauMdp,
      })
      if (error) throw error
    },
    onSuccess: invalider,
  })

  const activer = useMutation({
    mutationFn: async (actif: boolean) => {
      const { error } = await supabase.rpc('admin_activer_utilisateur', {
        p_user_id: user!.user_id,
        p_actif: actif,
      })
      if (error) throw error
    },
    onSuccess: () => {
      invalider()
      onClose()
    },
  })

  const [finTemporaire, setFinTemporaire] = useState(temporaire ?? '')
  const debloquer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('debloquer_compte', { p_user: user!.user_id })
      if (error) throw error
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['comptes-bloques'] }); onClose() },
  })
  const poserTemporaire = useMutation({
    mutationFn: async (jusquau: string | null) => {
      const { error } = await supabase.rpc('admin_compte_temporaire', { p_user: user!.user_id, p_jusqu_au: jusquau })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['comptes-temporaires'] }),
  })
  /* DÉSACTIVER (option) : on demande, l'historique reste, et les sessions
     ouvertes du compte se ferment aussitôt. */
  const desactiver = async () => {
    if (!optDesactiver) { activer.mutate(false); return }
    const oui = await confirmer(
      `Désactiver « ${user!.username} » ? Le compte ne pourra plus se connecter et ses sessions ouvertes se ferment tout de suite. Ses pointages, notes et tout son historique restent ; vous pourrez le réactiver.`,
      { titre: 'Désactiver un compte', ok: 'Désactiver', danger: true })
    if (!oui) return
    activer.mutate(false, {
      onSuccess: () => { void supabase.rpc('admin_fermer_sessions', { p_user: user!.user_id }) },
    })
  }

  const supprimer = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('admin_supprimer_utilisateur', {
        p_user_id: user!.user_id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      invalider()
      onClose()
    },
  })

  const erreur = save.error ?? reinitialiser.error ?? activer.error ?? supprimer.error
    ?? debloquer.error ?? poserTemporaire.error

  // Écran affiché après la création : le mot de passe n'est visible qu'ici.
  if (creeAvec) {
    return (
      <Modal onClose={onClose} title="Compte créé">
        <p className="mb-4 text-sm text-slate-600">
          Notez ce mot de passe et communiquez-le à la personne :{' '}
          <strong>il ne pourra plus jamais être affiché.</strong>
        </p>
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
          <p className="text-xs text-emerald-800">{username}</p>
          <p className="select-all font-mono text-2xl font-bold tracking-wide text-emerald-900">
            {creeAvec}
          </p>
        </div>
        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
          >
            J’ai noté
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal onClose={onClose} title={user ? `${user.username}` : 'Ajouter un utilisateur'}>
      {!user && (
        <>
          <label className="mb-1 block text-sm font-medium text-slate-700">Nom d'utilisateur</label>
          <input
            type="text"
            value={username}
            autoCapitalize="none"
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ex. utilisateur1"
            className={`${inputCls} mb-4`}
          />
        </>
      )}

      <label className="mb-1 block text-sm font-medium text-slate-700">Nom complet</label>
      <input
        type="text"
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        className={`${inputCls} mb-4`}
      />

      <label className="mb-1 block text-sm font-medium text-slate-700">Rôle</label>
      <select
        value={role}
        onChange={(e) => setRole(e.target.value as Role)}
        className={`${inputCls} mb-4`}
      >
        {/* La base dit quels rôles ce compte-ci a le droit de donner :
            « Propriétaire » et « Développeur » n'arrivent qu'à ceux qui
            peuvent déjà les attribuer. */}
        {(rolesPossibles.data ?? []).map((r) => (
          <option key={r.role} value={r.role}>{r.libelle} — {r.aide}</option>
        ))}
      </select>

      {/* Une liste vide sans un mot ressemblerait à une panne de plus.
          Tant que le bloc n'est pas lancé, on dit lequel. */}
      {rolesPossibles.error && (
        <div className="mb-4">
          <ErrorNote>{messageErreur(rolesPossibles.error as Error)}</ErrorNote>
        </div>
      )}
      {!rolesPossibles.isLoading && !rolesPossibles.error
        && (rolesPossibles.data?.length ?? 0) === 0 && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Aucun rôle ne vous est proposé : votre compte n’a pas le droit d’en attribuer.
        </p>
      )}

      {/* Ce que le compte pourra ouvrir. Modifiable ensuite, par un
          administrateur, depuis cette même fenêtre. */}
      {!user && role !== 'admin' && role !== 'dev' && role !== 'owner' && (
        <div className="mb-4">
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Sociétés accessibles
          </label>
          <p className="mb-2 text-xs text-slate-500">
            Ce compte n’ouvrira que les sociétés cochées. Aucune case cochée veut dire
            toutes les sociétés.
          </p>
          <div className="grid max-h-48 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
            {(societes ?? []).map((c) => (
              <label key={c.id} className="flex items-center gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={societesChoisies.includes(c.id)}
                  onChange={() => setSocietesChoisies((l) =>
                    l.includes(c.id) ? l.filter((x) => x !== c.id) : [...l, c.id])}
                  className="size-4 shrink-0 rounded border-slate-300"
                />
                <span className="min-w-0 truncate">{c.name}</span>
              </label>
            ))}
            {(societes ?? []).length === 0 && (
              <span className="text-sm text-slate-400">Aucune société enregistrée.</span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {societesChoisies.length === 0
              ? 'Toutes les sociétés.'
              : `${societesChoisies.length} société(s) sur ${(societes ?? []).length}.`}
          </p>
        </div>
      )}

      {!user && (
        <>
          <label className="mb-1 block text-sm font-medium text-slate-700">Mot de passe</label>
          <div className="mb-1 flex gap-2">
            <input
              type="text"
              value={password}
              autoCapitalize="none"
              onChange={(e) => setPassword(e.target.value)}
              className={inputCls}
            />
            <button
              onClick={() => setPassword(genererMotDePasse())}
              className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Générer
            </button>
          </div>
          <p className="mb-5 text-xs text-slate-500">
            Il vous sera affiché une dernière fois après la création. Notez-le.
          </p>
        </>
      )}

      {/* --- Actions sur un compte existant --- */}
      {user && (
        <div className="mt-2 space-y-4 border-t border-slate-100 pt-4">
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">Mot de passe</p>
            <p className="mb-2 text-xs text-slate-500">
              Les mots de passe sont chiffrés : <strong>personne ne peut les lire</strong>, pas
              même vous. Si la personne a oublié le sien, définissez-en un nouveau et
              communiquez-le-lui.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={nouveauMdp}
                autoCapitalize="none"
                onChange={(e) => setNouveauMdp(e.target.value)}
                placeholder="nouveau mot de passe"
                className={inputCls}
              />
              <button
                onClick={() => setNouveauMdp(genererMotDePasse())}
                className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Générer
              </button>
              <button
                onClick={() => reinitialiser.mutate()}
                disabled={reinitialiser.isPending || nouveauMdp.length < 6}
                className="shrink-0 rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                {reinitialiser.isPending ? '…' : 'Définir'}
              </button>
            </div>
            {reinitialiser.isSuccess && (
              <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                Nouveau mot de passe de <strong>{user.username}</strong> :{' '}
                <span className="select-all font-mono font-bold">{nouveauMdp}</span>
              </p>
            )}
          </div>

          {bloqueLe && (
            <div data-testid="compte-bloque" className="rounded-xl border border-red-200 bg-red-50 p-3">
              <p className="text-sm font-medium text-red-800">
                Bloqué après 5 mauvais mots de passe, le {formatDateFr(bloqueLe.slice(0, 10))}.
              </p>
              <p className="mt-0.5 text-xs text-red-700">
                Si ce n’est pas la personne elle-même qui s’est trompée, changez aussi son mot de passe.
              </p>
              <button onClick={() => debloquer.mutate()} disabled={debloquer.isPending}
                className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
                Débloquer le compte
              </button>
            </div>
          )}

          {temporaire !== null && !soiMeme && (
            <div data-testid="compte-temporaire">
              <p className="mb-1 text-sm font-medium text-slate-700">Compte temporaire</p>
              <p className="mb-2 text-xs text-slate-500">
                Le compte se ferme tout seul après ce jour, à minuit. Pratique pour un stagiaire.
              </p>
              <div className="flex flex-wrap gap-2">
                <input type="date" value={finTemporaire} onChange={(e) => setFinTemporaire(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <button onClick={() => poserTemporaire.mutate(finTemporaire || null)}
                  disabled={poserTemporaire.isPending || finTemporaire === (temporaire ?? '')}
                  className="rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
                  {finTemporaire ? 'Fermer à cette date' : 'Sans date de fin'}
                </button>
                {temporaire && (
                  <button onClick={() => { setFinTemporaire(''); poserTemporaire.mutate(null) }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600">
                    Retirer la date
                  </button>
                )}
              </div>
              {poserTemporaire.isSuccess && (
                <p className="mt-2 text-xs text-emerald-700">
                  {poserTemporaire.variables ? `Le compte se fermera après le ${formatDateFr(poserTemporaire.variables)}.` : 'Le compte n’a plus de date de fin.'}
                </p>
              )}
            </div>
          )}

          {/* Un compte n'ouvre que les sociétés qu'on lui confie. Sauf
              l'administrateur, qui tient le groupe entier. */}
          {user.role !== 'admin' && <AccesSocietes userId={user.user_id} />}

          {!soiMeme && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              {user.actif ? (
                <button
                  onClick={() => void desactiver()}
                  disabled={activer.isPending}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                >
                  Désactiver le compte
                </button>
              ) : (
                <button
                  onClick={() => activer.mutate(true)}
                  disabled={activer.isPending}
                  className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                >
                  Réactiver le compte
                </button>
              )}

              {user.supprimable ? (
                confirmeSuppression ? (
                  <button
                    onClick={() => supprimer.mutate()}
                    disabled={supprimer.isPending}
                    className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {supprimer.isPending ? '…' : 'Confirmer la suppression'}
                  </button>
                ) : (
                  <button
                    onClick={() => setConfirmeSuppression(true)}
                    className="rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Supprimer définitivement
                  </button>
                )
              ) : (
                <span className="text-xs text-slate-500">
                  Suppression impossible : ce compte a {user.nb_pointages} pointage(s) à son nom.
                  Désactivez-le pour lui retirer l’accès sans effacer l’historique.
                </span>
              )}
            </div>
          )}
          {soiMeme && (
            <p className="border-t border-slate-100 pt-4 text-xs text-slate-500">
              C’est votre propre compte : vous ne pouvez ni le désactiver ni le supprimer.
            </p>
          )}
        </div>
      )}

      {erreur && (
        <div className="mt-4">
          <ErrorNote>{erreur.message}</ErrorNote>
        </div>
      )}

      <div className="mt-6 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
        >
          Fermer
        </button>
        <button
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {save.isPending ? 'Enregistrement…' : user ? 'Enregistrer' : 'Créer le compte'}
        </button>
      </div>
    </Modal>
  )
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="modale fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-5 text-lg font-semibold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  )
}
