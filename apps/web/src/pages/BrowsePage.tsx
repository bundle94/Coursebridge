import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { CourseCard } from '../components/CourseCard'
import { CourseCardSkeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { Button } from '../components/ui/Button'
import { Pagination } from '../components/ui/Pagination'
import { coursesApi } from '../api/endpoints'
import { cn } from '../lib/cn'
import type { CourseListItem } from '../lib/types'

type PriceFilter = 'all' | 'free' | 'paid'

const PAGE_SIZE = 12

export function BrowsePage() {
  const [params, setParams] = useSearchParams()
  const [courses, setCourses] = useState<CourseListItem[] | null>(null)
  const [categories, setCategories] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  // Echoed back by the API, so the page count cannot drift from the request.
  const [pageSize, setPageSize] = useState(PAGE_SIZE)

  const query = params.get('q') ?? ''
  const category = params.get('category') ?? 'All'
  const price = (params.get('price') ?? 'all') as PriceFilter
  const page = Number(params.get('page') ?? '1')

  const [searchDraft, setSearchDraft] = useState(query)

  useEffect(() => {
    void coursesApi.categories().then(setCategories).catch(() => setCategories([]))
  }, [])

  // Debounce the text box, then push it into the URL so the view is shareable.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchDraft === query) return
      const next = new URLSearchParams(params)
      if (searchDraft) next.set('q', searchDraft)
      else next.delete('q')
      next.delete('page')
      setParams(next, { replace: true })
    }, 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft])

  useEffect(() => {
    let active = true
    setCourses(null)

    void coursesApi
      .browse({
        q: query || undefined,
        category: category === 'All' ? undefined : category,
        free: price === 'all' ? undefined : price === 'free',
        page,
        pageSize: PAGE_SIZE,
      })
      .then((result) => {
        if (!active) return
        setCourses(result.items)
        setTotal(result.total)
        setPageSize(result.pageSize)
      })
      .catch(() => active && setCourses([]))

    return () => {
      active = false
    }
  }, [query, category, price, page])

  const setFilter = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    // Changing a filter resets paging; changing the page obviously must not.
    if (key !== 'page') next.delete('page')
    setParams(next)
  }

  const goToPage = (next: number) => {
    setFilter('page', next <= 1 ? null : String(next))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const filtersActive = query || category !== 'All' || price !== 'all'
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  const chips = useMemo(() => ['All', ...categories], [categories])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Browse courses"
        description="Everything published on CourseBridge. Free courses need nothing but an account."
      />

      {/* Filter bar */}
      <div className="mb-6 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Search by title, topic or description"
              aria-label="Search courses"
              className="field pl-10 pr-10"
            />
            {searchDraft && (
              <button
                onClick={() => setSearchDraft('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter by price"
            className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1"
          >
            {(['all', 'free', 'paid'] as PriceFilter[]).map((option) => (
              <button
                key={option}
                onClick={() => setFilter('price', option === 'all' ? null : option)}
                aria-label={option === 'all' ? 'Any price' : `${option} courses`}
                aria-pressed={price === option}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-[13px] font-medium capitalize transition',
                  price === option ? 'bg-teal-600 text-white shadow-sm' : 'text-ink-muted hover:bg-sunken',
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {chips.length > 1 && (
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <button
                key={chip}
                onClick={() => setFilter('category', chip === 'All' ? null : chip)}
                aria-label={chip === 'All' ? 'All categories' : `${chip} category`}
                aria-pressed={category === chip}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-[13px] font-medium transition',
                  category === chip
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
                )}
              >
                {chip}
              </button>
            ))}
          </div>
        )}
      </div>

      {courses !== null && (
        <p className="mb-4 text-[13px] text-ink-faint">
          {total} {total === 1 ? 'course' : 'courses'}
          {filtersActive && ' matching your filters'}
        </p>
      )}

      {courses === null ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <CourseCardSkeleton key={i} />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <EmptyState
          icon={<SlidersHorizontal className="h-5 w-5" />}
          title="Nothing matched"
          description="Try a broader search, or clear the filters to see the whole catalogue."
          action={
            filtersActive && (
              <Button variant="secondary" onClick={() => setParams(new URLSearchParams())}>
                Clear filters
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>

          <Pagination
            className="mt-8 border-t border-line pt-6"
            page={page}
            pageCount={pageCount}
            total={total}
            pageSize={pageSize}
            itemLabel="courses"
            onChange={goToPage}
          />
        </>
      )}
    </div>
  )
}
