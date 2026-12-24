/**
 * IDÉE 297 — TRADUIRE UN COURT TEXTE (français ⇄ arabe), SANS SERVICE EXTÉRIEUR.
 *
 * Seulement avec ce que Pointage connaît : le dictionnaire de l'interface
 * (lib/arabe.ts, chargé à la demande) et un petit lexique des mots RH.
 * D'abord la phrase entière, puis les morceaux connus, puis mot à mot ;
 * ce qui reste inconnu est laissé tel quel et dit.
 */
const LEXIQUE: [string, string][] = [
  ['agent', 'عون'], ['agents', 'أعوان'], ['absent', 'غائب'], ['absente', 'غائبة'], ['absents', 'غائبون'], ['présent', 'حاضر'], ['présents', 'حاضرون'],
  ['malade', 'مريض'], ['congé', 'عطلة'], ['repos', 'راحة'], ['aujourd’hui', 'اليوم'], ["aujourd'hui", 'اليوم'], ['demain', 'غدا'], ['hier', 'أمس'],
  ['salaire', 'الأجر'], ['travail', 'العمل'], ['site', 'الموقع'], ['société', 'الشركة'], ['contrat', 'العقد'], ['attestation', 'شهادة'],
  ['démission', 'استقالة'], ['avertissement', 'إنذار'], ['absence', 'غياب'], ['justifiée', 'مبررة'], ['non', 'غير'], ['le', ''], ['la', ''], ['les', ''],
  ['de', ''], ['du', ''], ['des', ''], ['et', 'و'], ['pour', 'من أجل'], ['jour', 'يوم'], ['jours', 'أيام'], ['mois', 'شهر'], ['année', 'سنة'],
  ['monsieur', 'السيد'], ['madame', 'السيدة'], ['merci', 'شكرا'], ['bonjour', 'صباح الخير'], ['réunion', 'اجتماع'], ['lundi', 'الاثنين'],
  ['mardi', 'الثلاثاء'], ['mercredi', 'الأربعاء'], ['jeudi', 'الخميس'], ['vendredi', 'الجمعة'], ['samedi', 'السبت'], ['dimanche', 'الأحد'],
  ['tenue', 'الزي'], ['retard', 'تأخر'], ['signature', 'التوقيع'], ['date', 'التاريخ'], ['nom', 'الاسم'], ['prénom', 'الاسم الشخصي'],
  ['direction', 'الإدارة'], ['payé', 'مؤدى عنه'], ['paie', 'الأجور'], ['remplaçant', 'معوض'], ['superviseur', 'مراقب'], ['employé', 'مستخدم'],
]

export async function traduire(texte: string, vers: 'ar' | 'fr'): Promise<{ texte: string; complet: boolean; manque: string[] }> {
  const { default: ARABE } = await import('./arabe')
  const paires: [string, string][] = [...Object.entries(ARABE), ...LEXIQUE]
  const dico = new Map<string, string>()
  for (const [fr, ar] of paires) {
    const [k, v] = vers === 'ar' ? [fr, ar] : [ar, fr]
    if (k && v && !dico.has(k.toLowerCase())) dico.set(k.toLowerCase().trim(), v)
  }
  const brut = texte.trim()
  const entier = dico.get(brut.toLowerCase()) ?? dico.get(brut.toLowerCase().replace(/[.!?]$/, ''))
  if (entier) return { texte: entier, complet: true, manque: [] }
  const mots = brut.split(/\s+/)
  const sortie: string[] = []
  const manque: string[] = []
  for (let k = 0; k < mots.length;) {
    let trouve = false
    // Les morceaux les plus longs d'abord (jusqu'à 5 mots).
    for (let n = Math.min(5, mots.length - k); n >= 1; n--) {
      const bout = mots.slice(k, k + n).join(' ').toLowerCase().replace(/[.,;:!?]+$/, '')
      const t = dico.get(bout)
      if (t != null) { if (t) sortie.push(t); k += n; trouve = true; break }
    }
    if (!trouve) {
      const m = mots[k]
      if (/^[\d.,/:-]+$/.test(m) || /^[A-Z]{2,}$/.test(m)) sortie.push(m)
      else { sortie.push(m); manque.push(m) }
      k++
    }
  }
  return { texte: sortie.join(' '), complet: manque.length === 0, manque }
}
