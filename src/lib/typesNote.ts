/**
 * LES SEPT TYPES DE NOTE, ET CE QUE CHACUN DEMANDE.
 *
 * Une note n'est pas un pense-bête : c'est l'enregistrement d'un geste
 * qui a eu lieu — quelqu'un a démissionné, quelqu'un remplace quelqu'un,
 * un solde légalisé est arrivé au bureau. Chaque geste appelle les mêmes
 * deux ou trois renseignements, toujours les mêmes, et c'est pour cela
 * qu'ils ont leur place plutôt qu'une phrase à écrire.
 *
 * « agent » : qui est concerné.
 * « remplacant » : qui tient le poste à sa place — un poste vide est un
 *   poste perdu, et c'est la question qui suit tout départ.
 * « legalisations » : les deux cases d'une démission, celles qui
 *   bloquent un dossier tant qu'elles manquent.
 * « date » : le jour où cela prend effet.
 */
export interface TypeNote {
  cle: string
  libelle: string
  /** Ce que la ligne annonce, en un mot, dans sa pastille. */
  court: string
  couleur: string
  /** Ce que le formulaire demande en plus du texte libre. */
  agent: boolean
  remplacant: boolean
  legalisations: boolean
  date: boolean
  /** Le mot qui précède la date dans la ligne : « sortie le », « depuis le »… */
  motDate?: string
}

export const TYPES_NOTE: TypeNote[] = [
  {
    cle: 'remplacement',
    libelle: 'Remplacement',
    court: 'Remplacement',
    couleur: 'bg-amber-100 text-amber-900',
    agent: true, remplacant: true, legalisations: false, date: true,
    motDate: 'le',
  },
  {
    cle: 'demission',
    libelle: 'Démission',
    court: 'Démission',
    couleur: 'bg-red-100 text-red-900',
    agent: true, remplacant: false, legalisations: true, date: true,
    motDate: 'le',
  },
  {
    cle: 'sortie',
    libelle: 'Sortie',
    court: 'Sortie',
    couleur: 'bg-slate-200 text-slate-800',
    agent: true, remplacant: true, legalisations: false, date: true,
    motDate: 'sortie le',
  },
  {
    cle: 'solde_legalise',
    libelle: 'Réception du solde de compte légalisé',
    court: 'Solde légalisé',
    couleur: 'bg-emerald-100 text-emerald-900',
    agent: true, remplacant: false, legalisations: false, date: true,
    motDate: 'reçu le',
  },
  {
    cle: 'nouvel_agent',
    libelle: 'Nouvel agent ajouté',
    court: 'Nouvel agent',
    couleur: 'bg-sky-100 text-sky-900',
    agent: true, remplacant: false, legalisations: false, date: true,
    motDate: 'depuis le',
  },
  {
    cle: 'malade',
    libelle: 'Agent malade',
    court: 'Maladie',
    couleur: 'bg-violet-100 text-violet-900',
    agent: true, remplacant: true, legalisations: false, date: true,
    motDate: 'depuis le',
  },
  {
    cle: 'conge',
    libelle: 'Agent en congé',
    court: 'Congé',
    couleur: 'bg-teal-100 text-teal-900',
    agent: true, remplacant: true, legalisations: false, date: true,
    motDate: 'depuis le',
  },
]

export function typeNoteDe(cle: string | null): TypeNote | null {
  if (!cle) return null
  return TYPES_NOTE.find((t) => t.cle === cle) ?? null
}
