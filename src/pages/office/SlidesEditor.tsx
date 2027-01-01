import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Play, Plus, Trash2, X } from 'lucide-react'
import { exportSlidesToPPTX, type SlideElement, type SlideItem } from '../../lib/export'

export function defaultSlidesContent(): { slides: SlideItem[] } {
  return {
    slides: [
      {
        id: 's1',
        bg: '#14161b',
        textColor: '#f4f4f5',
        elements: [
          { id: 'e1', type: 'heading', x: 8, y: 24, w: 84, h: 18, content: 'BDY Kurumsal Sunum', fontSize: 34 },
          { id: 'e2', type: 'text', x: 8, y: 48, w: 72, h: 20, content: 'Dönem özeti, anlaşmalar ve hedef planlaması', fontSize: 16 },
        ],
      },
      {
        id: 's2',
        bg: '#ffffff',
        textColor: '#171717',
        elements: [
          { id: 'e3', type: 'heading', x: 8, y: 10, w: 84, h: 14, content: 'Öne Çıkan Göstergeler', fontSize: 26 },
          { id: 'e4', type: 'metric', x: 8, y: 34, w: 38, h: 30, content: '%100', sublabel: 'Hedef Gerçekleşme', bg: '#f3f1ec', fontSize: 28 },
          { id: 'e5', type: 'metric', x: 52, y: 34, w: 38, h: 30, content: '12 Ay', sublabel: 'Ortalama Anlaşma Süresi', bg: '#f3f1ec', fontSize: 28 },
        ],
      },
    ],
  }
}

const THEMES = [
  { name: 'Kağıt', bg: '#ffffff', textColor: '#171717' },
  { name: 'Grafit', bg: '#14161b', textColor: '#f4f4f5' },
  { name: 'Zümrüt', bg: '#0b3b36', textColor: '#f0fdfa' },
  { name: 'Kobalt', bg: '#172554', textColor: '#eff6ff' },
]

interface Props {
  title: string
  value: { slides?: SlideItem[] }
  readOnly: boolean
  onChange: (next: { slides: SlideItem[] }) => void
}

