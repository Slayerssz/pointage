import { suivre } from './travailEnCours'
import type { SheetData } from 'write-excel-file/browser'
import { supabase } from './supabase'
import { lireTout } from './pagination'
import { MOIS_FR } from './dates'
import { gardeSymbole } from './gardes'

/**
 * LA SAUVEGARDE DU MOIS, EN EXCEL (option « Sauvegarde Excel »).
 *
 * À la validation d'un mois, un classeur part sur l'ordinateur : la paie
 * du mois, ligne par ligne, et le pointage, agent par agent et jour par
 * jour. C'est la copie qu'on range dans le dossier Google Drive du mois.
 *
 * Pourquoi pas directement dans Drive ? Écrire dans le Drive de la
 * société demande que le logiciel ait un accès Google à son nom — un
 * compte et une clé qu'on n'ajoute pas sans le décider. Le fichier
 * téléchargé, lui, ne demande rien : on le glisse dans le dossier, ou
 * le dossier Drive de l'ordinateur le synchronise tout seul.
 *
 * Elle ne change rien : elle ne fait que LIRE ce qui vient d'être validé.
 */
interface LignePaieSauvegarde {
  employee_id: string
  matricule: number | null
  nom_prenom: string
  site_nom: string | null
  mode_paiement: string | null
  jours_payes: number | null
  heures_effectuees: number | null
  heures_sup: number | null
  salaire_brut: number | null
  retenue_cnss: number | null
  retenue_amo: number | null
  prime: number | null
  retenue_dette: number | null
  autres_retenues: number | null
  net_a_payer: number | null
}

const ENTETE = { fontWeight: 'bold', backgroundColor: '#E2E8F0', align: 'center', wrap: true } as const
const MONTANT = { type: Number, format: '#,##0.00' } as const

function nombre(v: number | null | undefined) {
  return v == null ? undefined : Number(v)
}

