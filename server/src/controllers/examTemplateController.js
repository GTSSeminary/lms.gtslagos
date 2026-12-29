import ExcelJS from 'exceljs'
import { httpError } from '../utils/httpError.js'

const MCQ_HEADERS = [
  'Question', 'Option A', 'Option B', 'Option C', 'Option D',
  'Option E (optional)', 'Option F (optional)', 'Correct Answer',
]
const ESSAY_HEADERS = ['Question']

const cellText = (cell) => {
  const v = cell?.value
  if (v == null) return ''
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('').trim()
    if ('result' in v) return String(v.result ?? '').trim()
    if ('text' in v) return String(v.text ?? '').trim()
    if (v.hyperlink) return String(v.text || v.hyperlink).trim()
    return ''
  }
  return String(v).trim()
}

const normalizeHeader = (value) =>
  cellText({ value })
    .toLowerCase()
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const styleHeader = (row) => {
  row.height = 24
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } }
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } } }
  })
}

const buildInstructions = (sheet, type) => {
  sheet.columns = [{ width: 110 }]
  const lines = type === 'mcq'
    ? [
        ['MCQ QUESTION TEMPLATE', true],
        ['', false],
        ['1. Open the "Questions" tab.', false],
        ['2. Write one question per row. Put the full question in column A.', false],
        ['3. Put each option in its own Option column. You need at least two options.', false],
        ['4. In "Correct Answer", type the letter of the correct option (A, B, C, D, E or F).', false],
        ['5. Delete the example row before uploading, or leave it — rows starting with "Example:" are ignored.', false],
        ['6. Save the file as .xlsx, then upload it in the Exam builder.', false],
        ['', false],
        ['Do not rename the "Questions" sheet or change the column headings.', false],
      ]
    : [
        ['ESSAY QUESTION TEMPLATE', true],
        ['', false],
        ['1. Open the "Questions" tab.', false],
        ['2. Write one essay question per row in column A.', false],
        ['3. Delete the example row before uploading, or leave it — rows starting with "Example:" are ignored.', false],
        ['4. Save the file as .xlsx, then upload it in the Exam builder.', false],
        ['', false],
        ['Do not rename the "Questions" sheet or change the column headings.', false],
      ]
  lines.forEach(([text, bold], i) => {
    const cell = sheet.getCell(i + 1, 1)
    cell.value = text
    cell.font = bold ? { bold: true, size: 14, color: { argb: 'FF0F172A' } } : { size: 11, color: { argb: 'FF334155' } }
    cell.alignment = { wrapText: true, vertical: 'middle' }
  })
  sheet.getRow(1).height = 30
}

