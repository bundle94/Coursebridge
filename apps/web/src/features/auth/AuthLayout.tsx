import { Link } from 'react-router-dom'
import { Logo } from '../../components/Logo'

/**
 * Split layout: the form sits on the calm neutral side, the teal panel carries the
 * editorial copy. The panel collapses away below lg so the form owns small screens.
 */
export function AuthLayout({
  children,
  panelTitle,
  panelBody,
  panelFooter,
}: {
  children: React.ReactNode
  panelTitle: string
  panelBody: string
  panelFooter?: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen bg-canvas">
      <div className="flex w-full flex-col lg:w-[52%]">
        <header className="flex h-20 shrink-0 items-center px-6 sm:px-10">
          <Link to="/">
            <Logo />
          </Link>
        </header>

        <div className="flex flex-1 items-start justify-center px-6 pb-16 sm:px-10">
          <div className="w-full max-w-[420px] animate-fade-up">{children}</div>
        </div>
      </div>

      <aside className="relative hidden flex-1 overflow-hidden bg-teal-700 lg:block">
        <div className="grain absolute inset-0 opacity-30" />
        <div
          className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-teal-600/50 blur-3xl"
          aria-hidden
        />
        <div
          className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-amber-500/20 blur-3xl"
          aria-hidden
        />

        <div className="relative flex h-full flex-col justify-end p-12 xl:p-16">
          <blockquote className="max-w-lg">
            <h2 className="font-display text-[34px] font-semibold leading-[1.15] tracking-tight text-white xl:text-[40px]">
              {panelTitle}
            </h2>
            <p className="mt-5 text-[17px] leading-relaxed text-teal-100/90">{panelBody}</p>
          </blockquote>
          {panelFooter && <div className="mt-10">{panelFooter}</div>}
        </div>
      </aside>
    </div>
  )
}
