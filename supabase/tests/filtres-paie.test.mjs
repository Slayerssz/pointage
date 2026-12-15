// Vérifie la logique de filtrage/totaux de PaiePage sur des données réalistes
import fs from 'node:fs'
import { transformWithOxc } from 'vite'

const lignes = [
  { nom_prenom:'A', matricule:1, site_nom:'HAY RIAD', site_principal_nom:'LA COMMUNE', mode_reglement:'Virement', banque:'CIH',  salaire_brut:5200, prime:0,   retenue_dette:500, autres_retenues:0, net_a_payer:4700 },
  { nom_prenom:'B', matricule:2, site_nom:'HAY RIAD', site_principal_nom:'LA COMMUNE', mode_reglement:'Espece',   banque:null,   salaire_brut:3000, prime:200, retenue_dette:0,   autres_retenues:0, net_a_payer:3200 },
  { nom_prenom:'C', matricule:3, site_nom:'AGDAL',    site_principal_nom:'LA COMMUNE', mode_reglement:'Espece',   banque:null,   salaire_brut:2500, prime:0,   retenue_dette:0,   autres_retenues:100, net_a_payer:2400 },
  { nom_prenom:'D', matricule:4, site_nom:'PORT',     site_principal_nom:'ZONE NORD',  mode_reglement:'Virement', banque:'BMCE', salaire_brut:4000, prime:0,   retenue_dette:0,   autres_retenues:0, net_a_payer:4000 },
  { nom_prenom:'E', matricule:5, site_nom:'PORT',     site_principal_nom:'ZONE NORD',  mode_reglement:'Versement',banque:null,   salaire_brut:3500, prime:0,   retenue_dette:0,   autres_retenues:0, net_a_payer:3500 },
]
const estVirement = m => (m ?? '').toLowerCase().startsWith('vir')
const filtrer = (r='', reg='', site='', princ='') => lignes.filter(l => {
  if (reg && (l.mode_reglement ?? '') !== reg) return false
  if (site && (l.site_nom ?? '') !== site) return false
  if (princ && (l.site_principal_nom ?? '') !== princ) return false
  if (!r) return true
  const q = r.toLowerCase()
  return (
    l.nom_prenom.toLowerCase().includes(q) ||
    String(l.matricule ?? '').includes(q) ||
    (l.site_nom ?? '').toLowerCase().includes(q)
  )
})
const tot = f => ({
  employes: f.length,
  net: f.reduce((s,l)=>s+l.net_a_payer,0),
  virement: f.filter(l=>estVirement(l.mode_reglement)).reduce((s,l)=>s+l.net_a_payer,0),
  especes:  f.filter(l=>!estVirement(l.mode_reglement)).reduce((s,l)=>s+l.net_a_payer,0),
})
let P = 0, F = 0
const ok = (n, c, x = '') => {
  if (c) { P++; console.log('  ✓ ' + n) }
  else   { F++; console.log('  ✗ ' + n + ' ' + x) }
}

let t=tot(filtrer())
ok('sans filtre : 5 employés, net 17 800', t.employes===5 && t.net===17800, JSON.stringify(t))
ok('espèces vs virement se complètent', t.virement+t.especes===t.net, JSON.stringify(t))

t=tot(filtrer('', 'Espece'))
ok('seulement les espèces : 2 personnes, 5 600 DH', t.employes===2 && t.net===5600, JSON.stringify(t))

t=tot(filtrer('', 'Virement'))
ok('seulement les virements : 2 personnes, 8 700 DH', t.employes===2 && t.net===8700, JSON.stringify(t))

t=tot(filtrer('', 'Versement'))
ok('seulement les versements : 1 personne, 3 500 DH', t.employes===1 && t.net===3500, JSON.stringify(t))

t=tot(filtrer('', '', 'PORT'))
ok('une seule annexe (PORT) : 7 500 DH', t.employes===2 && t.net===7500, JSON.stringify(t))

t=tot(filtrer('', '', '', 'LA COMMUNE'))
ok('un site principal (LA COMMUNE) regroupe ses 2 annexes : 3 personnes, 10 300 DH',
   t.employes===3 && t.net===10300, JSON.stringify(t))

t=tot(filtrer('', 'Espece', '', 'LA COMMUNE'))
ok('combiné — espèces DANS LA COMMUNE : 2 personnes, 5 600 DH',
   t.employes===2 && t.net===5600, JSON.stringify(t))

// somme des sites principaux = total général
const somme = ['LA COMMUNE','ZONE NORD'].reduce((s,p)=>s+tot(filtrer('','','',p)).net,0)
ok('la somme des sites principaux redonne le total', somme===17800, String(somme))

// répartition par banque sur les virements
const parBanque = Object.entries(filtrer('','Virement').reduce((a,l)=>{
  const b=(l.banque??'').trim()||'(non renseignée)'; a[b]=(a[b]??0)+l.net_a_payer; return a},{}))
ok('détail par banque : CIH 4 700 + BMCE 4 000',
   JSON.stringify(Object.fromEntries(parBanque))==='{"CIH":4700,"BMCE":4000}',
   JSON.stringify(parBanque))


// ── Dates : le calcul doit rester local (le Maroc est en UTC+1) ──────────
const dateToIso = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const addDays = (d, n) => { const o = new Date(d); o.setDate(o.getDate() + n); return o }
const lendemain = (iso) => dateToIso(addDays(new Date(iso + 'T00:00:00'), 1))
const unAnApres = (iso) => {
  const d = new Date(iso + 'T00:00:00')
  d.setFullYear(d.getFullYear() + 1)
  return dateToIso(addDays(d, -1))
}

