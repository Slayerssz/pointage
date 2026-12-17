/**
 * UN CLAVIER ARABE DANS LE LOGICIEL.
 *
 * Le poste du bureau est un Windows configuré en français : pour
 * taper une ligne d'arabe, il faut installer une disposition, la
 * basculer, et savoir où tombent les lettres sur des touches qui ne
 * les portent pas. En pratique, personne ne le fait — on recopie à
 * la main sur le papier, ou l'on demande à quelqu'un d'autre.
 *
 * Les lettres sont rangées comme sur un vrai clavier arabe, et non
 * par ordre alphabétique : celui qui en connaît un s'y retrouve, et
 * celui qui n'en connaît pas cherche de toute façon.
 */

/** Les trois rangées d'un clavier arabe, dans leur ordre habituel. */
const RANGEES = [
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'د'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ'],
]

/** Ce qu'on tape avec la touche majuscule, et qu'on oublie toujours. */
const SECONDES = ['أ', 'إ', 'آ', 'ذ', 'ـ', 'َ', 'ُ', 'ِ', 'ّ', 'ْ', 'ً']

/** Les chiffres arabes d'Orient, pour les documents qui les emploient. */
const CHIFFRES = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩']

export default function ClavierArabe({ onTaper, onEffacer }: {
  onTaper: (lettre: string) => void
  onEffacer: () => void
}) {
  const touche = (c: string, large = false) => (
    <button
      key={c}
      type="button"
      /* « onMouseDown » et non « onClick » : le clic ferait perdre le
         curseur au texte avant qu'on y écrive, et la lettre
         tomberait au début du document. */
      onMouseDown={(e) => { e.preventDefault(); onTaper(c) }}
      className={`rounded-md border border-slate-300 bg-white py-1.5 text-base text-slate-800 hover:bg-emerald-50 hover:border-emerald-400 active:bg-emerald-100 ${
        large ? 'px-4' : 'px-2.5'
      }`}
    >
      {c}
    </button>
  )

  return (
    <div dir="rtl" className="rounded-xl border border-slate-200 bg-slate-50 p-2">
      <div className="mb-1.5 flex flex-wrap justify-center gap-1">
        {CHIFFRES.map((c) => touche(c))}
      </div>
      {RANGEES.map((r, i) => (
        <div key={i} className="mb-1.5 flex flex-wrap justify-center gap-1">
          {r.map((c) => touche(c))}
        </div>
      ))}
      <div className="flex flex-wrap justify-center gap-1">
        {SECONDES.map((c) => touche(c))}
      </div>
      <div className="mt-1.5 flex justify-center gap-1">
        {touche(' ', true)}
        <button
          type="button"
          onMouseDown={(e) => { e.preventDefault(); onEffacer() }}
          className="rounded-md border border-slate-300 bg-white px-4 py-1.5 text-sm text-slate-700 hover:bg-red-50 hover:border-red-300"
        >
          ⌫ Effacer
        </button>
      </div>
      <p dir="ltr" className="mt-2 text-center text-[11px] text-slate-500">
        Clavier arabe du logiciel — rien à installer sur le poste.
      </p>
    </div>
  )
}
