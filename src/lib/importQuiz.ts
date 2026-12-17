import type { Media, MediaType, Question, QType, Quiz } from './types'

type Cell = string | number | boolean | Date | null | undefined

const TYPES: Record<string, QType> = {
  abcd: 'abcd', 'multiple choice': 'abcd', freitext: 'free', 'freie antwort': 'free',
  schieberegler: 'slider', 'schätzfrage': 'slider', reihenfolge: 'order', puzzle: 'order', zuordnen: 'match',
  aufgabe: 'task', 'interaktive aufgabe': 'task', interaktiv: 'task', 'ohne antwort': 'task',
}
const MEDIA: Record<string, MediaType> = { bild: 'image', audio: 'audio', ton: 'audio', video: 'video' }

// prompts of the grey example rows in the template; skipped on import
const EXAMPLES = new Set([
  'Wie viele Beine hat eine Spinne?', 'Wie heißt die Hauptstadt von Australien?', 'In welchem Jahr fiel die Berliner Mauer?',
  'Welches Bauwerk ist auf dem Bild zu sehen?', 'Wie heißt der Song, der gerade läuft? (Titel und Interpret)',
  'Aus welchem Film stammt diese Szene?', 'Sortiere die Planeten nach ihrer Entfernung zur Sonne, die nächsten zuerst.',
  'Ordne jedem Land seine Hauptstadt zu.',
])

export interface ImportResult { quiz: Quiz; errors: string[]; skippedExamples: number }

const str = (c: Cell) => (c === null || c === undefined ? '' : String(c).trim())
const num = (c: Cell) => { const s = str(c).replace(',', '.'); return s === '' ? undefined : Number(s) }

function toMedia(file: string, type: MediaType | undefined, mediaBase: string): Media {
  const t = type ?? (/\.(mp3|wav|ogg|m4a)$/i.test(file) ? 'audio' : /\.(mp4|webm|mov)$/i.test(file) ? 'video' : 'image')
  return { type: t, src: /^https?:\/\//.test(file) ? file : mediaBase + encodeURIComponent(file) }
}

/** Type from the file extension; falls back to the given type (column »Medientyp«), then image. */
function detectType(file: string, fallback: MediaType | undefined): MediaType | undefined {
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file)) return 'audio'
  if (/\.(mp4|webm|mov|m4v)$/i.test(file)) return 'video'
  if (/\.(jpe?g|png|gif|webp|svg|avif|bmp)$/i.test(file)) return 'image'
  return fallback
}

/** »Mediendatei« may hold several file names, separated by ; or line breaks. */
export function splitFiles(cell: string): string[] {
  return cell.split(/[;\n]+/).map(x => x.trim()).filter(Boolean)
}