ok('reprise = lendemain de la fin du congé', lendemain('2026-09-10') === '2026-09-11', lendemain('2026-09-10'))
ok('lendemain passe le changement de mois', lendemain('2026-09-30') === '2026-10-01', lendemain('2026-09-30'))
ok('lendemain passe le changement d’année', lendemain('2026-12-31') === '2027-01-01', lendemain('2026-12-31'))
ok('renouvellement : un an moins un jour', unAnApres('2026-07-01') === '2027-06-30', unAnApres('2026-07-01'))
ok('renouvellement sur année bissextile', unAnApres('2027-03-01') === '2028-02-29', unAnApres('2027-03-01'))
// La méthode fautive : toISOString() recule d'un jour dès que le fuseau est en avance
const fautif = (iso) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10) }
// Le décalage se lit sur la date EXAMINÉE, pas sur aujourd'hui : dans
// un fuseau à heure d'été, les deux diffèrent la moitié de l'année, et
// le test se jugeait alors sur la mauvaise branche.
const decalage = new Date('2026-09-10T00:00:00').getTimezoneOffset() < 0
ok(decalage ? 'la méthode par toISOString aurait bien été fautive ici'
            : 'fuseau non décalé : les deux méthodes coïncident',
   decalage ? fautif('2026-09-10') !== '2026-09-11' : fautif('2026-09-10') === '2026-09-11',
   `toISOString donne ${fautif('2026-09-10')}`)


// ── Par quoi se range chaque mode de règlement ───────────────────────────
// La règle a déjà changé trois fois. On la vérifie sur le vrai module.
const { code: codeRegroupement } = await transformWithOxc(
  fs.readFileSync('src/lib/regroupementPaie.ts', 'utf8'), 'r.ts', { lang: 'ts' })
const { cleDuMode, libelleDuMode } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeRegroupement).toString('base64'))

const unVirement = lignes[0] // HAY RIAD, annexe de LA COMMUNE, banque CIH
ok('le virement se range par site principal, pas par annexe',
   cleDuMode('Virement')(unVirement) === 'LA COMMUNE',
   cleDuMode('Virement')(unVirement))
ok('le versement se range par banque',
   cleDuMode('Versement')(unVirement) === 'CIH', cleDuMode('Versement')(unVirement))
ok('les espèces se rangent par annexe',
   cleDuMode('Espèces')(unVirement) === 'HAY RIAD', cleDuMode('Espèces')(unVirement))
ok('… et le libellé suit', libelleDuMode('Virement') === 'Site principal'
   && libelleDuMode('Versement') === 'Banque')

// Choisir un site principal en virement doit ramener TOUTES ses annexes.
const parPrincipal = new Map()
for (const l of lignes.filter((x) => x.mode_reglement === 'Virement')) {
  const k = cleDuMode('Virement')(l)
  parPrincipal.set(k, [...(parPrincipal.get(k) ?? []), l])
}
ok('un virement par site principal rassemble ses annexes',
   parPrincipal.get('LA COMMUNE')?.length === 1 && parPrincipal.get('ZONE NORD')?.length === 1,
   [...parPrincipal.keys()].join(', '))

// Une annexe rattachée à rien ne se fond pas dans un tas commun : elle
// paraît sous son propre nom, à côté des sites principaux.
ok('une annexe sans site principal paraît sous son nom',
   cleDuMode('Virement')({ site_principal_nom: null, site_nom: 'DEPOT NORD' }) === 'DEPOT NORD')
ok('… et deux annexes isolées restent distinctes',
   cleDuMode('Virement')({ site_principal_nom: null, site_nom: 'DEPOT NORD' })
   !== cleDuMode('Virement')({ site_principal_nom: null, site_nom: 'DEPOT SUD' }))
ok('sans rien du tout, la ligne se range à part',
   cleDuMode('Virement')({ site_principal_nom: null, site_nom: null }) === '(sans site)')
ok('sans banque non plus',
   cleDuMode('Versement')({ banque: '  ' }) === '(BANQUE NON RENSEIGNÉE)')

// Le parcours complet, tel que la paie le propose : deux sites
// principaux avec leurs annexes, et une annexe isolée.
const POUR_VIREMENT = [
  { nom_prenom: 'A', site_nom: 'HAY RIAD', site_principal_nom: 'LA COMMUNE', net_a_payer: 100 },
  { nom_prenom: 'B', site_nom: 'AGDAL',    site_principal_nom: 'LA COMMUNE', net_a_payer: 200 },
  { nom_prenom: 'C', site_nom: 'PORT',     site_principal_nom: 'ZONE NORD',  net_a_payer: 300 },
  { nom_prenom: 'D', site_nom: 'DEPOT',    site_principal_nom: null,         net_a_payer: 400 },
]
const choix = new Map()
for (const l of POUR_VIREMENT) {
  const k = cleDuMode('Virement')(l)
  choix.set(k, [...(choix.get(k) ?? []), l])
}
ok('trois choix proposés : deux sites principaux et l’annexe isolée',
   [...choix.keys()].sort().join(' · ') === 'DEPOT · LA COMMUNE · ZONE NORD',
   [...choix.keys()].join(' · '))
ok('choisir LA COMMUNE prend ses deux annexes',
   choix.get('LA COMMUNE').map((l) => l.nom_prenom).join('') === 'AB')
ok('choisir l’annexe isolée prend son monde',
   choix.get('DEPOT').length === 1 && choix.get('DEPOT')[0].nom_prenom === 'D')
ok('personne ne se perd en route',
   [...choix.values()].flat().length === POUR_VIREMENT.length)

