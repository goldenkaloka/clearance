import { useNavigate } from 'react-router-dom'
import { ArrowRight, GraduationCap } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { SiteNav } from '../components/Layout'
import { dashboardFor } from '../lib/utils'
import { useSeo } from '../hooks/useSeo'

export default function Landing() {
  useSeo({
    title: 'Finalists — Graduation Clearance at Ardhi University',
    description:
      'Finalists helps Ardhi University finalists complete graduation clearance with tracked assistance.',
    path: '/',
  })
  const { profile } = useAuth()
  const navigate = useNavigate()

  function goApply() {
    if (!profile) {
      navigate(`/auth?next=${encodeURIComponent('/student/apply')}`)
      return
    }
    if (profile.role === 'student') navigate('/student/apply')
    else navigate(dashboardFor(profile.role))
  }

  function goAccount() {
    if (profile) navigate(dashboardFor(profile.role))
    else navigate('/auth')
  }

  const pill =
    'inline-flex items-center gap-2 rounded-full border border-black bg-black px-7 py-3 text-xs uppercase tracking-[0.2em] text-[#f8f8f8] transition-all duration-300 hover:bg-white hover:text-[#1a1a1a]'

  return (
    <div className="min-h-screen bg-white font-sans text-brand-900">
      <SiteNav />

      {/* hero */}
      <section className="relative h-[92vh] min-h-[560px] w-full overflow-hidden bg-brand-50">
        <img
          src="/hero.jpg"
          alt="Graduation regalia"
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0">
          <div className="mx-auto max-w-7xl px-5 pb-16 sm:px-8 sm:pb-20">
            <p className="lux-label text-white/80">Ardhi University</p>
            <h1 className="mt-3 max-w-2xl text-4xl font-normal leading-tight tracking-[0.02em] text-white sm:text-6xl">
              Graduation, beautifully handled
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/85">
              Submit your clearance request, track every step, and get SMS updates — so you only show up and graduate.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button onClick={goApply} className={pill}>
                Start clearance <ArrowRight className="h-4 w-4" />
              </button>
              {profile && (
                <button
                  onClick={goAccount}
                  className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-transparent px-7 py-3 text-xs uppercase tracking-[0.2em] text-white transition-all duration-300 hover:bg-white hover:text-[#1a1a1a]"
                >
                  My dashboard
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* how it works */}
      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-28">
          <p className="text-[0.625rem] uppercase tracking-[0.0625rem] text-brand-500">How it works</p>
          <h2 className="mt-5 text-3xl font-normal tracking-[0.02em] sm:text-4xl">Three steps to cleared</h2>
          <div className="mt-14 grid gap-10 sm:grid-cols-3">
            {[
              { n: '01', title: 'Create an account', body: 'Register with your email and phone number so we can reach you with SMS updates.' },
              { n: '02', title: 'Submit your details', body: 'Fill in your registration number, school, programme and upload your passport photo.' },
              { n: '03', title: 'We handle the rest', body: 'Our team visits each clearance office on your behalf. You track progress and get SMS alerts.' },
            ].map((step) => (
              <div key={step.n}>
                <span className="font-mono text-sm text-brand-300">{step.n}</span>
                <h3 className="mt-3 text-lg font-semibold text-brand-900">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-brand-500">{step.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-12">
            <button onClick={goApply} className={pill}>
              Get started <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* footer */}
      <footer className="border-t border-brand-100 bg-white">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
          <div className="flex flex-col items-center gap-10 sm:flex-row sm:items-start sm:justify-between">
            <div className="text-center sm:text-left">
              <div className="flex items-center justify-center gap-2 sm:justify-start">
                <GraduationCap className="h-5 w-5 text-gold-600" />
                <span className="lv-logo text-lg text-brand-900">Finalists</span>
              </div>
              <p className="mt-3 max-w-xs text-xs leading-relaxed text-brand-500">
                Graduation clearance assistance for Ardhi University students.
              </p>
            </div>
            <div>
              <p className="text-[0.625rem] uppercase tracking-[0.0625rem] text-brand-500">Account</p>
              <ul className="mt-4 space-y-2.5">
                <li>
                  <button onClick={goAccount} className="text-xs text-brand-500 transition-colors hover:text-brand-900">
                    {profile ? 'My dashboard' : 'Sign in'}
                  </button>
                </li>
                {!profile && (
                  <li>
                    <button onClick={() => navigate('/auth')} className="text-xs text-brand-500 transition-colors hover:text-brand-900">
                      Create account
                    </button>
                  </li>
                )}
                <li>
                  <button onClick={goApply} className="text-xs text-brand-500 transition-colors hover:text-brand-900">
                    Start clearance
                  </button>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-14 border-t border-brand-100 pt-6 text-center">
            <p className="text-[0.625rem] uppercase tracking-[0.0625rem] text-brand-300">
              © {new Date().getFullYear()} Finalists · Ardhi University
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
