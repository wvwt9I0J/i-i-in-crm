import type { SheetData } from './formulas'
import { cellId, evaluateCell } from './formulas'

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportRowsToCSV(headers: string[], rows: (string | number | boolean)[][], filename: string) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))]
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`)
}

// Lazy-loaded real .xlsx export via open-source ExcelJS
export async function exportSheetsToXLSX(sheets: SheetData[], filename: string) {
  const ExcelJS = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name || 'Sayfa')
    for (let r = 0; r < s.rows; r++) {
      const rowVals: (string | number)[] = []
      let hasData = false
      for (let c = 0; c < s.cols; c++) {
        const cid = cellId(r, c)
        const val = evaluateCell(s.cells, cid)
        if (val !== '') hasData = true
        rowVals.push(val)
      }
      if (hasData) {
        const row = ws.getRow(r + 1)
        rowVals.forEach((v, idx) => {
          const cell = row.getCell(idx + 1)
          cell.value = v
          const meta = s.cells[cellId(r, idx)]
          if (meta?.bold) cell.font = { bold: true }
        })
      }
    }
  }
  const buf = await wb.xlsx.writeBuffer()
  triggerDownload(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`
  )
}

export async function importXLSXToSheets(file: File): Promise<SheetData[]> {
  const ExcelJS = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const sheets: SheetData[] = []
  wb.eachSheet((ws) => {
    const cells: SheetData['cells'] = {}
    const maxR = Math.max(ws.rowCount, 24)
    const maxC = Math.max(ws.columnCount, 12)
    ws.eachRow((row, rIdx) => {
      row.eachCell((cell, cIdx) => {
        const cid = cellId(rIdx - 1, cIdx - 1)
        const v = cell.value
        let raw = ''
        if (v && typeof v === 'object' && 'formula' in v) {
          raw = `=${(v as { formula: string }).formula}`
        } else if (v && typeof v === 'object' && 'result' in v) {
          raw = String((v as { result: unknown }).result ?? '')
        } else if (v !== null && v !== undefined) {
          raw = String(v)
        }
        cells[cid] = { raw, bold: Boolean(cell.font?.bold) }
      })
    })
    sheets.push({ name: ws.name, rows: Math.min(maxR + 4, 80), cols: Math.min(maxC + 2, 26), cells })
  })
  return sheets
}

// Lazy-loaded real .docx export via open-source docx
export async function exportHtmlToDOCX(html: string, title: string) {
  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = await import('docx')
  const parser = new DOMParser()
  const dom = parser.parseFromString(html || '<p></p>', 'text/html')
  const paragraphs: InstanceType<typeof Paragraph>[] = []

  dom.body.childNodes.forEach((node) => {
    const text = (node.textContent || '').trim()
    if (!text) return
    const tag = (node as HTMLElement).tagName?.toLowerCase()
    if (tag === 'h1') {
      paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_1 }))
    } else if (tag === 'h2') {
      paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_2 }))
    } else if (tag === 'h3') {
      paragraphs.push(new Paragraph({ text, heading: HeadingLevel.HEADING_3 }))
    } else {
      paragraphs.push(new Paragraph({ children: [new TextRun({ text })] }))
    }
  })

  if (paragraphs.length === 0) {
    paragraphs.push(new Paragraph({ text: title }))
  }

  const doc = new Document({ sections: [{ children: paragraphs }] })
  const blob = await Packer.toBlob(doc)
  triggerDownload(blob, `${title || 'belge'}.docx`)
}

export interface SlideElement {
  id: string
  type: 'heading' | 'text' | 'metric' | 'note'
  x: number
  y: number
  w: number
  h: number
  content: string
  sublabel?: string
  color?: string
  bg?: string
  fontSize?: number
}

export interface SlideItem {
  id: string
  bg: string
  textColor: string
  elements: SlideElement[]
}

// Lazy-loaded real .pptx export via open-source PptxGenJS
export async function exportSlidesToPPTX(slides: SlideItem[], title: string) {
  const mod = await import('pptxgenjs')
  const PptxGenJS = mod.default
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_16x9'
  pptx.title = title

  for (const s of slides) {
    const slide = pptx.addSlide()
    slide.background = { color: (s.bg || '#ffffff').replace('#', '') }
    for (const el of s.elements) {
      const xIn = (el.x / 100) * 10
      const yIn = (el.y / 100) * 5.625
      const wIn = (el.w / 100) * 10
      const hIn = (el.h / 100) * 5.625
      slide.addText(el.sublabel ? `${el.content}\n${el.sublabel}` : el.content, {
        x: xIn,
        y: yIn,
        w: wIn,
        h: hIn,
        fontSize: el.fontSize || (el.type === 'heading' ? 28 : el.type === 'metric' ? 24 : 15),
        bold: el.type === 'heading' || el.type === 'metric',
        color: (el.color || s.textColor || '#171717').replace('#', ''),
        fill: el.bg ? { color: el.bg.replace('#', '') } : undefined,
        valign: 'top',
      })
    }
  }
  await pptx.writeFile({ fileName: `${title || 'sunum'}.pptx` })
}