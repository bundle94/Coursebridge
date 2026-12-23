import { useEffect, useState } from 'react'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { chatApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { relativeTime } from '../../lib/format'
import type { BlockedUser } from '../../lib/types'

/**
 * Who you have blocked, and the way back.
 *
 * Blocking happens in the heat of a conversation, from the thread header. Undoing it
 * needs somewhere calmer and findable later - and once a person is blocked their thread
 * is the last place you would think to look for the switch.
 */
export function BlockedPeople() {
  const [people, setPeople] = useState<BlockedUser[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const { ask, dialogProps } = useConfirm()

  useEffect(() => {
    let active = true
    void chatApi
      .blocks()
      .then((rows) => active && setPeople(rows))
      .catch(() => active && setPeople([]))
    return () => {
      active = false
    }
  }, [])

  const unblock = (person: BlockedUser) =>
    ask({
      title: `Unblock ${person.fullName}?`,
      message: 'You will be able to message each other again.',
      confirmLabel: 'Unblock',
      onConfirm: async () => {
        setBusy(person.userId)
        try {
          await chatApi.unblock(person.userId)
          setPeople((prev) => prev?.filter((p) => p.userId !== person.userId) ?? prev)
          toast.success(`${person.fullName} can reach you again.`)
        } catch (err) {
          toast.error(toApiError(err).message)
        } finally {
          setBusy(null)
        }
      },
    })

  return (
    <div className="border-t border-line pt-5">
      <div className="flex items-center gap-2">
        <h3 className="text-[14px] font-medium text-ink">Blocked people</h3>
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
        Neither of you can message the other. They are not told, and you can undo it here
        at any time.
      </p>

      {people === null ? (
        <Skeleton className="mt-4 h-12 w-full rounded-xl" />
      ) : people.length === 0 ? (
        <p className="mt-3 text-[13px] text-ink-faint">You have not blocked anyone.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {people.map((person) => (
            <li
              key={person.userId}
              className="flex items-center gap-3 rounded-xl border border-line bg-canvas px-3.5 py-2.5"
            >
              <Avatar name={person.fullName} src={person.avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-ink">{person.fullName}</p>
                <p className="text-[12px] text-ink-faint">
                  Blocked {relativeTime(person.blockedAt)}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={busy === person.userId}
                onClick={() => unblock(person)}
              >
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog {...dialogProps} />
    </div>
  )
}
