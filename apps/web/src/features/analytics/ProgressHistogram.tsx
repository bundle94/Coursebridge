import { BarChart } from '../../components/ui/BarChart'

const AMBER = '#B8761F'

/**
 * Five equal bands. 100% gets its own bar rather than sharing the top band: "finished" is
 * a different fact from "nearly finished", and burying it in 81-100 is the one place this
 * chart could mislead.
 */
const BANDS = [
  { label: '0-20%', title: 'Barely started (0-20%)', from: 0, to: 20 },
  { label: '21-40%', title: 'Early on (21-40%)', from: 21, to: 40 },
  { label: '41-60%', title: 'About halfway (41-60%)', from: 41, to: 60 },
  { label: '61-80%', title: 'Most of the way (61-80%)', from: 61, to: 80 },
  { label: '81-99%', title: 'Almost finished (81-99%)', from: 81, to: 99 },
  { label: '100%', title: 'Finished the course', from: 100, to: 100 },
]

/**
 * How far through the course students are, as a distribution.
 *
 * The average on its own is ambiguous in exactly the way that matters: 30% could be every
 * student a third of the way in, or one who finished and two who never opened it. Those
 * two courses need opposite work, and only the spread tells them apart.
 */
export function ProgressHistogram({ percentages }: { percentages: number[] }) {
  const values = BANDS.map(
    (b) => percentages.filter((p) => p >= b.from && p <= b.to).length,
  )

  const stalled = percentages.filter((p) => p <= 20).length
  const finished = percentages.filter((p) => p === 100).length

  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-5">
        <h3 className="font-display text-[16px] font-semibold text-ink">Where students are</h3>
        <p className="mt-0.5 text-[13px] text-ink-faint">
          {percentages.length === 0
            ? 'No enrolments yet'
            : `${stalled} barely started · ${finished} finished`}
        </p>
      </div>

      <BarChart
        labels={BANDS.map((b) => b.label)}
        titles={BANDS.map((b) => b.title)}
        series={[{ key: 'students', label: 'enrolled', color: AMBER, values }]}
        height={220}
        emptyMessage="Nobody has enrolled yet."
      />
    </section>
  )
}
