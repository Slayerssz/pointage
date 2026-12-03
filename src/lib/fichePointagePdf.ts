import { enteteDe } from './entetes'
import { chargerImage } from './chargerImage'
import { jourEnToutesLettres, lignesDuJour, type LigneFiche } from './fichePointage'

/**
 * LA FICHE DE CONTRÔLE DU JOUR, TRACÉE — PAS PHOTOGRAPHIÉE.
 *
 * Une feuille par jour et par site, vierge, qu'on affiche au poste et
 * que le superviseur remplit au stylo : l'heure de passage, la
 * signature de l'agent, sa remarque s'il en a une. En fin de mois il
 * en rapporte trente ou trente et une.
 *
 * Elle est donc dessinée pour la main, pas pour l'écran : portrait,
 * colonnes larges, lignes hautes. Tout ce qui se remplit est laissé en
 * blanc — on n'imprime jamais ce que le logiciel croit savoir de la
 * journée, puisque c'est justement ce que la feuille va constater.
 *
 * Ce qu'elle porte, en revanche, est juste à la seconde où on
 * l'imprime : qui travaille ce jour-là sur ce site. Un agent entré le
 * 15 n'est pas sur la feuille du 14 ; un agent sorti le 14 n'est pas
 * sur celle du 15 ; le remplaçant n'y est que les jours qu'il a tenus.
 */

const MARGE = 10
const LARGEUR_PAGE = 210
const HAUTEUR_PAGE = 297

/** Les colonnes, dans l'ordre du papier du groupe. Total : 190 mm. */
const COLONNES = [
  { cle: 'num', titre: 'N°', largeur: 10 },
  { cle: 'nom', titre: 'NOM & PRÉNOM', largeur: 46 },
  { cle: 'site', titre: 'SITE / ANNEXE', largeur: 34 },
  { cle: 'periode', titre: 'PÉRIODE', largeur: 16 },
  { cle: 'heure', titre: 'HEURE', largeur: 16 },
  { cle: 'signature', titre: 'SIGNATURE', largeur: 30 },
  // Pas « remarque » : un nom. Celui de qui a tenu le poste à la place
  // de l'agent attendu. C'est ce que le superviseur écrit en pratique,
  // et c'est ce qu'on relit en fin de mois.
  { cle: 'remplace', titre: 'REMPLACÉ PAR', largeur: 38 },
] as const

/** Haut pour la main : on écrit mal dans six millimètres. */
export const LIGNE_H = 10
/** Ce qu'on garde en bas pour le cadre du superviseur. */
const PIED = 42
/** Ce que prend l'en-tête de page. */
const ENTETE_H = 32

export interface FicheDuJour {
  societe: string
  sitePrincipal: string | null
  annexe: string
  /** Le jour, en ISO. */
  jour: string
  lignes: LigneFiche[]
}

/** Combien de lignes tiennent sur une page. */
export function lignesParPage(): number {
  return Math.max(1, Math.floor((HAUTEUR_PAGE - MARGE - PIED - ENTETE_H) / LIGNE_H))
}

export async function dessinerFichesDuJour(fiches: FicheDuJour[]) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  // Un logo par société, chargé une seule fois.
  const logos = new Map<string, string | null>()
  for (const f of fiches) {
    if (logos.has(f.societe)) continue
    const entete = enteteDe(f.societe)
    logos.set(f.societe, entete.logo ? await chargerImage(entete.logo) : null)
  }

  let premiere = true
  for (const fiche of fiches) {
    const duJour = lignesDuJour(fiche.lignes, fiche.jour)
    const parPage = lignesParPage()
    const pages = Math.max(1, Math.ceil(duJour.length / parPage))

    for (let p = 0; p < pages; p++) {
      if (!premiere) doc.addPage()
      premiere = false
      const tranche = duJour.slice(p * parPage, (p + 1) * parPage)
      const y = enTete(doc, fiche, logos.get(fiche.societe) ?? null,
                       pages > 1 ? `${p + 1}/${pages}` : null)
      const bas = tableau(doc, tranche, y, p * parPage)
      pied(doc, bas)
    }
  }

  return doc
}

function enTete(
  doc: import('jspdf').jsPDF,
  fiche: FicheDuJour,
  logo: string | null,
  pagination: string | null,
): number {
  if (logo) {
    try { doc.addImage(logo, 'PNG', MARGE, MARGE - 2, 28, 12) } catch { /* sans logo */ }
  }

  doc.setFont('helvetica', 'bold').setFontSize(13)
  doc.text('FICHE DE CONTRÔLE QUOTIDIEN DES AGENTS',
           LARGEUR_PAGE / 2, MARGE + 4, { align: 'center' })

  doc.setFont('helvetica', 'normal').setFontSize(10)
  const lieu = [fiche.sitePrincipal, fiche.annexe].filter((x) => x && x.trim()).join(' — ')
  doc.text(lieu.toUpperCase(), LARGEUR_PAGE / 2, MARGE + 10, { align: 'center' })

  // La date en toutes lettres : c'est elle qu'on cherche dans une pile
  // de trente feuilles.
  doc.setFont('helvetica', 'bold').setFontSize(11)
  doc.text(jourEnToutesLettres(fiche.jour), LARGEUR_PAGE / 2, MARGE + 17,
           { align: 'center' })

  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(90)
  doc.text(fiche.societe.toUpperCase(), LARGEUR_PAGE - MARGE, MARGE + 2, { align: 'right' })
  if (pagination) {
    doc.text(`page ${pagination}`, LARGEUR_PAGE - MARGE, MARGE + 7, { align: 'right' })
  }
  doc.setTextColor(0)

  return MARGE + ENTETE_H - 10
}