// ── La liste simplifiée se pose sur le papier à en-tête ────────────────
// Le papier impose sa bande libre : celui d'Al Safae s'arrête à 239 mm,
// celui de Megainter descend à 274. L'un tient donc plusieurs lignes de
// moins que l'autre, et la première page en tient moins que les autres
// puisqu'elle porte le titre. Le PDF et l'aperçu appellent cette même
// fonction : s'ils paginaient différemment, l'écran cesserait de
// ressembler au papier.
const { code: codeMep } = await transformWithOxc(
  fs.readFileSync('src/lib/listeSimplifieeMiseEnPage.ts', 'utf8'), 'mep.ts', { lang: 'ts' })
const { paginerListeSimplifiee, decouperListeSimplifiee, titreSurUneLigne, LIGNE } =
  await import('data:text/javascript;base64,' + Buffer.from(codeMep).toString('base64'))

const LARGE = { haut: 45, bas: 268, avecMarche: true, lignesDeTitre: 1 }  // Vigilma
const ETROIT = { haut: 60, bas: 239, avecMarche: true, lignesDeTitre: 1 } // Al Safae

ok('une liste courte tient sur une feuille',
   paginerListeSimplifiee(12, LARGE).join('+') === '12', paginerListeSimplifiee(12, LARGE).join('+'))
ok('la première page en tient moins que les suivantes',
   paginerListeSimplifiee(200, LARGE)[0] < paginerListeSimplifiee(200, LARGE)[1],
   paginerListeSimplifiee(200, LARGE).slice(0, 2).join(' puis '))
ok('un papier plus court tient moins de monde',
   paginerListeSimplifiee(200, ETROIT)[0] < paginerListeSimplifiee(200, LARGE)[0],
   `${paginerListeSimplifiee(200, ETROIT)[0]} contre ${paginerListeSimplifiee(200, LARGE)[0]}`)
ok('un titre sur deux lignes coûte une personne ou deux',
   paginerListeSimplifiee(200, { ...LARGE, lignesDeTitre: 2 })[0]
   < paginerListeSimplifiee(200, LARGE)[0])
ok('sans marché, la première page gagne une place',
   paginerListeSimplifiee(200, { ...LARGE, avecMarche: false })[0]
   > paginerListeSimplifiee(200, LARGE)[0])

for (const [nom, m] of [['large', LARGE], ['étroit', ETROIT]]) {
  const pages = paginerListeSimplifiee(137, m)
  ok(`papier ${nom} : personne ne se perd au découpage`,
     pages.reduce((t, n) => t + n, 0) === 137, pages.join('+'))
  ok(`papier ${nom} : aucune page ne déborde de la bande libre`,
     pages.every((n) => n * LIGNE <= m.bas - m.haut),
     `${Math.max(...pages)} × ${LIGNE} mm pour ${m.bas - m.haut} mm`)
}

const decoupe = decouperListeSimplifiee(Array.from({ length: 70 }, (_, i) => i), LARGE)
ok('le découpage suit la pagination, dans l’ordre',
   decoupe.flat().join(',') === Array.from({ length: 70 }, (_, i) => i).join(','))
ok('une liste vide ne donne pas une page fantôme',
   paginerListeSimplifiee(0, LARGE).join('') === '0')

ok('un établissement court rejoint le titre',
   titreSurUneLigne('Liste Des Agents De Gardiennage', 'DRISCOLL’S'))
ok('… un nom long passe en dessous',
   !titreSurUneLigne('Liste Des Agents De Gardiennage',
                     'ETABLISSEMENT DE COOPERATION INTERCOMMUNALE AL BOUGHAZ'))
ok('… et sans établissement, la question ne se pose pas',
   titreSurUneLigne('Liste Du Personnel', '   '))

// ── Les documents PDF se tracent, ils ne se photographient pas ─────────
// « Enregistrer en PDF » capturait l'écran. Sur un tableau à bordures
// fusionnées, la capture perd les filets : on recevait des colonnes de
// texte nu. Ces modules dessinent le document ; ils tiennent sur
// plusieurs fichiers, d'où le passage par un assemblage.
const { rolldown } = await import('rolldown')
async function chargerModule(chemin) {
  const b = await rolldown({
    input: chemin, external: ['jspdf', 'jspdf-autotable'], logLevel: 'silent',
  })
  const { output } = await b.generate({ format: 'esm' })
  return import('data:text/javascript;base64,'
                + Buffer.from(output[0].code).toString('base64'))
}

const { rangeesListePersonnel, totalSalaires } =
  await chargerModule('src/lib/listePersonnelPdf.ts')

const qqn = (nom, sal, actif = true) => ({
  id: nom, matricule: '1', nom_prenom: nom, salaire: sal, actif,
  qualification: null, cin: null, cnss: null, date_naissance: null,
  date_embauche: null, telephone: null, ville: null, mode_reglement: null,
})
const groupes = [
  { site: 'BUREAU', principal: null, employees: [qqn('A', 1000)] },
  { site: 'DEPOT', principal: 'TANGER',
    employees: [qqn('B', 2000), qqn('C', 3000, false)] },
]
const { corps, titres, totaux } = rangeesListePersonnel(groupes)

ok('chaque annexe apporte son titre, ses gens et son total',
   corps.length === 2 + 3 + 2, String(corps.length))
ok('le titre vient avant les gens, le total après',
   [...titres].join(',') === '0,3' && [...totaux].join(',') === '2,6',
   `titres ${[...titres]} · totaux ${[...totaux]}`)
ok('le titre rappelle le site principal',
   String(corps[3][0].content) === 'DEPOT — TANGER', String(corps[3][0].content))
ok('… et l’effectif de l’annexe',
   String(corps[3][1].content) === '2 employé(s)', String(corps[3][1].content))
ok('le total d’une annexe additionne les siens',
   totalSalaires(groupes[1].employees) === 5000)
