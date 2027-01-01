import { useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Bold, Download, Plus, Upload } from 'lucide-react'
import { cellId, colIndexToLetter, evaluateCell, type SheetCell, type SheetData } from '../../lib/formulas'
import { exportSheetsToXLSX, importXLSXToSheets } from '../../lib/export'

export function defaultExcelContent(): { sheets: SheetData[] } {
  return {
    sheets: [
      {
        name: 'Sayfa 1',
        rows: 22,
        cols: 10,
        cells: {
          A1: { raw: 'Kalem', bold: true },
          B1: { raw: 'Adet', bold: true, align: 'right' },
          C1: { raw: 'Birim Fiyat', bold: true, align: 'right' },
          D1: { raw: 'Toplam', bold: true, align: 'right' },
          A2: { raw: 'Örnek Hizmet' },
          B2: { raw: '3', align: 'right' },
          C2: { raw: '1500', align: 'right', format: 'currency' },
          D2: { raw: '=B2*C2', align: 'right', format: 'currency' },
          A3: { raw: 'Genel Toplam', bold: true },
          D3: { raw: '=TOPLA(D2:D2)', bold: true, align: 'right', format: 'currency' },
        },
      },
    ],
  }
}

interface Props {
  title: string
  value: { sheets?: SheetData[] }
  readOnly: boolean
  onChange: (next: { sheets: SheetData[] }) => void
}

