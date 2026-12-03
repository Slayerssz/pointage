import { useLayoutEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { formatDateFr } from '../lib/dates'
import { formatDH } from '../lib/paie'
import { enteteDe } from '../lib/entetes'
import { useFermerSurEchap, useImpression, useModeImpression } from '../lib/impression'
import { genererFichePdf } from '../lib/fichePdf'
import BarreImpression from './BarreImpression'
import PortailImpression from './PortailImpression'
import { HORAIRES, type Employee } from '../lib/types'
import { PIECES, type Piece } from '../lib/pieces'

/**
 * FICHE D'INFORMATIONS PERSONNELLES
 *
 * Deux variantes, même en-tête.
 *
 * « simple » reprend le modèle officiel : couleur de l'entreprise,
 * emplacement photo, matricule, les dix champs (le téléphone en plus du modèle), puis la liste des
 * pièces administratives. C’est celle qu’on classe ou remet.
 *
 * « detaillee » porte tout ce que le registre sait de la personne —
 * téléphone, situation familiale, horaire, repos, salaire, banque,
 * R.I.B. Elle reste au bureau. Une fiche par
 * page dans les deux cas.
 */

/**
 * Une fiche, une page — jamais deux.
 *
 * La fiche tient normalement sur sa page. Mais une adresse longue, un
 * nom de site qui passe à la ligne, et elle déborde d'un centimètre sur
 * une seconde feuille presque vide. Plutôt que de couper — on ne tronque
 * pas l'adresse de quelqu'un sur un document officiel — on réduit
 * légèrement l'ensemble, le temps que ça rentre.
 *
 * La mesure se prend sur le contenu, que `transform` ne touche pas :
 * sa hauteur naturelle reste lisible quelle que soit la réduction déjà
 * appliquée, et le calcul ne tourne donc pas en rond.
 */
const ZONE_IMPRIMABLE = 273 // mm : A4 (297) moins les 12 mm de marge haute et basse
const LARGEUR = 186

function UnePage({ children }: { children: React.ReactNode }) {
  const contenu = useRef<HTMLDivElement>(null)
  const [echelle, setEchelle] = useState(1)

  useLayoutEffect(() => {
    const el = contenu.current
    if (!el) return
    const mesurer = () => {
      const pxParMm = el.getBoundingClientRect().width / LARGEUR
      if (!pxParMm) return
      const max = ZONE_IMPRIMABLE * pxParMm
      const haut = el.scrollHeight
      setEchelle(haut > max ? Math.max(0.6, max / haut) : 1)
    }
    mesurer()
    // Les photos arrivent après coup et peuvent changer la hauteur.
    const o = new ResizeObserver(mesurer)
    o.observe(el)
    return () => o.disconnect()
  }, [])

  return (
    <article
      className="fiche mx-auto my-6 bg-white shadow-xl print:my-0 print:shadow-none"
      // La feuille entière, marge comprise : @page n'en porte plus, sans
      // quoi le navigateur imprimerait sa date et son titre dedans.
      style={{
        width: '210mm', height: '297mm', padding: '12mm',
        overflow: 'hidden', color: '#1a1a1a',
      }}
    >
      <div
        ref={contenu}
        style={{
          width: `${LARGEUR}mm`, padding: '10mm 12mm',
          transform: echelle < 1 ? `scale(${echelle})` : undefined,
          transformOrigin: 'top left',
        }}
      >
        {children}
      </div>
    </article>
  )
}

/** Le département : saisi, sinon déduit de la qualification. */
function departementDe(e: Employee): string {
  if (e.departement) return e.departement
  if (!e.qualification) return ''
  return e.qualification.toUpperCase().replace(/^AGENT(\s+D['’]|\s+DE\s+|\s+)?/i, '').trim()
}

export default function FichePrint({
  employees,
  entreprise,
  sites,
  variante = 'simple',
  pieces = PIECES,
  sitePrincipalNom,
  entrepriseDe,
  onClose,
}: {
  employees: Employee[]
  entreprise: string
  sites: { id: string; name: string }[]
  variante?: 'simple' | 'detaillee'
  /** Les pièces à faire figurer ; aucune, et le pavé disparaît. */
  pieces?: readonly Piece[]
  /** Le site principal de l'annexe, quand la page le connaît. */
  sitePrincipalNom?: (e: Employee) => string | null
  /** La société de chacun. Un lot peut en mêler plusieurs : chaque fiche
   *  porte alors l'en-tête de la sienne, et non celle de la page. */
  entrepriseDe?: (e: Employee) => string
  onClose: () => void
}) {
  const detaillee = variante === 'detaillee'
  const societeDe = (e: Employee) => entrepriseDe?.(e) || entreprise
  const enteteDeLemploye = (e: Employee) => enteteDe(societeDe(e))
  useFermerSurEchap(onClose)
  useModeImpression()

  // Les photos sont téléchargées puis converties en données locales :
  // ainsi elles s'impriment et s'exportent en PDF sans dépendre d'une
  // URL distante, qui bloquerait la capture.
  const chemins = employees.map((e) => e.photo_path).filter((p): p is string => Boolean(p))
  const { data: photos, isLoading: photosEnCours } = useQuery({
    queryKey: ['photos-fiches', chemins],
    enabled: chemins.length > 0,
    queryFn: async (): Promise<Map<string, string>> => {
      const m = new Map<string, string>()
      await Promise.all(chemins.map(async (chemin) => {
        const { data, error } = await supabase.storage.from('photos').download(chemin)
        if (error || !data) return
        const b64 = await new Promise<string>((r) => {
          const fr = new FileReader()
          fr.onload = () => r(String(fr.result))
          fr.readAsDataURL(data)
        })
        m.set(chemin, b64)
      }))
      return m
    },
  })

  // Un logo par fiche qui en a un, plus une photo par fiche qui en a une.
  const nbImages = employees.filter((e) => enteteDeLemploye(e).logo).length +
    (photosEnCours ? 0 : employees.filter((e) => e.photo_path && photos?.get(e.photo_path)).length)
  const { pret, imprimer } = useImpression(photosEnCours ? 0 : nbImages)

  const siteName = (id: string) => sites.find((s) => s.id === id)?.name ?? ''

  return (
    <PortailImpression>
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-800/60 print:static print:bg-white">
      <BarreImpression
        titre={
          (employees.length === 1
            ? `Fiche — ${employees[0].nom_prenom}`
            : `${employees.length} fiches d’informations personnelles`) +
          (detaillee ? ' (détaillée)' : '')
        }
        pret={pret && !photosEnCours}
        imprimer={imprimer}
        nomFichier={
          (employees.length === 1
            ? `Fiche_${employees[0].nom_prenom.replace(/\s+/g, '_')}`
            : `Fiches_${entreprise.replace(/\s+/g, '_')}`) + (detaillee ? '_detaillee' : '')
        }
        genererPdf={detaillee ? undefined : () =>
          genererFichePdf({
            employees,
            entreprise,
            entrepriseDe,
            sites,
            pieces,
            photos,
            nomFichier:
              employees.length === 1
                ? `Fiche_${employees[0].nom_prenom.replace(/\s+/g, '_')}`
                : `Fiches_${entreprise.replace(/\s+/g, '_')}`,
          })
        }
        onClose={onClose}
      />

      <div className="document-imprimable">
        {employees.map((e) => {
          const photo = e.photo_path ? photos?.get(e.photo_path) : undefined
          const enteteFiche = enteteDeLemploye(e)
          const champs: [string, string][] = [
            ['Nom et Prénom', e.nom_prenom],
            ['N° Carte Nationale', e.cin ?? ''],
            ['Adresse', e.adresse ?? ''],
            ['Ville', e.ville ?? ''],
            ['Téléphone', e.telephone ?? ''],
            ['Date de Naissance', e.date_naissance ? formatDateFr(e.date_naissance) : ''],
            ['Département', departementDe(e)],
            ['Qualification', e.qualification ?? ''],
            ['Site', siteName(e.site_id)],
            ['Date d’embauche', e.date_embauche ? formatDateFr(e.date_embauche) : ''],
          ]

          return (
            <UnePage key={e.id}>
              {/* En-tête de l'entreprise */}
              <header className="text-center">
                {enteteFiche.logo ? (
                  <img
                    src={enteteFiche.logo}
                    alt={entreprise}
                    style={{ height: '26mm', margin: '0 auto', objectFit: 'contain' }}
                  />
                ) : (
                  <p
                    className="font-bold uppercase tracking-wide"
                    style={{ color: enteteFiche.accent, fontSize: '15pt' }}
                  >
                    {entreprise}
                  </p>
                )}
              </header>

              {/* Bandeau du titre, encadré de deux filets */}
              <div className="flex items-center" style={{ margin: '7mm 0 6mm' }}>
                <span style={{ flex: 1, height: 1, background: enteteFiche.accent, opacity: 0.45 }} />
                <span
                  className="font-bold uppercase"
                  style={{
                    background: enteteFiche.accent, color: '#fff',
                    padding: '2.6mm 7mm', fontSize: '12.5pt', letterSpacing: '.02em',
                    margin: '0 4mm', whiteSpace: 'nowrap',
                  }}
                >
                  {detaillee ? 'Fiche détaillée du salarié' : 'Fiche d’informations personnelles'}
                </span>
                <span style={{ flex: 1, height: 1, background: enteteFiche.accent, opacity: 0.45 }} />
              </div>

              {/* Photo à gauche, matricule au centre */}
              <div className="flex items-start" style={{ gap: '10mm', marginBottom: '7mm' }}>
                <div
                  className="flex shrink-0 flex-col items-center justify-center"
                  style={{
                    width: '32mm', height: '40mm', border: '1px solid #d4d4d4',
                    borderRadius: '3mm', overflow: 'hidden',
                  }}
                >
                  {photo ? (
                    <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <>
                      <svg viewBox="0 0 24 24" fill="none" stroke="#c9c9c9" strokeWidth="1.5"
                           style={{ width: '9mm', height: '9mm' }}>
                        <path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Z" />
                        <circle cx="12" cy="12.5" r="3.2" />
                      </svg>
                      <span style={{ color: enteteFiche.accent, fontSize: '8pt', letterSpacing: '.08em',
                                     marginTop: '3mm', fontWeight: 600 }}>
                        PHOTO
                      </span>
                    </>
                  )}
                </div>

                <div className="flex-1 text-center" style={{ paddingTop: '6mm' }}>
                  <p className="uppercase" style={{ color: enteteFiche.accent, fontSize: '13pt',
                                                    letterSpacing: '.05em', fontWeight: 600 }}>
                    Matricule N°{' '}
                    <span style={{ fontWeight: 700 }}>
                      {e.matricule != null ? String(e.matricule).padStart(3, '0') : '—'}
                    </span>
                  </p>
                  <span style={{ display: 'block', height: 2, background: enteteFiche.accent,
                                 opacity: 0.75, margin: '2mm auto 0', width: '58mm' }} />
                </div>
              </div>

              {detaillee ? (
                <FicheDetaillee
                  e={e}
                  accent={enteteFiche.accent}
                  siteNom={siteName(e.site_id)}
                  sitePrincipal={sitePrincipalNom?.(e) ?? null}
                />
              ) : (
                <>
                  {/* Les dix champs */}
                  <dl>
                    {champs.map(([label, valeur]) => (
                      <div key={label} className="flex items-baseline" style={{ marginBottom: '4mm' }}>
                        <dt style={{ width: '52mm', color: enteteFiche.accent, fontWeight: 600, fontSize: '10.5pt' }}>
                          {label}
                        </dt>
                        <dd style={{ width: '6mm', color: enteteFiche.accent }}>:</dd>
                        <dd className="uppercase" style={{ fontWeight: 700, fontSize: '10.5pt', flex: 1 }}>
                          {valeur || ' '}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  {/* Pièces administratives — seulement celles demandées */}
                  {pieces.length > 0 && (
                  <>
                  <p
                    className="text-center uppercase"
                    style={{
                      color: enteteFiche.accent, fontWeight: 600, fontSize: '12pt',
                      letterSpacing: '.03em', textDecoration: 'underline',
                      textUnderlineOffset: '2mm', margin: '8mm 0 5mm',
                    }}
                  >
                    Pièces administratives
                  </p>
                  {/* La liste des pièces reste en noir chez toutes les sociétés */}
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                    {pieces.map((piece) => (
                      <li key={piece} className="flex items-baseline" style={{ marginBottom: '3mm' }}>
                        <span style={{ color: '#1a1a1a', marginRight: '4mm', fontSize: '11pt' }}>•</span>
                        <span className="uppercase" style={{ color: '#1a1a1a', fontWeight: 600, fontSize: '10pt' }}>
                          {piece}
                        </span>
                      </li>
                    ))}
                  </ul>
                  </>
                  )}
                </>
              )}
            </UnePage>
          )
        })}
      </div>

      <style>{`@media print { @page { size: A4 portrait; margin: 0; } }`}</style>
    </div>
    </PortailImpression>
  )
}

/**
 * Le corps de la fiche détaillée : tout ce que le registre sait, en
 * sections. Une valeur absente s'imprime « — » plutôt que de laisser un
 * blanc qu'on prendrait pour un oubli d'impression.
 */
function FicheDetaillee({
  e, accent, siteNom, sitePrincipal,
}: {
  e: Employee
  accent: string
  siteNom: string
  sitePrincipal: string | null
}) {
  const ou = (v: string | number | null | undefined) =>
    v == null || v === '' ? '—' : String(v)
  const date = (v: string | null | undefined) => (v ? formatDateFr(v) : '—')
  const horaire = HORAIRES.find((h) => h.code === e.horaire)?.label ?? '—'

  const sections: { titre: string; champs: [string, string][] }[] = [
    {
      titre: 'Identité',
      champs: [
        ['Nom et prénom', e.nom_prenom],
        ['N° C.I.N.', ou(e.cin)],
        ['N° C.N.S.S.', ou(e.cnss)],
        ['Date de naissance', date(e.date_naissance)],
        ['Situation familiale', ou(e.situation_familiale)],
        ['Enfants à charge', ou(e.nombre_enfants)],
      ],
    },
    {
      titre: 'Contact',
      champs: [
        ['Téléphone', ou(e.telephone)],
        ['Adresse', ou(e.adresse)],
        ['Ville', ou(e.ville)],
      ],
    },
    {
      titre: 'Poste',
      champs: [
        ['Site', ou(siteNom)],
        ['Site principal', ou(sitePrincipal)],
        ['Département', ou(departementDe(e))],
        ['Qualification', ou(e.qualification)],
        ['Date d’embauche', date(e.date_embauche)],
        ['Horaire', horaire],
        ['Heures par jour', e.heures_par_jour != null ? `${e.heures_par_jour} h` : '—'],
        ['Jours travaillés (cumul)', ou(e.jours_travailles)],
        ['Statut', e.actif ? 'En poste' : `Sorti${e.date_sortie ? ` le ${formatDateFr(e.date_sortie)}` : ''}`],
      ],
    },
    {
      titre: 'Rémunération',
      champs: [
        ['Salaire mensuel', e.salaire != null ? formatDH(e.salaire) : '—'],
        ['Mode de règlement', ou(e.mode_reglement)],
        ['Banque', ou(e.banque)],
        ['R.I.B.', ou(e.rib)],
      ],
    },
  ]

  return (
    <div style={{ columnCount: 2, columnGap: '10mm', fontSize: '9.5pt' }}>
      {sections.map((sec) => (
        <section key={sec.titre} style={{ breakInside: 'avoid', marginBottom: '5mm' }}>
          <p
            className="uppercase"
            style={{
              color: accent, fontWeight: 700, fontSize: '9pt', letterSpacing: '.06em',
              borderBottom: `1px solid ${accent}`, paddingBottom: '1mm', marginBottom: '2mm',
            }}
          >
            {sec.titre}
          </p>
          <dl>
            {sec.champs.map(([label, valeur]) => (
              <div key={label} className="flex items-baseline" style={{ marginBottom: '1.8mm', gap: '2mm' }}>
                <dt style={{ width: '34mm', flexShrink: 0, color: '#555' }}>{label}</dt>
                <dd style={{ fontWeight: 600, flex: 1, wordBreak: 'break-word' }}>{valeur}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}