ok('quelqu’un de sorti reste dans la liste, signalé',
   String(corps[5][1]).includes('(sorti)'), String(corps[5][1]))
ok('le titre couvre toute la largeur sauf l’effectif',
   corps[0][0].colSpan === 10)
// Les polices intégrées au PDF ne connaissent pas l'espace fine
// insécable et l'impriment en barre oblique : « 3/192,00 ».
ok('aucune espace exotique dans les montants',
   !JSON.stringify(corps).match(/[  ]/),
   JSON.stringify(corps).slice(0, 80))

// Une société sans annexe ne doit pas sortir un tableau vide et faux.
const vide = rangeesListePersonnel([])
ok('aucune annexe ne donne aucune rangée', vide.corps.length === 0)

const { versRvb, eclaircir } = await chargerModule('src/lib/listeSimplifieePdf.ts')
ok('une couleur se lit en rouge, vert, bleu',
   versRvb('#0f2155').join(',') === '15,33,85', versRvb('#0f2155').join(','))
ok('… avec ou sans dièse', versRvb('94040d').join(',') === versRvb('#94040d').join(','))
ok('une couleur illisible retombe sur le noir',
   versRvb('bleu nuit').join(',') === '0,0,0')
ok('le bandeau est la couleur très éclaircie',
   eclaircir('#000000', 0.22).join(',') === '199,199,199',
   eclaircir('#000000', 0.22).join(','))
ok('… et le blanc reste blanc', eclaircir('#ffffff', 0.22).join(',') === '255,255,255')

// ── Combien de bénéficiaires par feuille de virement ───────────────────
// Dix personnes tenaient sur deux feuilles chez les sociétés au papier
// court. Chaque feuille se remplit désormais avant d'en ouvrir une
// autre, et la place rendue par le pavé des signatures en fait tenir
// davantage. Ce qui ne doit JAMAIS arriver : annoncer plus de lignes
// que la bande libre du papier n'en porte.
const { rolldown: rolldownOv } = await import('rolldown')
const bOv = await rolldownOv({
  input: 'src/lib/ordreVirementPdf.ts', external: ['jspdf'], logLevel: 'silent',
})
const { output: sortieOv } = await bOv.generate({ format: 'esm' })
const { paginerOrdre, papierDe, veutLaFormule } = await import(
  'data:text/javascript;base64,' + Buffer.from(sortieOv[0].code).toString('base64'))

const PAPIERS = ['BO', 'DUO MULTI SERVICE', 'EDEN VERT SERVICE', 'EXSERIA GROUPE',
  'GROUPE TRIPLE A', 'MEGAINTER SERVICE MAROC', 'NORD PLANET', 'SERCLEAN NEGOCE',
  'TRIMAX', 'AL SAFAE EL MAGHREB', 'VIGILMA GARD MAROC', 'TRAITEUR AYA']
const mesures = (nom) => {
  const { haut, bas } = papierDe(nom)
  return { haut, bas, avecFormule: veutLaFormule(nom) }
}

for (const nom of PAPIERS) {
  const m = mesures(nom)
  const parPage = paginerOrdre(999, m)[0]
  ok(`${nom} : dix bénéficiaires tiennent sur une feuille`,
     paginerOrdre(10, m).length === 1, `${parPage} par feuille`)
  // Hauteurs mesurées sur le dessin : cartouche 42, formule 25,9 (ou 3),
  // en-tête 9, ligne 6,5, pavé des signatures 42.
  const tete = 42 + (m.avecFormule ? 1.5 + 4.6 * 5 + 1.4 : 3) + 9
  ok(`… et une feuille pleine tient dans la bande libre`,
     tete + parPage * 6.5 + 42 <= m.bas - m.haut,
     `${(tete + parPage * 6.5 + 42).toFixed(1)} mm pour ${(m.bas - m.haut).toFixed(1)} mm`)
}

const serclean = mesures('SERCLEAN NEGOCE')   // le papier le plus court
const sercleanParPage = paginerOrdre(999, serclean)[0]
ok('les feuilles se remplissent, au lieu de s’équilibrer',
   paginerOrdre(sercleanParPage + 1, serclean).join('+')
   === `${sercleanParPage}+1`,
   paginerOrdre(sercleanParPage + 1, serclean).join('+'))
ok('… et personne ne se perd au découpage',
   paginerOrdre(137, serclean).reduce((t, n) => t + n, 0) === 137)
ok('une liste vide donne une feuille, pas zéro',
   paginerOrdre(0, serclean).join('') === '0')

// ── Découper un document haut en pages ─────────────────────────────────
// « Enregistrer en PDF » réduisait la liste entière à une seule page :
// deux cents noms dans une colonne illisible. On la coupe maintenant en
// pages — encore faut-il couper au bon endroit.
const { code: codeCoupe } = await transformWithOxc(
  fs.readFileSync('src/lib/decoupePdf.ts', 'utf8'), 'dc.ts', { lang: 'ts' })
const { decouperEnPages } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeCoupe).toString('base64'))

const hauteurs = (t) => t.map((x) => x.fin - x.debut)
const continu = (t, total) =>
  t[0].debut === 0 && t[t.length - 1].fin === total
  && t.every((x, i) => i === 0 || x.debut === t[i - 1].fin)

const court = decouperEnPages(500, 1000)
ok('un document plus court qu’une page tient en une tranche',
   court.length === 1 && court[0].fin === 500)

const pile = decouperEnPages(3000, 1000)
ok('trois pages pleines font trois tranches',
   pile.length === 3 && hauteurs(pile).every((h) => h === 1000), hauteurs(pile).join('+'))

const reste = decouperEnPages(2500, 1000)
ok('le reste part dans une dernière tranche',
   hauteurs(reste).join('+') === '1000+1000+500', hauteurs(reste).join('+'))
