/**
 * LE TITRE DE LA FENÊTRE : « Pointage », puis « Pointage - Société ».
 *
 * Demande d'AYOUB, 21 décembre 2026 : à la connexion la fenêtre dit
 * seulement « Pointage » ; une fois une société choisie, « Pointage - »
 * suivi de son nom. Plus de « Groupe Triple A » écrit en dur nulle part
 * dans le titre, ni du site, ni de l'application installée, ni de
 * l'application de bureau.
 *
 *   node --experimental-strip-types supabase/tests/titre-fenetre.test.mjs
 */
import { readFileSync } from 'node:fs'

const { titreFenetre, NOM_APPLICATION } = await import('../../src/lib/titreFenetre.ts')

let ok = 0, ko = 0
function egal(nom, recu, attendu) {
  if (recu === attendu) { ok++; return }
  ko++; console.error(`✗ ${nom}\n   reçu    : ${JSON.stringify(recu)}\n   attendu : ${JSON.stringify(attendu)}`)
}
function vrai(nom, cond) { egal(nom, !!cond, true) }

const lire = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8')

// La règle elle-même.
egal('nom de l\'application', NOM_APPLICATION, 'Pointage')
egal('connexion : aucune société', titreFenetre(), 'Pointage')
egal('société nulle', titreFenetre(null), 'Pointage')
egal('société vide', titreFenetre(''), 'Pointage')
egal('société faite d\'espaces', titreFenetre('   '), 'Pointage')
egal('société choisie', titreFenetre('GROUPE TRIPLE AAA'), 'Pointage - GROUPE TRIPLE AAA')
egal('autre société', titreFenetre('TRIMAX SURVEILLANCE'), 'Pointage - TRIMAX SURVEILLANCE')
egal('espaces superflus nettoyés', titreFenetre('  AYA\'S  HOME NAILS & SPA '), 'Pointage - AYA\'S HOME NAILS & SPA')
vrai('le titre commence toujours par Pointage',
  ['', 'BO', 'SERCLEAN'].every((s) => titreFenetre(s).startsWith('Pointage')))

// Où le titre est posé.
const html = lire('index.html')
vrai('index.html : <title>Pointage</title>', html.includes('<title>Pointage</title>'))
const layout = lire('src/components/Layout.tsx')
vrai('Layout pose le titre de la société choisie', layout.includes('document.title = titreFenetre(company?.name)'))
vrai('Layout remet « Pointage » en quittant la société', layout.includes('document.title = titreFenetre()'))
vrai('Layout n\'a plus l\'ancien format « Société — Pointage »', !layout.includes('— Pointage`'))
const vite = lire('vite.config.ts')
vrai('application installée nommée « Pointage »', /\bname: 'Pointage',/.test(vite))

// L'application de bureau : son titre suit celui de la page.
const conf = JSON.parse(lire('src-tauri/tauri.conf.json'))
const fen = conf.app.windows[0]
egal('bureau : titre de départ', fen.title, 'Pointage')
egal('bureau : fenêtre créée par le code (pour suivre le titre)', fen.create, false)
egal('bureau : étiquette « main » (droits par-defaut)', fen.label ?? 'main', 'main')
const rust = lire('src-tauri/src/lib.rs')
vrai('bureau : la fenêtre suit le titre de la page', rust.includes('on_document_title_changed'))
vrai('bureau : fenêtre bâtie depuis la configuration', rust.includes('WebviewWindowBuilder::from_config'))
const repli = lire('src-tauri/fallback/index.html')
vrai('bureau : page d\'attente titrée « Pointage »', repli.includes('<title>Pointage</title>'))

// Plus aucun « Groupe Triple A » dans un titre de fenêtre.
for (const [f, t] of [['index.html', html], ['src-tauri/fallback/index.html', repli]]) {
  vrai(`${f} : pas de Groupe Triple A dans le titre`, !/<title>[^<]*Triple/i.test(t))
}
vrai('tauri.conf.json : pas de Groupe Triple A dans le titre', !/Triple/i.test(fen.title))

console.log(`Titre de fenêtre : ${ok}/${ok + ko}`)
if (ko) process.exit(1)