async function sauvegarderMoisExcelBrut(opts: {
  companyId: string
  entreprise: string
  annee: number
  mois: number
}): Promise<{ lignes: number; agents: number }> {
  const { companyId, entreprise, annee, mois } = opts
  const debut = `${annee}-${String(mois).padStart(2, '0')}-01`
  const nbJours = new Date(annee, mois, 0).getDate()
  const fin = `${annee}-${String(mois).padStart(2, '0')}-${String(nbJours).padStart(2, '0')}`

  const { data: periode, error: e1 } = await supabase.from('periodes_paie')
    .select('id').eq('company_id', companyId).eq('annee', annee).eq('mois', mois).maybeSingle()
  if (e1) throw e1

  const lignes = periode
    ? await lireTout<LignePaieSauvegarde>((de, a) => supabase.from('lignes_paie')
        .select('employee_id, matricule, nom_prenom, site_nom, mode_paiement, jours_payes, '
          + 'heures_effectuees, heures_sup, salaire_brut, retenue_cnss, retenue_amo, prime, '
          + 'retenue_dette, autres_retenues, net_a_payer')
        .eq('periode_id', (periode as { id: string }).id)
        .order('nom_prenom').order('employee_id').range(de, a)
        .then((r) => r as unknown as { data: LignePaieSauvegarde[] | null;
                                       error: { message: string } | null }))
    : []

  const pointages = await lireTout<{ employee_id: string; pointed_on: string;
    type_garde: string | null; status: string }>((de, a) => supabase.from('pointages')
      .select('employee_id, pointed_on, type_garde, status')
      .eq('company_id', companyId).gte('pointed_on', debut).lte('pointed_on', fin)
      .neq('status', 'refused')
      .order('employee_id').order('pointed_on').range(de, a))

  // Les agents pointés qui n'ont pas de ligne de paie : on va chercher leur nom.
  const connus = new Map(lignes.map((l) => [l.employee_id, l]))
  const manquants = [...new Set(pointages.map((p) => p.employee_id))].filter((id) => !connus.has(id))
  const autres = new Map<string, { nom_prenom: string; matricule: number | null }>()
  for (let i = 0; i < manquants.length; i += 200) {
    const { data, error } = await supabase.from('employees')
      .select('id, nom_prenom, matricule').in('id', manquants.slice(i, i + 200))
    if (error) throw error
    for (const e of (data ?? []) as { id: string; nom_prenom: string; matricule: number | null }[]) {
      autres.set(e.id, e)
    }
  }

  // ── La paie
  const paie: SheetData = [[
    'Matricule', 'Nom et prénom', 'Site', 'Mode', 'Jours payés', 'Heures', 'Heures sup.',
    'Brut', 'C.N.S.S.', 'A.M.O.', 'Prime', 'Dette', 'Autres retenues', 'Net à payer',
  ].map((v) => ({ value: v, ...ENTETE }))]
  for (const l of lignes) {
    paie.push([
      { type: Number, value: nombre(l.matricule) },
      { type: String, value: l.nom_prenom },
      { type: String, value: l.site_nom ?? undefined },
      { type: String, value: l.mode_paiement ?? undefined },
      { type: Number, value: nombre(l.jours_payes) },
      { type: Number, value: nombre(l.heures_effectuees) },
      { type: Number, value: nombre(l.heures_sup) },
      { ...MONTANT, value: nombre(l.salaire_brut) },
      { ...MONTANT, value: nombre(l.retenue_cnss) },
      { ...MONTANT, value: nombre(l.retenue_amo) },
      { ...MONTANT, value: nombre(l.prime) },
      { ...MONTANT, value: nombre(l.retenue_dette) },
      { ...MONTANT, value: nombre(l.autres_retenues) },
      { ...MONTANT, value: nombre(l.net_a_payer), fontWeight: 'bold' },
    ])
  }

  // ── Le pointage : une ligne par agent, une colonne par jour
  const parAgent = new Map<string, Map<number, string>>()
  for (const p of pointages) {
    if (!parAgent.has(p.employee_id)) parAgent.set(p.employee_id, new Map())
    const lettre = p.status === 'validated' ? gardeSymbole(p.type_garde) : '!'
    parAgent.get(p.employee_id)!.set(Number(p.pointed_on.slice(8, 10)), lettre)
  }
  const ordre = [...parAgent.keys()].sort((a, b) => {
    const na = connus.get(a)?.nom_prenom ?? autres.get(a)?.nom_prenom ?? ''
    const nb = connus.get(b)?.nom_prenom ?? autres.get(b)?.nom_prenom ?? ''
    return na.localeCompare(nb, 'fr')
  })
  const jours = Array.from({ length: nbJours }, (_, i) => i + 1)
  const grille: SheetData = [[
    { value: 'Matricule', ...ENTETE }, { value: 'Nom et prénom', ...ENTETE },
    { value: 'Site', ...ENTETE },
    ...jours.map((j) => ({ value: String(j), ...ENTETE })),
  ]]
  for (const id of ordre) {
    const qui = connus.get(id) ?? autres.get(id)
    const cases = parAgent.get(id)!
    grille.push([
      { type: Number, value: nombre(qui?.matricule) },
      { type: String, value: qui?.nom_prenom ?? '?' },
      { type: String, value: connus.get(id)?.site_nom ?? undefined },
      ...jours.map((j) => ({ type: String, value: cases.get(j) ?? '', align: 'center' as const })),
    ])
  }

  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const nom = `Sauvegarde_${entreprise.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}`
    + `_${MOIS_FR[mois - 1]}-${annee}.xlsx`
  await writeXlsxFile([
    { data: paie, sheet: 'Paie',
      columns: [{ width: 10 }, { width: 32 }, { width: 22 }, { width: 8 }, { width: 10 },
                { width: 10 }, { width: 10 }, { width: 12 }, { width: 11 }, { width: 11 },
                { width: 10 }, { width: 10 }, { width: 12 }, { width: 13 }] },
    { data: grille, sheet: 'Pointage',
      columns: [{ width: 10 }, { width: 32 }, { width: 22 }, ...jours.map(() => ({ width: 4 }))] },
  ]).toFile(nom)
  // IDÉE 236 de l'assistant : la date de la dernière sauvegarde faite sur ce poste.
  try { localStorage.setItem('pointage:derniere-sauvegarde', new Date().toISOString()) } catch { /* plein */ }
  return { lignes: lignes.length, agents: ordre.length }
}

/** Compté par la barre de progression (option, liste 6). */
export const sauvegarderMoisExcel = (...args: Parameters<typeof sauvegarderMoisExcelBrut>) => suivre(sauvegarderMoisExcelBrut(...args))
