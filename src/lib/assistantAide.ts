/**
 * L'ASSISTANT — « COMMENT ON FAIT ? » (option « Aide du logiciel »).
 *
 * Une petite foire aux questions écrite à la main, d'après les écrans
 * tels qu'ils sont (menu de Layout.tsx, routes de App.tsx, boutons des
 * pages). Chaque réponse : quelques étapes, et un bouton qui ouvre le
 * bon écran. Aucune lecture en base, rien ne sort du serveur.
 *
 * Fichier pur : les essais le chargent seul (supabase/tests/assistant.test.mjs).
 */
import type { UserRole } from './types'
import { normaliser, proche } from './assistant.ts'

export interface Procedure {
  cle: string
  titre: string
  /** Les mots qui la désignent ; le premier groupe doit être présent (au moins un mot). */
  mots: string[]
  /** Des mots qui la départagent d'une autre (comptent en plus). */
  bonus?: string[]
  etapes: string[]
  /** La route à ouvrir (après /c/<société>/). */
  route: string
  bouton: string
  /** Vide : ouvert à tous. */
  roles: UserRole[]
}

export const PROCEDURES: Procedure[] = [
  {
    cle: 'sortir', titre: 'Sortir un agent',
    mots: ['sortir', 'sort', 'sortie', 'depart', 'partir', 'quitter', 'demission', 'licencier', 'solde', 'quitte'],
    etapes: [
      'Menu « Sortie », fenêtre « Sorties ».',
      '« Préparer un départ » : choisissez l’agent et la date de sortie.',
      'Le reçu pour solde de tout compte et la démission se remplissent seuls ; la sortie se valide au dernier jour.',
      'Plus vite : dans la grille du Pointage, cliquez la case du dernier jour, puis « Sortie… » > « Le sortir ».',
    ],
    route: 'sortie?vue=sorties', bouton: 'Ouvrir Sortie', roles: ['validator', 'paie', 'rh', 'admin'],
  },
  {
    cle: 'ajouter', titre: 'Ajouter un employé',
    mots: ['ajouter', 'ajoute', 'nouvel', 'nouveau', 'creer', 'cree', 'embaucher', 'recruter', 'inscrire', 'enregistrer'],
    bonus: ['employe', 'agent', 'salarie', 'personne'],
    etapes: [
      'Menu « Employés ».',
      '« + Ajouter un employé ».',
      'Remplissez la fiche : nom, C.I.N., site, salaire, mode de paiement…',
      '« Ajouter » en bas de la fiche.',
    ],
    route: 'employes', bouton: 'Ouvrir Employés', roles: ['validator', 'admin', 'rh'],
  },
  {
    cle: 'pointer', titre: 'Pointer un mois',
    mots: ['pointer', 'pointe', 'pointage', 'grille', 'lettre', 'case', 'cases', 'marquer', 'remplir'],
    etapes: [
      'Menu « Pointage », puis ouvrez le site.',
      'Cliquez une case : le menu propose X, XX, RT, R, M, C, A.',
      'Pour recopier : posez le curseur sur une case remplie et tirez le petit carré en bas à droite, comme dans Excel.',
      'Ou demandez-moi : « mettre Karim absent aujourd’hui ».',
    ],
    route: 'validation', bouton: 'Ouvrir le Pointage', roles: ['validator', 'admin', 'rh'],
  },
  {
    cle: 'valider', titre: 'Valider le mois',
    mots: ['valider', 'valide', 'validation', 'cloturer', 'cloture', 'clore', 'fermer', 'verrouiller'],
    bonus: ['mois', 'pointage', 'paie'],
    etapes: [
      'Menu « Pointage » > « Valider un mois → ».',
      'Choisissez le mois, lisez le résumé, puis « Valider le pointage de … ».',
      'Ensuite, dans « Paie », l’administrateur clique « Valider le mois ».',
    ],
    route: 'validation', bouton: 'Ouvrir le Pointage', roles: ['validator', 'admin'],
  },
  {
    cle: 'recus', titre: 'Imprimer les reçus d’espèces',
    mots: ['recus', 'recu', 'especes', 'espece', 'cash', 'liquide'],
    etapes: [
      'Menu « Paie », choisissez le mois (et le site si besoin).',
      'Dans le groupe « Espèces », bouton « Reçus ».',
      'Pour les remplaçants : menu « Remplaçants » > « Reçus d’espèces ».',
    ],
    route: 'paie', bouton: 'Ouvrir la Paie', roles: ['paie', 'admin', 'validator'],
  },
  {
    cle: 'virement', titre: 'Sortir l’ordre de virement',
    mots: ['ordre', 'virement', 'virements', 'banque', 'transfer', 'vire'],
    etapes: [
      'Menu « Paie », choisissez le mois.',
      'Dans le groupe « Virement », bouton « Ordre de virement ».',
      'Choisissez le compte si la société a deux banques, puis PDF ou Excel.',
    ],
    route: 'paie', bouton: 'Ouvrir la Paie', roles: ['paie', 'admin', 'validator'],
  },
  {
    cle: 'bulletin', titre: 'Établir un bulletin de paie',
    mots: ['bulletin', 'bulletins', 'payslip', 'payslips'],
    etapes: [
      'Menu « Bulletins de paie », choisissez le mois.',
      'Sur la ligne de l’agent, « Établir le bulletin ».',
      'Pour d’autres chiffres (avance, montant ajouté), le bouton à côté.',
    ],
    route: 'bulletins', bouton: 'Ouvrir les bulletins', roles: ['paie', 'admin', 'validator'],
  },
  {
    cle: 'remplacant', titre: 'Ajouter un remplaçant',
    mots: ['remplacant', 'remplacants', 'joker', 'jokers', 'remplacer', 'remplacement'],
    bonus: ['ajouter', 'nouveau', 'absent'],
    etapes: [
      'Menu « Remplaçants ».',
      '« + Remplaçant » pour une nouvelle personne, ou « Ajouter un employé existant ».',
      'Pour couvrir un absent : dans la grille, cliquez sa case A et choisissez le remplaçant.',
    ],
    route: 'remplacants', bouton: 'Ouvrir Remplaçants', roles: ['validator', 'admin'],
  },
  {
    cle: 'site', titre: 'Changer un agent de site',
    mots: ['changer', 'change', 'muter', 'mutation', 'deplacer', 'transferer', 'affecter', 'bouger'],
    bonus: ['site', 'annexe', 'chantier'],
    etapes: [
      'Menu « Employés », ouvrez la fiche de l’agent.',
      'Choisissez le nouveau site (et l’annexe).',
      '« Enregistrer » : ses journées passées restent sur l’ancien site.',
    ],
    route: 'employes', bouton: 'Ouvrir Employés', roles: ['validator', 'admin', 'rh'],
  },
  {
    cle: 'ferie', titre: 'Déclarer un jour férié',
    mots: ['ferie', 'feries', 'fete', 'holiday', 'declarer'],
    etapes: [
      'Menu « Jours fériés ».',
      '« Déclarer un férié » : le nom, la date, pour qui.',
      'F est posé à tous ; ceux qui travaillent ce jour-là passent en XF.',
    ],
    route: 'feries', bouton: 'Ouvrir les jours fériés', roles: ['admin'],
  },
  {
    cle: 'conge', titre: 'Faire une demande de congé',
    mots: ['conge', 'conges', 'vacances', 'leave'],
    etapes: [
      'Menu « Demandes ».',
      '« Nouvelle demande de congé » : l’agent et les dates.',
      'L’administrateur l’approuve ; le compteur se suit dans « Suivi des congés ».',
    ],
    route: 'demandes', bouton: 'Ouvrir les demandes', roles: ['validator', 'admin', 'rh'],
  },
  {
    cle: 'documents', titre: 'Préparer un document RH',
    mots: ['document', 'documents', 'attestation', 'avertissement', 'modele', 'lettre', 'certificat', 'blame'],
    etapes: [
      'Menu « Documents RH », choisissez le modèle.',
      'Choisissez l’agent : sa fiche remplit le document.',
      'Complétez les zones jaunes, puis « Établir » (impression ou Word).',
      'Ou demandez-moi : « prépare une attestation de travail pour Karim ».',
    ],
    route: 'documents', bouton: 'Ouvrir les documents RH', roles: [],
  },
]

/** La procédure qui répond le mieux à « comment … ? », ou null. */
export function trouverProcedure(sujet: string): Procedure | null {
  const mots = normaliser(sujet).split(' ').filter((m) => m.length >= 3)
  let meilleure: Procedure | null = null
  let score = 0
  for (const p of PROCEDURES) {
    const principaux = mots.filter((m) => proche(m, p.mots)).length
    if (principaux === 0) continue
    const s = principaux * 2 + mots.filter((m) => proche(m, p.bonus ?? [])).length
    if (s > score) { meilleure = p; score = s }
  }
  return meilleure
}