ok('… et rien ne se perd entre deux tranches', continu(reste, 2500))

// Une ligne de texte tous les 100 px, épaisse de 40 : couper dedans
// couperait les lettres en deux.
const dansLeTexte = (y) => y % 100 >= 40
const propre = decouperEnPages(3000, 1000, dansLeTexte)
ok('on recule jusqu’à une ligne où l’on ne coupe rien',
   propre.every((t) => t.fin === 3000 || dansLeTexte(t.fin)),
   propre.map((t) => t.fin).join(' · '))
ok('… sans reculer plus loin que nécessaire',
   propre.every((t, i) => i === 0 || t.debut >= 1000 * i - 150),
   propre.map((t) => t.debut).join(' · '))
ok('… et la suite reprend exactement où l’on s’est arrêté', continu(propre, 3000))

// Le cas désespéré : aucune coupe franche nulle part. Il faut quand
// même avancer, sinon la boucle tourne sans fin et le PDF ne sort pas.
const jamais = decouperEnPages(3000, 1000, () => false)
ok('sans aucune coupe franche, on coupe quand même à la page',
   hauteurs(jamais).join('+') === '1000+1000+1000', hauteurs(jamais).join('+'))
ok('… et le document reste entier', continu(jamais, 3000))

ok('une hauteur nulle ne donne aucune tranche',
   decouperEnPages(0, 1000).length === 0 && decouperEnPages(3000, 0).length === 0)

// Cent pages d'affilée : la borne de sécurité ne doit pas tronquer un
// document long pour de vrai.
const longue = decouperEnPages(100000, 1000)
ok('cent pages sortent bien toutes', longue.length === 100 && continu(longue, 100000),
   String(longue.length))

// ── Ce qui manque sur une fiche ────────────────────────────────────────
// Pour inscrire quelqu'un, son nom suffit : on ne bloque pas une
// embauche parce que la C.N.S.S. n'est pas revenue. Mais une fiche à
// trous finit par coûter — on ne déclare pas sans C.I.N., on ne vire
// pas un salaire sans R.I.B. Le rouge ne refuse rien, il rappelle.
const { code: codeFiche } = await transformWithOxc(
  fs.readFileSync('src/lib/ficheIncomplete.ts', 'utf8'), 'fi.ts', { lang: 'ts' })
const { champsManquants, ficheIncomplete, CHAMPS_ATTENDUS } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeFiche).toString('base64'))

const complete = {
  cin: 'GB250000', cnss: '120700000', date_naissance: '1990-01-01',
  date_embauche: '2023-05-02', telephone: '06 61 00 00 00', salaire: 3000,
  mode_reglement: 'Espece', rib: null,
}
ok('une fiche pleine ne manque de rien',
   champsManquants(complete).length === 0, champsManquants(complete).join(', '))
ok('… et n’est donc pas incomplète', ficheIncomplete(complete) === false)

ok('un champ vide se nomme',
   champsManquants({ ...complete, cin: null }).join('') === 'C.I.N.',
   champsManquants({ ...complete, cin: null }).join(', '))
ok('… des espaces valent du vide',
   champsManquants({ ...complete, telephone: '   ' }).join('') === 'Téléphone')
ok('… et plusieurs trous se nomment tous',
   champsManquants({ ...complete, cin: null, cnss: '' }).length === 2)

// Le R.I.B. : exigé de ceux qu'on vire, pas des autres. Sans cela, la
// moitié du registre passerait au rouge sans rien à se reprocher.
ok('payé en espèces, le R.I.B. ne manque pas',
   !champsManquants({ ...complete, mode_reglement: 'Espece', rib: null }).includes('R.I.B.'))
ok('payé par virement, il manque',
   champsManquants({ ...complete, mode_reglement: 'Virement', rib: null }).includes('R.I.B.'))
ok('… et ne manque plus une fois rempli',
   !champsManquants({ ...complete, mode_reglement: 'Virement', rib: '011640' }).includes('R.I.B.'))

// Le nom ne figure pas dans la liste : il est déjà obligatoire à la
// saisie, et le rappeler mettrait du rouge sur toutes les fiches.
ok('le nom n’est pas de la partie',
   !CHAMPS_ATTENDUS.some((c) => c.champ === 'nom_prenom'))
ok('une fiche absente ne manque de rien',
   champsManquants(null).length === 0 && champsManquants(undefined).length === 0)
ok('un salaire à zéro compte comme rempli',
   !champsManquants({ ...complete, salaire: 0 }).includes('Salaire'))

// ── Lire un nombre tapé à la main ──────────────────────────────────────
// Un champ « number » n'accepte pas la virgule, et ne se contente pas de
// la refuser : taper « 3000,50 » y laisse « 300050 ». Un bulletin de
// trois mille dirhams devenait un bulletin de trois cent mille, sans un
// mot. D'où des champs en texte, et cette lecture-ci.
const { code: codeNb } = await transformWithOxc(
  fs.readFileSync('src/lib/nombreSaisi.ts', 'utf8'), 'nb.ts', { lang: 'ts' })
const { lireNombre, lireNombreOu, frappeAcceptable, ecrireNombre } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeNb).toString('base64'))

ok('la virgule vaut le point', lireNombre('3000,50') === 3000.5, String(lireNombre('3000,50')))
ok('le point marche aussi', lireNombre('3000.50') === 3000.5)
ok('un entier reste entier', lireNombre('3046') === 3046)
ok('les espaces de groupement tombent',
   lireNombre('3 000,50') === 3000.5 && lireNombre('3 000,50') === 3000.5
   && lireNombre('3 000,50') === 3000.5, String(lireNombre('3 000,50')))