export default function SlidesEditor({ title, value, readOnly, onChange }: Props) {
  const slides = value?.slides?.length ? value.slides : defaultSlidesContent().slides
  const [activeIdx, setActiveIdx] = useState(0)
  const [selectedElId, setSelectedElId] = useState<string | null>(null)
  const [presenting, setPresenting] = useState(false)

  const slide = slides[Math.min(activeIdx, slides.length - 1)]

  useEffect(() => {
    if (!presenting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresenting(false)
      if (e.key === 'ArrowRight' || e.key === ' ') setActiveIdx((i) => Math.min(i + 1, slides.length - 1))
      if (e.key === 'ArrowLeft') setActiveIdx((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [presenting, slides.length])

  const updateSlide = (updater: (s: SlideItem) => SlideItem) => {
    if (readOnly) return
    onChange({ slides: slides.map((s, i) => (i === activeIdx ? updater(s) : s)) })
  }

  const updateEl = (id: string, patch: Partial<SlideElement>) => {
    updateSlide((s) => ({ ...s, elements: s.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)) }))
  }

  const addElement = (type: SlideElement['type']) => {
    const id = `el_${Date.now().toString(36)}`
    const el: SlideElement =
      type === 'heading'
        ? { id, type, x: 8, y: 12, w: 80, h: 14, content: 'Yeni Başlık', fontSize: 28 }
        : type === 'metric'
        ? { id, type, x: 10, y: 40, w: 34, h: 28, content: '0', sublabel: 'Metrik Başlığı', bg: '#f3f1ec', fontSize: 26 }
        : { id, type, x: 8, y: 32, w: 80, h: 24, content: 'Yeni metin bloğu...', fontSize: 16 }
    updateSlide((s) => ({ ...s, elements: [...s.elements, el] }))
    setSelectedElId(id)
  }

  const addSlide = () => {
    if (readOnly) return
    const next: SlideItem = {
      id: `s_${Date.now().toString(36)}`,
      bg: '#ffffff',
      textColor: '#171717',
      elements: [{ id: `el_${Date.now()}`, type: 'heading', x: 8, y: 14, w: 82, h: 16, content: `Slayt ${slides.length + 1}`, fontSize: 28 }],
    }
    onChange({ slides: [...slides, next] })
    setActiveIdx(slides.length)
  }

  const selectedEl = slide.elements.find((e) => e.id === selectedElId) || null

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {!readOnly && (
            <>
              <button type="button" onClick={addSlide} className="crm-btn !py-1 !px-2.5 text-xs"><Plus size={13} /> Slayt</button>
              <button type="button" onClick={() => addElement('heading')} className="crm-btn !py-1 !px-2 text-xs">+ Başlık</button>
              <button type="button" onClick={() => addElement('text')} className="crm-btn !py-1 !px-2 text-xs">+ Metin</button>
              <button type="button" onClick={() => addElement('metric')} className="crm-btn !py-1 !px-2 text-xs">+ KPI Kutusu</button>
              <div className="flex items-center gap-1 pl-2 ml-1 border-l border-[var(--line)]">
                {THEMES.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    title={t.name}
                    onClick={() => updateSlide((s) => ({ ...s, bg: t.bg, textColor: t.textColor }))}
                    className="w-5 h-5 rounded-full border border-[var(--line-strong)] cursor-pointer"
                    style={{ background: t.bg }}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => setPresenting(true)} className="crm-btn crm-btn-primary !py-1 !px-2.5 text-xs">
            <Play size={13} /> Sunumu Başlat
          </button>
          <button type="button" onClick={() => exportSlidesToPPTX(slides, title)} className="crm-btn !py-1 !px-2.5 text-xs">
            <Download size={13} /> .pptx İndir
          </button>
        </div>
      </div>

      {/* Editor Area */}
      <div className="grid grid-cols-1 lg:grid-cols-[170px_1fr] gap-4">
        {/* Thumbnails */}
        <div className="flex lg:flex-col gap-2 overflow-auto max-h-[60vh] pr-1">
          {slides.map((s, idx) => (
            <div key={s.id} className="relative group shrink-0 w-36 lg:w-full">
              <button
                type="button"
                onClick={() => { setActiveIdx(idx); setSelectedElId(null) }}
                className="w-full aspect-video rounded border p-2 text-left overflow-hidden cursor-pointer flex flex-col justify-between"
                style={{
                  background: s.bg,
                  color: s.textColor,
                  borderColor: idx === activeIdx ? 'var(--accent)' : 'var(--line)',
                  outline: idx === activeIdx ? '2px solid var(--accent)' : undefined,
                }}
              >
                <div className="text-[10px] font-semibold truncate">{s.elements[0]?.content || `Slayt ${idx + 1}`}</div>
                <div className="text-[9px] opacity-60 font-mono-num">#{idx + 1}</div>
              </button>
              {!readOnly && slides.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const next = slides.filter((_, i) => i !== idx)
                    onChange({ slides: next })
                    setActiveIdx(Math.max(0, idx - 1))
                  }}
                  className="absolute top-1 right-1 p-1 rounded bg-black/50 text-white opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* 16:9 Canvas */}
        <div className="space-y-3">
          <div
            className="relative w-full aspect-video rounded-md border border-[var(--line)] overflow-hidden"
            style={{ background: slide.bg, color: slide.textColor }}
            onClick={() => setSelectedElId(null)}
          >
            {slide.elements.map((el) => {
              const sel = selectedElId === el.id
              return (
                <div
                  key={el.id}
                  onClick={(e) => { e.stopPropagation(); setSelectedElId(el.id) }}
                  className="absolute p-3 rounded transition-shadow"
                  style={{
                    left: `${el.x}%`,
                    top: `${el.y}%`,
                    width: `${el.w}%`,
                    height: `${el.h}%`,
                    background: el.bg || 'transparent',
                    color: el.bg ? '#171717' : el.color || slide.textColor,
                    outline: sel ? '2px dashed var(--accent)' : '1px dashed transparent',
                  }}
                >
                  {readOnly ? (
                    <div>
                      <div style={{ fontSize: `${el.fontSize || 16}px`, fontWeight: el.type === 'heading' || el.type === 'metric' ? 700 : 400 }}>{el.content}</div>
                      {el.sublabel && <div className="text-xs opacity-70 mt-1">{el.sublabel}</div>}
                    </div>
                  ) : (
                    <div className="h-full flex flex-col">
                      <textarea
                        className="w-full flex-1 bg-transparent outline-none resize-none leading-snug"
                        style={{ fontSize: `${el.fontSize || 16}px`, fontWeight: el.type === 'heading' || el.type === 'metric' ? 700 : 400 }}
                        value={el.content}
                        onChange={(e) => updateEl(el.id, { content: e.target.value })}
                      />
                      {el.type === 'metric' && (
                        <input
                          className="w-full bg-transparent outline-none text-xs opacity-75"
                          value={el.sublabel || ''}
                          onChange={(e) => updateEl(el.id, { sublabel: e.target.value })}
                          placeholder="Alt etiket"
                        />
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Element Position / Size Controls */}
          {selectedEl && !readOnly && (
            <div className="flex flex-wrap items-center gap-3 text-xs pt-2 border-t border-[var(--line)]">
              <label className="flex items-center gap-1">X% <input type="number" className="crm-input !w-16 !py-1 font-mono-num" value={selectedEl.x} onChange={(e) => updateEl(selectedEl.id, { x: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-1">Y% <input type="number" className="crm-input !w-16 !py-1 font-mono-num" value={selectedEl.y} onChange={(e) => updateEl(selectedEl.id, { y: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-1">G% <input type="number" className="crm-input !w-16 !py-1 font-mono-num" value={selectedEl.w} onChange={(e) => updateEl(selectedEl.id, { w: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-1">Yük% <input type="number" className="crm-input !w-16 !py-1 font-mono-num" value={selectedEl.h} onChange={(e) => updateEl(selectedEl.id, { h: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-1">Punto <input type="number" className="crm-input !w-16 !py-1 font-mono-num" value={selectedEl.fontSize || 16} onChange={(e) => updateEl(selectedEl.id, { fontSize: Number(e.target.value) })} /></label>
              <button
                type="button"
                onClick={() => {
                  updateSlide((s) => ({ ...s, elements: s.elements.filter((e) => e.id !== selectedEl.id) }))
                  setSelectedElId(null)
                }}
                className="crm-btn crm-btn-danger !py-1 !px-2 text-xs ml-auto"
              >
                <Trash2 size={13} /> Bloğu Sil
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Presenter Overlay */}
      {presenting && (
        <div className="fixed inset-0 z-50 flex flex-col" style={{ background: slide.bg, color: slide.textColor }}>
          <div className="flex-1 relative">
            {slide.elements.map((el) => (
              <div
                key={el.id}
                className="absolute p-5 rounded"
                style={{
                  left: `${el.x}%`, top: `${el.y}%`, width: `${el.w}%`, height: `${el.h}%`,
                  background: el.bg || 'transparent',
                  color: el.bg ? '#171717' : el.color || slide.textColor,
                }}
              >
                <div style={{ fontSize: `${(el.fontSize || 16) * 1.45}px`, fontWeight: el.type === 'heading' || el.type === 'metric' ? 700 : 400 }}>
                  {el.content}
                </div>
                {el.sublabel && <div className="text-lg opacity-75 mt-2">{el.sublabel}</div>}
              </div>
            ))}
          </div>
          <div className="px-6 py-3 flex items-center justify-between bg-black/30 text-white text-xs">
            <span className="font-mono-num">{activeIdx + 1} / {slides.length}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setActiveIdx((i) => Math.max(0, i - 1))} className="px-2 py-1 rounded bg-white/15 cursor-pointer"><ChevronLeft size={15} /></button>
              <button onClick={() => setActiveIdx((i) => Math.min(slides.length - 1, i + 1))} className="px-2 py-1 rounded bg-white/15 cursor-pointer"><ChevronRight size={15} /></button>
              <button onClick={() => setPresenting(false)} className="px-2 py-1 rounded bg-white/15 cursor-pointer"><X size={15} /></button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}