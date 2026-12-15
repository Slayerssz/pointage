/**
 * LE MAROC DANS DEUX LISTES : ses villes, et la forme de ses numéros.
 *
 * Les villes étaient tapées à la main, et la base en gardait les
 * variantes : « Tanger », « tanger », « TANGER », « Tangier ». Un
 * filtre par ville en devenait inutilisable, et deux agents du même
 * poste se retrouvaient dans deux villes différentes.
 *
 * La liste ci-dessous est fermée et classée par ordre alphabétique.
 * Une ville déjà enregistrée qui n'y figure pas reste proposée : on
 * ne perd pas une donnée parce qu'elle sort du cadre.
 */
export const VILLES_MAROC: string[] = [
  'Agadir', 'Agdz', 'Aguelmous', 'Ahfir', 'Aïn Harrouda', 'Aïn Taoujdate',
  'Ajdir', 'Akka', 'Aklim', 'Al Aroui', 'Al Hoceïma', 'Alnif', 'Amizmiz',
  'Aoufous', 'Aourir', 'Arfoud', 'Asilah', 'Assa', 'Azemmour', 'Azilal',
  'Azrou', 'Bab Berred', 'Bab Taza', 'Béni Mellal', 'Béni Ansar',
  'Ben Guerir', 'Benslimane', 'Berkane', 'Berrechid', 'Biougra', 'Bouarfa',
  'Boujdour', 'Boulemane', 'Bouknadel', 'Bouskoura', 'Bouznika', 'Casablanca',
  'Chefchaouen', 'Chichaoua', 'Dakhla', 'Demnate', 'Deroua', 'Dcheira El Jihadia',
  'El Aïoun Sidi Mellouk', 'El Hajeb', 'El Jadida', 'El Kelaa des Sraghna',
  'El Ksiba', 'Errachidia', 'Essaouira', 'Fès', 'Figuig', 'Fnideq', 'Fquih Ben Salah',
  'Guelmim', 'Guercif', 'Had Soualem', 'Ifrane', 'Imintanoute', 'Imzouren',
  'Inezgane', 'Jerada', 'Kalaat M’Gouna', 'Kénitra', 'Khémisset', 'Khénifra',
  'Khouribga', 'Ksar El Kébir', 'Laâyoune', 'Larache', 'Lqliaa', 'Marrakech',
  'Martil', 'M’diq', 'Mechra Bel Ksiri', 'Mediouna', 'Mehdia', 'Meknès',
  'Midelt', 'Mohammédia', 'Moulay Bousselham', 'Moulay Idriss Zerhoun',
  'Nador', 'Ouarzazate', 'Ouazzane', 'Oued Zem', 'Oujda', 'Oulad Teima',
  'Rabat', 'Rissani', 'Safi', 'Salé', 'Sebt Gzoula', 'Sefrou', 'Settat',
  'Sidi Bennour', 'Sidi Ifni', 'Sidi Kacem', 'Sidi Slimane', 'Sidi Yahya El Gharb',
  'Skhirat', 'Smara', 'Souk El Arbaa', 'Souk Larbaa El Gharb', 'Tafraout',
  'Taghazout', 'Tahla', 'Taliouine', 'Tamanar', 'Tamesna', 'Tan-Tan', 'Tanger',
  'Taounate', 'Taourirt', 'Tarfaya', 'Taroudant', 'Tata', 'Taza', 'Témara',
  'Tétouan', 'Tiflet', 'Tinghir', 'Tiznit', 'Youssoufia', 'Zagora', 'Zaïo',
].sort((a, b) => a.localeCompare(b, 'fr'))

/**
 * LE TÉLÉPHONE MAROCAIN.
 *
 * Un numéro se saisit « 0612345678 » ou « +212612345678 » ; les deux
 * désignent la même ligne. On range tout sous la forme
 * « +212 6 12 34 56 78 » pour que deux fiches du même homme ne se
 * ressemblent pas qu'à moitié.
 *
 * Après l'indicatif : un 6 ou un 7 pour un portable, un 5 pour un
 * fixe, puis huit chiffres.
 */
export function telephoneMarocain(saisi: string): string | null {
  const chiffres = (saisi ?? '').replace(/[^\d+]/g, '')
  let reste: string
  if (chiffres.startsWith('+212')) reste = chiffres.slice(4)
  else if (chiffres.startsWith('00212')) reste = chiffres.slice(5)
  else if (chiffres.startsWith('212') && chiffres.length === 12) reste = chiffres.slice(3)
  else if (chiffres.startsWith('0')) reste = chiffres.slice(1)
  else reste = chiffres
  if (!/^[567]\d{8}$/.test(reste)) return null
  return `+212 ${reste[0]} ${reste.slice(1, 3)} ${reste.slice(3, 5)} ${reste.slice(5, 7)} ${reste.slice(7)}`
}

/** L'âge atteint à une date donnée. */
export function ageA(naissance: string, le: Date = new Date()): number | null {
  if (!naissance) return null
  const n = new Date(naissance + 'T12:00')
  if (Number.isNaN(n.getTime())) return null
  let age = le.getFullYear() - n.getFullYear()
  const m = le.getMonth() - n.getMonth()
  if (m < 0 || (m === 0 && le.getDate() < n.getDate())) age--
  return age
}

/**
 * LES MINEURS NE S'ENREGISTRENT PAS.
 *
 * Employer un mineur dans le gardiennage est interdit, et une fiche
 * enregistrée est une preuve écrite. Mieux vaut un refus net à la
 * saisie qu'une régularisation après un contrôle.
 */
export function refusMineur(naissance: string): string | null {
  const age = ageA(naissance)
  if (age === null) return null
  if (age < 18) {
    return `Cet agent a ${age} ans : un mineur ne peut pas être enregistré. `
      + 'Vérifiez la date de naissance.'
  }
  return null
}
