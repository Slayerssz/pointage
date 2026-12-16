/**
 * LE POSTE D'OÙ L'ON TRAVAILLE.
 *
 * Chaque PC — en vérité chaque navigateur — reçoit un identifiant tiré
 * au sort la première fois, et le garde. Il n'a rien de secret et ne
 * dit rien de la machine : il sert seulement à reconnaître « le même
 * poste que la dernière fois ».
 *
 * Ce qu'on cherche avec ça : le compte prêté. Un identifiant qui
 * s'ouvre soudain depuis un poste qu'on n'a jamais vu se remarque, et
 * l'administrateur décide — le signaler, ou le refuser.
 *
 * Vider le navigateur en fait un poste neuf. C'est voulu : mieux vaut
 * une annonce de trop qu'un prêt qui passe inaperçu.
 */

const CLE = 'poste-empreinte'

/** L'empreinte de ce navigateur, créée au besoin. */
export function empreintePoste(): string {
  try {
    const gardee = window.localStorage.getItem(CLE)
    if (gardee) return gardee
    const neuve = (globalThis.crypto?.randomUUID?.()
      ?? Math.random().toString(36).slice(2) + Date.now().toString(36))
    window.localStorage.setItem(CLE, neuve)
    return neuve
  } catch {
    // Stockage refusé : le poste restera inconnu à chaque fois. On le
    // dit clairement plutôt que d'inventer une empreinte stable.
    return 'sans-stockage'
  }
}

/** De quoi reconnaître le poste à l'œil, dans la liste des postes. */
export function descriptionNavigateur(): string {
  const ua = navigator.userAgent
  const nav = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : /Firefox\//.test(ua) ? 'Firefox'
    : 'Navigateur'
  const systeme = /Windows/.test(ua) ? 'Windows'
    : /Macintosh|Mac OS/.test(ua) ? 'Mac'
    : /Android/.test(ua) ? 'Android'
    : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Linux/.test(ua) ? 'Linux'
    : 'système inconnu'
  return `${nav} / ${systeme}`
}

/**
 * Inscrire le PASSAGE au registre des connexions.
 *
 * « annoncer_poste » tient déjà le poste à jour — une ligne par compte
 * et par poste. Ceci ajoute la ligne d'HEURE : sans elle on sait d'où
 * quelqu'un se connecte, mais pas quand, et « hier soir à 23 h » reste
 * sans réponse.
 *
 * ELLE NE REFUSE JAMAIS. Une panne ici n'empêche personne d'entrer :
 * un registre qui barre la porte n'est plus un registre.
 */
export async function inscrireConnexion(): Promise<void> {
  try {
    const { supabase } = await import('./supabase')
    await supabase.rpc('enregistrer_connexion', {
      p_poste: empreintePoste(),
      p_nom_poste: null,
      p_navigateur: descriptionNavigateur(),
      p_ip: null,
    })
  } catch {
    // Tant pis : on entre quand même.
  }
}
