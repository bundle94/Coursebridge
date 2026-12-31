import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { Search, SlidersHorizontal } from 'lucide-react'
import { CourseCard } from '../components/CourseCard'
import { TopPicks } from '../features/courses/TopPicks'
import { TopicRefresher } from '../features/courses/TopicRefresher'
import { CommunityLearning } from '../features/courses/CommunityLearning'
import { CourseFiltersDrawer } from '../features/courses/CourseFiltersDrawer'
import type { CourseFilters, PriceFilter } from '../features/courses/CourseFiltersDrawer'
import { CourseCardSkeleton } from '../components/ui/Skeleton'
import { EmptyState } from '../components/ui/EmptyState'
import { Button } from '../components/ui/Button'
import { Pagination } from '../components/ui/Pagination'
import { coursesApi } from '../api/endpoints'
import type { CourseListItem } from '../lib/types'
import type { CategoryCount } from '../api/endpoints'


const PAGE_SIZE = 12

/** The easing the rest of the app animates on. */
const EASE = [0.22, 1, 0.36, 1] as const

export function BrowsePage() {
  const [params, setParams] = useSearchParams()
  const [courses, setCourses] = useState<CourseListItem[] | null>(null)
  const [categories, setCategories] = useState<CategoryCount[]>([])
  const [total, setTotal] = useState(0)
  // Echoed back by the API, so the page count cannot drift from the request.
  const [pageSize, setPageSize] = useState(PAGE_SIZE)

  const query = params.get('q') ?? ''
  const selectedCategories = params.getAll('category')
  const selectedDurations = params.getAll('duration')

  // Stable scalars standing in for the two arrays: a new array identity on every render
  // would re-run the fetch forever, and the linter cannot read an inline .join().
  const categoryKey = selectedCategories.join('|')
  const durationKey = selectedDurations.join('|')
  const price = (params.get('price') ?? 'all') as PriceFilter
  const page = Number(params.get('page') ?? '1')

  const [filtersOpen, setFiltersOpen] = useState(false)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    void coursesApi.categorySummary().then(setCategories).catch(() => setCategories([]))
  }, [])


  useEffect(() => {
    let active = true
    setCourses(null)

    void coursesApi
      .browse({
        q: query || undefined,
        category: selectedCategories.length > 0 ? selectedCategories : undefined,
        duration: selectedDurations.length > 0 ? selectedDurations : undefined,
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
    // categoryKey/durationKey rather than the arrays: they change only when the chosen
    // values do, where the arrays are new objects on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, categoryKey, durationKey, price, page])

  const filtersActive =
    Boolean(query) || selectedCategories.length > 0 || selectedDurations.length > 0 || price !== 'all'
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  const setFilter = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    // Changing a filter resets paging; changing the page obviously must not.
    if (key !== 'page') next.delete('page')
    setParams(next)
  }

  const applyFilters = (next: CourseFilters) => {
    const params_ = new URLSearchParams(params)
    params_.delete('q')
    params_.delete('category')
    params_.delete('duration')
    params_.delete('price')
    params_.delete('page')

    if (next.q.trim()) params_.set('q', next.q.trim())
    next.categories.forEach((c) => params_.append('category', c))
    next.durations.forEach((d) => params_.append('duration', d))
    // Shares the URL parameter with the segmented control beside the category tiles, so
    // the two controls always show the same answer.
    if (next.price !== 'all') params_.set('price', next.price)
    setParams(params_)
  }

  const goToPage = (next: number) => {
    setFilter('page', next <= 1 ? null : String(next))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }


  return (
    <div className="mx-auto max-w-6xl">
      {/*
        A banner rather than the standard PageHeader: this is the catalogue's front door,
        and the search belongs in it. Built on the same gradient and grain the course
        detail hero uses, so the two read as the same product.
      */}
      <div className="relative mb-3 overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 to-stage-800 p-7 text-white sm:p-10">
        <div className="grain absolute inset-0 opacity-20" aria-hidden />
        {/* Light blooming from the right, where the artwork sits. */}
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden
          style={{
            backgroundImage:
              'radial-gradient(circle at 78% 25%, rgba(20,184,166,.45) 0, transparent 48%),'
              + 'radial-gradient(circle at 98% 85%, rgba(245,158,11,.18) 0, transparent 40%)',
          }}
        />

        <div className="relative flex items-center gap-8">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[30px] font-semibold leading-tight tracking-tight sm:text-[40px]">
              Browse courses
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-teal-50/85">
              Everything published on CourseBridge. Free courses need nothing but an account.
            </p>

            {/*
              Set apart from the sentence above it: sitting under a line of body copy, the
              same styling would read as a second sentence rather than a strapline.
            */}
            <p className="mt-2 text-[20px] font-semibold tracking-wide text-amber-300">
              Learn. Practice. Grow.
            </p>

            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08, ease: EASE }}
              className="mt-5"
            >
              <Button
                variant="accent"
                size="lg"
                icon={<Search className="h-5 w-5" />}
                onClick={() => setFiltersOpen(true)}
              >
                Search
              </Button>
            </motion.div>
          </div>

          <HeaderArt />
        </div>
      </div>

      {/* Filter bar */}
      <CourseFiltersDrawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        categories={categories}
        current={{ q: query, durations: selectedDurations, categories: selectedCategories, price }}
        onApply={applyFilters}
      />

      {/* Personalised rows, above the catalogue's own navigation. */}
      <TopPicks />
      <TopicRefresher />
      <CommunityLearning />

      {courses !== null && (
        <p className="mb-4 text-[13px] text-ink-faint">
          {total} {total === 1 ? 'course' : 'courses'}
          {filtersActive && ' matching your filters'}
        </p>
      )}

      {courses === null ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 min-[1150px]:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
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
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 min-[1150px]:grid-cols-4">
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

/**
 * The banner's artwork.
 *
 * Anchored to the bottom of the banner and allowed to run past its padding, so the desk
 * sits on the banner's edge rather than floating in a box. Hidden below lg, where the
 * text and search need the whole width.
 */
function HeaderArt() {
  const reduceMotion = useReducedMotion()

  return (
    <div className="pointer-events-none relative hidden h-44 w-[250px] shrink-0 self-end lg:block xl:w-[290px]" aria-hidden>
      {/*
        Sized by height, not width: the photograph is portrait, so fitting it to the
        column would have shrunk the figure to nothing. It stands on the banner's bottom
        edge - the negative offsets cancel the banner's own padding - and the banner
        clips whatever runs past.
      */}
      <motion.img
        src="/browse-hero.png"
        alt=""
        initial={reduceMotion ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.16, ease: EASE }}
        className="absolute -bottom-7 right-0 h-[260px] w-auto max-w-none object-contain
                   object-bottom sm:-bottom-10 xl:h-[300px]"
      />
    </div>
  )
}



