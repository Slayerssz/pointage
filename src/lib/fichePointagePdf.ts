import { MOIS_FR } from './dates'
import { enteteDe } from './entetes'
import { chargerImage } from './chargerImage'
import {
  joursDeLaLigne, joursDuMois, lettreDuJour, mentionPeriode, rangerLignes,
  type LigneFiche,
} from './fichePointage'

/**
 * LA FICHE DE POINTAGE DU MOIS, TRACÉE — PAS PHOTOGRAPHIÉE.
 *
 * Elle reprend le papier que le groupe utilise déjà : le logo en haut à
 * gauche, le titre au milieu, le tableau des agents, et en bas le cadre
 * des remarques et le « contrôlé par ». Ce qui change, c'est qu'elle
 * couvre le MOIS entier au lieu d'une seule journée — une colonne par
 * jour, vide, à remplir au stylo.
 *
 * Trois choses sont volontairement laissées en blanc, parce qu'elles
 * s'écrivent à la main au poste : l'heure de passage, la signature de
 * l'agent (c'est la case du jour), et tout le cadre du superviseur.
 */

/** La page A4 à l'italienne : trente et une colonnes n'entrent pas autrement. */
const MARGE = 8
const LARGEUR_PAGE = 297
const HAUTEUR_PAGE = 210

/** Les colonnes de gauche, avant la grille des jours. */
const COL_NUM = 8
const COL_NOM = 48
const COL_PERIODE = 13
/** Et celle de droite, pour un mot du superviseur sur la ligne même. */
const COL_OBS = 18

const LIGNE_H = 7.4
/** Ce qu'il faut garder en bas pour le cadre des remarques. */
const PIED = 34

export interface FichePourPdf {
  societe: string
  sitePrincipal: string | null
  annexe: string
  annee: number
  mois: number
  lignes: LigneFiche[]
}

/** Largeur d'une colonne de jour, pour le mois donné. */
export function largeurJour(annee: number, mois: number): number {
  const n = joursDuMois(annee, mois)
  const dispo = LARGEUR_PAGE - 2 * MARGE - COL_NUM - COL_NOM - COL_PERIODE - COL_OBS
  return dispo / n
}

export async function dessinerFichePointage(fiches: FichePourPdf[]) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })

  let premiere = true
  for (const fiche of fiches) {
    const rangees = rangerLignes(fiche.lignes)
    const n = joursDuMois(fiche.annee, fiche.mois)
    const lj = largeurJour(fiche.annee, fiche.mois)

    // Un logo chargé une fois par société, s'il y en a un.
    const entete = enteteDe(fiche.societe)
    // chargerImage rend les octets en data URL : jsPDF ne va rien
    // chercher sur le réseau lui-même.
    const logo = entete.logo ? await chargerImage(entete.logo) : null

    // De quoi tenir sur une page ; au-delà, on enchaîne les pages avec
    // le même en-tête — le papier se lit pareil.
    const parPage = Math.max(
      1, Math.floor((HAUTEUR_PAGE - MARGE - PIED - 46) / LIGNE_H),
    )
    const pages = Math.max(1, Math.ceil(rangees.length / parPage))

    for (let p = 0; p < pages; p++) {
      if (!premiere) doc.addPage()
      premiere = false
      const tranche = rangees.slice(p * parPage, (p + 1) * parPage)
      let y = enTete(doc, fiche, logo, pages > 1 ? `${p + 1}/${pages}` : null)
      y = grille(doc, fiche, tranche, y, n, lj)
      pied(doc, y)
    }
  }

  return doc
}

