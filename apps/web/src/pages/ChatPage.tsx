import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, FileText, Mic, Paperclip, PhoneMissed, Reply, Search, Send, Trash2,
  Megaphone, Video as VideoIcon, WifiOff, X,
} from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Skeleton } from '../components/ui/Skeleton'
import { Switch } from '../components/ui/Switch'
import { EmojiPicker } from '../components/EmojiPicker'
import { VoiceNote } from '../components/VoiceNote'
import { UpgradePrompt } from '../components/UpgradePrompt'
import { PeopleSearch } from '../features/chat/PeopleSearch'
import { ConfirmDialog, useConfirm } from '../components/ui/ConfirmDialog'
import { ReportButton } from '../features/reports/ReportButton'
import { InfoTooltip } from '../components/ui/InfoTooltip'
import { chatApi, uploadsApi } from '../api/endpoints'
import { toApiError } from '../api/client'
import { useHubEvent } from '../hooks/useHubConnection'
import { useRealtime } from '../realtime/RealtimeProvider'
import { useVoiceRecorder } from '../hooks/useMediaRecorder'
import { resolveMedia } from '../lib/media'
import { toast } from '../store/toast'
import { useAuth } from '../store/auth'
import { bytes, clock, relativeTime } from '../lib/format'
import { cn } from '../lib/cn'
import type { ChatMessage, ChatThread, MessageSearchHit } from '../lib/types'



/**
 * The reply / delete / report cluster beside a bubble.
 *
 * Hidden until the row is hovered or something inside it takes focus, so a conversation
 * is not a wall of icons - but reachable by keyboard, which `display: none` until hover
 * would not be.
 */
function MessageActions({
  onReply,
  onDelete,
  report,
  className,
}: {
  onReply: () => void
  onDelete?: () => void
  report?: { id: string; label: string }
  className?: string
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity',
        'group-hover/msg:opacity-100 focus-within:opacity-100',
        className,
      )}
    >
      <button
        type="button"
        onClick={onReply}
        aria-label="Reply"
        className="rounded-lg p-1.5 text-ink-faint transition hover:bg-sunken hover:text-ink"
      >
        <Reply className="h-3.5 w-3.5" />
      </button>

      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete message"
          className="rounded-lg p-1.5 text-ink-faint transition hover:bg-amber-50 hover:text-amber-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}

      {report && (
        <ReportButton target="Message" targetId={report.id} label={report.label} />
      )}
    </span>
  )
}

