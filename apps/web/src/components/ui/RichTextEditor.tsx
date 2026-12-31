import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle } from '@tiptap/extension-text-style'
import { Color } from '@tiptap/extension-color'
import Placeholder from '@tiptap/extension-placeholder'
import {
  AlignCenter, AlignLeft, AlignRight, Baseline, Bold, Check, ChevronDown, Code2, Heading1,
  Heading2, Italic, Link2, List, ListOrdered, Quote, Strikethrough, Underline as UnderlineIcon, X,
} from 'lucide-react'
import { cn } from '../../lib/cn'

/**
 * Text colours offered to a writer. A short, fixed list rather than a colour wheel: the
 * point is emphasis, and an arbitrary hex is how a description ends up unreadable against
 * the page or invisible in dark mode. Every one of these is a token already used in the
 * product.
 */
const COLOURS = [
  { label: 'Default', value: '' },
  { label: 'Teal', value: '#0D8F80' },
  { label: 'Amber', value: '#B8761F' },
  { label: 'Violet', value: '#7C5CBF' },
  { label: 'Muted', value: '#6B7280' },
]

const ALIGNMENTS = [
  { label: 'Left', value: 'left', icon: AlignLeft },
  { label: 'Centre', value: 'center', icon: AlignCenter },
  { label: 'Right', value: 'right', icon: AlignRight },
] as const