ok('un champ vide ne vaut pas zéro mais rien',
   lireNombre('') === null && lireNombre('   ') === null)
ok('ce qui n’est pas un nombre est refusé',
   ['abc', '12abc', '1,2,3', '--3', '3-', ',', '.'].every((v) => lireNombre(v) === null),
   ['abc', '12abc', '1,2,3', '--3', '3-'].map((v) => `${v}→${lireNombre(v)}`).join(' '))
ok('… et surtout pas changé en autre chose',
   lireNombre('300050') === 300050 && lireNombre('3000,50') !== 300050)
ok('un négatif se lit négatif', lireNombre('-12,5') === -12.5)
ok('une valeur par défaut remplace l’absence',
   lireNombreOu('', 0) === 0 && lireNombreOu('abc', 7) === 7 && lireNombreOu('4,5', 0) === 4.5)

// Ce qu'on laisse taper : les états de passage comptent, sinon on ne
// peut pas écrire « 3, » avant « 3,5 ».
ok('on peut taper un nombre à virgule, caractère par caractère',
   ['', '3', '30', '300', '3000', '3000,', '3000,5', '3000,50'].every(frappeAcceptable))
ok('… le point aussi', ['3.', '3.5'].every(frappeAcceptable))
ok('… et le signe seul, le temps de la frappe', frappeAcceptable('-'))
ok('une lettre n’entre pas dans un montant',
   !frappeAcceptable('3a') && !frappeAcceptable('abc') && !frappeAcceptable('3,5,'))

ok('un nombre se réécrit avec sa virgule',
   ecrireNombre(3000.5) === '3000,5' && ecrireNombre(26) === '26' && ecrireNombre(null) === '')
ok('… et ce qui est réécrit se relit à l’identique',
   [0, 26, 3000.5, 1525, -12.5].every((n) => lireNombre(ecrireNombre(n)) === n))

// ── L'ordre de virement ne connaît pas les centimes ─────────────────────
// La banque vire des dirhams entiers. Le piège est ailleurs : le total
// écrit en toutes lettres doit égaler la colonne imprimée. Si l'un
// arrondit la somme et l'autre somme les arrondis, le document se
// contredit lui-même — et c'est la banque qui le découvre.
const { code: codeDh } = await transformWithOxc(
  fs.readFileSync('src/lib/dirhams.ts', 'utf8'), 'dh.ts', { lang: 'ts' })
const { dirhams, ecrireDirhams, totalDirhams } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeDh).toString('base64'))

ok('2 000,50 part à 2 001', dirhams(2000.5) === 2001, String(dirhams(2000.5)))
ok('2 000,49 reste à 2 000', dirhams(2000.49) === 2000, String(dirhams(2000.49)))
ok('on arrondit, on ne tronque pas', dirhams(2999.9) === 3000, String(dirhams(2999.9)))
ok('une chaîne passe comme un nombre', dirhams('3115.38') === 3115)
ok('rien du tout vaut zéro', dirhams(null) === 0 && dirhams(undefined) === 0)

const aCentimes = [{ net_a_payer: 100.5 }, { net_a_payer: 100.5 }, { net_a_payer: 100.5 }]
ok('le total somme les arrondis, et non l’inverse',
   totalDirhams(aCentimes) === 303, String(totalDirhams(aCentimes)))
const auHasard = [1234.56, 987.49, 2000.5, 3115.38, 0].map((n) => ({ net_a_payer: n }))
ok('… et vaut toujours la colonne imprimée',
   totalDirhams(auHasard) === auHasard.reduce((s, l) => s + dirhams(l.net_a_payer), 0),
   String(totalDirhams(auHasard)))
ok('une liste vide ne vaut pas NaN', totalDirhams([]) === 0)

// La banque lit une colonne à deux décimales : on lui retire les
// centimes, pas la virgule. « 3 115,00 », jamais « 3 115,38 ».
ok('le montant imprimé garde sa virgule et deux décimales',
   ecrireDirhams(3115.38) === '3 115,00', ecrireDirhams(3115.38))
ok('… arrondies, pas tronquées', ecrireDirhams(2000.5) === '2 001,00',
   ecrireDirhams(2000.5))
ok('… y compris sur un rond', ecrireDirhams(1525) === '1 525,00', ecrireDirhams(1525))
ok('… et sur un petit montant', ecrireDirhams(80) === '80,00', ecrireDirhams(80))
ok('rien à écrire ne s’écrit pas', ecrireDirhams(null) === '' && ecrireDirhams(undefined) === '')
// Les polices du PDF ne connaissent pas l'espace fine insécable et
// l'impriment en barre oblique : le séparateur doit être une espace
// ordinaire.
ok('le séparateur de milliers est une espace ordinaire',
   !/[  ]/.test(ecrireDirhams(1234567.89)), ecrireDirhams(1234567.89))
ok('le total écrit égale la colonne écrite',
   ecrireDirhams(totalDirhams(auHasard)) === '7 338,00',
   ecrireDirhams(totalDirhams(auHasard)))

// ── Le nom des onglets du classeur ───────────────────────────────────────
// Excel refuse « : \\ / ? * [ ] » et s'arrête à 31 caractères ; un nom
// fautif fait refuser le classeur entier à l'ouverture.
const { code: codeXlsx } = await transformWithOxc(
  fs.readFileSync('src/lib/nomFeuilleExcel.ts', 'utf8'), 'x.ts', { lang: 'ts' })
const { nomDeFeuille } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeXlsx).toString('base64'))

const vus = new Set()
ok('un nom simple passe tel quel', nomDeFeuille('LA COMMUNE', vus) === 'LA COMMUNE')
ok('les caractères interdits tombent',
   nomDeFeuille('SITE A/B [nord] : 2*', new Set()) === 'SITE A B nord 2',
   nomDeFeuille('SITE A/B [nord] : 2*', new Set()))
