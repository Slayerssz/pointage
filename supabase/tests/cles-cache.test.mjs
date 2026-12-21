// UNE CLÉ DE CACHE, UNE SEULE FORME DE DONNÉES.
//
// React Query range chaque lecture sous sa clé. Si deux écrans lisent des
// choses différentes sous la même clé, le second reçoit la forme du premier :
// le 21 déc. 2026, la grille de pointage rangeait une Map sous
// ['agents-automatises'] et l'onglet « Agents automatisés » des Paramètres,
// qui attend une liste, plantait (« (w.data ?? []).filter is not a function »)
// chaque fois qu'on l'ouvrait après la grille.
//
// Ce test lit tous les useQuery du code : deux clés écrites pareil doivent
// faire la même lecture (même appel à la base, même transformation).
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const fichiers = []
const parcourir = (d) => {
  for (const n of readdirSync(d)) {
    const p = join(d, n)
    if (statSync(p).isDirectory()) parcourir(p)
    else if (/\.(ts|tsx)$/.test(n)) fichiers.push(p)
  }
}
parcourir('src')

/** Le bloc { ... } qui commence à l'indice i (accolades équilibrées). */
const bloc = (s, i) => {
  let n = 0
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') n++
    else if (s[j] === '}' && --n === 0) return s.slice(i, j + 1)
  }
  return s.slice(i)
}

const signature = (corps) => {
  const fn = corps.slice(corps.indexOf('queryFn') >= 0 ? corps.indexOf('queryFn') : 0)
  const appels = fn.match(/\.(rpc|from|select|eq|neq|gte|lte|order|in|is|limit|maybeSingle|single)\([^()]*\)/g) ?? []
  const formes = ['new Map', 'new Set', 'data[0]', 'Object.fromEntries', '.map(', '.reduce(']
    .filter((f) => fn.includes(f))
  return [...appels, ...formes].join(' ').replace(/\s+/g, ' ')
}

const parCle = new Map()
for (const f of fichiers) {
  const s = readFileSync(f, 'utf8')
  for (const m of s.matchAll(/useQuery(?:<[^>]*>)?\(\s*\{/g)) {
    const corps = bloc(s, m.index + m[0].length - 1)
    const k = corps.match(/queryKey:\s*(\[[^\]]*\])/)
    if (!k) continue
    const cle = k[1].replace(/\s+/g, ' ')
    const ligne = s.slice(0, m.index).split('\n').length
    const l = parCle.get(cle) ?? []
    l.push({ ou: `${f}:${ligne}`, sig: signature(corps) })
    parCle.set(cle, l)
  }
}

let fautes = 0
let partagees = 0
for (const [cle, l] of parCle) {
  if (l.length < 2) continue
  partagees++
  const sigs = new Set(l.map((x) => x.sig))
  if (sigs.size > 1) {
    fautes++
    console.error(`✗ clé ${cle} : lectures différentes sous la même clé`)
    for (const x of l) console.error(`    ${x.ou}\n      ${x.sig}`)
  }
}
console.log(`cles-cache : ${parCle.size} clés lues, ${partagees} partagées, ${fautes} conflit(s)`)
if (fautes) process.exit(1)