export default function ExcelEditor({ title, value, readOnly, onChange }: Props) {
  const sheets = value?.sheets?.length ? value.sheets : defaultExcelContent().sheets
  const [activeIdx, setActiveIdx] = useState(0)
  const [selected, setSelected] = useState('A1')
  const [editing, setEditing] = useState(false)

  const sheet = sheets[Math.min(activeIdx, sheets.length - 1)]
  const selectedCell: SheetCell = sheet.cells[selected] || { raw: '' }

  const updateSheet = (updater: (s: SheetData) => SheetData) => {
    const next = sheets.map((s, i) => (i === activeIdx ? updater(s) : s))
    onChange({ sheets: next })
  }

  const updateCell = (ref: string, patch: Partial<SheetCell>) => {
    if (readOnly) return
    updateSheet((s) => ({
      ...s,
      cells: {
        ...s.cells,
        [ref]: { ...(s.cells[ref] || { raw: '' }), ...patch },
      },
    }))
  }

  const formatDisplay = (ref: string): string => {
    const cell = sheet.cells[ref]
    if (!cell || !cell.raw) return ''
    const v = evaluateCell(sheet.cells, ref)
    if (typeof v === 'number') {
      if (cell.format === 'currency') return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺'
      if (cell.format === 'percent') return `${(v * 100).toFixed(1)}%`
      return v.toLocaleString('tr-TR')
    }
    return String(v)
  }

  const handleImportXlsx = async (file: File | undefined) => {
    if (!file || readOnly) return
    const imported = await importXLSXToSheets(file)
    if (imported.length) {
      onChange({ sheets: imported })
      setActiveIdx(0)
      setSelected('A1')
    }
  }

  return (
    <div className="space-y-2.5">
      {/* Toolbar & Formula Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={readOnly}
            onClick={() => updateCell(selected, { bold: !selectedCell.bold })}
            className="crm-btn !p-1.5"
            style={{ background: selectedCell.bold ? 'var(--accent-soft)' : undefined }}
            title="Kalın"
          >
            <Bold size={14} />
          </button>
          <button type="button" disabled={readOnly} onClick={() => updateCell(selected, { align: 'left' })} className="crm-btn !p-1.5" title="Sola Hizala">
            <AlignLeft size={14} />
          </button>
          <button type="button" disabled={readOnly} onClick={() => updateCell(selected, { align: 'center' })} className="crm-btn !p-1.5" title="Ortala">
            <AlignCenter size={14} />
          </button>
          <button type="button" disabled={readOnly} onClick={() => updateCell(selected, { align: 'right' })} className="crm-btn !p-1.5" title="Sağa Hizala">
            <AlignRight size={14} />
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => updateCell(selected, { format: selectedCell.format === 'currency' ? 'general' : 'currency', align: 'right' })}
            className="crm-btn !py-1 !px-2 text-xs font-mono-num"
            style={{ background: selectedCell.format === 'currency' ? 'var(--accent-soft)' : undefined }}
          >
            ₺ Para
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => updateCell(selected, { format: selectedCell.format === 'percent' ? 'general' : 'percent', align: 'right' })}
            className="crm-btn !py-1 !px-2 text-xs font-mono-num"
            style={{ background: selectedCell.format === 'percent' ? 'var(--accent-soft)' : undefined }}
          >
            % Yüzde
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => updateSheet((s) => ({ ...s, rows: Math.min(s.rows + 10, 120) }))}
            className="crm-btn !py-1 !px-2 text-xs"
          >
            +10 Satır
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() => updateSheet((s) => ({ ...s, cols: Math.min(s.cols + 2, 26) }))}
            className="crm-btn !py-1 !px-2 text-xs"
          >
            +2 Sütun
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {!readOnly && (
            <label className="crm-btn !py-1 !px-2.5 text-xs cursor-pointer">
              <Upload size={13} /> .xlsx İçe Aktar
              <input type="file" accept=".xlsx" className="hidden" onChange={(e) => handleImportXlsx(e.target.files?.[0])} />
            </label>
          )}
          <button type="button" onClick={() => exportSheetsToXLSX(sheets, title)} className="crm-btn !py-1 !px-2.5 text-xs">
            <Download size={13} /> .xlsx Dışa Aktar
          </button>
        </div>
      </div>

      {/* Formula Bar */}
      <div className="flex items-center gap-2">
        <span className="w-14 text-center py-1.5 rounded bg-[var(--surface-2)] font-mono-num text-xs font-semibold shrink-0">
          {selected}
        </span>
        <span className="text-xs font-mono-num text-[var(--text-subtle)] shrink-0">fx</span>
        <input
          disabled={readOnly}
          className="crm-input !py-1.5 font-mono-num text-xs"
          placeholder="Değer veya formül girin (Örn: =TOPLA(B2:B10), =ORTALAMA(C2:C5), =A2*B2)"
          value={selectedCell.raw}
          onChange={(e) => updateCell(selected, { raw: e.target.value })}
        />
      </div>

      {/* Grid */}
      <div className="overflow-auto max-h-[62vh] border border-[var(--line)] rounded-md bg-[var(--surface)]">
        <table className="border-collapse text-xs w-max min-w-full">
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-20 w-10 bg-[var(--surface-2)] border-b border-r border-[var(--line)]" />
              {Array.from({ length: sheet.cols }).map((_, c) => (
                <th
                  key={c}
                  className="sticky top-0 z-10 min-w-[110px] py-1.5 px-2 text-center font-mono-num font-medium text-[var(--text-subtle)] bg-[var(--surface-2)] border-b border-r border-[var(--line)]"
                >
                  {colIndexToLetter(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: sheet.rows }).map((_, r) => (
              <tr key={r}>
                <td className="sticky left-0 z-10 text-center font-mono-num text-[11px] text-[var(--text-subtle)] bg-[var(--surface-2)] border-b border-r border-[var(--line)] py-1">
                  {r + 1}
                </td>
                {Array.from({ length: sheet.cols }).map((_, c) => {
                  const cid = cellId(r, c)
                  const cell = sheet.cells[cid]
                  const isSel = selected === cid
                  return (
                    <td
                      key={cid}
                      onClick={() => { setSelected(cid); setEditing(false) }}
                      onDoubleClick={() => { setSelected(cid); if (!readOnly) setEditing(true) }}
                      className="border-b border-r border-[var(--line)] p-0 relative"
                      style={{
                        outline: isSel ? '2px solid var(--accent)' : undefined,
                        outlineOffset: '-2px',
                        textAlign: cell?.align || 'left',
                        fontWeight: cell?.bold ? 600 : 400,
                      }}
                    >
                      {isSel && editing && !readOnly ? (
                        <input
                          autoFocus
                          className="w-full h-full px-2 py-1 bg-[var(--surface)] outline-none font-mono-num text-xs"
                          value={cell?.raw || ''}
                          onChange={(e) => updateCell(cid, { raw: e.target.value })}
                          onBlur={() => setEditing(false)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              setEditing(false)
                              if (r + 1 < sheet.rows) setSelected(cellId(r + 1, c))
                            }
                            if (e.key === 'Escape') setEditing(false)
                          }}
                        />
                      ) : (
                        <div className="px-2 py-1 min-h-[26px] truncate font-mono-num">
                          {formatDisplay(cid)}
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Sheet Tabs */}
      <div className="flex items-center gap-1.5 pt-1">
        {sheets.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() => { setActiveIdx(i); setSelected('A1') }}
            className="text-xs px-3 py-1 rounded border cursor-pointer"
            style={{
              borderColor: i === activeIdx ? 'var(--accent)' : 'var(--line)',
              background: i === activeIdx ? 'var(--accent-soft)' : 'transparent',
              color: i === activeIdx ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            {s.name}
          </button>
        ))}
        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              const next: SheetData = { name: `Sayfa ${sheets.length + 1}`, rows: 22, cols: 10, cells: {} }
              onChange({ sheets: [...sheets, next] })
              setActiveIdx(sheets.length)
            }}
            className="crm-btn crm-btn-ghost !py-1 !px-2 text-xs"
          >
            <Plus size={12} /> Sayfa
          </button>
        )}
      </div>
    </div>
  )
}