import { useEffect, useRef, useState } from 'react'
import { Smile } from 'lucide-react'
import { cn } from '../lib/cn'

const groups: { name: string; emoji: string[] }[] = [
  {
    name: 'Smileys',
    emoji: ['😀', '😄', '😁', '😅', '😂', '🙂', '😉', '😊', '🥰', '😍', '😘', '😋', '😎', '🤓', '🧐', '🤔', '🤨', '😐', '😶', '🙄', '😏', '😴', '🥳', '😇'],
  },
  {
    name: 'Gestures',
    emoji: ['👍', '👎', '👌', '🤌', '✌️', '🤞', '🤝', '👏', '🙌', '🙏', '💪', '👋', '🫡', '🤙', '✍️', '👀'],
  },
  {
    name: 'Learning',
    emoji: ['📚', '📖', '📝', '✏️', '🖊️', '📄', '📊', '📈', '🗂️', '📌', '🔖', '🎓', '🏫', '🧠', '💡', '🔍', '⏱️', '📅'],
  },
  {
    name: 'Reactions',
    emoji: ['🔥', '✨', '🎉', '🎯', '✅', '❌', '⭐', '💯', '❤️', '🧡', '💛', '💚', '💙', '💜', '🚀', '⚡', '🌟', '🤯'],
  },
]

/** Lightweight emoji picker. Deliberately a curated set rather than a full font pack. */
export function EmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [open, setOpen] = useState(false)
  const [group, setGroup] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClickAway = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)

    document.addEventListener('mousedown', onClickAway)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClickAway)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Insert emoji"
        aria-expanded={open}
        className={cn(
          'rounded-lg p-2 transition',
          open ? 'bg-teal-50 text-teal-700' : 'text-ink-faint hover:bg-sunken hover:text-ink',
        )}
      >
        <Smile className="h-[18px] w-[18px]" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Emoji picker"
          className="absolute bottom-12 right-0 z-30 w-[288px] rounded-2xl border border-line bg-surface p-2 shadow-lift"
        >
          <div className="mb-1.5 flex gap-1">
            {groups.map((g, index) => (
              <button
                key={g.name}
                type="button"
                onClick={() => setGroup(index)}
                className={cn(
                  'flex-1 rounded-lg px-2 py-1 text-[11px] font-semibold uppercase tracking-wide transition',
                  group === index ? 'bg-teal-600 text-white' : 'text-ink-faint hover:bg-sunken',
                )}
              >
                {g.name.slice(0, 5)}
              </button>
            ))}
          </div>

          <div className="grid max-h-48 grid-cols-8 gap-0.5 overflow-y-auto scrollbar-slim">
            {groups[group].emoji.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSelect(emoji)
                  setOpen(false)
                }}
                className="rounded-md p-1.5 text-[19px] leading-none transition hover:bg-sunken"
                aria-label={emoji}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