/** Le haut de la feuille : logo, titre, société, site et mois. */
function enTete(
  doc: import('jspdf').jsPDF,
  fiche: FichePourPdf,
  logo: string | null,
  pagination: string | null,
): number {
  if (logo) {
    // Le rapport du logo est inconnu ici : on borne la boîte et jsPDF
    // s'y adapte. Une image absente ne fait pas échouer la fiche.
    try { doc.addImage(logo, 'PNG', MARGE, MARGE, 30, 13) } catch { /* sans logo */ }
  }

  doc.setFont('helvetica', 'bold').setFontSize(14)
  doc.text('FICHE DE POINTAGE MENSUELLE', LARGEUR_PAGE / 2, MARGE + 6, { align: 'center' })

  doc.setFont('helvetica', 'normal').setFontSize(10)
  const lieu = [fiche.sitePrincipal, fiche.annexe]
    .filter((x) => x && x.trim()).join(' — ')
  doc.text(lieu.toUpperCase(), LARGEUR_PAGE / 2, MARGE + 12, { align: 'center' })

  doc.setFont('helvetica', 'bold').setFontSize(11)
  doc.text(
    `${MOIS_FR[fiche.mois - 1].toUpperCase()} ${fiche.annee}`,
    LARGEUR_PAGE - MARGE, MARGE + 6, { align: 'right' },
  )
  doc.setFont('helvetica', 'normal').setFontSize(8.5)
  doc.text(fiche.societe.toUpperCase(), LARGEUR_PAGE - MARGE, MARGE + 11, { align: 'right' })
  if (pagination) {
    doc.text(`page ${pagination}`, LARGEUR_PAGE - MARGE, MARGE + 15, { align: 'right' })
  }

  // Ce que les lettres veulent dire, pour qui remplit au stylo.
  doc.setFontSize(7.5).setTextColor(90)
  doc.text(
    'À remplir au stylo — X présent · XX deux gardes · RT repos travaillé · R repos · '
    + 'A absent · M maladie · C congé. Cases barrées : hors période.',
    MARGE, MARGE + 19,
  )
  doc.setTextColor(0)

  return MARGE + 22
}

/** Le tableau : l'en-tête des jours, puis une ligne par personne. */
function grille(
  doc: import('jspdf').jsPDF,
  fiche: FichePourPdf,
  rangees: LigneFiche[],
  yDepart: number,
  n: number,
  lj: number,
): number {
  const x0 = MARGE
  const xJours = x0 + COL_NUM + COL_NOM + COL_PERIODE
  const xObs = xJours + n * lj
  const xFin = xObs + COL_OBS
  let y = yDepart

  // ── L'en-tête : deux bandes, la lettre du jour puis son numéro.
  const hEntete = 9
  doc.setFillColor(238, 240, 243)
  doc.rect(x0, y, xFin - x0, hEntete, 'F')
  doc.setDrawColor(60).setLineWidth(0.3)
  doc.rect(x0, y, xFin - x0, hEntete)

  doc.setFont('helvetica', 'bold').setFontSize(8)
  doc.text('N°', x0 + COL_NUM / 2, y + 6, { align: 'center' })
  doc.text('NOM & PRÉNOM', x0 + COL_NUM + 2, y + 6)
  // « PÉRIODE » ne tient pas dans treize millimètres à huit points :
  // il mordait sur la première colonne de jour.
  doc.setFontSize(6.5)
  doc.text('PÉRIODE', x0 + COL_NUM + COL_NOM + COL_PERIODE / 2, y + 6, { align: 'center' })
  doc.text('REMARQUE', xObs + COL_OBS / 2, y + 6, { align: 'center' })
  doc.setFontSize(8)

  doc.setFontSize(6)
  for (let j = 1; j <= n; j++) {
    const x = xJours + (j - 1) * lj
    doc.setFont('helvetica', 'normal')
    doc.text(lettreDuJour(fiche.annee, fiche.mois, j), x + lj / 2, y + 3.5,
             { align: 'center' })
    doc.setFont('helvetica', 'bold')
    doc.text(String(j), x + lj / 2, y + 7.5, { align: 'center' })
  }
  // Les filets verticaux de l'en-tête
  doc.setLineWidth(0.1).setDrawColor(130)
  for (let j = 0; j <= n; j++) {
    const x = xJours + j * lj
    doc.line(x, y, x, y + hEntete)
  }
  doc.setDrawColor(60).setLineWidth(0.3)
  for (const x of [x0 + COL_NUM, x0 + COL_NUM + COL_NOM, xJours, xObs]) {
    doc.line(x, y, x, y + hEntete)
  }
  y += hEntete

  // ── Les lignes
  rangees.forEach((ligne, i) => {
    const estJoker = ligne.ligne_type !== 'agent'
    const jours = joursDeLaLigne(ligne, fiche.annee, fiche.mois)
    const mention = mentionPeriode(ligne, fiche.annee, fiche.mois)

    if (i % 2 === 1) {
      doc.setFillColor(248, 249, 250)
      doc.rect(x0, y, xFin - x0, LIGNE_H, 'F')
    }

    doc.setDrawColor(60).setLineWidth(0.2)
    doc.rect(x0, y, xFin - x0, LIGNE_H)

    doc.setTextColor(0).setFont('helvetica', 'normal').setFontSize(8)
    doc.text(String(i + 1), x0 + COL_NUM / 2, y + 5, { align: 'center' })

    // Le nom, et sous lui ce qui le précise : la période quand elle est
    // partielle, et « remplace X » pour un joker.
    const nom = ligne.nom_prenom.length > 30
      ? ligne.nom_prenom.slice(0, 29) + '…' : ligne.nom_prenom
    const precision = [
      estJoker ? `remplaçant${ligne.remplace ? ` de ${ligne.remplace}` : ''}` : null,
      mention || null,
    ].filter(Boolean).join(' · ')

    if (precision) {
      doc.setFontSize(7.6)
      doc.text(nom, x0 + COL_NUM + 2, y + 3.4)
      doc.setFontSize(5.6).setTextColor(100)
      const court = precision.length > 46 ? precision.slice(0, 45) + '…' : precision
      doc.text(court, x0 + COL_NUM + 2, y + 6.4)
      doc.setTextColor(0)
    } else {
      doc.setFontSize(8)
      doc.text(nom, x0 + COL_NUM + 2, y + 5)
    }

    // La période (jour / nuit) se remplit au stylo : la qualification
    // n'en dit rien de sûr, et une case fausse est pire qu'une case vide.
    doc.setFontSize(7)

    // Les cases du mois
    for (let j = 0; j < n; j++) {
      const x = xJours + j * lj
      if (!jours[j]) {
        // Hors période : grisée et barrée.
        doc.setFillColor(226, 228, 231)
        doc.rect(x, y, lj, LIGNE_H, 'F')
        doc.setDrawColor(150).setLineWidth(0.15)
        doc.line(x + 0.6, y + LIGNE_H - 0.6, x + lj - 0.6, y + 0.6)
      }
      doc.setDrawColor(150).setLineWidth(0.1)
      doc.line(x, y, x, y + LIGNE_H)
    }

    doc.setDrawColor(60).setLineWidth(0.3)
    for (const x of [x0 + COL_NUM, x0 + COL_NUM + COL_NOM, xJours, xObs]) {
      doc.line(x, y, x, y + LIGNE_H)
    }

    y += LIGNE_H
  })

  return y
}

