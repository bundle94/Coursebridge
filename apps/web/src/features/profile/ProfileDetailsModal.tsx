import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, Info } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { Skeleton } from '../../components/ui/Skeleton'
import { Select } from '../../components/ui/Select'
import { accountApi } from '../../api/endpoints'
import { toApiError } from '../../api/client'
import { toast } from '../../store/toast'
import { useAuth } from '../../store/auth'
import { cn } from '../../lib/cn'
import {
  AGE_BANDS, AUDIENCES, CHANNELS, EXPERIENCE, GENDERS, GOALS, INDUSTRIES, MOTIVATIONS,
} from './options'
import type { ProfileDetails, ProfileDetailsForm } from '../../lib/types'

type Step = 'you' | 'learning' | 'context'

const STEPS: { key: Step; label: string }[] = [
  { key: 'you', label: 'About you' },
  { key: 'learning', label: 'What you want' },
  { key: 'context', label: 'A little context' },
]

/**
 * The extra-details form.
 *
 * Two things govern the design. The platform can insist on it — when an administrator turns
 * the setting on it cannot be dismissed — but only country, topics and goal are actually
 * required, because the rest is for analytics and making analytics the price of entry is
 * neither fair nor, under GDPR, consent worth having. Every other field can be skipped or
 * answered "prefer not to say", and all of it stays editable in Settings afterwards.
 */
