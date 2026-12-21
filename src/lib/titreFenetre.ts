/**
 * LE TITRE DE LA FENÊTRE.
 *
 * « Pointage » à l'écran de connexion et partout où aucune société n'est
 * choisie ; « Pointage - NOM DE LA SOCIÉTÉ » dès qu'on travaille dans
 * une société (demande d'AYOUB, 21 décembre 2026). Il change avec la
 * société : avec plusieurs fenêtres ouvertes, on sait laquelle on lit.
 *
 * Le titre commence toujours par « Pointage », le nom de l'application
 * installée, pour que la fenêtre ne l'écrive pas deux fois.
 */
export const NOM_APPLICATION = 'Pointage'

export function titreFenetre(societe?: string | null): string {
  const nom = (societe ?? '').replace(/\s+/g, ' ').trim()
  return nom ? `${NOM_APPLICATION} - ${nom}` : NOM_APPLICATION
}