/** Le bas : le cadre des remarques et le contrôleur, tous deux au stylo. */
function pied(doc: import('jspdf').jsPDF, yApresTableau: number) {
  const y = Math.max(yApresTableau + 6, HAUTEUR_PAGE - PIED)
  const largeurCadre = 150

  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(0)
  doc.text('REMARQUES DU SUPERVISEUR', MARGE + 2, y + 4)
  doc.setDrawColor(60).setLineWidth(0.3)
  doc.rect(MARGE, y, largeurCadre, 24)
  // Des lignes d'écriture : on écrit droit sans y penser.
  doc.setDrawColor(200).setLineWidth(0.1)
  for (const dy of [11, 17, 23]) {
    doc.line(MARGE + 2, y + dy, MARGE + largeurCadre - 2, y + dy)
  }

  const xDroite = MARGE + largeurCadre + 10
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(0)
  doc.text('Contrôlé par :', xDroite, y + 6)
  doc.setDrawColor(120).setLineWidth(0.2)
  doc.line(xDroite + 24, y + 6.5, LARGEUR_PAGE - MARGE, y + 6.5)
  doc.text('Date :', xDroite, y + 14)
  doc.line(xDroite + 24, y + 14.5, LARGEUR_PAGE - MARGE, y + 14.5)
  doc.text('Signature & cachet :', xDroite, y + 22)
  doc.line(xDroite + 34, y + 22.5, LARGEUR_PAGE - MARGE, y + 22.5)
}

/** Enregistre le fichier. Un nom qui dit le site et le mois. */
export async function enregistrerFichePointagePdf(
  fiches: FichePourPdf[],
  nomFichier: string,
) {
  const doc = await dessinerFichePointage(fiches)
  doc.save(`${nomFichier}.pdf`)
}
