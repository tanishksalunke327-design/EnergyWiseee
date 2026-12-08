import React, { useState } from 'react';
import { ArrowLeft, Check, Eye, EyeOff, Lock, Mail, User, Building2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

export const LoginPage: React.FC = () => {
  const { setPage, loginWithEmail, loginWithGoogle, enterDemoMode } = useWorkspace();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.trim() || !password) {
      setFormError('Please enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    const ok = await loginWithEmail(email.trim(), password);
    setSubmitting(false);
    if (!ok) {
      setFormError('Invalid credentials or account locked. Verify your email and password.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={() => setPage('landing')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to EnergyWise
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-slate-950">
              Sign in to EnergyWise
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Access your organization&apos;s meter telemetry, forecasts, and AI optimization.
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.edu"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                />
                <button
                  type="button"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <span className="flex-1 h-px bg-slate-200" />
            <span>or</span>
            <span className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={() => void loginWithGoogle()}
            className="w-full py-2.5 px-4 text-sm font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            Continue with Google Account
          </button>

          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col gap-3 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span>Need an organization workspace?</span>
              <button
                type="button"
                onClick={() => setPage('register')}
                className="font-semibold text-emerald-800 hover:underline cursor-pointer"
              >
                Create Account
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span>Evaluating without an account?</span>
              <button
                type="button"
                onClick={() => enterDemoMode('admin')}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Open Demo Mode
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { setPage, registerWithEmail, loginWithGoogle, enterDemoMode } = useWorkspace();
  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  const passwordValid = Object.values(checks).every(Boolean);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fullName.trim() || !email.trim()) {
      setFormError('Full name and valid email address are required.');
      return;
    }
    if (!passwordValid) {
      setFormError('Password does not meet all security requirements.');
      return;
    }
    setSubmitting(true);
    const ok = await registerWithEmail({
      fullName: fullName.trim(),
      email: email.trim(),
      password,
      organizationName: organizationName.trim() || undefined,
    });
    setSubmitting(false);
    if (!ok) {
      setFormError('Registration failed. Please check your details or try another email.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={() => setPage('landing')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to EnergyWise
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-slate-950">
              Create your EnergyWise account
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Provision a PostgreSQL-backed organization workspace or join an existing campus.
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Aarav Kulkarni"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-org" className="block text-xs font-medium text-slate-700 mb-1.5">
                Organization Name (optional — creates new Admin workspace)
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
                <input
                  id="reg-org"
                  type="text"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="e.g. Horizon Engineering College"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Work Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.edu"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Strong Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
                <input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-slate-600">
                {[
                  { ok: checks.length, label: '8+ characters' },
                  { ok: checks.upper, label: 'Uppercase letter' },
                  { ok: checks.lower, label: 'Lowercase letter' },
                  { ok: checks.digit, label: 'Number (0-9)' },
                  { ok: checks.special, label: 'Special character' },
                ].map((c) => (
                  <div
                    key={c.label}
                    className={`flex items-center gap-1 ${c.ok ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}
                  >
                    <Check className="w-3 h-3" aria-hidden="true" />
                    <span>{c.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <span className="flex-1 h-px bg-slate-200" />
            <span>or</span>
            <span className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={() => void loginWithGoogle()}
            className="w-full py-2.5 px-4 text-sm font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            Sign up with Google
          </button>

          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Already have an account?</span>
            <button
              type="button"
              onClick={() => setPage('login')}
              className="font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              Sign In
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
            <span>Just exploring?</span>
            <button
              type="button"
              onClick={() => enterDemoMode('admin')}
              className="font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Explore Demo Mode
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
