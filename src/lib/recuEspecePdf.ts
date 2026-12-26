/**
 * LE REÇU D'ESPÈCES — le talon que l'employé signe en prenant son argent.
 *
 * Reproduit le talon papier du groupe : la société, le numéro de reçu, les
 * quatre renseignements, la date, et le cadre de signature. Trois talons
 * par feuille A4, séparés par un trait de découpe — on imprime, on coupe,
 * on distribue.
 *
 * Tracé au millimètre plutôt que photographié : c'est une pièce
 * comptable, elle doit sortir nette et identique à chaque fois.
 */

import { societeDe } from './societes'


const P = { l: 210, h: 297 }
/** Quatre talons par page. */
const PAR_PAGE = 4
const HAUTEUR = P.h / PAR_PAGE
const MARGE = 14

const n2 = (v: number | string | null | undefined) =>
  v == null ? '' : Number(v)
    .toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    // Les polices du PDF ignorent l'espace fine insécable : elle sortirait
    // en barre oblique.
    .replace(/[  \s]/g, ' ')

/**
 * Le numéro du reçu : N07-2026003, soit le mois, l'année, et le rang de
 * l'employé dans le mois. Établi d'après le matricule, donc stable :
 * réimprimer un talon lui redonne son numéro.
 */
export function numeroRecu(annee: number, mois: number, rang: number): string {
  return `N${String(mois).padStart(2, '0')}-${annee}${String(rang).padStart(3, '0')}`
}

export async function dessinerRecusEspece(opts: {
  lignes: LigneRecu[]
  entreprise: string
  modeleDocument?: string | null
  annee: number
  mois: number
  jsPDFModule?: { jsPDF: new (o: object) => unknown }
  /** MENTION DUPLICATA (liste 8) : les talons déjà imprimés, par leur identifiant. */
  duplicata?: Set<string>
}) {
  const { jsPDF } = opts.jsPDFModule ?? (await import('jspdf'))
  const { entreprise, annee, mois } = opts
  const societe = societeDe(entreprise, opts.modeleDocument)
  const nomSociete = (societe?.raisonSociale ?? entreprise).toUpperCase()

  // Le rang suit le matricule : un talon réimprimé garde son numéro.
  const lignes = [...opts.lignes].sort(
    (a, b) => (a.matricule ?? 1e9) - (b.matricule ?? 1e9) ||
              a.nom_prenom.localeCompare(b.nom_prenom, 'fr'),
  )

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc: any = new (jsPDF as any)({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  doc.setLineWidth(0.3)

  // La date du talon : le dernier jour du mois payé.
  const dernier = new Date(annee, mois, 0)
  const dateTexte = dernier.toLocaleDateString('fr-FR')

  const texte = (t: string, x: number, y: number, o: {
    gras?: boolean; taille?: number; aligne?: 'left' | 'right' | 'center'
  } = {}) => {
    doc.setFont('helvetica', o.gras ? 'bold' : 'normal')
    doc.setFontSize(o.taille ?? 10)
    doc.text(t, x, y, o.aligne ? { align: o.aligne } : undefined)
  }

  lignes.forEach((l, i) => {
    const place = i % PAR_PAGE
    if (i > 0 && place === 0) doc.addPage('a4', 'portrait')

    const haut = place * HAUTEUR
    const x = MARGE
    let y = haut + 12

    // Le trait de découpe, entre deux talons.
    if (place > 0) {
      doc.setLineDashPattern([2, 1.6], 0)
      doc.setDrawColor(150)
      doc.line(6, haut, P.l - 6, haut)
      doc.setLineDashPattern([], 0)
      doc.setDrawColor(0)
    }

    // La date en tête, sur la même ligne que la société.
    texte(nomSociete, x, y, { gras: true, taille: 13 })
    texte(dateTexte, P.l - MARGE, y, { taille: 10, aligne: 'right' })
    y += 6
    texte(`Reçu ${numeroRecu(annee, mois, i + 1)}`, x, y, { gras: true, taille: 11 })
    if (opts.duplicata?.has(l.id)) {
      doc.setTextColor(185, 28, 28)
      texte('DUPLICATA', x + 62, y, { gras: true, taille: 12 })
      doc.setTextColor(0, 0, 0)
    }
    y += 8

    // Le cadre de signature commence à la hauteur du premier renseignement :
    // sur la même ligne, pas en dessous.
    const cadreL = 52
    const cadreH = 22
    const cadreX = P.l - MARGE - cadreL
    const cadreY = y - 4
    texte('SIGNATURE', cadreX + cadreL / 2, cadreY - 2, { taille: 9, aligne: 'center' })
    doc.roundedRect(cadreX, cadreY, cadreL, cadreH, 2, 2)

    const lieu = lieuDuRecu(l)
    const champs: [string, string][] = [
      ['Nom Prenom :', l.nom_prenom.toUpperCase()],
      ['Matricul :', l.matricule != null ? String(l.matricule) : '—'],
      ['Site :', lieu.site],
      ...(lieu.annexe ? [['Annexe :', lieu.annexe] as [string, string]] : []),
      ['Salaire Net :', n2(l.net_a_payer)],
    ]
    for (const [label, valeur] of champs) {
      texte(label, x, y, { taille: 9.5 })
      texte(valeur, x + 32, y, { taille: 9.5 })
      y += 5.8
    }

  })

  return doc
}

export async function enregistrerRecusEspecePdf(opts: {
  lignes: LigneRecu[]
  entreprise: string
  modeleDocument?: string | null
  annee: number
  mois: number
  nomFichier: string
  duplicata?: Set<string>
}): Promise<void> {
  const doc = await dessinerRecusEspece(opts)
  doc.save(opts.nomFichier.endsWith('.pdf') ? opts.nomFichier : `${opts.nomFichier}.pdf`)
}

/**
 * CE QU'IL FAUT POUR UN REÇU : un nom, un lieu, un montant.
 *
 * Et non une ligne de paie entière. Le remplaçant n'en a pas — il
 * n'est pas sur les livres — mais il touche ses journées en espèces et
 * signe le même talon que les autres.
 */
export interface LigneRecu {
  id: string
  nom_prenom: string
  matricule: number | null
  site_nom: string | null
  site_principal_nom?: string | null
  net_a_payer: number
}

/**
 * LE LIEU, SUR DEUX LIGNES : le site, puis l'annexe en dessous.
 *
 * Le reçu se classe par site et se retrouve par annexe. Les deux ne
 * tiennent pas sur une ligne sans qu'on finisse par n'en lire qu'une.
 * Une annexe sans site principal occupe la ligne « Site » à elle seule :
 * elle est son propre lieu, inutile de la répéter.
 */
export function lieuDuRecu(l: Pick<LigneRecu, 'site_nom' | 'site_principal_nom'>) {
  const annexe = (l.site_nom ?? '').trim()
  const principal = (l.site_principal_nom ?? '').trim()
  if (!principal) return { site: (annexe || '—').toUpperCase(), annexe: null as string | null }
  if (!annexe || annexe.toUpperCase() === principal.toUpperCase()) {
    return { site: principal.toUpperCase(), annexe: null as string | null }
  }
  return { site: principal.toUpperCase(), annexe: annexe.toUpperCase() }
}