export function ProfileDetailsModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  /** Ignored while the platform is insisting. */
  onClose: () => void
  onSaved?: () => void
}) {
  const { user } = useAuth()

  const [form, setForm] = useState<ProfileDetailsForm | null>(null)
  const [step, setStep] = useState<Step>('you')
  const [direction, setDirection] = useState(1)
  const [value, setValue] = useState<Partial<ProfileDetails> & { categoryIds: number[] }>({
    categoryIds: [],
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return

    let active = true
    void accountApi
      .profileDetails()
      .then((loaded) => {
        if (!active) return
        setForm(loaded)
        setValue({ ...loaded.details, categoryIds: loaded.details.categoryIds ?? [] })
      })
      .catch(() => active && toast.error('Could not load the form.'))

    return () => {
      active = false
    }
  }, [open])

  const isCreator = user?.role === 'Creator'
  const stepIndex = STEPS.findIndex((s) => s.key === step)

  const goTo = (next: Step) => {
    setDirection(STEPS.findIndex((s) => s.key === next) > stepIndex ? 1 : -1)
    setError(null)
    setStep(next)
  }

  const set = <K extends keyof ProfileDetails>(key: K, next: ProfileDetails[K]) =>
    setValue((current) => ({ ...current, [key]: next }))

  const toggleCategory = (id: number) =>
    setValue((current) => ({
      ...current,
      categoryIds: current.categoryIds.includes(id)
        ? current.categoryIds.filter((c) => c !== id)
        : [...current.categoryIds, id],
    }))

  // Only these three gate progress; the rest of the form is genuinely optional.
  const canLeaveYou = !!value.countryCode
  const canLeaveLearning = value.categoryIds.length > 0 && !!value.primaryGoal

  const slide = {
    initial: { opacity: 0, x: direction * 24 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: direction * -24 },
    transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await accountApi.saveProfileDetails(value)
      toast.success('Thanks — that helps us point you at the right courses.')
      onSaved?.()
      onClose()
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  // "Insisting" means the platform is asking for these right now. Whether that can be
  // waved away is the administrator's call; when it can, closing is remembered so the
  // re-ask interval has something to count from.
  const insisting = form?.required ?? false
  const canClose = !insisting || (form?.dismissible ?? true)

  const close = () => {
    if (insisting && form?.dismissible) {
      // Fire and forget: the prompt should shut instantly, and the worst case of this
      // failing is being asked again sooner than the interval says.
      void accountApi.dismissProfileDetails().catch(() => {})
    }
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={close}
      dismissible={canClose}
      size="lg"
      title="Tell us a little about you"
      description="So we can recommend courses worth your time."
    >
      {!form ? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <>
          {/* Progress rail */}
          <div className="mb-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[13px] font-medium text-ink-muted">
                Step {stepIndex + 1} of {STEPS.length} · {STEPS[stepIndex]!.label}
              </p>
              <span className="text-[12.5px] text-ink-faint">Takes about a minute</span>
            </div>
            <div className="flex gap-1.5">
              {STEPS.map((s, index) => (
                <div
                  key={s.key}
                  className={cn(
                    'h-1 flex-1 rounded-full transition-colors duration-300',
                    index <= stepIndex ? 'bg-teal-600' : 'bg-line',
                  )}
                />
              ))}
            </div>
          </div>

          <div className="max-h-[52vh] overflow-y-auto pr-1">
            <AnimatePresence mode="wait" custom={direction}>
              {/* ---------------- About you ---------------- */}
              {step === 'you' && (
                <motion.div key="you" {...slide} className="space-y-5">
                  <Field label="Where are you based?" required>
                    <Select
                      ariaLabel="Where are you based?"
                      align="left"
                      full
                      value={value.countryCode ?? ''}
                      onChange={(code) => set('countryCode', code || null)}
                      options={[
                        { value: '', label: 'Choose a country' },
                        ...form.countries.map((c) => ({ value: c.code, label: c.name })),
                      ]}
                    />
                  </Field>

                  <Field label="City" optional>
                    <Input
                      value={value.city ?? ''}
                      onChange={(e) => set('city', e.target.value)}
                      placeholder="Optional"
                    />
                  </Field>

                  <Field label="Age" optional>
                    <ChipGroup
                      options={AGE_BANDS}
                      value={value.ageBand ?? null}
                      onChange={(next) => set('ageBand', next)}
                    />
                  </Field>

                  <Field label="Gender" optional>
                    <ChipGroup
                      options={GENDERS}
                      value={value.gender ?? null}
                      onChange={(next) => set('gender', next)}
                    />
                    {value.gender === 'SelfDescribed' && (
                      <div className="mt-2.5">
                        <Input
                          value={value.genderSelfDescribed ?? ''}
                          onChange={(e) => set('genderSelfDescribed', e.target.value)}
                          placeholder="How would you describe it?"
                          maxLength={60}
                        />
                      </div>
                    )}
                  </Field>
                </motion.div>
              )}

              {/* ---------------- What you want ---------------- */}
              {step === 'learning' && (
                <motion.div key="learning" {...slide} className="space-y-5">
                  <Field label="What are you interested in?" required>
                    <div className="flex flex-wrap gap-2">
                      {form.categories.map((category) => {
                        const picked = value.categoryIds.includes(category.id)
                        return (
                          <button
                            key={category.id}
                            type="button"
                            aria-pressed={picked}
                            onClick={() => toggleCategory(category.id)}
                            className={cn(
                              'rounded-full border px-3 py-1.5 text-[13px] font-medium transition',
                              picked
                                ? 'border-teal-600 bg-teal-600 text-white'
                                : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
                            )}
                          >
                            {category.name}
                          </button>
                        )
                      })}
                    </div>
                    <p className="mt-2 text-[12.5px] text-ink-faint">Pick as many as you like.</p>
                  </Field>

                  <Field label={isCreator ? 'What brings you here?' : 'What are you hoping for?'} required>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(isCreator ? MOTIVATIONS : GOALS).map((option) => {
                        const active = isCreator
                          ? value.motivation === option.value
                          : value.primaryGoal === option.value

                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              // Creators answer in their own words, but the goal column is
                              // what every report groups by, so both are recorded.
                              if (isCreator) {
                                set('motivation', option.value as never)
                                set('primaryGoal', 'TeamTraining')
                              } else {
                                set('primaryGoal', option.value as never)
                              }
                            }}
                            className={cn(
                              'rounded-xl border px-3.5 py-2.5 text-left transition',
                              active
                                ? 'border-teal-600 bg-teal-50'
                                : 'border-line bg-surface hover:border-teal-300',
                            )}
                          >
                            <span className="block text-[13.5px] font-medium text-ink">
                              {option.label}
                            </span>
                            {'hint' in option && (
                              <span className="mt-0.5 block text-[12px] text-ink-faint">
                                {option.hint}
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </Field>

                  <Field label="How much do you already know?" optional>
                    <ChipGroup
                      options={EXPERIENCE}
                      value={value.experienceLevel ?? null}
                      onChange={(next) => set('experienceLevel', next)}
                    />
                  </Field>
                </motion.div>
              )}

              {/* ---------------- Context ---------------- */}
              {step === 'context' && (
                <motion.div key="context" {...slide} className="space-y-5">
                  <p className="flex items-start gap-2 rounded-xl border border-line bg-sunken/60 px-3.5 py-3 text-[13px] leading-relaxed text-ink-muted">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint" />
                    Everything on this step is optional. You can change any of it later in
                    Settings, or leave it blank.
                  </p>

                  <Field label="How did you hear about CourseBridge?" optional>
                    <ChipGroup
                      options={CHANNELS}
                      value={value.heardAboutUs ?? null}
                      onChange={(next) => set('heardAboutUs', next)}
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="What do you do?" optional>
                      <Input
                        value={value.jobRole ?? ''}
                        onChange={(e) => set('jobRole', e.target.value)}
                        placeholder="e.g. Product designer"
                      />
                    </Field>

                    <Field label="Industry" optional>
                      <Select
                        ariaLabel="Industry"
                        align="left"
                        full
                        value={value.industry ?? ''}
                        onChange={(industry) => set('industry', industry || null)}
                        options={[
                          { value: '', label: 'Choose one' },
                          ...INDUSTRIES.map((i) => ({ value: i, label: i })),
                        ]}
                      />
                    </Field>
                  </div>

                  {isCreator && (
                    <div className="space-y-5 border-t border-line pt-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Years teaching or practising" optional>
                          <Input
                            type="number"
                            min={0}
                            max={70}
                            value={value.yearsTeaching ?? ''}
                            onChange={(e) =>
                              set('yearsTeaching', e.target.value === '' ? null : Number(e.target.value))
                            }
                          />
                        </Field>

                        <Field label="Organisation" optional>
                          <Input
                            value={value.organisation ?? ''}
                            onChange={(e) => set('organisation', e.target.value)}
                            placeholder="If you teach for one"
                          />
                        </Field>
                      </div>

                      <Field label="Audience you already have elsewhere" optional>
                        <ChipGroup
                          options={AUDIENCES}
                          value={value.existingAudience ?? null}
                          onChange={(next) => set('existingAudience', next)}
                        />
                      </Field>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {error && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
              {error}
            </p>
          )}

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-5">
            {stepIndex > 0 ? (
              <Button
                variant="ghost"
                onClick={() => goTo(STEPS[stepIndex - 1]!.key)}
                icon={<ArrowLeft className="h-3.5 w-3.5" />}
              >
                Back
              </Button>
            ) : insisting ? (
              <span className="text-[12.5px] text-ink-faint">
                Three required answers, then you are done.
              </span>
            ) : (
              <Button variant="ghost" onClick={onClose}>
                Not now
              </Button>
            )}

            {step === 'context' ? (
              <Button loading={saving} onClick={save} icon={<Check className="h-3.5 w-3.5" />}>
                Save
              </Button>
            ) : (
              <Button
                onClick={() => goTo(STEPS[stepIndex + 1]!.key)}
                disabled={step === 'you' ? !canLeaveYou : !canLeaveLearning}
              >
                Continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </>
      )}
    </Modal>
  )
}

function Field({
  label,
  required,
  optional,
  children,
}: {
  label: string
  required?: boolean
  optional?: boolean
  children: React.ReactNode
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <span className="label mb-0">{label}</span>
        {required && <span className="text-[11px] font-medium text-teal-700">Required</span>}
        {optional && <span className="text-[11px] text-ink-faint">Optional</span>}
      </div>
      {children}
    </div>
  )
}

function ChipGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[]
  value: T | null
  onChange: (next: T | null) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            // Tapping the active chip clears it: an optional question you cannot un-answer
            // is not optional once you have touched it.
            onClick={() => onChange(active ? null : option.value)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-[13px] font-medium transition',
              active
                ? 'border-teal-600 bg-teal-600 text-white'
                : 'border-line bg-surface text-ink-muted hover:border-teal-300 hover:text-teal-700',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
