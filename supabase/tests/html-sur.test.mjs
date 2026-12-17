/**
 * LE NETTOYAGE DU TEXTE MIS EN FORME.
 *
 * Ce HTML part en base et revient à l'écran puis sur le papier :
 * c'est exactement le chemin par lequel on fait exécuter n'importe
 * quoi à un navigateur. Il suffit qu'un jour quelqu'un colle, depuis
 * une page web, un morceau qui porte un « onclick ».
 */
import { JSDOM } from 'jsdom'
if (typeof DOMParser === 'undefined') globalThis.DOMParser = new JSDOM().window.DOMParser
const { htmlSur, sansBalises } = await import('../../src/lib/htmlSur.ts')

let total = 0, echecs = 0
const ok = (quoi, vrai, detail = '') => {
  total++
  if (vrai) console.log(`    ✓ ${quoi}`)
  else { echecs++; console.log(`    ✗ ${quoi}${detail ? `  → ${detail}` : ''}`) }
}
const section = (t) => console.log(`\n  ${t}`)

section('Ce qu’on garde')
{
  ok('le gras', htmlSur('<b>Nom</b>') === '<b>Nom</b>', htmlSur('<b>Nom</b>'))
  ok('le souligné', htmlSur('<u>x</u>') === '<u>x</u>')
  ok('l’italique', /<(i|em)>/.test(htmlSur('<i>x</i>')))
  ok('le retour à la ligne', /<br>/.test(htmlSur('a<br>b')))
  ok('les paragraphes', /<p>/.test(htmlSur('<p>a</p>')))
  ok('l’arabe passe intact', htmlSur('<b>التزام</b>').includes('التزام'))
  ok('le texte nu reste', htmlSur('bonjour') === 'bonjour')
}

section('Ce qu’on jette')
{
  /* L'ATTAQUE LA PLUS BANALE : un attribut d'événement sur une balise
     par ailleurs permise. La balise reste, l'attribut tombe. */
  const a = htmlSur('<b onclick="voler()">Nom</b>')
  ok('un « onclick » ne survit pas', !/onclick/i.test(a), a)
  ok('… mais le texte, oui', a.includes('Nom'), a)

  const s = htmlSur('<script>voler()</script>Nom')
  ok('un script disparaît AVEC son contenu',
     !/script|voler/i.test(s) && s.includes('Nom'), s)

  ok('une image qui appelle au-dehors ne passe pas',
     !/img|onerror|src/i.test(htmlSur('<img src=x onerror="voler()">')),
     htmlSur('<img src=x onerror="voler()">'))
  ok('un lien ne passe pas non plus',
     !/href|<a/i.test(htmlSur('<a href="http://ailleurs">clic</a>')),
     htmlSur('<a href="http://ailleurs">clic</a>'))
  ok('… mais son texte est gardé',
     htmlSur('<a href="x">clic</a>').includes('clic'))
  ok('le « style » tombe',
     !/style/i.test(htmlSur('<p style="position:fixed">x</p>')))
  ok('une iframe disparaît avec son contenu',
     !/iframe|dedans/i.test(htmlSur('<iframe>dedans</iframe>')))
  ok('un commentaire conditionnel ne passe pas',
     !/<!--/.test(htmlSur('<!--[if IE]><script>x()</script><![endif]-->')))
  ok('rien ne casse sur du vide', htmlSur('') === '' && htmlSur(null) === '')
}

section('Le texte seul, pour le papier')
{
  ok('les balises tombent', sansBalises('<b>Nom</b> : <u>Ali</u>') === 'Nom : Ali')
  ok('un <br> devient une ligne', sansBalises('a<br>b') === 'a\nb')
  ok('les entités reviennent', sansBalises('A &amp; B') === 'A & B')
  ok('un script ne laisse rien', sansBalises('<script>x()</script>Nom') === 'Nom')
}

console.log('\n' + '═'.repeat(68))
console.log(echecs === 0
  ? `  ✅  ${total} vérifications, toutes réussies`
  : `  ❌  ${echecs} échec(s) sur ${total}`)
console.log('═'.repeat(68) + '\n')
process.exit(echecs === 0 ? 0 : 1)