const long = nomDeFeuille('FONDATION NATIONALE DES MUSEES DU ROYAUME', new Set())
ok('un nom trop long est coupé à 31', long.length === 31, `${long.length} : ${long}`)

// Deux sites qui se confondent une fois tronqués doivent rester distincts.
const memes = new Set()
const a = nomDeFeuille('FONDATION NATIONALE DES MUSEES DU NORD', memes)
const b = nomDeFeuille('FONDATION NATIONALE DES MUSEES DU SUD', memes)
ok('deux noms tronqués identiques sont numérotés', a !== b, `${a} / ${b}`)
ok('… et restent dans la limite', b.length <= 31, `${b.length}`)
ok('un intitulé vide ne donne pas un onglet sans nom',
   nomDeFeuille('   ', new Set()) === 'Virements')

// ── Qui passe où ─────────────────────────────────────────────────────────
// Le développeur avait les onglets et se faisait refuser toutes les
// pages : les gardes de route ne connaissaient pas son rôle.
const { code: codeRoles } = await transformWithOxc(
  fs.readFileSync('src/lib/roles.ts', 'utf8'), 'ro.ts', { lang: 'ts' })
const { aLeDroit, estAdministrateur, estAuDessus } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeRoles).toString('base64'))

ok('le développeur ouvre ce qui est réservé à l’administrateur',
   aLeDroit('dev', ['validator', 'admin']) === true)
ok('… le propriétaire aussi', aLeDroit('owner', ['validator', 'admin']) === true)
ok('… et l’administrateur, évidemment', aLeDroit('admin', ['validator', 'admin']) === true)

// Mais ils n'ouvrent pas ce qui ne passe pas par l'administrateur.
ok('une page du seul pointeur leur reste fermée',
   aLeDroit('dev', ['agent']) === false && aLeDroit('owner', ['agent']) === false)
ok('le bureau n’ouvre pas une page d’administrateur',
   aLeDroit('validator', ['admin']) === false)
ok('le personnel non plus', aLeDroit('rh', ['admin']) === false)
ok('sans rôle, rien ne s’ouvre',
   aLeDroit(undefined, ['admin']) === false && aLeDroit(null, ['agent']) === false)

// La page du journal se nomme explicitement : elle ne s'ouvre qu'à eux.
ok('le journal ne s’ouvre qu’au propriétaire et au développeur',
   aLeDroit('dev', ['owner', 'dev']) === true
   && aLeDroit('owner', ['owner', 'dev']) === true
   && aLeDroit('admin', ['owner', 'dev']) === false)

ok('« au-dessus » ne vise que les deux nouveaux rôles',
   estAuDessus('dev') && estAuDessus('owner')
   && !estAuDessus('admin') && !estAuDessus('validator'))
ok('« au moins administrateur » les comprend tous les trois',
   estAdministrateur('admin') && estAdministrateur('dev') && estAdministrateur('owner')
   && !estAdministrateur('validator') && !estAdministrateur('rh'))

// ── Les comptes d'une société ────────────────────────────────────────────
// Une société peut avoir deux banques ; l'ordre ne part que d'un compte.
const { code: codeComptes } = await transformWithOxc(
  fs.readFileSync('src/lib/comptesSociete.ts', 'utf8'), 'c.ts', { lang: 'ts' })
const { comptesDe } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeComptes).toString('base64'))

const deux = comptesDe('BMCE: 011640000017210001250197 / CIH: 230640396300722101680001')
ok('deux comptes se lisent séparément', deux.length === 2, JSON.stringify(deux))
ok('… la banque de chacun est nommée',
   deux[0].banque === 'BMCE' && deux[1].banque === 'CIH')
ok('… et leurs numéros sont intacts',
   deux[0].rib === '011640000017210001250197'
   && deux[1].rib === '230640396300722101680001')

const seul = comptesDe('007640000601200000078590')
ok('un compte sans étiquette reste un compte', seul.length === 1 && seul[0].banque === null)
ok('… et son numéro se nettoie', comptesDe('0076 4000 0601')[0].rib === '007640000601')

ok('un champ vide ne donne aucun compte',
   comptesDe('').length === 0 && comptesDe(null).length === 0
   && comptesDe(undefined).length === 0)
ok('une étiquette sans numéro est écartée', comptesDe('BMCE: / CIH: 2306').length === 1)

// ── En-têtes : chaque société doit retrouver le sien ─────────────────────
// On charge le vrai module, pas une copie : une copie aurait continué à
// passer pendant que la vraie recherche perdait des sociétés en route.
const { code: codeEntetes } = await transformWithOxc(
  fs.readFileSync('src/lib/entetes.ts', 'utf8'), 'e.ts', { lang: 'ts' })
const { enteteDe, entreprisesAvecEntete } = await import(
  'data:text/javascript;base64,' + Buffer.from(codeEntetes).toString('base64'))

const SOCIETES = entreprisesAvecEntete()
// Le nombre n'est pas écrit en dur : une société de plus ne doit pas
// faire échouer la vérification, elle doit seulement être complète.
ok(`les ${SOCIETES.length} sociétés ont un en-tête`,
   SOCIETES.length >= 17 && SOCIETES.every((s) => enteteDe(s).accent),
   `${SOCIETES.length} société(s)`)
// DEPUIS LE BLOC 90, TOUTES ONT LE LEUR : il est découpé de leur
// papier à en-tête, comme on l'avait fait pour les premières.
ok('aucune société ne reste sans logo',
   SOCIETES.every((s) => enteteDe(s).logo !== null),
   SOCIETES.filter((s) => enteteDe(s).logo === null).join(' · '))
