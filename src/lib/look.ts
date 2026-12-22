/**
 * LE NOUVEAU LOOK — l'attribut posé sur la page.
 *
 * L'interrupteur se lit dans la base, une fois connecté. Pour que l'écran
 * de connexion et le premier affichage ne « sautent » pas d'une apparence
 * à l'autre, le dernier choix est gardé sur le poste et reposé au
 * démarrage, avant le premier rendu.
 */
const CLE = 'pointage-look'

export function poserLook(nouveau: boolean) {
  const html = document.documentElement
  if (nouveau) html.dataset.look = 'nouveau'
  else delete html.dataset.look
  try { localStorage.setItem(CLE, nouveau ? 'nouveau' : 'ancien') } catch { /* poste sans stockage */ }
}

/** Au démarrage : le dernier choix connu sur ce poste. */
export function reposerLook() {
  try {
    if (localStorage.getItem(CLE) === 'nouveau') document.documentElement.dataset.look = 'nouveau'
  } catch { /* poste sans stockage */ }
}
