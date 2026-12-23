import { useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import {
  ChevronLeft, ChevronRight, Download, Loader2, Maximize2, Minimize2, ZoomIn, ZoomOut,
} from 'lucide-react'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import { Button } from './ui/Button'
import { cn } from '../lib/cn'

// react-pdf needs its worker served from somewhere; Vite bundles it from the package.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

/**
 * In-app PDF reader for lesson worksheets. Paged rather than continuous scroll, so
 * the control bar always refers to one definite page.
 */
export function PdfReader({
  url,
  title,
  className,
}: {
  url: string
  title: string
  className?: string
}) {
  const [pageCount, setPageCount] = useState(0)
  const [page, setPage] = useState(1)
  const [scale, setScale] = useState(1)
  const [expanded, setExpanded] = useState(false)
  const [failed, setFailed] = useState(false)

  const go = (delta: number) => setPage((p) => Math.min(Math.max(1, p + delta), pageCount || 1))

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-2xl border border-line bg-surface',
        expanded && 'fixed inset-4 z-50 shadow-lift',
        className,
      )}
    >
      {/* Control bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-canvas px-3 py-2">
        <p className="mr-auto min-w-0 truncate text-[13px] font-medium text-ink">{title}</p>

        <div className="flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5">
          <button
            onClick={() => go(-1)}
            disabled={page <= 1}
            aria-label="Previous page"
            className="rounded-md p-1.5 text-ink-muted transition hover:bg-sunken disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-[12.5px] tabular-nums text-ink-muted">
            {page} / {pageCount || '—'}
          </span>
          <button
            onClick={() => go(1)}
            disabled={page >= pageCount}
            aria-label="Next page"
            className="rounded-md p-1.5 text-ink-muted transition hover:bg-sunken disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5">
          <button
            onClick={() => setScale((s) => Math.max(0.5, +(s - 0.2).toFixed(1)))}
            aria-label="Zoom out"
            className="rounded-md p-1.5 text-ink-muted transition hover:bg-sunken"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-10 text-center text-[12.5px] tabular-nums text-ink-muted">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={() => setScale((s) => Math.min(2.5, +(s + 0.2).toFixed(1)))}
            aria-label="Zoom in"
            className="rounded-md p-1.5 text-ink-muted transition hover:bg-sunken"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>

        <button
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? 'Exit full screen' : 'Full screen'}
          className="rounded-lg border border-line bg-surface p-1.5 text-ink-muted transition hover:bg-sunken"
        >
          {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>

        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label="Open in a new tab"
          className="rounded-lg border border-line bg-surface p-1.5 text-ink-muted transition hover:bg-sunken"
        >
          <Download className="h-4 w-4" />
        </a>
      </div>

      {/* Canvas */}
      <div
        className={cn(
          'flex justify-center overflow-auto bg-sunken p-4 scrollbar-slim',
          expanded ? 'flex-1' : 'max-h-[520px]',
        )}
      >
        {failed ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-ink">That PDF could not be loaded.</p>
            <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-block">
              <Button variant="secondary" size="sm">Open it directly</Button>
            </a>
          </div>
        ) : (
          <Document
            file={url}
            onLoadSuccess={({ numPages }) => setPageCount(numPages)}
            onLoadError={() => setFailed(true)}
            loading={
              <div className="flex items-center gap-2 py-20 text-sm text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading document
              </div>
            }
          >
            <Page
              pageNumber={page}
              scale={scale}
              renderAnnotationLayer
              renderTextLayer
              className="shadow-card"
            />
          </Document>
        )}
      </div>
    </div>
  )
}
