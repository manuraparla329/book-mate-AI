import {FormEvent, useEffect, useState} from 'react';
import {ArrowRight, ShieldCheck} from 'lucide-react';
import {api, ApiError} from '../api/client.ts';
import type {PublicStudent} from '../types.ts';

interface LoginViewProps {
  onLoginSuccess: (token: string, student: PublicStudent) => void;
}

const HERO_IMAGE = '/src/assets/images/library_hero_hall_1798017521611.jpg';

export function LoginView({onLoginSuccess}: LoginViewProps) {
  const [studentId, setStudentId] = useState('STU1001');
  const [password, setPassword] = useState('library2026');
  const [demoAccounts, setDemoAccounts] = useState<PublicStudent[]>([]);
  const [demoHint, setDemoHint] = useState('library2026');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listDemoAccounts()
      .then((res) => {
        setDemoAccounts(res.accounts);
        setDemoHint(res.demo_password_hint);
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedId = studentId.trim().toUpperCase();
    if (!trimmedId) {
      setError('Please enter your Student ID.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.login(trimmedId, password);
      onLoginSuccess(res.token, res.student);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to sign in right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8F5] grid lg:grid-cols-12 items-stretch">
      {/* Left editorial photography column */}
      <div className="relative lg:col-span-6 xl:col-span-7 min-h-[280px] lg:min-h-screen overflow-hidden bg-[#174D3B]">
        <img
          src={HERO_IMAGE}
          alt="University library reading hall with oak bookshelves and green banker lamps"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D2B21]/92 via-[#174D3B]/60 to-[#0D2B21]/35" />

        <div className="relative z-10 flex h-full flex-col justify-between p-8 sm:p-12 text-white">
          <div className="flex items-center gap-3">
            <span className="font-display text-2xl font-semibold tracking-tight text-white">
              BookMate AI
            </span>
          </div>

          <div className="max-w-xl">
            <h1 className="font-display text-3xl sm:text-5xl font-semibold leading-[1.1] tracking-tight text-white">
              Intelligent library discovery, always under your control.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[#E4EEE5] max-w-lg">
              Search textbooks, verify live shelf counts, discover tailored study paths, and
              review similar available editions. No book is ever reserved without your explicit
              confirmation.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-[#DCEBDD]">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#DFC483]" />
                Server-enforced confirmation
              </span>
              <span aria-hidden="true" className="text-[#8EB09A]">
                ·
              </span>
              <span>Live copy availability</span>
              <span aria-hidden="true" className="text-[#8EB09A]">
                ·
              </span>
              <span>Smart Book Finder</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right clean sign-in panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex items-center justify-center px-6 py-12 sm:px-12 bg-[#F7F8F5]">
        <div className="w-full max-w-md">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-[#1D2420]">
            Student Sign In
          </h2>
          <p className="mt-2 text-sm text-[#526058]">
            Use your university Student ID to access live search, the AI Library Assistant, and
            your reservations.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
            <div>
              <label
                htmlFor="student-id"
                className="block text-sm font-medium text-[#1D2420] mb-1.5"
              >
                Student ID
              </label>
              <input
                id="student-id"
                type="text"
                autoComplete="username"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="e.g. STU1001"
                className="w-full rounded-lg border border-[#D4DDD5] bg-white px-4 py-2.5 text-sm font-mono text-[#1D2420] placeholder:text-[#8A988F] focus:border-[#174D3B] focus:outline-none focus:ring-2 focus:ring-[#174D3B]/15"
              />
            </div>

            <div>
              <label
                htmlFor="student-password"
                className="block text-sm font-medium text-[#1D2420] mb-1.5"
              >
                Password
              </label>
              <input
                id="student-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-[#D4DDD5] bg-white px-4 py-2.5 text-sm text-[#1D2420] placeholder:text-[#8A988F] focus:border-[#174D3B] focus:outline-none focus:ring-2 focus:ring-[#174D3B]/15"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg bg-[#FDF1F0] px-4 py-3 text-sm text-[#9A342D] border border-[#EBCBC8]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#174D3B] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#113B2D] disabled:opacity-60 cursor-pointer"
            >
              <span>{submitting ? 'Signing in...' : 'Sign In to Library'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Demo accounts section — hairline separated, clean typographic list */}
          <div className="mt-10 pt-6 border-t border-[#E2E7E1]">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="text-sm font-semibold text-[#1D2420]">Demo Student Accounts</h3>
              <span className="text-xs text-[#526058]">
                Password: <span className="font-mono text-[#174D3B]">{demoHint}</span>
              </span>
            </div>
            <p className="mt-1 text-xs text-[#526058]">
              Select any student profile below to populate the sign-in form.
            </p>

            <div className="mt-4 divide-y divide-[#E7ECE6] rounded-xl bg-white border border-[#E2E7E1] overflow-hidden">
              {demoAccounts.map((acc) => {
                const selected = studentId.trim().toUpperCase() === acc.student_id;
                return (
                  <button
                    key={acc.student_id}
                    type="button"
                    onClick={() => {
                      setStudentId(acc.student_id);
                      setPassword(demoHint);
                      setError(null);
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                      selected ? 'bg-[#EDF4EE]' : 'hover:bg-[#F7F8F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#1D2420] truncate">
                        {acc.full_name}
                      </div>
                      <div className="text-xs text-[#526058] truncate">
                        {acc.department} · {acc.year}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-medium text-[#174D3B] shrink-0">
                      {acc.student_id}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
