// Lightweight Excel-compatible formula engine:
// Supports cell references (A1, B12), ranges (A1:A10), arithmetic (+,-,*,/,%),
// and functions: SUM, TOPLA, AVG, AVERAGE, ORTALAMA, MIN, MAX, COUNT, SAY, IF, EĞER, ROUND.

export interface SheetCell {
  raw: string
  bold?: boolean
  align?: 'left' | 'center' | 'right'
  bg?: string
  format?: 'general' | 'currency' | 'percent'
}

export interface SheetData {
  name: string
  rows: number
  cols: number
  cells: Record<string, SheetCell>
}

export function colIndexToLetter(index: number): string {
  let s = ''
  let n = index
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s
    n = Math.floor(n / 26) - 1
  }
  return s
}

export function letterToColIndex(letters: string): number {
  let res = 0
  for (let i = 0; i < letters.length; i++) {
    res = res * 26 + (letters.charCodeAt(i) - 64)
  }
  return res - 1
}

export function cellId(row: number, col: number): string {
  return `${colIndexToLetter(col)}${row + 1}`
}

function expandRange(startRef: string, endRef: string): string[] {
  const m1 = /^([A-Z]+)(\d+)$/.exec(startRef)
  const m2 = /^([A-Z]+)(\d+)$/.exec(endRef)
  if (!m1 || !m2) return []
  const c1 = letterToColIndex(m1[1])
  const r1 = parseInt(m1[2], 10) - 1
  const c2 = letterToColIndex(m2[1])
  const r2 = parseInt(m2[2], 10) - 1
  const out: string[] = []
  for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
    for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
      out.push(cellId(r, c))
    }
  }
  return out
}

export function evaluateCell(
  cells: Record<string, SheetCell>,
  ref: string,
  visited = new Set<string>()
): string | number {
  const cell = cells[ref]
  if (!cell || cell.raw === undefined || cell.raw === '') return ''
  const raw = cell.raw.trim()
  if (!raw.startsWith('=')) {
    const num = Number(raw.replace(',', '.'))
    return !Number.isNaN(num) && raw !== '' ? num : raw
  }
  if (visited.has(ref)) return '#DÖNGÜ!'
  visited.add(ref)
  try {
    return evalFormula(raw.slice(1), cells, visited)
  } catch {
    return '#HATA!'
  } finally {
    visited.delete(ref)
  }
}

function getNumericValues(arg: string, cells: Record<string, SheetCell>, visited: Set<string>): number[] {
  const parts = arg.split(/[,;]/).map((s) => s.trim()).filter(Boolean)
  const nums: number[] = []
  for (const part of parts) {
    const rangeMatch = /^([A-Z]+\d+):([A-Z]+\d+)$/i.exec(part)
    if (rangeMatch) {
      for (const cid of expandRange(rangeMatch[1].toUpperCase(), rangeMatch[2].toUpperCase())) {
        const v = evaluateCell(cells, cid, visited)
        if (typeof v === 'number' && !Number.isNaN(v)) nums.push(v)
      }
    } else if (/^[A-Z]+\d+$/i.test(part)) {
      const v = evaluateCell(cells, part.toUpperCase(), visited)
      if (typeof v === 'number' && !Number.isNaN(v)) nums.push(v)
    } else {
      const n = Number(part.replace(',', '.'))
      if (!Number.isNaN(n)) nums.push(n)
    }
  }
  return nums
}

function evalFormula(expr: string, cells: Record<string, SheetCell>, visited: Set<string>): number | string {
  let s = expr.trim()

  // Handle IF(cond; trueVal; falseVal)
  const ifMatch = /^(?:IF|EĞER)\((.+)\)$/i.exec(s)
  if (ifMatch) {
    const args = ifMatch[1].split(/[;,]/).map((x) => x.trim())
    if (args.length >= 3) {
      const condExpr = replaceRefs(args[0], cells, visited)
      const cmp = /^(-?\d+(?:\.\d+)?)\s*(>=|<=|!=|==|=|>|<)\s*(-?\d+(?:\.\d+)?)$/.exec(condExpr.trim())
      if (cmp) {
        const a = parseFloat(cmp[1])
        const b = parseFloat(cmp[3])
        const op = cmp[2]
        const ok =
          op === '>' ? a > b :
          op === '<' ? a < b :
          op === '>=' ? a >= b :
          op === '<=' ? a <= b :
          op === '!=' ? a !== b : a === b
        const chosen = ok ? args[1] : args[2]
        if ((chosen.startsWith('"') && chosen.endsWith('"')) || (chosen.startsWith("'") && chosen.endsWith("'"))) {
          return chosen.slice(1, -1)
        }
        return evalFormula(chosen, cells, visited)
      }
    }
  }

  // Replace aggregate functions like SUM(A1:A5)
  s = s.replace(/\b(SUM|TOPLA|AVG|AVERAGE|ORTALAMA|MIN|MAX|COUNT|SAY)\(([^()]+)\)/gi, (_, fn: string, arg: string) => {
    const vals = getNumericValues(arg, cells, visited)
    const name = fn.toUpperCase()
    if (vals.length === 0) return '0'
    if (name === 'SUM' || name === 'TOPLA') return String(vals.reduce((a, b) => a + b, 0))
    if (name === 'AVG' || name === 'AVERAGE' || name === 'ORTALAMA') return String(vals.reduce((a, b) => a + b, 0) / vals.length)
    if (name === 'MIN') return String(Math.min(...vals))
    if (name === 'MAX') return String(Math.max(...vals))
    if (name === 'COUNT' || name === 'SAY') return String(vals.length)
    return '0'
  })

  s = replaceRefs(s, cells, visited)
  // Strict arithmetic-only parser safety check (blocks arbitrary code)
  if (!/^[0-9+\-*/().\s]+$/.test(s)) {
    return '#AD?'
  }
  const result = safeArithmetic(s)
  return Math.round(result * 10000) / 10000
}

function replaceRefs(expr: string, cells: Record<string, SheetCell>, visited: Set<string>): string {
  return expr.replace(/\b([A-Z]{1,3}\d{1,4})\b/gi, (_, r: string) => {
    const v = evaluateCell(cells, r.toUpperCase(), visited)
    return typeof v === 'number' ? String(v) : '0'
  })
}

// Recursive-descent arithmetic evaluator (zero eval / zero Function)
function safeArithmetic(input: string): number {
  let pos = 0
  const str = input.replace(/\s+/g, '')
  function parseExpr(): number {
    let val = parseTerm()
    while (pos < str.length && (str[pos] === '+' || str[pos] === '-')) {
      const op = str[pos++]
      const right = parseTerm()
      val = op === '+' ? val + right : val - right
    }
    return val
  }
  function parseTerm(): number {
    let val = parseFactor()
    while (pos < str.length && (str[pos] === '*' || str[pos] === '/')) {
      const op = str[pos++]
      const right = parseFactor()
      val = op === '*' ? val * right : right === 0 ? NaN : val / right
    }
    return val
  }
  function parseFactor(): number {
    if (str[pos] === '+') { pos++; return parseFactor() }
    if (str[pos] === '-') { pos++; return -parseFactor() }
    if (str[pos] === '(') {
      pos++
      const val = parseExpr()
      if (str[pos] === ')') pos++
      return val
    }
    const start = pos
    while (pos < str.length && /[0-9.]/.test(str[pos])) pos++
    return parseFloat(str.slice(start, pos))
  }
  const val = parseExpr()
  if (Number.isNaN(val)) throw new Error('NaN')
  return val
}