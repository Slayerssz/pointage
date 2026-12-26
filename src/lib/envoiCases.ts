import type { QueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { DayPointage } from './queries'

/**
 * L'ENVOI DES CASES DU POINTAGE (listes 6 et 7, BLOC 135).
 *
 * Trois options, chacune éteinte par défaut dans ce fichier ; éteintes
 * toutes trois, le menu de la case fait comme avant (il attend la base).
 *
 *  - 422 « Case changée sans attendre » : la lettre paraît tout de suite
 *    dans la grille, l'envoi part derrière ; en cas de refus, la grille se
 *    relit et la case est entourée de rouge.
 *  - 423 « Clics rapides envoyés ensemble » : les cases changées à moins de
 *    0,4 s d'intervalle partent en un seul appel (marquer_plusieurs, qui
 *    fait marquer_present case par case : mêmes règles, même résultat).
 *  - 333 « Reprise après coupure » : sans internet, la case attend sur le
 *    poste (au nom du compte) et part toute seule au retour du réseau.
 *
 * La base reste seule juge : rien n'est écrit sans passer par elle.
 */
export interface CaseAEnvoyer { employee: string; date: string; type: string }
export interface OptionsEnvoi { immediate: boolean; groupes: boolean; reprise: boolean; compte: string }

const CLES_POINTAGE = ['pointages-des-annexes', 'site-week-pointages', 'site-pointages']
const cleAttente = (compte: string) => `pointage-bureau-attente:${compte}`

/** Les cases refusées par la base, entourées de rouge dans la grille (clé « agent|jour »). */
export const casesEnEchec = new Set<string>()
const abonnes = new Set<() => void>()
const prevenir = () => abonnes.forEach((f) => f())
export function abonnerEnvoi(f: () => void) { abonnes.add(f); return () => { abonnes.delete(f) } }

export function lireAttente(compte: string): CaseAEnvoyer[] {
  try { const l = JSON.parse(localStorage.getItem(cleAttente(compte)) ?? '[]'); return Array.isArray(l) ? l : [] }
  catch { return [] }
}
function ecrireAttente(compte: string, l: CaseAEnvoyer[]) {
  // Une case déjà en attente est remplacée : seule la dernière lettre compte.
  const parCase = new Map(l.map((c) => [`${c.employee}|${c.date}`, c]))
  const liste = [...parCase.values()]
  if (liste.length) localStorage.setItem(cleAttente(compte), JSON.stringify(liste))
  else localStorage.removeItem(cleAttente(compte))
  prevenir()
}

const estCoupure = (e: unknown) => !navigator.onLine
  || /Failed to fetch|NetworkError|Load failed|network/i.test(String((e as { message?: string })?.message ?? e))

/** La lettre posée tout de suite dans les grilles ouvertes (422). */
function poserDansLaGrille(qc: QueryClient, c: CaseAEnvoyer) {
  for (const [cle, carte] of qc.getQueriesData<Map<string, Map<string, DayPointage>>>({ queryKey: ['pointages-des-annexes'] })) {
    if (!(carte instanceof Map)) continue
    const jours = carte.get(c.employee)
    if (!jours) continue
    const avant = jours.get(c.date)
    const suivant = new Map(carte)
    const j2 = new Map(jours)
    j2.set(c.date, { ...(avant ?? { id: `local-${c.employee}-${c.date}`, employee_id: c.employee, photo_path: null,
      pointed_at: new Date().toISOString(), pointed_on: c.date, conge_id: null }),
      status: 'validated', type_garde: c.type } as DayPointage)
    suivant.set(c.employee, j2)
    qc.setQueryData(cle, suivant)
  }
}

function relire(qc: QueryClient) {
  for (const cle of CLES_POINTAGE) void qc.invalidateQueries({ queryKey: [cle] })
  void qc.invalidateQueries({ queryKey: ['periode-du-mois'] })
}

let file: { c: CaseAEnvoyer; ok: () => void; ko: (e: Error) => void }[] = []
let minuteur: ReturnType<typeof setTimeout> | null = null

async function envoyerLot(lot: CaseAEnvoyer[], groupes: boolean): Promise<(string | null)[]> {
  if (groupes && lot.length > 1) {
    const { data, error } = await supabase.rpc('marquer_plusieurs', { p_cases: lot })
    if (error) throw error
    const refus = (data ?? []) as { i: number; message: string }[]
    return lot.map((_, i) => refus.find((r) => r.i === i)?.message ?? null)
  }
  const res: (string | null)[] = []
  for (const c of lot) {
    const { error } = await supabase.rpc('marquer_present', { p_employee_id: c.employee, p_date: c.date, p_type: c.type })
    if (error && estCoupure(error)) throw error
    res.push(error?.message ?? null)
  }
  return res
}

/**
 * Envoie une case. Résout quand la base l'a prise (ou qu'elle attend le
 * retour du réseau), rejette si la base la refuse.
 */
export function envoyerCase(qc: QueryClient, c: CaseAEnvoyer, o: OptionsEnvoi): Promise<void> {
  casesEnEchec.delete(`${c.employee}|${c.date}`)
  if (o.immediate) poserDansLaGrille(qc, c)
  if (o.reprise && !navigator.onLine) {
    ecrireAttente(o.compte, [...lireAttente(o.compte), c])
    return Promise.resolve()
  }
  return new Promise<void>((ok, ko) => {
    file.push({ c, ok, ko })
    if (minuteur) clearTimeout(minuteur)
    minuteur = setTimeout(() => {
      minuteur = null
      const lot = file
      file = []
      envoyerLot(lot.map((x) => x.c), o.groupes)
        .then((res) => {
          res.forEach((m, i) => {
            if (m) { casesEnEchec.add(`${lot[i].c.employee}|${lot[i].c.date}`); lot[i].ko(new Error(m)) }
            else lot[i].ok()
          })
          prevenir()
          relire(qc)
        })
        .catch((e) => {
          if (o.reprise && estCoupure(e)) {
            ecrireAttente(o.compte, [...lireAttente(o.compte), ...lot.map((x) => x.c)])
            lot.forEach((x) => x.ok())
            return
          }
          lot.forEach((x) => { casesEnEchec.add(`${x.c.employee}|${x.c.date}`); x.ko(e as Error) })
          prevenir()
          relire(qc)
        })
    }, o.groupes ? 400 : 0)
  })
}

/** Au retour d'internet, les cases en attente partent dans l'ordre (333). */
let enVidage = false
export async function viderAttente(qc: QueryClient, compte: string, groupes: boolean): Promise<number> {
  const l = lireAttente(compte)
  if (!l.length || !navigator.onLine || enVidage) return 0
  enVidage = true
  try {
    const res = await envoyerLot(l, groupes)
    res.forEach((m, i) => { if (m) casesEnEchec.add(`${l[i].employee}|${l[i].date}`) })
    ecrireAttente(compte, [])
    relire(qc)
    return l.length
  } catch {
    return 0
  } finally {
    enVidage = false
  }
}
