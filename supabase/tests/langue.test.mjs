/**
 * L'ARABE DE L'ESPACE SUPERVISEUR.
 *
 * Une traduction à trous est pire que pas de traduction : l'homme
 * tombe sur un mot français au milieu d'une phrase arabe, et il ne
 * sait plus s'il a mal lu ou si l'écran est cassé. Ces essais
 * cherchent donc les trous.
 */
import { mot, REFUS_CONNUS, refusTraduit } from '../../src/lib/mots.ts'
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
/* LE SUPERVISEUR NE RESTE PAS DANS SON DOSSIER. Il passe par la page
   de connexion, les notes, le garde-fou et les champs communs : un
   contrôle qui ne lit que « pages/superviseur » déclare la traduction
   finie alors qu'il reste du français sur la moitié de son chemin. */
const PARTAGES = [
  'src/pages/LoginPage.tsx',
  'src/pages/NotesPage.tsx',
  'src/components/GardeFou.tsx',
]
const ecrans = [
  ...fs.readdirSync('src/pages/superviseur')
    .filter((f) => f.endsWith('.tsx')).map((f) => `src/pages/superviseur/${f}`),
  ...PARTAGES.filter((f) => fs.existsSync(f)),
]
ok('les écrans du superviseur sont là', ecrans.length >= 6, String(ecrans.length))
ok('les écrans partagés sont lus aussi : il y passe',
   PARTAGES.every((f) => ecrans.includes(f)), PARTAGES.join(', '))
const oublis = []
for (const f of ecrans) {
  const code = fs.readFileSync(f, 'utf8')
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
  const code = fs.readFileSync(f, 'utf8')
  for (const m of code.matchAll(/>\s*([^<>{}\n]{2,40}?)\s*</g)) {
    const t = m[1].trim()
    if (MOTS_SEULS.includes(t)) seuls.push(`${f}: « ${t} »`)
  }
}
ok('aucun bouton ne garde son mot français', seuls.length === 0,
   seuls.slice(0, 5).join(' | '))

section('Aucun refus de la base n’arrive au superviseur en français')
{
  /* CE QUE LA BASE REFUSE EST ÉCRIT EN FRANÇAIS, et ressort tel quel à
     l'écran. On relit donc les blocs SQL, on suit ce qu'un superviseur
     peut appeler, et l'on exige une traduction pour chaque refus qu'il
     peut déclencher. Un bloc ajouté demain avec un nouveau refus fait
     rougir cet essai : c'est tout son intérêt. */
  const blocs = fs.readdirSync('supabase/mise_a_jour')
    .filter((f) => /^BLOC_\d+.*\.sql$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))

  const corps = new Map()
  for (const f of blocs) {
    const sql = fs.readFileSync(`supabase/mise_a_jour/${f}`, 'utf8')
    const rx = /create (?:or replace )?function\s+(?:public\.)?([a-z_]+)\s*\(/gi
    for (let m; (m = rx.exec(sql)); ) {
      let fin = sql.indexOf('$$;', m.index + m[0].length)
      if (fin < 0) fin = m.index + m[0].length + 6000
      corps.set(m[1], sql.slice(m.index, fin))
    }
  }

  // Ce que l'écran du superviseur appelle réellement.
  const appels = new Set()
  const fichiers = [
    ...fs.readdirSync('src/pages/superviseur').map((f) => `src/pages/superviseur/${f}`),
    'src/lib/superviseur.ts', 'src/pages/NotesPage.tsx',
  ].filter((f) => fs.existsSync(f) && /\.tsx?$/.test(f))
  for (const f of fichiers) {
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(/rpc\('([a-z_]+)'/g)) appels.add(m[1])
  }
  ok('on a bien retrouvé ce que le superviseur appelle', appels.size >= 20,
     `${appels.size} fonctions`)

  // Les gardes appelées depuis ces fonctions refusent elles aussi.
  const vus = new Set(), aVoir = [...appels], refus = new Set()
  while (aVoir.length) {
    const n = aVoir.pop()
    if (vus.has(n)) continue
    vus.add(n)
    const c = corps.get(n)
    if (!c) continue
    for (const m of c.matchAll(/raise exception '((?:[^']|'')+)'/g)) {
      refus.add(m[1].replace(/''/g, "'"))
    }
    for (const m of c.matchAll(/\b(exiger_[a-z_]+|peut_voir_societe|site_confie[a-z_]*)\s*\(/g)) {
      if (!vus.has(m[1])) aVoir.push(m[1])
    }
  }
  ok('on a bien retrouvé les refus', refus.size >= 30, `${refus.size} refus`)

  const net = (v) => v.replace(/['’]/g, '’').trim()
  const connus = new Set(REFUS_CONNUS.map(net))
  const orphelins = [...refus].filter((r) => !connus.has(net(r)))
  ok('chaque refus atteignable est traduit en arabe', orphelins.length === 0,
     orphelins.slice(0, 4).join(' | '))

  // Et la traduction REND vraiment de l'arabe, valeurs comprises.
  ok('un refus simple est rendu en arabe',
     refusTraduit('Agent introuvable.', 'ar') === 'العون غير موجود.',
     refusTraduit('Agent introuvable.', 'ar'))
  const avecValeur = refusTraduit('Le mois de 3/2026 est clôturé : demandez sa réouverture.', 'ar')
  ok('le refus à trous reporte ses valeurs',
     avecValeur.includes('3') && avecValeur.includes('2026') && !/[a-z]/i.test(avecValeur),
     avecValeur)
  ok('le français reste du français', refusTraduit('Agent introuvable.', 'fr') === 'Agent introuvable.')
  ok('un refus inconnu ressort au lieu de disparaître',
     refusTraduit('Panne inédite.', 'ar') === 'Panne inédite.')
}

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