export const downloadExamTemplate = async (req, res, next) => {
  try {
    const type = req.params.type === 'essay' ? 'essay' : 'mcq'
    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'GTS School Management System'
    workbook.created = new Date()

    const instructions = workbook.addWorksheet('Instructions')
    buildInstructions(instructions, type)

    const sheet = workbook.addWorksheet('Questions')
    const headers = type === 'mcq' ? MCQ_HEADERS : ESSAY_HEADERS
    sheet.addRow(headers)
    styleHeader(sheet.getRow(1))
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
    headers.forEach((h, i) => {
      sheet.getColumn(i + 1).width = type === 'mcq' && i === 0 ? 60 : (i === 0 ? 80 : 22)
    })

    if (type === 'mcq') {
      sheet.addRow([
        'Example: What is 2 + 2?', '3', '4', '5', '6', '', '', 'B',
      ])
      sheet.getRow(2).eachCell((cell) => {
        cell.font = { italic: true, color: { argb: 'FF94A3B8' } }
      })
      sheet.getCell(2, 8).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: ['"A,B,C,D,E,F"'],
        prompt: 'Choose A–F',
        promptTitle: 'Correct answer',
        error: 'Use a letter A–F',
        errorTitle: 'Invalid answer',
        showErrorMessage: true,
      }
      for (let r = 2; r <= 500; r++) {
        sheet.getCell(r, 8).dataValidation = {
          type: 'list',
          allowBlank: true,
          formulae: ['"A,B,C,D,E,F"'],
          showErrorMessage: true,
          error: 'Use a letter A–F',
          errorTitle: 'Invalid answer',
        }
      }
    } else {
      sheet.addRow(['Example: Explain the meaning of grace in your own words.'])
      sheet.getRow(2).eachCell((cell) => {
        cell.font = { italic: true, color: { argb: 'FF94A3B8' } }
      })
    }

    const buffer = await workbook.xlsx.writeBuffer()
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename="${type}_questions_template.xlsx"`)
    res.end(Buffer.from(buffer))
  } catch (error) {
    next(error)
  }
}

export const uploadExamTemplate = async (req, res, next) => {
  try {
    if (!req.file) throw httpError(400, 'No Excel file uploaded')
    const type = req.params.type === 'essay' ? 'essay' : 'mcq'
    const workbook = new ExcelJS.Workbook()
    try {
      await workbook.xlsx.load(req.file.buffer)
    } catch {
      throw httpError(400, 'Could not read that file. Upload a valid .xlsx template.')
    }

    const sheet = workbook.getWorksheet('Questions') || workbook.worksheets[0]
    if (!sheet) throw httpError(400, 'The workbook has no Questions sheet')

    const headers = []
    sheet.getRow(1).eachCell((cell, colNumber) => {
      if (colNumber > 0 && colNumber <= 16384) headers[colNumber] = normalizeHeader(cell.value)
    })

    const findCol = (...names) => {
      const idx = headers.findIndex((h) => h && names.includes(h))
      return idx > 0 ? idx : 0
    }

    let questionCol = findCol('question', 'question text', 'questions')
    const optionNames = ['a', 'b', 'c', 'd', 'e', 'f']
    let optionCols = optionNames.map((letter) =>
      findCol(`option ${letter}`, `choice ${letter}`, `answer ${letter}`, `option ${letter} text`)
    )
    let correctCol = findCol('correct answer', 'correct', 'answer', 'correct option', 'answer key')

    // Fall back to template column positions when headers are missing/custom but row 1 looks like data.
    let firstDataRow = 2
    if (!questionCol) {
      questionCol = 1
      if (type === 'mcq') {
        optionCols = [2, 3, 4, 5, 6, 7]
        correctCol = 8
      }
      firstDataRow = 1
    }

    if (type === 'mcq' && (!optionCols[0] || !optionCols[1])) {
      throw httpError(400, 'MCQ template needs at least "Option A" and "Option B" columns')
    }

    // Never pass 0 or -1 to getCell (ExcelJS only supports columns 1..16384).
    const cellAt = (row, col) => (col > 0 && col <= 16384 ? cellText(row.getCell(col)) : '')

    const questions = []
    let skipped = 0
    const lastRow = sheet.rowCount

    for (let r = firstDataRow; r <= lastRow; r++) {
      const row = sheet.getRow(r)
      const text = cellAt(row, questionCol)
      if (!text) continue
      if (/^example\s*:/i.test(text)) { skipped++; continue }

      if (type === 'essay') {
        questions.push({ text })
        continue
      }

      const options = optionCols
        .map((col, i) => ({ key: String.fromCharCode(65 + i), label: col ? cellAt(row, col) : '' }))
        .filter((o) => o.label)
      if (options.length < 2) { skipped++; continue }

      const answerRaw = correctCol ? cellAt(row, correctCol) : ''
      const correct = answerRaw.toUpperCase().trim().slice(0, 1)
      // Skip instead of silently choosing A when the answer key is missing/invalid.
      if (!options.some((o) => o.key === correct)) { skipped++; continue }

      questions.push({ text, options, correctAnswer: correct })
    }

    if (!questions.length) throw httpError(400, 'No valid questions found. Check the Questions tab and make sure each MCQ has a valid Correct Answer (A–F).')
    res.json({ questions, count: questions.length, skipped })
  } catch (error) {
    next(error)
  }
}
