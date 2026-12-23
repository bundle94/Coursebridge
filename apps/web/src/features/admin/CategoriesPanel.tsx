import { useEffect, useState } from 'react'
import { EyeOff, Plus, Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { ConfirmDialog, useConfirm } from '../../components/ui/ConfirmDialog'
import { configApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { cn } from '../../lib/cn'
import type { Category } from '../../lib/types'

/** Course categories, which used to be a fixed array in the course editor. */
export function CategoriesPanel() {
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const { ask, dialogProps } = useConfirm()

  const load = () => {
    void configApi.categories().then(setCategories).catch(() => setCategories([]))
  }

  useEffect(load, [])

  const add = async (event: React.FormEvent) => {
    event.preventDefault()
    const name = draft.trim()
    if (!name) return

    setAdding(true)
    try {
      await configApi.createCategory(name, (categories?.length ?? 0) + 1)
      toast.success(`${name} added.`)
      setDraft('')
      load()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setAdding(false)
    }
  }

  const toggleActive = async (category: Category) => {
    setBusyId(category.id)
    try {
      await configApi.updateCategory(category.id, {
        name: category.name,
        position: category.position,
        isActive: !category.isActive,
      })
      load()
    } catch (err) {
      toast.error(toApiError(err).message)
    } finally {
      setBusyId(null)
    }
  }

  const remove = (category: Category) =>
    ask({
      title: `Delete “${category.name}”?`,
      message:
        'Courses already filed under it keep the name, but it will no longer be offered. '
        + 'Hiding it instead keeps it available to the courses that use it.',
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: async () => {
        setBusyId(category.id)
        try {
          await configApi.deleteCategory(category.id)
          toast.success(`${category.name} deleted.`)
          load()
        } catch (err) {
          toast.error(toApiError(err).message)
        } finally {
          setBusyId(null)
        }
      },
    })

  if (categories === null) return <Skeleton className="h-80 w-full rounded-2xl" />

  return (
    <>
      <form onSubmit={add} className="mb-4 flex flex-wrap gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="New category name"
          aria-label="New category name"
          className="field h-10 min-w-[220px] flex-1"
        />
        <Button type="submit" loading={adding} disabled={!draft.trim()} icon={<Plus className="h-4 w-4" />}>
          Add category
        </Button>
      </form>

      <div className="card overflow-hidden">
        <ul>
          {categories.map((category) => (
            <li
              key={category.id}
              className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={cn('text-[14px] font-medium', category.isActive ? 'text-ink' : 'text-ink-faint')}>
                    {category.name}
                  </p>
                  {!category.isActive && <Badge tone="neutral">Hidden</Badge>}
                </div>
                <p className="text-[12.5px] text-ink-faint">
                  {category.courseCount} {category.courseCount === 1 ? 'course' : 'courses'}
                </p>
              </div>

              <Button
                variant="secondary"
                size="sm"
                loading={busyId === category.id}
                onClick={() => void toggleActive(category)}
                icon={<EyeOff className="h-3.5 w-3.5" />}
              >
                {category.isActive ? 'Hide' : 'Show'}
              </Button>

              <button
                onClick={() => void remove(category)}
                disabled={busyId === category.id}
                aria-label={`Delete ${category.name}`}
                className="rounded-lg p-2 text-ink-faint transition hover:bg-amber-50 hover:text-amber-700 disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-3 text-[12.5px] text-ink-faint">
        Hiding keeps a category on existing courses but stops creators choosing it. A category
        still in use cannot be deleted.
      </p>

      <ConfirmDialog {...dialogProps} />
    </>
  )
}
