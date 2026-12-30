import { defaultPrintOptions, PAPER_SIZES } from '../../shared/print'
import type { PrintDocument, PrintOptions, PrintRequest } from '../../shared/print'
import { ValidationError } from '../errors'

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function normalizeOptions(input: unknown): PrintOptions {
  const base = defaultPrintOptions()
  if (input === null || typeof input !== 'object') return base
  const raw = input as Record<string, unknown>
  const headerRaw =
    raw.header !== null && typeof raw.header === 'object'
      ? (raw.header as Record<string, unknown>)
      : {}
  const size = String(raw.size ?? 'A4')
  const parts = Array.isArray(raw.parts)
    ? (raw.parts as unknown[]).filter(
        (item): item is PrintOptions['parts'][number] =>
          item === 'student' || item === 'answer' || item === 'answerSheet'
      )
    : base.parts
  const answerLines =
    raw.answerLines === 'compact' || raw.answerLines === 'normal' || raw.answerLines === 'loose'
      ? raw.answerLines
      : base.answerLines
  return {
    ...base,
    size: (size in PAPER_SIZES ? size : 'A4') as PrintOptions['size'],
    orientation: raw.orientation === 'landscape' ? 'landscape' : 'portrait',
    columns: raw.columns === 2 ? 2 : 1,
    template:
      raw.template === 'homework' || raw.template === 'worksheet' || raw.template === 'copybook'
        ? raw.template
        : 'exam',
    fontScale: clamp(raw.fontScale, 0.8, 1.3, base.fontScale),
    parts: parts.length > 0 ? parts : base.parts,
    showScore: raw.showScore !== false,
    showDifficulty: raw.showDifficulty === true,
    judgeStyle: raw.judgeStyle === 'options' ? 'options' : 'bracket',
    scratch: raw.scratch === 'below' || raw.scratch === 'page' ? raw.scratch : 'none',
    blankScale: clamp(raw.blankScale, 0.7, 1.6, base.blankScale),
    answerLines,
    showSolution: raw.showSolution !== false,
    pageNumber: raw.pageNumber !== false,
    showScoreTable: raw.showScoreTable !== false,
    scoreTableReviewer: raw.scoreTableReviewer === true,
    oralColumns: clamp(raw.oralColumns, 2, 6, base.oralColumns),
    verticalColumns: clamp(raw.verticalColumns, 2, 6, base.verticalColumns),
    scoreScheme: raw.scoreScheme === 'standard' ? 'standard' : 'source',
    sectionScoreBox: raw.sectionScoreBox === true,
    sectionNaming:
      raw.sectionNaming === 'standard' || raw.sectionNaming === 'primary'
        ? raw.sectionNaming
        : 'auto',
    handwritingScore: [0, 3, 5, 10].includes(Number(raw.handwritingScore))
      ? Number(raw.handwritingScore)
      : 0,
    sealLine: raw.sealLine === true,
    graphPaper:
      raw.graphPaper === 'grid' || raw.graphPaper === 'dot' ? raw.graphPaper : 'none',
    graphPaperHeight: clamp(raw.graphPaperHeight, 30, 160, base.graphPaperHeight),
    bonusScore: [0, 5, 10, 20].includes(Number(raw.bonusScore)) ? Number(raw.bonusScore) : 0,
    essayColumns: raw.essayColumns === 15 ? 15 : 20,
    essayCellMm: clamp(raw.essayCellMm, 7, 12, base.essayCellMm),
    essayMark: raw.essayMark === true,
    answerStandard: raw.answerStandard === true,
    paperKind:
      raw.paperKind === 'unit' ||
      raw.paperKind === 'midterm' ||
      raw.paperKind === 'final' ||
      raw.paperKind === 'monthly' ||
      raw.paperKind === 'practice'
        ? raw.paperKind
        : 'custom',
    printRuler: raw.printRuler !== false,
    choiceColumns:
      raw.choiceColumns === 1 || raw.choiceColumns === 2 || raw.choiceColumns === 4
        ? raw.choiceColumns
        : 'auto',
    header: {
      school: typeof headerRaw.school === 'string' ? headerRaw.school : '',
      title: typeof headerRaw.title === 'string' ? headerRaw.title : '',
      duration:
        Number.isFinite(Number(headerRaw.duration)) && Number(headerRaw.duration) > 0
          ? Number(headerRaw.duration)
          : null,
      totalScore:
        Number.isFinite(Number(headerRaw.totalScore)) && Number(headerRaw.totalScore) > 0
          ? Number(headerRaw.totalScore)
          : null,
      infoLine: headerRaw.infoLine !== false,
      infoLayout: headerRaw.infoLayout === 'left' ? 'left' : 'top',
      notice: typeof headerRaw.notice === 'string' ? headerRaw.notice : ''
    }
  }
}

function normalizeRequest(payload: unknown): PrintRequest {
  if (payload === null || typeof payload !== 'object') throw new ValidationError('打印参数不合法')
  const raw = payload as Record<string, unknown>
  const userId = Number(raw.userId)
  if (!Number.isInteger(userId) || userId <= 0) throw new ValidationError('打印参数不合法')
  const source = raw.source
  if (source === null || typeof source !== 'object') throw new ValidationError('打印来源不合法')
  const kind = String((source as Record<string, unknown>).kind ?? '')
  const allowed = [
    'practice',
    'exam',
    'paper',
    'wrongbook',
    'bank',
    'custom',
    'manual',
    'hanzi',
    'english',
    'oral-card',
    'pinyin-word'
  ]
  if (!allowed.includes(kind)) throw new ValidationError('打印来源不合法')
  return {
    userId,
    source: source as PrintRequest['source'],
    options: normalizeOptions(raw.options)
  }
}

function defaultFileName(document: PrintDocument): string {
  const stamp = new Date().toISOString().slice(0, 10)
  const safe = `${document.meta.grade}年级${document.meta.subject}_${document.title}_${stamp}`
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 80)
  return `${safe}.pdf`
}

function pdfPageCount(pdf: Buffer): number {
  const text = pdf.toString('latin1')
  const matches = text.match(/\/Type\s*\/Page[^s]/g)
  return matches ? matches.length : 0
}

export { normalizeOptions, normalizeRequest, defaultFileName, pdfPageCount }

