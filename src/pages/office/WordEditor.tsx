import { useEffect } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Download, Heading1, Heading2,
  Highlighter, Italic, List, ListOrdered, Printer, Quote, Redo, Table as TableIcon, Underline as UnderlineIcon, Undo,
} from 'lucide-react'
import { exportHtmlToDOCX } from '../../lib/export'

export function defaultWordContent(): { html: string } {
  return {
    html: '<h1>Kurumsal Belge</h1><p>Buraya sözleşme, toplantı notu veya raporunuzu yazabilirsiniz.</p>',
  }
}

interface Props {
  title: string
  value: { html?: string }
  readOnly: boolean
  onChange: (next: { html: string }) => void
}

export default function WordEditor({ title, value, readOnly, onChange }: Props) {
  const editor = useEditor({
    editable: !readOnly,
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: value?.html || defaultWordContent().html,
    editorProps: {
      attributes: { class: 'word-prose' },
    },
    onUpdate: ({ editor: ed }) => {
      onChange({ html: ed.getHTML() })
    },
  })

  useEffect(() => {
    if (editor && value?.html !== undefined && value.html !== editor.getHTML()) {
      editor.commands.setContent(value.html, false)
    }
  }, [editor, value?.html])

  if (!editor) return null

  const toolBtn = (active: boolean, onClick: () => void, icon: React.ReactNode, label: string) => (
    <button
      type="button"
      disabled={readOnly}
      onClick={onClick}
      title={label}
      className="crm-btn !p-1.5"
      style={{ background: active ? 'var(--accent-soft)' : undefined, color: active ? 'var(--accent)' : undefined }}
    >
      {icon}
    </button>
  )

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
        <div className="flex flex-wrap items-center gap-1">
          {toolBtn(editor.isActive('heading', { level: 1 }), () => editor.chain().focus().toggleHeading({ level: 1 }).run(), <Heading1 size={14} />, 'Başlık 1')}
          {toolBtn(editor.isActive('heading', { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), <Heading2 size={14} />, 'Başlık 2')}
          {toolBtn(editor.isActive('bold'), () => editor.chain().focus().toggleBold().run(), <Bold size={14} />, 'Kalın')}
          {toolBtn(editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run(), <Italic size={14} />, 'İtalik')}
          {toolBtn(editor.isActive('underline'), () => editor.chain().focus().toggleUnderline().run(), <UnderlineIcon size={14} />, 'Altı Çizili')}
          {toolBtn(editor.isActive('highlight'), () => editor.chain().focus().toggleHighlight().run(), <Highlighter size={14} />, 'Vurgula')}
          {toolBtn(editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run(), <List size={14} />, 'Madde İşareti')}
          {toolBtn(editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered size={14} />, 'Numaralı Liste')}
          {toolBtn(editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run(), <Quote size={14} />, 'Alıntı')}
          {toolBtn(editor.isActive({ textAlign: 'left' }), () => editor.chain().focus().setTextAlign('left').run(), <AlignLeft size={14} />, 'Sola')}
          {toolBtn(editor.isActive({ textAlign: 'center' }), () => editor.chain().focus().setTextAlign('center').run(), <AlignCenter size={14} />, 'Ortala')}
          {toolBtn(editor.isActive({ textAlign: 'right' }), () => editor.chain().focus().setTextAlign('right').run(), <AlignRight size={14} />, 'Sağa')}
          {toolBtn(false, () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), <TableIcon size={14} />, 'Tablo Ekle')}
          {toolBtn(false, () => editor.chain().focus().undo().run(), <Undo size={14} />, 'Geri Al')}
          {toolBtn(false, () => editor.chain().focus().redo().run(), <Redo size={14} />, 'Yinele')}
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={() => window.print()} className="crm-btn !py-1 !px-2.5 text-xs">
            <Printer size={13} /> Yazdır / PDF
          </button>
          <button type="button" onClick={() => exportHtmlToDOCX(editor.getHTML(), title)} className="crm-btn !py-1 !px-2.5 text-xs">
            <Download size={13} /> .docx İndir
          </button>
        </div>
      </div>

      {/* A4 Sheet Surface */}
      <div className="max-w-[820px] mx-auto bg-[var(--surface)] border border-[var(--line)] rounded-md px-10 py-10">
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}