export function ChatPage() {
  const { threadId } = useParams<{ threadId?: string }>()
  const navigate = useNavigate()
  const { user, can } = useAuth()

  const chatPermission = user?.role === 'Student' ? 'ChatWithEnrolledCreator' : 'ChatWithEnrolledStudents'
  const videoPermission = user?.role === 'Student' ? 'VideoCallEnrolledCreator' : 'VideoCallStudents'
  const chatAllowed = can(chatPermission)
  // Who the search box can reach: admins anyone, Pro creators their own students.
  // Students still reach creators through a course, so they get no search.
  const isAdmin = can('ManageUsers')
  const canStartConversations = isAdmin || (user?.role === 'Creator' && can('ChatWithEnrolledStudents'))
  const canVideoCall = can(videoPermission)
  const canVoiceNote = can('SendVoiceNote')

  const [threads, setThreads] = useState<ChatThread[] | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [peerTyping, setPeerTyping] = useState(false)

  // Replying, attaching, loading older history, and searching this conversation.
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [attaching, setAttaching] = useState(false)
  const [olderLoading, setOlderLoading] = useState(false)
  const [allLoaded, setAllLoaded] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  // Keyed by the query it answers, so clearing the box needs no synchronous reset and a
  // slow response cannot land on top of a newer one.
  const [found, setFound] = useState<{ term: string; hits: MessageSearchHit[] } | null>(null)

  // Filtering the conversation list itself - distinct from searching inside one.
  const [listFilter, setListFilter] = useState('')
  // Which box the rail is showing: the people picker, or the filter over what is here.
  const [newChat, setNewChat] = useState(false)
  const [listScope, setListScope] = useState<'all' | 'private' | 'groups'>('all')
  const { ask, dialogProps } = useConfirm()

  const bottomRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<number | null>(null)
  const recorder = useVoiceRecorder()

  // The connection is opened once at app level, so calls ring on every page.
  const { connection, status, startCall, messageSignal } = useRealtime()

  const activeThread = useMemo(
    () => threads?.find((t) => t.id === threadId) ?? null,
    [threads, threadId],
  )

  /**
   * The list as filtered, which is what the sidebar renders.
   *
   * Matching covers the person's name, the course behind the thread and a group's own
   * title, because "the Figma one" and "the one with Lena" are both how people look for
   * a conversation they half remember.
   */
  const visibleThreads = useMemo(() => {
    const term = listFilter.trim().toLowerCase()
    return (threads ?? []).filter((t) => {
      const scopeOk =
        listScope === 'all' ||
        (listScope === 'private' ? t.kind === 'Direct' : t.kind === 'CourseGroup')

      if (!scopeOk) return false
      if (!term) return true

      return (
        t.counterpartName.toLowerCase().includes(term) ||
        t.courseTitle.toLowerCase().includes(term)
      )
    })
  }, [threads, listFilter, listScope])

  const scopeCounts = useMemo(() => ({
    all: threads?.length ?? 0,
    private: threads?.filter((t) => t.kind === 'Direct').length ?? 0,
    groups: threads?.filter((t) => t.kind === 'CourseGroup').length ?? 0,
  }), [threads])

  // ---- data ----

  useEffect(() => {
    if (!chatAllowed) {
      setThreads([])
      return
    }
    void chatApi.threads().then(setThreads).catch(() => setThreads([]))
  }, [chatAllowed])

  useEffect(() => {
    if (!threadId) {
      setMessages([])
      return
    }
    setLoadingMessages(true)
    setAllLoaded(false)
    setReplyTo(null)
    void chatApi
      .messages(threadId)
      .then(setMessages)
      .catch(() => toast.error('Those messages could not be loaded.'))
      .finally(() => setLoadingMessages(false))

    void chatApi.markRead(threadId).catch(() => undefined)
    setThreads((prev) => prev?.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t)) ?? prev)
  }, [threadId])

  // ---- hub wiring ----

  useEffect(() => {
    if (!connection || !threadId) return
    void connection.invoke('JoinThread', threadId).catch(() => undefined)
    void connection.invoke('MarkRead', threadId).catch(() => undefined)
    return () => {
      void connection.invoke('LeaveThread', threadId).catch(() => undefined)
    }
  }, [connection, threadId])

  useHubEvent<[ChatMessage]>(connection, 'MessageReceived', (message) => {
    setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]))
    setPeerTyping(false)
  })

  useHubEvent<[string, ChatMessage]>(connection, 'ThreadBumped', (bumpedId, message) => {
    setThreads((prev) =>
      prev?.map((t) =>
        t.id === bumpedId
          ? {
              ...t,
              lastMessagePreview: message.kind === 'VoiceNote' ? 'Voice note' : message.body ?? null,
              lastMessageAt: message.sentAt,
              unreadCount: bumpedId === threadId ? 0 : t.unreadCount + 1,
            }
          : t,
      ) ?? prev,
    )
  })

  useHubEvent<[string, string, boolean]>(connection, 'TypingChanged', (typingThreadId, senderId, isTyping) => {
    if (typingThreadId === threadId && senderId !== user?.id) setPeerTyping(isTyping)
  })

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, peerTyping])

  // A message may arrive for a thread that is not open; reconcile the list's unread counts.
  useEffect(() => {
    if (messageSignal === 0 || !chatAllowed) return
    void chatApi.threads().then(setThreads).catch(() => undefined)
  }, [messageSignal, chatAllowed])

  // Searching the open conversation. Debounced so a query does not fire per keystroke.
  const searching = searchTerm.trim().length >= 2
  const hits = searching && found?.term === searchTerm.trim() ? found.hits : null

  useEffect(() => {
    const term = searchTerm.trim()
    if (term.length < 2) return

    const id = window.setTimeout(() => {
      void chatApi
        .searchMessages(term, threadId)
        .then((results) => setFound({ term, hits: results }))
        .catch(() => setFound({ term, hits: [] }))
    }, 300)
    return () => window.clearTimeout(id)
  }, [searchTerm, threadId])

  // ---- actions ----

  const sendText = async () => {
    const body = draft.trim()
    if (!body || !threadId || !connection) return

    setSending(true)
    try {
      await connection.invoke('SendMessage', {
        threadId, body, kind: 'Text', replyToId: replyTo?.id,
      })
      setDraft('')
      setReplyTo(null)
      void connection.invoke('Typing', threadId, false).catch(() => undefined)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : toApiError(err).message)
    } finally {
      setSending(false)
    }
  }

  const onDraftChange = (value: string) => {
    setDraft(value)
    if (!connection || !threadId) return

    void connection.invoke('Typing', threadId, true).catch(() => undefined)
    if (typingTimer.current) window.clearTimeout(typingTimer.current)
    typingTimer.current = window.setTimeout(() => {
      void connection.invoke('Typing', threadId, false).catch(() => undefined)
    }, 1800)
  }

  const sendVoiceNote = async () => {
    const clip = await recorder.stop()
    if (!clip || !threadId || !connection) return

    try {
      const stored = await uploadsApi.voiceNote(clip.blob)
      await connection.invoke('SendMessage', {
        threadId,
        kind: 'VoiceNote',
        mediaUrl: stored.url,
        mediaDurationSeconds: clip.seconds,
      })
    } catch (err) {
      toast.error(toApiError(err).message)
    }
  }

  /** Older history, a page at a time, from the oldest message currently shown. */
  const loadOlder = async () => {
    if (!threadId || olderLoading || allLoaded || messages.length === 0) return
    setOlderLoading(true)
    try {
      const older = await chatApi.messages(threadId, messages[0]!.sentAt)
      if (older.length === 0) setAllLoaded(true)
      else setMessages((prev) => [...older, ...prev])
    } catch {
      toast.error('Older messages could not be loaded.')
    } finally {
      setOlderLoading(false)
    }
  }

  /** Images go through the ordinary image upload; anything else is a PDF attachment. */
  const sendAttachment = async (file: File) => {
    if (!threadId || !connection) return
    setAttaching(true)
    try {
      const isImage = file.type.startsWith('image/')
      const stored = isImage ? await uploadsApi.image(file) : await uploadsApi.chatFile(file)
      await connection.invoke('SendMessage', {
        threadId,
        kind: isImage ? 'Image' : 'File',
        mediaUrl: stored.url,
        mediaName: file.name,
        mediaSizeBytes: file.size,
        replyToId: replyTo?.id,
      })
      setReplyTo(null)
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setAttaching(false)
    }
  }

  const removeMessage = (message: ChatMessage) =>
    ask({
      title: 'Delete this message?',
      message: 'It will show as deleted for everyone in the conversation. This cannot be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await chatApi.deleteMessage(message.id)
          setMessages((prev) =>
            prev.map((m) =>
              m.id === message.id
                ? { ...m, deleted: true, body: null, mediaUrl: null, mediaName: null }
                : m,
            ),
          )
        } catch (err) {
          toast.error(toApiError(err).message)
        }
      },
    })

  const toggleBlock = (thread: ChatThread) =>
    thread.counterpartBlocked
      ? void chatApi
          .unblock(thread.counterpartId)
          .then(() => {
            setThreads((prev) =>
              prev?.map((t) => (t.id === thread.id ? { ...t, counterpartBlocked: false } : t)) ?? prev)
            toast.success(`${thread.counterpartName} can reach you again.`)
          })
          .catch((err) => toast.error(toApiError(err).message))
      : ask({
          title: `Block ${thread.counterpartName}?`,
          message:
            'Neither of you will be able to message the other. They are not told. You can undo this at any time.',
          confirmLabel: 'Block',
          tone: 'danger',
          onConfirm: async () => {
            try {
              await chatApi.block(thread.counterpartId)
              setThreads((prev) =>
                prev?.map((t) => (t.id === thread.id ? { ...t, counterpartBlocked: true } : t)) ?? prev)
              toast.success(`${thread.counterpartName} is blocked.`)
            } catch (err) {
              toast.error(toApiError(err).message)
            }
          },
        })

  const placeCall = async () => {
    if (!threadId || !activeThread) return
    try {
      await startCall(threadId, activeThread.counterpartName, activeThread.counterpartAvatarUrl)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'The call could not be started.')
    }
  }

  // ---- gates ----

  if (!chatAllowed) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Messages" />
        <UpgradePrompt
          tier="Pro"
          feature="Live chat with your creators"
          description={
            user?.role === 'Student'
              ? 'Pro opens a direct conversation with the creator of every course you are enrolled in, emoji and all. Ultimate adds voice notes and video calls.'
              : 'Pro lets you talk to the students enrolled in your courses, and host live classes for them.'
          }
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Messages"
        description="Conversations with the people on the other side of your courses."
        actions={
          status === 'reconnecting' || status === 'failed' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[12.5px] font-medium text-amber-800">
              <WifiOff className="h-3.5 w-3.5" />
              {status === 'reconnecting' ? 'Reconnecting' : 'Offline'}
            </span>
          ) : undefined
        }
      />

      <div className="grid h-[calc(100vh-15rem)] min-h-[520px] overflow-hidden rounded-2xl border border-line bg-surface lg:grid-cols-[320px_1fr]">
        {/* Thread list */}
        <div
          className={cn(
            'flex flex-col border-line lg:border-r',
            threadId ? 'hidden lg:flex' : 'flex',
          )}
        >
          <div className="space-y-2.5 border-b border-line px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-[14px] font-semibold text-ink">
                Conversations {threads && threads.length > 0 && `(${threads.length})`}
              </h2>

              {/* One box at a time. Two search fields stacked in a 320px rail were easy
                  to confuse - both look like search, but one reaches people you have
                  never spoken to and the other only filters what is already here. */}
              {canStartConversations && (
                <Switch
                  size="sm"
                  label="New chat"
                  checked={newChat}
                  onChange={setNewChat}
                />
              )}
            </div>

            {canStartConversations && newChat ? (
              <PeopleSearch
                placeholder={isAdmin ? 'Message anyone…' : 'Message a student…'}
                emptyHint={isAdmin ? 'No other accounts yet.' : 'No students enrolled in your courses yet.'}
                onOpened={(threadId) => {
                  void chatApi.threads().then(setThreads).catch(() => undefined)
                  // Back to the list: the chat they asked for is now open, and leaving
                  // the picker up would hide the conversation they just started.
                  setNewChat(false)
                  navigate(`/app/chat/${threadId}`)
                }}
              />
            ) : null}

            {/* Filtering what is already here. Hidden while the picker is up. */}
            {!newChat && threads !== null && threads.length > 0 && (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
                  <input
                    value={listFilter}
                    onChange={(e) => setListFilter(e.target.value)}
                    placeholder="Filter conversations"
                    aria-label="Filter conversations"
                    className="field h-9 py-0 pl-9 text-[13px]"
                  />
                </div>

                {/* gap-1 and tight padding so all three sit on one line in a 300px rail. */}
                <div role="tablist" aria-label="Conversation type" className="flex flex-wrap gap-1">
                  {([
                    { id: 'all', label: 'All messages' },
                    { id: 'private', label: 'Private' },
                    { id: 'groups', label: 'Groups' },
                  ] as const).map((scope) => (
                    <button
                      key={scope.id}
                      role="tab"
                      aria-selected={listScope === scope.id}
                      onClick={() => setListScope(scope.id)}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[12px] font-medium transition',
                        listScope === scope.id
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
                      )}
                    >
                      {scope.label}
                      <span className={cn('ml-1', listScope === scope.id ? 'text-teal-100' : 'text-ink-faint')}>
                        {scopeCounts[scope.id]}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="flex-1 overflow-y-auto scrollbar-slim">
            {threads === null ? (
              <div className="space-y-3 p-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : threads.length === 0 ? (
              <div className="p-5">
                <p className="text-[13.5px] leading-relaxed text-ink-muted">
                  No conversations yet.{' '}
                  {isAdmin
                    ? 'Search above to message anyone on the platform.'
                    : canStartConversations
                      ? 'Search above to message a student enrolled in one of your courses.'
                      : user?.role === 'Student'
                        ? 'Open a course you are enrolled in and choose "Message".'
                        : 'Students enrolled in your courses can start a thread with you.'}
                </p>
                {!canStartConversations && (
                  <Link to="/app/learning" className="mt-4 block">
                    <Button variant="secondary" size="sm" className="w-full">
                      {user?.role === 'Student' ? 'My learning' : 'My courses'}
                    </Button>
                  </Link>
                )}
              </div>
            ) : visibleThreads.length === 0 ? (
              // The list is not empty, the filter is. Say which, and offer the way back.
              <div className="p-5 text-center">
                <p className="text-[13.5px] text-ink-muted">
                  No conversations match{listFilter.trim() && <> “{listFilter.trim()}”</>}
                  {listScope !== 'all' && ` in ${listScope === 'private' ? 'Private' : 'Groups'}`}.
                </p>
                <button
                  onClick={() => {
                    setListFilter('')
                    setListScope('all')
                  }}
                  className="mt-2 text-[13px] font-medium text-teal-700 hover:underline"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <ul>
                {visibleThreads.map((thread) => (
                  <li key={thread.id}>
                    <button
                      onClick={() => navigate(`/app/chat/${thread.id}`)}
                      className={cn(
                        'flex w-full items-start gap-3 border-b border-line px-4 py-3 text-left transition',
                        thread.id === threadId ? 'bg-teal-50' : 'hover:bg-sunken/60',
                      )}
                    >
                      {thread.kind === 'CourseGroup' ? (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700">
                          <Megaphone className="h-5 w-5" />
                        </span>
                      ) : (
                        <Avatar name={thread.counterpartName} src={thread.counterpartAvatarUrl} size="md" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">
                            {thread.counterpartName}
                          </p>
                          <span className="shrink-0 text-[11.5px] text-ink-faint">
                            {relativeTime(thread.lastMessageAt)}
                          </span>
                        </div>
                        <p className="truncate text-[12.5px] text-ink-faint">
                          {thread.kind === 'CourseGroup'
                            ? `Course channel · ${thread.memberCount} members`
                            : thread.courseTitle}
                        </p>
                        {thread.lastMessagePreview && (
                          <p className="mt-0.5 truncate text-[13px] text-ink-muted">
                            {thread.lastMessagePreview}
                          </p>
                        )}
                      </div>
                      {thread.unreadCount > 0 && (
                        <span className="mt-1 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white">
                          {thread.unreadCount}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Conversation */}
        <div className={cn('flex min-w-0 flex-col', threadId ? 'flex' : 'hidden lg:flex')}>
          {!activeThread ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                title="Pick a conversation"
                description="Your threads with creators and students appear on the left."
                className="border-0 bg-transparent"
              />
            </div>
          ) : (
            <>
              <header className="flex items-center gap-3 border-b border-line px-4 py-3">
                <button
                  onClick={() => navigate('/app/chat')}
                  aria-label="Back to conversations"
                  className="rounded-lg p-1.5 text-ink-muted transition hover:bg-sunken lg:hidden"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>

                {activeThread.kind === 'CourseGroup' ? (
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700">
                    <Megaphone className="h-4 w-4" />
                  </span>
                ) : (
                  <Avatar name={activeThread.counterpartName} src={activeThread.counterpartAvatarUrl} size="sm" />
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-ink">
                    {activeThread.counterpartName}
                  </p>
                  <p className="truncate text-[12px] text-ink-faint">
                    {peerTyping ? (
                      <span className="text-teal-700">typing…</span>
                    ) : activeThread.kind === 'CourseGroup' ? (
                      `Course channel · ${activeThread.memberCount} ${activeThread.memberCount === 1 ? 'member' : 'members'}`
                    ) : (
                      activeThread.courseTitle
                    )}
                  </p>
                </div>

                <div className="relative hidden sm:block">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
                  <input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search this conversation"
                    aria-label="Search this conversation"
                    className="field h-9 w-56 py-0 pl-8 text-[13px]"
                  />
                </div>

                {/* Blocking is a person-to-person thing; a course channel has no one to block. */}
                {activeThread.kind === 'Direct' && (
                  <InfoTooltip
                    placement="bottom"
                    title={activeThread.counterpartBlocked
                      ? `Unblock ${activeThread.counterpartName}`
                      : `Block ${activeThread.counterpartName}`}
                    trigger={
                      <button
                        type="button"
                        onClick={() => toggleBlock(activeThread)}
                        className={cn(
                          'whitespace-nowrap rounded-lg border px-3 py-1.5 text-[13px] font-medium transition',
                          activeThread.counterpartBlocked
                            ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                            : 'border-line bg-surface text-ink-muted hover:bg-sunken hover:text-ink',
                        )}
                      >
                        {activeThread.counterpartBlocked ? 'Unblock' : 'Block'}
                      </button>
                    }
                  >
                    {activeThread.counterpartBlocked
                      ? `Asks you to confirm, then lets ${activeThread.counterpartName.split(' ')[0]} message you again and you them. Nothing that was said while blocked is recovered, because nothing was sent. They were never told about the block, so they are not told it has been lifted either.`
                      : `Asks you to confirm first. After that neither of you can message the other or start a new conversation — attempts are refused on both sides. Your history stays and nothing is deleted. ${activeThread.counterpartName.split(' ')[0]} is not told. Undo it here or in Settings under Privacy.`}
                  </InfoTooltip>
                )}

                {activeThread.kind === 'Direct' && (canVideoCall ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<VideoIcon className="h-4 w-4" />}
                    onClick={placeCall}
                    disabled={status !== 'connected'}
                  >
                    Call
                  </Button>
                ) : (
                  <Link to="/billing">
                    <Button variant="ghost" size="sm" icon={<VideoIcon className="h-4 w-4" />}>
                      Video on Ultimate
                    </Button>
                  </Link>
                ))}
              </header>

              {/* Search results replace the transcript while a query is active. */}
              {hits !== null && (
                <div className="border-b border-line bg-canvas px-4 py-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[12.5px] font-medium text-ink-muted">
                      {hits.length === 0
                        ? 'Nothing found'
                        : `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}`}
                    </p>
                    <button
                      onClick={() => setSearchTerm('')}
                      className="inline-flex items-center gap-1 text-[12.5px] font-medium text-teal-700 hover:underline"
                    >
                      <X className="h-3 w-3" />
                      Clear
                    </button>
                  </div>
                  <ul className="max-h-48 space-y-1.5 overflow-y-auto scrollbar-slim">
                    {hits.map((hit) => (
                      <li key={hit.messageId} className="rounded-lg bg-surface px-3 py-2">
                        <p className="text-[12px] text-ink-faint">
                          {hit.senderName} · {relativeTime(hit.sentAt)}
                        </p>
                        <p className="line-clamp-2 text-[13.5px] text-ink">{hit.snippet}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Messages */}
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-5 scrollbar-slim">
                {/* Older history is fetched on demand rather than on scroll: a scroll
                    trigger has to fight the browser to keep your place, and a button
                    does not move the ground under you. */}
                {!loadingMessages && messages.length > 0 && !allLoaded && (
                  <div className="flex justify-center pb-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={olderLoading}
                      onClick={() => void loadOlder()}
                    >
                      Load earlier messages
                    </Button>
                  </div>
                )}

                {loadingMessages ? (
                  <div className="space-y-3">
                    <Skeleton className="h-10 w-2/3" />
                    <Skeleton className="ml-auto h-10 w-1/2" />
                  </div>
                ) : messages.length === 0 ? (
                  <p className="py-10 text-center text-[13.5px] text-ink-faint">
                    No messages yet. Say hello.
                  </p>
                ) : (
                  messages.map((message, index) => {
                    const mine = message.senderId === user?.id
                    const previous = messages[index - 1]
                    const grouped = previous?.senderId === message.senderId

                    // Something the platform recorded, not something anyone said. Centred
                    // and unattributed: a missed call in a speech bubble reads as the
                    // caller having typed the words "Missed call".
                    if (message.kind === 'System') {
                      return (
                        <div key={message.id} className="flex justify-center py-1">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-3 py-1 text-[12.5px] text-ink-muted">
                            <PhoneMissed className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
                            {mine ? message.body : `${message.senderName.split(' ')[0]} · ${message.body?.toLowerCase()}`}
                            <span className="text-ink-faint">{relativeTime(message.sentAt)}</span>
                          </span>
                        </div>
                      )
                    }

                    return (
                      <div
                        key={message.id}
                        className={cn('flex items-end gap-2', mine ? 'justify-end' : 'justify-start')}
                      >
                        {!mine && (
                          <div className="w-7 shrink-0">
                            {!grouped && (
                              <Avatar name={message.senderName} src={message.senderAvatarUrl} size="xs" />
                            )}
                          </div>
                        )}

                        <div className="group/msg flex max-w-[78%] items-center gap-1 sm:max-w-[72%]">
                          {/* Per-message actions, revealed on hover. Mine can be deleted;
                              anyone else's can be reported. Both can be replied to. */}
                          {mine && !message.deleted && (
                            <MessageActions
                              className="order-first"
                              onReply={() => setReplyTo(message)}
                              onDelete={() => removeMessage(message)}
                            />
                          )}

                          <div
                            className={cn(
                              'min-w-0 rounded-2xl px-3.5 py-2.5',
                              message.deleted
                                ? 'border border-dashed border-line bg-transparent text-ink-faint'
                                : mine
                                  ? 'bg-teal-600 text-white'
                                  : 'border border-line bg-canvas text-ink',
                              grouped && (mine ? 'rounded-tr-md' : 'rounded-tl-md'),
                            )}
                          >
                            {/* In a group the sender needs naming; in a 1:1 it is obvious. */}
                            {!mine && !grouped && activeThread?.kind === 'CourseGroup' && (
                              <p className="mb-0.5 text-[12px] font-semibold text-teal-700">
                                {message.senderName}
                              </p>
                            )}

                            {message.replyToId && !message.deleted && (
                              <div
                                className={cn(
                                  'mb-1.5 border-l-2 pl-2 text-[12.5px]',
                                  mine ? 'border-white/40 text-teal-50/80' : 'border-line text-ink-faint',
                                )}
                              >
                                <span className="font-semibold">
                                  {message.replyToSenderName ?? 'Message'}
                                </span>
                                <span className="ml-1.5 line-clamp-2 break-words">
                                  {message.replyToPreview ?? 'Message deleted'}
                                </span>
                              </div>
                            )}

                            {message.deleted ? (
                              <p className="text-[13.5px] italic">Message deleted</p>
                            ) : message.kind === 'VoiceNote' && message.mediaUrl ? (
                              <div className="w-56 sm:w-64">
                                <VoiceNote
                                  url={resolveMedia(message.mediaUrl)}
                                  seconds={message.mediaDurationSeconds}
                                  seed={message.id}
                                  tone={mine ? 'dark' : 'light'}
                                />
                              </div>
                            ) : message.kind === 'Image' && message.mediaUrl ? (
                              <a href={resolveMedia(message.mediaUrl)} target="_blank" rel="noreferrer">
                                <img
                                  src={resolveMedia(message.mediaUrl)}
                                  alt={message.mediaName ?? 'Attachment'}
                                  className="max-h-72 w-full max-w-xs rounded-lg object-cover"
                                />
                              </a>
                            ) : message.kind === 'File' && message.mediaUrl ? (
                              <a
                                href={resolveMedia(message.mediaUrl)}
                                target="_blank"
                                rel="noreferrer"
                                download={message.mediaName ?? undefined}
                                className={cn(
                                  'flex items-center gap-2.5 rounded-lg px-1 py-0.5 text-[13.5px] underline-offset-2 hover:underline',
                                  mine ? 'text-white' : 'text-ink',
                                )}
                              >
                                <FileText className="h-5 w-5 shrink-0" />
                                <span className="min-w-0">
                                  <span className="block truncate font-medium">
                                    {message.mediaName ?? 'Attachment'}
                                  </span>
                                  {message.mediaSizeBytes != null && (
                                    <span className={cn('text-[11.5px]', mine ? 'text-teal-100/70' : 'text-ink-faint')}>
                                      {bytes(message.mediaSizeBytes)}
                                    </span>
                                  )}
                                </span>
                              </a>
                            ) : (
                              <p className="whitespace-pre-wrap break-words text-[14.5px] leading-relaxed">
                                {message.body}
                              </p>
                            )}

                            <p
                              className={cn(
                                'mt-1 text-right text-[11px]',
                                message.deleted ? 'text-ink-faint' : mine ? 'text-teal-100/70' : 'text-ink-faint',
                              )}
                            >
                              {new Date(message.sentAt).toLocaleTimeString('en-IE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </div>

                          {!mine && !message.deleted && (
                            <MessageActions
                              onReply={() => setReplyTo(message)}
                              report={{ id: message.id, label: `Message from ${message.senderName}` }}
                            />
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              <div className="border-t border-line px-3 py-3">
                {replyTo && (
                  <div className="mb-2 flex items-start gap-2 rounded-xl border border-line bg-canvas px-3 py-2">
                    <Reply className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold text-ink-muted">
                        Replying to {replyTo.senderId === user?.id ? 'yourself' : replyTo.senderName}
                      </p>
                      <p className="truncate text-[12.5px] text-ink-faint">
                        {replyTo.body ?? (replyTo.kind === 'VoiceNote' ? 'Voice note' : replyTo.mediaName ?? 'Attachment')}
                      </p>
                    </div>
                    <button
                      onClick={() => setReplyTo(null)}
                      aria-label="Cancel reply"
                      className="rounded-lg p-1 text-ink-faint transition hover:bg-sunken hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {recorder.recording ? (
                  <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5">
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-600" />
                    </span>
                    <span className="text-[13.5px] font-medium tabular-nums text-amber-900">
                      Recording {clock(recorder.seconds)}
                    </span>
                    <button
                      onClick={recorder.cancel}
                      className="ml-auto rounded-lg p-1.5 text-amber-700 transition hover:bg-amber-100"
                      aria-label="Discard recording"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <Button size="sm" onClick={sendVoiceNote} icon={<Send className="h-3.5 w-3.5" />}>
                      Send
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-end gap-1.5">
                    <textarea
                      value={draft}
                      onChange={(e) => onDraftChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault()
                          void sendText()
                        }
                      }}
                      rows={1}
                      placeholder="Write a message…"
                      aria-label="Message"
                      className="field max-h-32 min-h-[42px] flex-1 resize-none py-2.5"
                    />

                    <EmojiPicker onSelect={(emoji) => setDraft((d) => d + emoji)} />

                    <InfoTooltip
                      title="Attach a file"
                      trigger={
                        <label
                          className={cn(
                            'cursor-pointer rounded-lg p-2 text-ink-faint transition hover:bg-sunken hover:text-ink',
                            attaching && 'pointer-events-none opacity-50',
                          )}
                        >
                          <Paperclip className="h-[18px] w-[18px]" />
                          <span className="sr-only">Attach an image or PDF</span>
                          <input
                            type="file"
                            className="hidden"
                            accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              // Cleared so picking the same file twice in a row still fires.
                              e.target.value = ''
                              if (file) void sendAttachment(file)
                            }}
                          />
                        </label>
                      }
                    >
                      Opens your file picker. Pick a PNG, JPEG, WebP, GIF or PDF and it
                      sends straight away — there is no second step and no way to add a
                      caption. Images appear in the conversation; a PDF appears as a
                      download link with its name and size. Anyone in the conversation can
                      open it, and you can remove it afterwards with Delete.
                    </InfoTooltip>

                    {canVoiceNote ? (
                      <InfoTooltip
                        title="Record a voice note"
                        trigger={
                          <button
                            onClick={() => void recorder.start()}
                            aria-label="Record a voice note"
                            className="rounded-lg p-2 text-ink-faint transition hover:bg-sunken hover:text-ink"
                          >
                            <Mic className="h-[18px] w-[18px]" />
                          </button>
                        }
                      >
                        Starts recording from your microphone, so your browser will ask for
                        permission the first time. The composer turns into a timer with
                        Send and a bin: nothing leaves your device until you press Send,
                        and the bin throws the clip away. Once sent it plays inline for the
                        other side, and Delete removes it like any other message.
                      </InfoTooltip>
                    ) : (
                      <Link
                        to="/billing"
                        title="Voice notes are part of the Ultimate plan"
                        aria-label="Voice notes are part of the Ultimate plan"
                        className="rounded-lg p-2 text-ink-faint/50 transition hover:bg-sunken"
                      >
                        <Mic className="h-[18px] w-[18px]" />
                      </Link>
                    )}

                    <Button
                      onClick={sendText}
                      loading={sending}
                      disabled={!draft.trim() || status !== 'connected'}
                      aria-label="Send"
                      className="h-[42px] w-[42px] p-0"
                    >
                      {!sending && <Send className="h-4 w-4" />}
                    </Button>
                  </div>
                )}

                {recorder.error && (
                  <p className="mt-2 text-[12.5px] font-medium text-amber-700">{recorder.error}</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog {...dialogProps} />
    </div>
  )
}