function ToolbarButton({
  active,
  label,
  onClick,
  children,
}: {
  active?: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      // Pressing a toolbar button must not steal the selection from the document, or
      // the command it runs would have nothing to act on.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-lg transition',
        active ? 'bg-teal-50 text-teal-700' : 'text-ink-muted hover:bg-sunken hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}

/** The divider between groups of related controls. */
const Sep = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-line" />

function Toolbar({ editor }: { editor: Editor }) {
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkDraft, setLinkDraft] = useState('')
  const [colourOpen, setColourOpen] = useState(false)
  const [alignOpen, setAlignOpen] = useState(false)
  const barRef = useRef<HTMLDivElement>(null)

  // One handler for both popovers: clicking anywhere else closes them.
  useEffect(() => {
    if (!colourOpen && !alignOpen) return
    const onDown = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) {
        setColourOpen(false)
        setAlignOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [colourOpen, alignOpen])

  const openLink = () => {
    setLinkDraft(editor.getAttributes('link').href ?? '')
    setLinkOpen(true)
  }

  const applyLink = () => {
    const href = linkDraft.trim()
    if (!href) {
      editor.chain().focus().unsetLink().run()
    } else {
      // A bare domain is what people type; without a scheme the browser would read it
      // as a path on this site.
      const url = /^https?:\/\//i.test(href) ? href : `https://${href}`
      editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
    }
    setLinkOpen(false)
  }

  const currentAlign =
    ALIGNMENTS.find((a) => editor.isActive({ textAlign: a.value })) ?? ALIGNMENTS[0]

  return (
    <div ref={barRef} className="relative border-b border-line bg-canvas">
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
        <ToolbarButton
          label="Bold"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Underline"
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Strike-through"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="h-4 w-4" />
        </ToolbarButton>

        <Sep />

        <ToolbarButton label="Link" active={editor.isActive('link')} onClick={openLink}>
          <Link2 className="h-4 w-4" />
        </ToolbarButton>

        <Sep />

        <ToolbarButton
          label="Heading 1"
          active={editor.isActive('heading', { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Heading 2"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>

        <Sep />

        <ToolbarButton
          label="Bullet list"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Quote"
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Code block"
          active={editor.isActive('codeBlock')}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <Code2 className="h-4 w-4" />
        </ToolbarButton>

        <Sep />

        <ToolbarButton
          label="Text colour"
          active={colourOpen}
          onClick={() => {
            setAlignOpen(false)
            setColourOpen((v) => !v)
          }}
        >
          <Baseline className="h-4 w-4" />
        </ToolbarButton>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setColourOpen(false)
            setAlignOpen((v) => !v)
          }}
          aria-label="Alignment"
          title="Alignment"
          className={cn(
            'flex h-8 items-center gap-0.5 rounded-lg px-1.5 transition',
            alignOpen ? 'bg-teal-50 text-teal-700' : 'text-ink-muted hover:bg-sunken hover:text-ink',
          )}
        >
          <currentAlign.icon className="h-4 w-4" />
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>

      {colourOpen && (
        <div className="absolute right-2 top-full z-20 mt-1 rounded-xl border border-line bg-surface p-1.5 shadow-lift">
          {COLOURS.map((c) => (
            <button
              key={c.label}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (c.value) editor.chain().focus().setColor(c.value).run()
                else editor.chain().focus().unsetColor().run()
                setColourOpen(false)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-sunken"
            >
              <span
                aria-hidden
                className="h-3.5 w-3.5 shrink-0 rounded-full border border-line"
                style={{ backgroundColor: c.value || 'transparent' }}
              />
              {c.label}
            </button>
          ))}
        </div>
      )}

      {alignOpen && (
        <div className="absolute right-2 top-full z-20 mt-1 rounded-xl border border-line bg-surface p-1.5 shadow-lift">
          {ALIGNMENTS.map((a) => (
            <button
              key={a.value}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().setTextAlign(a.value).run()
                setAlignOpen(false)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-sunken"
            >
              <a.icon className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              {a.label}
              {editor.isActive({ textAlign: a.value }) && (
                <Check className="ml-auto h-3.5 w-3.5 text-teal-700" />
              )}
            </button>
          ))}
        </div>
      )}

      {/* The link bar, inline rather than a dialog: the selection stays visible behind
          it, and window.prompt is both ugly and blocked in some browsers. */}
      {linkOpen && (
        <div className="flex items-center gap-2 border-t border-line bg-surface px-2 py-2">
          <Link2 className="h-4 w-4 shrink-0 text-ink-faint" />
          <input
            autoFocus
            value={linkDraft}
            onChange={(e) => setLinkDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                applyLink()
              } else if (e.key === 'Escape') {
                setLinkOpen(false)
              }
            }}
            placeholder="example.com/page"
            aria-label="Link address"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-faint"
          />
          <button
            type="button"
            onClick={applyLink}
            className="rounded-lg px-2.5 py-1 text-[13px] font-medium text-teal-700 transition hover:bg-teal-50"
          >
            {linkDraft.trim() ? 'Apply' : 'Remove'}
          </button>
          <button
            type="button"
            onClick={() => setLinkOpen(false)}
            aria-label="Close"
            className="rounded-lg p-1 text-ink-faint transition hover:bg-sunken hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Rich text with a toolbar, for the long-form fields a course needs.
 *
 * The value is HTML. Plain text saved before this existed still loads: anything without
 * a tag is wrapped a paragraph at a time, so old descriptions keep their line breaks
 * instead of collapsing into one block.
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  className?: string
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false, underline: false }),
      Underline,
      Link.configure({ openOnClick: false, autolink: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyle,
      Color,
      Placeholder.configure({ placeholder: placeholder ?? 'Write something…' }),
    ],
    content: toHtml(value),
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
    editorProps: {
      attributes: {
        class:
          'prose prose-sm max-w-none px-4 py-3 min-h-[220px] focus:outline-none ' +
          'prose-headings:font-display prose-headings:text-ink prose-p:text-ink-muted ' +
          'prose-a:text-teal-700 prose-strong:text-ink prose-code:text-ink',
      },
    },
  })

  // The course arrives after the first render, so the editor has to be told once. Guarded
  // on the rendered HTML, or every keystroke would round-trip through here and park the
  // cursor at the start of the document.
  useEffect(() => {
    if (!editor) return
    const incoming = toHtml(value)
    if (incoming !== editor.getHTML()) editor.commands.setContent(incoming, { emitUpdate: false })
    // Only when the value arrives from outside - `editor` is stable for the field's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, value])

  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border border-line bg-surface',
        'focus-within:border-teal-400 focus-within:ring-2 focus-within:ring-teal-500/20',
        className,
      )}
    >
      {editor && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  )
}

/** Legacy plain text becomes paragraphs; anything already marked up is left alone. */
function toHtml(value: string) {
  if (!value) return ''
  if (/<[a-z][\s\S]*>/i.test(value)) return value

  return value
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
