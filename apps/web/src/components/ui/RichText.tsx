import { cn } from '../../lib/cn'

/**
 * Renders the HTML a RichTextEditor produced.
 *
 * The markup is sanitised by the API on the way in, against an allow-list that matches
 * the editor's own schema - so what reaches here can only be the tags the editor can
 * make. Sanitising at the boundary rather than at every render means a new reader of the
 * column cannot forget to do it.
 *
 * Plain text written before the editor existed renders as plain text, keeping its line
 * breaks. The two are told apart by looking for a tag, which is also why the API escapes
 * anything it does not recognise rather than passing it through.
 */
export function RichText({ html, className }: { html: string; className?: string }) {
  const classes = cn(
    'prose prose-sm max-w-none text-[15px] leading-relaxed text-ink-muted',
    'prose-headings:font-display prose-headings:text-ink prose-strong:text-ink',
    'prose-a:text-teal-700 prose-code:text-ink prose-li:marker:text-ink-faint',
    className,
  )

  if (!/<[a-z][\s\S]*>/i.test(html)) {
    return <div className={cn(classes, 'whitespace-pre-line')}>{html}</div>
  }

  return <div className={classes} dangerouslySetInnerHTML={{ __html: html }} />
}
