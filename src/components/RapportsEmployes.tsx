import { formatDateFr } from '../lib/dates'
import { useOption } from '../lib/options'
import { aCorriger, etatCin, joursAvant } from '../lib/rapportsEmployes'
import type { Employee } from '../lib/types'
import ListeControlePrint from './ListeControlePrint'

interface Props {
  employes: Employee[]
  entreprise: string
  nomSite: (id: string) => string
  onClose: () => void
}

const fichier = (debut: string, entreprise: string) => `${debut}_${entreprise.replace(/\s+/g, '_')}`

/**
 * RAPPORT « À CORRIGER » (option) : les agents en poste dont la fiche a
 * un trou ou une erreur, et pour chacun ce qu'il faut reprendre. Rangés
 * par site, puis par nom.
 */
export function RapportACorrigerPrint({ employes, entreprise, nomSite, onClose }: Props) {
  const verifs = {
    cin: useOption('opt_cin_format'),
    cnss: useOption('opt_cnss_verifie'),
    telephone: useOption('opt_telephone_verifie'),
    rib: useOption('opt_rib_verifie'),
    cinValidite: useOption('opt_cin_validite'),
  }
  const lignes = employes
    .map((e) => ({ e, quoi: aCorriger(e, verifs) }))
    .filter((l) => l.quoi.length > 0)
    .sort((a, b) =>
      nomSite(a.e.site_id).localeCompare(nomSite(b.e.site_id), 'fr')
      || a.e.nom_prenom.localeCompare(b.e.nom_prenom, 'fr'))

  return (
    <ListeControlePrint
      testId="rapport-a-corriger"
      entreprise={entreprise}
      titre="Fiches à corriger"
      compte={`${lignes.length} agent(s) à corriger sur ${employes.length} en poste`}
      colonnes={['Nom', 'C.I.N.', 'Site', 'À corriger']}
      lignes={lignes.map(({ e, quoi }) => ({
        cle: e.id,
        cellules: [
          e.nom_prenom,
          e.cin || '—',
          nomSite(e.site_id),
          quoi.map((q) => <div key={q}>{q}</div>),
        ],
      }))}
      nomFichier={fichier('A_corriger', entreprise)}
      onClose={onClose}
    />
  )
}

/** Les C.I.N. déjà expirées ou qui expirent dans les 60 jours. */
const DELAI_CIN = 60

/**
 * LISTE DES C.I.N. QUI EXPIRENT (option) : les agents en poste dont la
 * C.I.N. a expiré ou expire dans les 60 jours, la plus proche d'abord.
 */
export function ListeCinPrint({ employes, entreprise, nomSite, onClose }: Props) {
  const lignes = employes
    .filter((e) => e.cin_valide_jusqu_au)
    .map((e) => ({ e, jours: joursAvant(e.cin_valide_jusqu_au!) }))
    .filter((l) => l.jours <= DELAI_CIN)
    .sort((a, b) => a.jours - b.jours || a.e.nom_prenom.localeCompare(b.e.nom_prenom, 'fr'))
  const expirees = lignes.filter((l) => l.jours < 0).length

  return (
    <ListeControlePrint
      testId="liste-cin"
      entreprise={entreprise}
      titre="C.I.N. qui expirent"
      compte={`${lignes.length} agent(s) — ${expirees} expirée(s), ${lignes.length - expirees} dans les ${DELAI_CIN} jours`}
      colonnes={['Nom', 'C.I.N.', 'Site', 'Téléphone', 'Date de validité', 'État']}
      lignes={lignes.map(({ e, jours }) => ({
        cle: e.id,
        cellules: [
          e.nom_prenom,
          e.cin || '—',
          nomSite(e.site_id),
          <span key="tel" className="whitespace-nowrap">{e.telephone || '—'}</span>,
          <span key="date" className="whitespace-nowrap">{formatDateFr(e.cin_valide_jusqu_au!)}</span>,
          <span key="etat" className={`whitespace-nowrap ${jours < 0 ? 'font-bold' : ''}`}>{etatCin(jours)}</span>,
        ],
      }))}
      nomFichier={fichier('CIN_qui_expirent', entreprise)}
      onClose={onClose}
    />
  )
}
