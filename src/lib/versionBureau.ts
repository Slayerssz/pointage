/**
 * L'APPLICATION DE BUREAU TROP ANCIENNE EST BLOQUÉE (21 décembre 2026).
 *
 * Demande d'AYOUB : une ancienne version de l'application de bureau ne
 * doit plus pouvoir ouvrir Pointage ; elle affiche à la place « Une
 * nouvelle version de l'application est disponible » avec le lien pour
 * l'installer. Le navigateur, le téléphone et l'application installée
 * depuis le navigateur (PWA) ne sont JAMAIS bloqués : seule l'enveloppe
 * de bureau (Tauri) l'est.
 *
 * Comment on reconnaît l'enveloppe : Tauri pose __TAURI_INTERNALS__ dans
 * toute page qu'il ouvre ; depuis la 1.0.2, l'enveloppe pose aussi
 * __POINTAGE_BUREAU__ = { version }. Les versions 1.0.0 et 1.0.1 n'ont
 * pas ce second repère : elles sont donc bloquées.
 *
 * DEPUIS LE 22 DÉCEMBRE 2026, ON NE FORCE PLUS (demande d'AYOUB) : une
 * mise à jour qui tombe au milieu d'un pointage fait faire des erreurs.
 * main.tsx n'arrête plus que l'état « obsolete » (1.0.0 et 1.0.1, qui
 * n'ont aucune mise à jour automatique) ; une 1.0.2 ou plus sous le
 * minimum (« obsolete-maj-auto ») passe, et sa mise à jour lui est
 * proposée par l'avis en bas à gauche. Ne pas monter
 * VERSION_BUREAU_MINIMALE pour forcer une version.
 */
export const VERSION_BUREAU_MINIMALE = '1.0.2'

const DEPOT = 'https://github.com/Slayerssz/pointage/releases/latest/download'
export const LIEN_WINDOWS = `${DEPOT}/Pointage-Windows.exe`
export const LIEN_MAC = `${DEPOT}/Pointage-Mac.dmg`
/** Passer à true dès qu'une version Mac (.dmg) est publiée : tant qu'il
 *  n'y en a pas, une ancienne application Mac n'est pas bloquée (elle
 *  n'aurait rien à télécharger). */
export const MAC_PUBLIE = false

/** Compare deux numéros « 1.0.2 » : négatif, zéro ou positif. */
export function comparerVersions(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0)
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

export type EtatBureau =
  | 'navigateur'       // site, téléphone, PWA : jamais bloqué
  | 'a-jour'           // application de bureau assez récente
  | 'obsolete'         // 1.0.0 / 1.0.1 : pas de mise à jour automatique
  | 'obsolete-maj-auto' // 1.0.2+ mais sous le minimum : se met à jour seule

export interface FenetreBureau {
  __TAURI_INTERNALS__?: unknown
  __POINTAGE_BUREAU__?: { version?: unknown }
}

export function etatBureau(
  fenetre: FenetreBureau,
  minimale: string = VERSION_BUREAU_MINIMALE,
  agentUtilisateur: string = '',
  macPublie: boolean = MAC_PUBLIE,
): EtatBureau {
  if (!fenetre || fenetre.__TAURI_INTERNALS__ == null) return 'navigateur'
  const v = fenetre.__POINTAGE_BUREAU__?.version
  const etat: EtatBureau =
    typeof v !== 'string' || !/^\d+(\.\d+)*$/.test(v) ? 'obsolete'
      : comparerVersions(v, minimale) < 0 ? 'obsolete-maj-auto' : 'a-jour'
  if (etat !== 'a-jour' && !macPublie && /Mac/i.test(agentUtilisateur)) return 'a-jour'
  return etat
}

/** Lien d'installation selon le système du poste. */
export function lienInstallation(agentUtilisateur: string): string {
  return /Mac/i.test(agentUtilisateur) ? LIEN_MAC : LIEN_WINDOWS
}