function tableau(
  doc: import('jspdf').jsPDF,
  lignes: LigneFiche[],
  yDepart: number,
  decalage: number,
): number {
  const x0 = MARGE
  let y = yDepart

  // ── L'en-tête du tableau
  const hEntete = 8
  doc.setFillColor(238, 240, 243)
  doc.rect(x0, y, 190, hEntete, 'F')
  doc.setDrawColor(40).setLineWidth(0.4)
  doc.rect(x0, y, 190, hEntete)

  doc.setFont('helvetica', 'bold').setFontSize(7.5)
  let x = x0
  for (const c of COLONNES) {
    doc.text(c.titre, x + c.largeur / 2, y + 5.3, { align: 'center' })
    if (x > x0) doc.line(x, y, x, y + hEntete)
    x += c.largeur
  }
  y += hEntete

  // ── Les lignes, hautes et vides
  lignes.forEach((ligne, i) => {
    const joker = ligne.ligne_type !== 'agent'
    doc.setDrawColor(40).setLineWidth(0.3)
    doc.rect(x0, y, 190, LIGNE_H)

    let xc = x0
    for (const c of COLONNES) {
      if (xc > x0) {
        doc.setLineWidth(0.3)
        doc.line(xc, y, xc, y + LIGNE_H)
      }
      xc += c.largeur
    }

    doc.setFont('helvetica', 'normal').setTextColor(0).setFontSize(9)
    doc.text(String(decalage + i + 1), x0 + COLONNES[0].largeur / 2, y + 7,
             { align: 'center' })

    // Le nom, et sous lui ce qui le précise.
    const xNom = x0 + COLONNES[0].largeur + 2
    const nom = ligne.nom_prenom.length > 32
      ? ligne.nom_prenom.slice(0, 31) + '…' : ligne.nom_prenom
    if (joker) {
      doc.setFontSize(8.5)
      doc.text(nom, xNom, y + 5)
      doc.setFontSize(6).setTextColor(110)
      doc.text(`remplaçant${ligne.remplace ? ` de ${ligne.remplace}` : ''}`.slice(0, 40),
               xNom, y + 8.6)
      doc.setTextColor(0)
    } else {
      doc.setFontSize(9)
      doc.text(nom, xNom, y + 7)
    }

    doc.setFontSize(8).setTextColor(60)
    const xSite = x0 + COLONNES[0].largeur + COLONNES[1].largeur + 2
    doc.text((ligne.annexe ?? '').slice(0, 22), xSite, y + 7)
    doc.setTextColor(0)

    // PÉRIODE, HEURE, SIGNATURE, REMARQUE restent vides : c'est la
    // feuille qui les recueille, au stylo.
    y += LIGNE_H
  })

  // On remplit la page de lignes vierges : il en arrive toujours un
  // qu'on n'attendait pas, et un formulaire à moitié vide invite à
  // écrire dans la marge.
  while (y + LIGNE_H <= HAUTEUR_PAGE - PIED - 4) {
    doc.setDrawColor(150).setLineWidth(0.2)
    doc.rect(x0, y, 190, LIGNE_H)
    let xc = x0
    for (const c of COLONNES) {
      if (xc > x0) doc.line(xc, y, xc, y + LIGNE_H)
      xc += c.largeur
    }
    y += LIGNE_H
  }

  return y
}

function pied(doc: import('jspdf').jsPDF, yApres: number) {
  const y = Math.max(yApres + 8, HAUTEUR_PAGE - PIED)

  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(0)
  doc.text('REMARQUE GÉNÉRALE', MARGE + 2, y + 5)
  doc.setDrawColor(40).setLineWidth(0.3)
  doc.rect(MARGE, y, 110, 30)
  doc.setDrawColor(205).setLineWidth(0.1)
  for (const dy of [12, 19, 26]) doc.line(MARGE + 2, y + dy, MARGE + 108, y + dy)

  // Le superviseur signe : son nom, sa signature, et de la place.
  const xD = MARGE + 118
  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(0)
  doc.text('CONTRÔLÉ PAR', xD + 36, y + 5, { align: 'center' })
  doc.setDrawColor(40).setLineWidth(0.3)
  doc.rect(xD, y, 72, 30)
  doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(70)
  doc.text('Nom :', xD + 2, y + 12)
  doc.text('Signature :', xD + 2, y + 20)
  doc.setDrawColor(205).setLineWidth(0.1)
  doc.line(xD + 14, y + 12.5, xD + 70, y + 12.5)
  doc.setTextColor(0)
}

export async function enregistrerFichesDuJourPdf(
  fiches: FicheDuJour[],
  nomFichier: string,
) {
  const doc = await dessinerFichesDuJour(fiches)
  doc.save(`${nomFichier}.pdf`)
}
