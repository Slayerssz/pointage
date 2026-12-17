/**
 * L'ARABE DE L'ESPACE SUPERVISEUR.
 *
 * Une traduction à trous est pire que pas de traduction : l'homme
 * tombe sur un mot français au milieu d'une phrase arabe, et il ne
 * sait plus s'il a mal lu ou si l'écran est cassé. Ces essais
 * cherchent donc les trous.
 */
import { mot } from '../../src/lib/mots.ts'
import fs from 'node:fs'

let total = 0, echecs = 0
const ok = (nom, vrai, detail = '') => {
  total++
  if (vrai) console.log(`    ✓ ${nom}`)
  else { echecs++; console.log(`    ✗ ${nom}${detail ? '  → ' + detail : ''}`) }
}
const section = (t) => console.log(`\n  ── ${t} ${'─'.repeat(Math.max(0, 58 - t.length))}`)

console.log('\n' + '═'.repeat(68))
console.log('  L’ARABE DE L’ESPACE SUPERVISEUR')
console.log('═'.repeat(68))

const src = fs.readFileSync('src/lib/mots.ts', 'utf8')
const cles = [...src.matchAll(/^ {2}([a-zA-Z_][\w]*): \[/gm)].map((m) => m[1])

section('Le dictionnaire')
ok('il est fourni', cles.length >= 80, `${cles.length} mots`)
ok('aucune clé en double', new Set(cles).size === cles.length)

// CHAQUE MOT A SES DEUX LANGUES, et l'arabe est VRAIMENT de l'arabe :
// recopier le français dans la colonne arabe passerait inaperçu.
const arabe = /[؀-ۿ]/
const sansArabe = []
const identiques = []
for (const c of cles) {
  const fr = mot(c, 'fr'), ar = mot(c, 'ar')
  if (!ar || !arabe.test(ar)) sansArabe.push(c)
  if (fr === ar && !arabe.test(fr)) identiques.push(c)
}
ok('chaque mot a une vraie traduction arabe', sansArabe.length === 0,
   sansArabe.join(', '))
ok('… et aucune n’est le français recopié', identiques.length === 0,
   identiques.join(', '))

section('Le repli')
ok('une clé inconnue se rend telle quelle, sans casser l’écran',
   mot('cle_qui_nexiste_pas', 'ar') === 'cle_qui_nexiste_pas')
ok('le français reste le français', mot('accueil', 'fr') === 'Accueil')
ok('et l’arabe, l’arabe', arabe.test(mot('accueil', 'ar')))

section('Les treize permissions sont traduites')
for (const p of ['saisir_presence', 'remarque', 'planifier', 'proposer_salaire',
                 'ajouter_remplacant', 'supprimer_remplacant', 'remplacer_repos',
                 'demander_sortie', 'tout_present', 'soumettre', 'notes',
                 'historique', 'voir_agents']) {
  ok(`« ${p} » se lit en arabe`, arabe.test(mot('perm_' + p, 'ar')))
}

section('Les écrans ne gardent pas de français en dur')
// On ne cherche pas la perfection : on cherche les PHRASES oubliées,
// celles qu'on lirait en français au milieu d'une page arabe.
const ecrans = fs.readdirSync('src/pages/superviseur').filter((f) => f.endsWith('.tsx'))
ok('les écrans du superviseur sont là', ecrans.length >= 6, ecrans.join(', '))
const oublis = []
for (const f of ecrans) {
  const code = fs.readFileSync(`src/pages/superviseur/${f}`, 'utf8')
  // Du texte entre balises, hors commentaires et hors accolades.
  for (const m of code.matchAll(/>\s*([A-ZÀ-ÿ][a-zà-ÿ’' ]{12,})\s*</g)) {
    const t = m[1].trim()
    if (/^(Accueil|Compte|Notes)$/.test(t)) continue
    oublis.push(`${f}: « ${t.slice(0, 40)} »`)
  }
}
ok('aucune phrase française n’est restée en dur', oublis.length === 0,
   oublis.slice(0, 4).join(' | '))

// ET LES MOTS SEULS. « Plus » et « Annuler » étaient passés au travers
// du contrôle précédent, qui ne cherchait que les phrases : un bouton
// se dit en un mot, et c'est justement lui qu'on lit vingt fois par
// jour.
const MOTS_SEULS = [
  'Annuler', 'Plus', 'Valider', 'Enregistrer', 'Envoyer', 'Retour', 'Fermer',
  'Supprimer', 'Modifier', 'Ajouter', 'Chargement…', 'Présent', 'Absent',
  'Repos', 'Malade', 'Congé', 'Clair', 'Sombre', 'Petit', 'Moyen', 'Grand',
  'Non commencée', 'Brouillon', 'Soumise', 'Vérifiée', 'Retournée',
]
const seuls = []
for (const f of ecrans) {
  const code = fs.readFileSync(`src/pages/superviseur/${f}`, 'utf8')
  for (const m of code.matchAll(/>\s*([^<>{}\n]{2,40}?)\s*</g)) {
    const t = m[1].trim()
    if (MOTS_SEULS.includes(t)) seuls.push(`${f}: « ${t} »`)
  }
}
ok('aucun bouton ne garde son mot français', seuls.length === 0,
   seuls.slice(0, 5).join(' | '))

section('Les modèles de documents ne gardent rien de daté')
{
  const src = fs.readFileSync('src/lib/documentsRh.ts', 'utf8')
  // Un modèle daté du 16/11/2026 se ressortirait tel quel en mars, et
  // un nom d'agent gravé dedans se collerait à tous les suivants.
  const dates = [...src.matchAll(/texte: `[^`]*?(\d{2}\/\d{2}\/\d{4}|\d{4}\/\d{2}\/\d{2})[^`]*`/g)]
  ok('aucune date écrite en dur', dates.length === 0,
     dates.slice(0, 2).map((m) => m[1]).join(', '))
  const soc = [...src.matchAll(/texte: `[^`]*?(GROUPE TRIPLE A+|TRIMAX SURVEILLANCE)[^`]*`/g)]
  ok('aucun nom de société gravé : il vient de celle où l’on travaille',
     soc.length === 0, soc.slice(0, 2).map((m) => m[1]).join(', '))
  const n = (src.match(/^ {4}cle: /gm) ?? []).length
  ok('les trente-sept documents sont là', n >= 37, String(n))
}

console.log('\n' + '═'.repeat(68))
console.log(echecs === 0
  ? `  ✅  ${total} vérifications, toutes réussies`
  : `  ❌  ${echecs} échec(s) sur ${total}`)
console.log('═'.repeat(68) + '\n')
process.exit(echecs === 0 ? 0 : 1)
