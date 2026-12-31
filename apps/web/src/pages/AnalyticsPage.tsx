import { useEffect, useState } from 'react'
import { BarChart3, GraduationCap, TrendingUp, Users, Wallet } from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Avatar } from '../components/ui/Avatar'
import { StatTile } from '../components/ui/StatTile'
import { EnrolmentTrend } from '../features/analytics/EnrolmentTrend'
import { ProgressHistogram } from '../features/analytics/ProgressHistogram'
import { Progress } from '../components/ui/Progress'
import { Badge } from '../components/ui/Badge'
import { EmptyState } from '../components/ui/EmptyState'
import { Skeleton } from '../components/ui/Skeleton'
import { coursesApi, enrollmentsApi } from '../api/endpoints'
import { money, relativeTime } from '../lib/format'
import { cn } from '../lib/cn'
import type { CourseListItem } from '../lib/types'

interface StudentRow {
  studentId: string
  name: string
  avatarUrl?: string | null
  enrolledAt: string
  completedAt?: string | null
  lessonsCompleted: number
  lessonTotal: number
  percentComplete: number
}

export function AnalyticsPage() {
  const [courses, setCourses] = useState<CourseListItem[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [students, setStudents] = useState<StudentRow[] | null>(null)

  useEffect(() => {
    void coursesApi
      .mine()
      .then((list) => {
        setCourses(list)
        if (list[0]) setSelected(list[0].id)
      })
      .catch(() => setCourses([]))
  }, [])

  useEffect(() => {
    if (!selected) return
    setStudents(null)
    void enrollmentsApi.students(selected).then(setStudents).catch(() => setStudents([]))
  }, [selected])

  const course = courses?.find((c) => c.id === selected)
  const completed = (students ?? []).filter((s) => s.percentComplete === 100).length
  const averageProgress = students?.length
    ? Math.round(students.reduce((acc, s) => acc + s.percentComplete, 0) / students.length)
    : 0

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Creator studio"
        title="Analytics"
        description="Who enrolled, and how far through they are."
      />

      {courses === null ? (
        <Skeleton className="h-64 w-full rounded-2xl" />
      ) : courses.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Nothing to measure yet"
          description="Publish a course and enrolments will show up here."
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {courses.map((item) => (
              <button
                key={item.id}
                onClick={() => setSelected(item.id)}
                className={cn(
                  'max-w-[260px] truncate rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition',
                  selected === item.id
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
                )}
              >
                {item.title}
              </button>
            ))}
          </div>

          {course && (
            <div className="mb-3 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
              {/* The same tiles the student overview uses, in the same tone order, so the
                  two dashboards read as one product. The figures behind them are per
                  course: whichever pill is selected above. */}
              <StatTile
                icon={<Users className="h-7 w-7" />}
                tone="teal"
                label="Enrolled"
                value={course.enrollmentCount.toString()}
                hint="students"
              />
              <StatTile
                icon={<GraduationCap className="h-7 w-7" />}
                tone="amber"
                label="Completed"
                value={completed.toString()}
                hint="finished the course"
                loading={students === null}
              />
              <StatTile
                icon={<TrendingUp className="h-7 w-7" />}
                tone="violet"
                label="Average progress"
                value={`${averageProgress}%`}
                hint="across all students"
                loading={students === null}
              />
              <StatTile
                icon={<Wallet className="h-7 w-7" />}
                tone="sky"
                label="Revenue"
                value={money(course.isFree ? 0 : course.price * course.enrollmentCount, course.currency)}
                hint={course.isFree ? 'free course' : 'gross, all time'}
              />
            </div>
          )}

          {/* Not equal halves: the trend carries up to thirty buckets and wants the width,
              while six fixed bands read fine in a narrower column. */}
          <div className="mb-3 grid gap-2 lg:grid-cols-[1.6fr_1fr]">
            <EnrolmentTrend enrolledAt={(students ?? []).map((s) => s.enrolledAt)} />
            <ProgressHistogram percentages={(students ?? []).map((s) => s.percentComplete)} />
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
              <h2 className="font-display text-[15px] font-semibold text-ink">Students</h2>
              {students && <span className="ml-auto text-[13px] text-ink-faint">{students.length}</span>}
            </div>

            {students === null ? (
              <div className="space-y-3 p-5">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : students.length === 0 ? (
              <p className="px-5 py-10 text-center text-[13.5px] text-ink-muted">
                Nobody has enrolled in this course yet.
              </p>
            ) : (
              <ul>
                {students.map((student) => (
                  <li
                    key={student.studentId}
                    className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5 last:border-0"
                  >
                    <Avatar name={student.name} src={student.avatarUrl} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-ink">{student.name}</p>
                      <p className="text-[12.5px] text-ink-faint">
                        Enrolled {relativeTime(student.enrolledAt)}
                      </p>
                    </div>

                    <div className="w-40 shrink-0">
                      <Progress value={student.percentComplete} showLabel />
                      <p className="mt-1 text-[11.5px] text-ink-faint">
                        {student.lessonsCompleted}/{student.lessonTotal} lessons
                      </p>
                    </div>

                    {student.completedAt && <Badge tone="success">Complete</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