/** Converts the rows of the sheet »Fragen« (first row = headers) into a quiz. */
export function rowsToQuiz(rows: Cell[][], title: string, mediaBase: string): ImportResult {
  const errors: string[] = []
  let skippedExamples = 0
  const head = rows[0].map(h => str(h).toLowerCase())
  const col = (name: string) => {
    const n = name.toLowerCase(), exact = head.indexOf(n)
    return exact >= 0 ? exact : head.findIndex(h => h.startsWith(n))
  }
  const C = {
    round: col('Runde'), roundName: col('Rundenname'), type: col('Fragetyp'), prompt: col('Frage'),
    mtype: col('Medientyp'), mfile: col('Mediendatei'), smfile: col('Lösungsmedium') >= 0 ? col('Lösungsmedium') : col('Lösungsbild'), opt: [1, 2, 3, 4, 5, 6].map(i => col('Option ' + i)),
    sol: col('Lösung'), pts: col('Punkte'), time: col('Zeit'), min: col('Min'), max: col('Max'),
    step: col('Schritt'), count: col('Anzahl'), unit: col('Einheit'), tol: col('Toleranz'), note: col('Notiz'),
  }
  if (C.type < 0 || C.prompt < 0) return { quiz: { title, rounds: [] }, errors: ['Spalten »Fragetyp« und »Frage« nicht gefunden. Bitte die Vorlage verwenden.'], skippedExamples }

  const rounds = new Map<number, { title: string; questions: Question[] }>()
  rows.slice(1).forEach((r, i) => {
    const line = i + 2
    const prompt = str(r[C.prompt])
    if (!prompt && !str(r[C.type])) return
    if (EXAMPLES.has(prompt)) { skippedExamples++; return }
    const err = (m: string) => errors.push(`Zeile ${line}: ${m}`)
    const type = TYPES[str(r[C.type]).toLowerCase()]
    if (!type) return err(`unbekannter Fragetyp »${str(r[C.type])}«`)
    if (!prompt) return err('Frage fehlt')
    const roundNo = num(r[C.round]) ?? 1
    const opts = C.opt.map(c => (c >= 0 ? str(r[c]) : '')).filter(Boolean)
    const q: Question = { id: `r${line}`, type, prompt, points: num(r[C.pts]) ?? 1 }
    const t = num(r[C.time]); if (t) q.timeLimit = t
    const note = C.note >= 0 ? str(r[C.note]) : ''; if (note) q.note = note
    const mfile = C.mfile >= 0 ? str(r[C.mfile]) : ''
    if (mfile) {
      const files = splitFiles(mfile), mtype = MEDIA[str(r[C.mtype]).toLowerCase()]
      const list = files.length === 1 ? [toMedia(files[0], mtype, mediaBase)] : files.map(f => toMedia(f, detectType(f, mtype), mediaBase))
      q.media = list[0]
      if (list.length > 1) q.moreMedia = list.slice(1)
    }
    const smfile = C.smfile >= 0 ? str(r[C.smfile]) : ''
    if (smfile) q.solutionMedia = toMedia(smfile, undefined, mediaBase)
    const sol = str(r[C.sol])
    switch (type) {
      case 'abcd':
        if (opts.length < 2) return err('ABCD braucht mindestens 2 Optionen')
        q.options = opts.slice(0, 4)
      {
        const allowed = 'ABCD'.slice(0, q.options.length)
        const letters = [...new Set(sol.toUpperCase().replace(/[^A-Z]/g, ''))].sort()
        if (!letters.length || letters.some(l => !allowed.includes(l))) return err(`Lösung muss A bis ${allowed.at(-1)} sein (mehrere richtige z. B. »A, C«)`)
        q.correct = letters.join('')
        break
      }
      case 'free': {
        q.correct = sol
        const n = Math.round(num(r[C.count]) ?? 1)
        if (n > 1) {
          if (n > 10) return err('Anzahl Antworten höchstens 10')
          q.answerCount = n
          const distinct = sol.split(';').map(s => s.trim()).filter(Boolean).length
          if (distinct && distinct < n) return err(`${n} Antworten gefragt, aber nur ${distinct} richtige in der Lösung (mit ; trennen)`)
        }
        break
      }
      case 'task':
        // nothing to answer; »Lösung« is optional (shown at the reveal, e.g. what the task was about)
        if (sol) q.correct = sol
        if (!Number.isInteger(q.points) || q.points < 1 || q.points > 20) return err('Aufgabe: Punkte (Höchstpunktzahl) als ganze Zahl von 1 bis 20 eintragen')
        break
      case 'slider': {
        const min = num(r[C.min]) ?? 0, max = num(r[C.max]) ?? 100, step = num(r[C.step]) ?? 1, correct = num(sol)
        if (correct === undefined || Number.isNaN(correct)) return err('Schieberegler braucht eine Zahl als Lösung')
        if (!(min < max)) return err('Min muss kleiner als Max sein')
        q.slider = { min, max, step, correct, tolerance: num(r[C.tol]) ?? 0, unit: str(r[C.unit]) || undefined }
        break
      }
      case 'order':
        if (opts.length < 2) return err('Reihenfolge braucht mindestens 2 Elemente')
        if (new Set(opts).size < opts.length) return err('Reihenfolge: jedes Element (bzw. jede Bilddatei) darf nur einmal vorkommen')
        q.options = opts
        break
      case 'match': {
        const pairs = opts.map(o => o.split('=').map(x => x.trim()))
        if (pairs.length < 2 || pairs.some(p => p.length !== 2 || !p[0] || !p[1])) return err('Zuordnen braucht mindestens 2 Paare im Format »Links = Rechts«')
        q.pairs = pairs as [string, string][]
        break
      }
    }
    if (!rounds.has(roundNo)) rounds.set(roundNo, { title: '', questions: [] })
    const rd = rounds.get(roundNo)!
    if (!rd.title && C.roundName >= 0) rd.title = str(r[C.roundName])
    rd.questions.push(q)
  })
  const quiz: Quiz = {
    title,
    rounds: [...rounds.entries()].sort((a, b) => a[0] - b[0]).map(([n, r]) => ({ title: r.title || `Runde ${n}`, questions: r.questions })),
  }
  if (!quiz.rounds.length && !errors.length) errors.push('Keine Fragen gefunden.')
  return { quiz, errors, skippedExamples }
}

export async function importFile(file: File, mediaBase: string): Promise<ImportResult> {
  const title = file.name.replace(/\.[^.]+$/, '')
  if (/\.json$/i.test(file.name)) {
    const quiz = JSON.parse(await file.text()) as Quiz
    return { quiz, errors: quiz.rounds?.length ? [] : ['Keine Runden gefunden'], skippedExamples: 0 }
  }
  const { default: readXlsx } = await import('read-excel-file/browser')
  const sheets = await readXlsx(file)
  const sheet = sheets.find(s => s.sheet === 'Fragen') ?? sheets[0]
  return rowsToQuiz(sheet.data as Cell[][], title === 'Fragenkatalog-Vorlage' ? 'Pubquiz' : title, mediaBase)
}
