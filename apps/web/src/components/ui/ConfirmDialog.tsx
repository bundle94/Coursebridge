import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { Button } from './Button'
import { Textarea } from './Field'

/**
 * In-app confirmation, replacing window.confirm and window.prompt.
 *
 * Those are not reliable: embedded and sandboxed browser contexts suppress them, and a
 * suppressed confirm() returns false rather than throwing - so `if (!confirm(...)) return`
 * silently does nothing and the button looks broken with no error anywhere. Every
 * destructive action in the app sat behind exactly that.
 */
export interface ConfirmRequest {
  title: string
  /** Shown under the title. Say what will happen, including what cannot be undone. */
  message: string
  confirmLabel?: string
  tone?: 'danger' | 'primary'
  /** When set, a text box is shown and its value is passed back on confirm. */
  input?: { label: string; placeholder?: string; required?: boolean }
  /**
   * Narrow by default: most confirmations are one sentence and a pair of buttons, and a
   * wide box for that reads as more consequential than it is. Widen the ones that ask
   * the reader to write something.
   */
  size?: 'sm' | 'md' | 'lg'
  onConfirm: (value: string) => void | Promise<void>
}

export function ConfirmDialog({
  request,
  onClose,
}: {
  request: ConfirmRequest | null
  onClose: () => void
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)

  // Each new request starts from a clean box.
  useEffect(() => {
    if (request) setValue('')
  }, [request])

  if (!request) return null

  const blocked = request.input?.required === true && value.trim().length === 0

  const go = async () => {
    setBusy(true)
    try {
      await request.onConfirm(value.trim())
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={busy ? () => {} : onClose} title={request.title} size={request.size ?? 'sm'}>
      <p className="text-[13.5px] leading-relaxed text-ink-muted">{request.message}</p>

      {request.input && (
        <div className="mt-4">
          <Textarea
            label={request.input.label}
            rows={3}
            maxLength={2000}
            placeholder={request.input.placeholder}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
      )}

      <div className="mt-5 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant={request.tone === 'danger' ? 'danger' : 'primary'}
          loading={busy}
          disabled={blocked}
          onClick={go}
        >
          {request.confirmLabel ?? 'Confirm'}
        </Button>
      </div>
    </Modal>
  )
}

/** Holds the pending request. `ask(...)` opens the dialog; the dialog closes itself. */
export function useConfirm() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  return {
    ask: (next: ConfirmRequest) => setRequest(next),
    dialogProps: { request, onClose: () => setRequest(null) },
  }
}
