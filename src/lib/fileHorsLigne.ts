/**
 * LA FILE DU POINTAGE HORS LIGNE (option « Pointage hors ligne »).
 *
 * Sur un poste de garde, le réseau tombe. Le superviseur continue de
 * taper Présent, Absent : chaque saisie attend ici, dans le téléphone,
 * et part dès que la connexion revient — dans l'ordre où elle a été
 * faite, pour que la dernière lettre tapée soit bien celle qui reste.
 *
 * LA FILE EST AU NOM DU COMPTE. Un téléphone qui passe d'un superviseur
 * à l'autre n'envoie jamais les saisies du premier sous le nom du
 * second : chacun n'a que les siennes.
 *
 * Ce fichier ne dépend de rien : les essais le chargent seul.
 */
export interface SaisieEnAttente {
  /** Un identifiant, pour retirer exactement celle qui est partie. */
  id: string
  site: string
  jour: string
  employee: string
  type: string
  remarque: string | null
  /** Quand elle a été tapée (ISO). */
  le: string
}

export interface Rangement {
  getItem(cle: string): string | null
  setItem(cle: string, valeur: string): void
  removeItem(cle: string): void
}

const cleDe = (compte: string) => `pointage-hors-ligne:${compte}`

export function lireFile(compte: string, r: Rangement = localStorage): SaisieEnAttente[] {
  try {
    const brut = r.getItem(cleDe(compte))
    const lu = brut ? JSON.parse(brut) : []
    return Array.isArray(lu) ? lu.filter((s) => s && s.site && s.employee && s.type) : []
  } catch {
    return []
  }
}

function ecrire(compte: string, file: SaisieEnAttente[], r: Rangement) {
  if (file.length === 0) r.removeItem(cleDe(compte))
  else r.setItem(cleDe(compte), JSON.stringify(file))
}

/**
 * Ajoute une saisie. Une saisie plus ancienne sur la MÊME case (même
 * site, même jour, même agent) est remplacée : seule la dernière lettre
 * compte, inutile d'envoyer les trois tâtonnements.
 */
export function ajouterALaFile(
  compte: string, s: Omit<SaisieEnAttente, 'id' | 'le'>, r: Rangement = localStorage,
): SaisieEnAttente {
  const nouvelle: SaisieEnAttente = {
    ...s,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    le: new Date().toISOString(),
  }
  const file = lireFile(compte, r).filter((x) =>
    !(x.site === s.site && x.jour === s.jour && x.employee === s.employee))
  file.push(nouvelle)
  ecrire(compte, file, r)
  return nouvelle
}

export function retirerDeLaFile(compte: string, id: string, r: Rangement = localStorage) {
  ecrire(compte, lireFile(compte, r).filter((x) => x.id !== id), r)
}

/** Vrai quand l'échec vient du réseau, et non d'un refus de la base. */
export function estErreurReseau(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const m = String((e as { message?: string } | null)?.message ?? e ?? '')
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|internet/i.test(m)
}

/**
 * Envoie la file, dans l'ordre. S'arrête au premier échec de RÉSEAU
 * (on réessaiera) ; une saisie que la base REFUSE (fiche déjà soumise,
 * site retiré) est sortie de la file et rendue dans « refusees », pour
 * qu'on le dise — la garder la ferait refuser à chaque tentative.
 */
export async function envoyerLaFile(
  compte: string,
  envoyer: (s: SaisieEnAttente) => Promise<void>,
  r: Rangement = localStorage,
): Promise<{ envoyees: number; refusees: { saisie: SaisieEnAttente; motif: string }[];
             reste: number }> {
  let envoyees = 0
  const refusees: { saisie: SaisieEnAttente; motif: string }[] = []
  for (const s of lireFile(compte, r)) {
    try {
      await envoyer(s)
      retirerDeLaFile(compte, s.id, r)
      envoyees++
    } catch (e) {
      if (estErreurReseau(e)) break
      retirerDeLaFile(compte, s.id, r)
      refusees.push({ saisie: s, motif: String((e as Error)?.message ?? e) })
    }
  }
  return { envoyees, refusees, reste: lireFile(compte, r).length }
}

/** Le jour à Casablanca, calculé sur le téléphone quand le serveur ne répond pas. */
export function jourDeCasablancaLocal(maintenant: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(maintenant)
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('year')}-${v('month')}-${v('day')}`
}
