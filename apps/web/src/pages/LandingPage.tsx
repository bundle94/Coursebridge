import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight, BookOpenCheck, FileText, MessagesSquare, PlayCircle, Radio, Sparkles, Video,
} from 'lucide-react'
import { Logo } from '../components/Logo'
import { Button } from '../components/ui/Button'
import { useAuth } from '../store/auth'

const features = [
  {
    icon: <BookOpenCheck className="h-5 w-5" />,
    title: 'Courses that keep your place',
    body: 'Every lesson records how far you watched. Close the tab mid-sentence and pick it back up on any device.',
  },
  {
    icon: <FileText className="h-5 w-5" />,
    title: 'Notes and PDFs, read in place',
    body: 'Worksheets open in the built-in reader beside the video. No downloads, no tab juggling.',
  },
  {
    icon: <MessagesSquare className="h-5 w-5" />,
    title: 'Talk to the person teaching you',
    body: 'Pro opens a direct line to the creators whose courses you are taking, emoji and all.',
  },
  {
    icon: <Video className="h-5 w-5" />,
    title: 'Face to face when it matters',
    body: 'Ultimate adds one-to-one video calls and voice notes for the questions that need a conversation.',
  },
  {
    icon: <Radio className="h-5 w-5" />,
    title: 'Live classes on the platform',
    body: 'Creators on Pro run group sessions in the browser. See who is already in the room before you join.',
  },
  {
    icon: <Sparkles className="h-5 w-5" />,
    title: 'Free to start, always',
    body: 'Browsing, enrolling and progress tracking cost nothing. Upgrade only when you want the live features.',
  },
]

export function LandingPage() {
  const user = useAuth((s) => s.user)

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Logo />
          <nav className="flex items-center gap-2">
            {user ? (
              <Link to="/app">
                <Button size="sm">
                  Open the app
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/signin">
                  <Button variant="ghost" size="sm">Sign in</Button>
                </Link>
                <Link to="/signup">
                  <Button size="sm">Get started</Button>
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="grain absolute inset-0 opacity-60" aria-hidden />
        <div
          className="absolute -right-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-teal-100/60 blur-3xl"
          aria-hidden
        />
        <div
          className="absolute -left-32 top-40 h-96 w-96 rounded-full bg-amber-100/50 blur-3xl"
          aria-hidden
        />

        <div className="relative mx-auto max-w-6xl px-5 pb-20 pt-16 sm:px-8 sm:pt-24">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-3xl"
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-[13px] font-medium text-teal-800">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-500 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-teal-600" />
              </span>
              Live classes, chat and video, built in
            </span>

            <h1 className="mt-6 font-display text-[44px] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[64px]">
              The distance between
              <br />
              <span className="text-teal-700">learning</span> and{' '}
              <span className="relative inline-block">
                <span className="text-teal-700">teaching</span>
                <svg
                  viewBox="0 0 220 12"
                  className="absolute -bottom-1 left-0 w-full text-amber-400"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    d="M2 9C40 4 100 2 218 5"
                    stroke="currentColor"
                    strokeWidth="4"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
              </span>
              <br />
              is one conversation.
            </h1>

            <p className="mt-7 max-w-xl text-[18px] leading-relaxed text-ink-muted">
              CourseBridge puts the course, the creator and the classroom in one place. Watch lessons,
              read the worksheets, then message or call the person who made them.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link to="/signup">
                <Button size="lg">
                  Create a free account
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/signin">
                <Button variant="secondary" size="lg" icon={<PlayCircle className="h-4 w-4" />}>
                  Try a demo account
                </Button>
              </Link>
            </div>

            <p className="mt-4 text-[13px] text-ink-faint">
              Free plan, no card. Pro and Ultimate unlock the live features.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
        <div className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, index) => (
            <motion.div
              key={feature.title}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.35, delay: (index % 3) * 0.06 }}
              className="group bg-surface p-7 transition-colors hover:bg-teal-50/40"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition group-hover:bg-teal-600 group-hover:text-white">
                {feature.icon}
              </span>
              <h3 className="mt-5 font-display text-[17px] font-semibold text-ink">{feature.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{feature.body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Plans teaser */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 className="font-display text-[32px] font-semibold leading-tight tracking-tight text-ink">
              Three plans. One of them is free forever.
            </h2>
            <p className="mt-4 text-[17px] leading-relaxed text-ink-muted">
              Permissions are attached to your role and your plan, so the interface only ever shows
              you what you can actually do.
            </p>
            <Link to="/signup" className="mt-7 inline-block">
              <Button size="lg">
                Start free
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { name: 'Free', price: '€0', note: 'Catalogue, enrolment and progress', tone: 'neutral' },
              { name: 'Pro', price: '€12', note: 'Live chat and online classes', tone: 'teal' },
              { name: 'Ultimate', price: '€29', note: 'Video calls and voice notes', tone: 'amber' },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`rounded-2xl border p-5 ${
                  plan.tone === 'amber'
                    ? 'border-amber-200 bg-amber-50/60'
                    : plan.tone === 'teal'
                      ? 'border-teal-200 bg-teal-50/60'
                      : 'border-line bg-canvas'
                }`}
              >
                <p className="font-display text-[15px] font-semibold text-ink">{plan.name}</p>
                <p className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink">
                  {plan.price}
                  <span className="text-sm font-medium text-ink-faint">/mo</span>
                </p>
                <p className="mt-2.5 text-[13px] leading-relaxed text-ink-muted">{plan.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-10 sm:px-8">
        <Logo />
        <p className="text-[13px] text-ink-faint">
          Built with React, ASP.NET Core, PostgreSQL and SignalR.
        </p>
      </footer>
    </div>
  )
}