// CHACUNE A SON PAPIER. C'est lui qui porte l'en-tête sur les ordres de
// virement : une société sans papier sortirait sur une feuille blanche.
const sansPapier = SOCIETES.filter((s) => !enteteDe(s).papier)
ok('chaque société a son papier à en-tête', sansPapier.length === 0,
   sansPapier.join(' · '))
// Le papier doit pointer sur un fichier qui existe, et la bande libre
// être dans le bon sens.
const papiersCasses = SOCIETES.filter((s) => {
  const p = enteteDe(s).papier
  return !p || !fs.existsSync('public' + p.image)
    || !(p.haut > 0 && p.bas > p.haut && p.bas < 297)
})
ok('… qui existe, avec une bande libre cohérente', papiersCasses.length === 0,
   papiersCasses.join(' · '))
ok('les accents sont distincts',
   new Set(SOCIETES.map((s) => enteteDe(s).accent)).size === SOCIETES.length,
   String(new Set(SOCIETES.map((s) => enteteDe(s).accent)).size))
ok('la casse et les accents n’empêchent pas la correspondance',
   enteteDe('groupe triple a').accent === '#94040d'
   && enteteDe('Éden Vert Service').accent === '#366d81')
ok('une société inconnue retombe sur l’en-tête neutre',
   enteteDe('SOCIETE INEXISTANTE').logo === null)

// La raison sociale complète ne doit pas faire perdre son papier à une
// société : c'est ce qui arrivait, en silence, avant qu'on ne recolle
// les initiales pointées et qu'on ne laisse tomber la forme juridique.
const MEME_MAISON = [
  ['B.O NETTOYAGE S.A.R.L', 'BO'],
  ['TRIMAX SURVEILLANCE SARL', 'TRIMAX'],
  ['DUO MULTI SERVICE NV', 'DUO MULTI SERVICE'],
  ['SOCIETE SERCLEAN NEGOCE SARL', 'SERCLEAN NEGOCE'],
  ['COOPERATIVE EDEN VERT SERVICE', 'EDEN VERT SERVICE'],
  ['GROUPE TRIPLE AAA', 'GROUPE TRIPLE A'],
]
for (const [ecrit, officiel] of MEME_MAISON) {
  ok(`« ${ecrit} » retrouve ${officiel}`,
     enteteDe(ecrit).logo === enteteDe(officiel).logo
     && enteteDe(ecrit).logo !== null,
     enteteDe(ecrit).logo ?? 'aucun logo')
}

// Les douze ont désormais fourni leur papier à en-tête : plus un seul
// document ne part sur feuille blanche.
const SANS_PAPIER = SOCIETES.filter((s) => !enteteDe(s).papier)
ok('les douze sociétés ont leur papier à en-tête', SANS_PAPIER.length === 0,
   SANS_PAPIER.join(' · '))
ok('… la bande libre descend toujours sous le bandeau',
   SOCIETES.every((s) => {
     const p = enteteDe(s).papier
     return p.haut > 20 && p.bas > p.haut + 150 && p.bas < 290
   }))
ok('… et la raison sociale complète le retrouve aussi',
   Boolean(enteteDe('B.O NETTOYAGE S.A.R.L').papier)
   && Boolean(enteteDe('TRIMAX SURVEILLANCE SARL').papier))

// Le relâchement ne doit pas rapprocher deux maisons différentes.
for (const nom of ['SERVICE SARL', 'SOCIETE GENERALE', 'MAROC TELECOM', 'NETTOYAGE SA']) {
  ok(`« ${nom} » reste sans en-tête`, enteteDe(nom).logo === null,
     enteteDe(nom).logo ?? '')
}

// Le point qui posait problème : imprimer un employé d'une AUTRE société.
const employes = [{ nom: 'A', company_id: 'c1' }, { nom: 'B', company_id: 'c2' }]
const societes = [{ id: 'c1', name: 'GROUPE TRIPLE A' }, { id: 'c2', name: 'EDEN VERT SERVICE' }]
const entrepriseDe = (e) => societes.find((c) => c.id === e.company_id)?.name ?? ''
ok('la fiche prend l’en-tête de la société de l’employé, pas celle affichée',
   enteteDe(entrepriseDe(employes[1])).accent === '#366d81',
   enteteDe(entrepriseDe(employes[1])).accent)
ok('… et non celle du premier employé',
   enteteDe(entrepriseDe(employes[0])).accent !== enteteDe(entrepriseDe(employes[1])).accent)

console.log(`\n=== ${P} réussis, ${F} échoués ===`)
process.exit(F ? 1 : 0)

// ─────────────────────────────────────────────────────────────────
//  LES LOGOS DES FICHES DE POINTAGE
// ─────────────────────────────────────────────────────────────────
section('Chaque société a son logo, pris de son papier à en-tête')
{
  const fsx = await import('node:fs')
  const src = fsx.readFileSync('src/lib/entetes.ts', 'utf8')
  const blocs = [...src.matchAll(/^ {2}(?:'([^']+)'|"([^"]+)"): \{([\s\S]*?)^ {2}\},/gm)]
  ok('les sociétés sont toutes déclarées', blocs.length >= 15, String(blocs.length))
  const sans = []
  const absents = []
  for (const b of blocs) {
    const nom = b[1] ?? b[2]
    const m = b[3].match(/logo: (null|'([^']+)')/)
    if (!m) continue
    if (m[1] === 'null') sans.push(nom)
    else if (!fsx.existsSync('public' + m[2])) absents.push(nom + ' → ' + m[2])
  }
  ok('aucune société ne reste sans logo', sans.length === 0, sans.join(', '))
  ok('… et chaque fichier de logo existe', absents.length === 0, absents.join(', '))
}
