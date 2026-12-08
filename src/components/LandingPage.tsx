import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  ShieldCheck,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

export const LandingPage: React.FC = () => {
  const { setPage, enterDemoMode, user } = useWorkspace();
  const [imgError, setImgError] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Bar Contract: 3 zones — Wordmark | 4 single-line links | 1 primary CTA */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-emerald-950 whitespace-nowrap shrink-0"
          >
            EnergyWise
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#features"
              className="hover:text-emerald-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#workflow"
              className="hover:text-emerald-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#impact"
              className="hover:text-emerald-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Outcomes
            </a>
            <button
              type="button"
              onClick={() => enterDemoMode('admin')}
              className="hover:text-emerald-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Live Demo
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => (user ? setPage('dashboard') : setPage('login'))}
              className="px-4 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Open Console' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-emerald-800 tracking-wide mb-4">
                Save Energy · Reduce Cost · Build a Smarter Future
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-950 leading-[1.12] mb-5">
                Transform Energy Consumption Into Intelligent Savings.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                Monitor, analyze, predict, and optimize organizational electricity usage with
                verifiable statistical forecasting, normalized department efficiency scoring, and
                data-grounded AI audits.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setPage('register')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Get Started
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => enterDemoMode('admin')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-emerald-950 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore Demo Dashboard
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                <span className="whitespace-nowrap">Role-Based Access Control</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Indian Rupee (₹) Tariff Modeling</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Gemini AI + Rule-Based Engine</span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative min-h-[300px] lg:min-h-[420px]">
                {!imgError ? (
                  <img
                    src="/src/assets/images/hero_energywise_campus_1796708512285.jpg"
                    alt="Modern sustainable university campus building managed with EnergyWise sub-metering"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-emerald-950 to-slate-900 text-white">
                    <Zap className="w-12 h-12 text-emerald-400 mb-3" aria-hidden="true" />
                    <p className="font-display text-lg font-semibold">
                      Campus &amp; Enterprise Sub-Meter Intelligence
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-column benchmark strip below hero */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border border-slate-200 rounded-xl p-6 bg-slate-50">
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Typical Waste Reduction</p>
              <p className="font-mono text-2xl font-semibold text-emerald-900 tabular-nums">
                12% – 24%
              </p>
              <p className="text-xs text-slate-600 mt-1">
                From off-hour HVAC &amp; idle lab shutdowns
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Forecast Horizon</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                7 &amp; 30 Days
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Weighted Moving Average + Seasonality
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Meter Integrity</p>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                100% Validated
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Interval &amp; cumulative delta protection
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 mb-1">Multi-Role Governance</p>
              <p className="font-mono text-2xl font-semibold text-blue-700 tabular-nums">
                3 Access Tiers
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Admin, Department Head, and Staff isolation
              </p>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="features" className="border-t border-slate-200 bg-slate-50 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 mb-3">
                Built for measurable electricity cost control
              </h2>
              <p className="text-slate-600">
                Every chart, alert, and recommendation is computed directly from validated sub-meter
                readings, tariff structures, and staff wastage reports.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-3 mb-3">
                  <BrainCircuit className="w-5 h-5 text-emerald-800" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-slate-950">
                    01. Evidence-Grounded AI Energy Analyzer
                  </h3>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed mb-4">
                  Inspects actual department trends, peak/off-peak distribution, open alerts, and
                  wastage tickets via Gemini AI—with a deterministic Rule-Based Energy Engine
                  fallback that guarantees zero fabricated metrics.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 text-xs text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-900 block mb-0.5">Observed Facts</span>
                    Exact kWh deltas and date ranges cited per finding.
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900 block mb-0.5">Root Hypotheses</span>
                    Distinguishes consumption spikes from unverified faults.
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900 block mb-0.5">INR Savings</span>
                    Realistic monthly kWh and ₹ estimates tied to active tariffs.
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-3 mb-3">
                  <Activity className="w-5 h-5 text-blue-700" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-slate-950">
                    02. Smart Threshold Alerts
                  </h3>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Automatically flags sudden spikes against trailing 7-day averages, daily kWh limit
                  breaches, and recurring staff wastage reports with full resolution tracking.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-3 mb-3">
                  <Building2 className="w-5 h-5 text-emerald-800" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-slate-950">
                    03. Fair Department Leaderboard
                  </h3>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Normalizes efficiency scores by floor area, occupancy, operating hours, and
                  equipment tier—so high-compute labs are never unfairly penalized against small
                  offices.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-3 mb-3">
                  <BarChart3 className="w-5 h-5 text-blue-700" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-slate-950">
                    04. Transparent Forecasting &amp; Simulator
                  </h3>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Projects 7-day and 30-day load with uncertainty bounds, clearly separates actual
                  vs predicted figures, and models instant What-If bill reductions in ₹.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-3 mb-3">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-800" aria-hidden="true" />
                  <h3 className="font-display text-lg font-semibold text-slate-950">
                    05. CSV Ingestion &amp; PDF Reports
                  </h3>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Validates bulk meter uploads row-by-row against negative values, duplicate dates,
                  and malformed columns, and exports executive PDF and sanitized CSV reports.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="py-16 lg:py-20 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-6">
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-950 mb-10">
              How EnergyWise operates across your organization
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
              {[
                {
                  step: '01',
                  title: 'Capture Meter Telemetry',
                  body: 'Staff log interval or cumulative sub-meter readings and report lights, fans, or HVAC wastage directly from their department portal.',
                },
                {
                  step: '02',
                  title: 'Normalize & Benchmark',
                  body: 'Department efficiency scores adjust for floor area, occupancy, operating hours, and baseline targets.',
                },
                {
                  step: '03',
                  title: 'Detect Spikes & Forecast',
                  body: 'Statistical trend and day-of-week seasonality engines project upcoming load while smart alerts surface anomalies.',
                },
                {
                  step: '04',
                  title: 'Act & Verify Savings',
                  body: 'Administrators execute AI-grounded recommendations, resolve alerts, and export monthly PDF/CSV audits.',
                },
              ].map((item) => (
                <div key={item.step} className="pt-4 border-t border-slate-200">
                  <span className="font-mono text-xs font-semibold text-emerald-800">
                    {item.step}
                  </span>
                  <h3 className="font-display text-base font-semibold text-slate-950 mt-2 mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Benefits & Proof */}
        <section id="impact" className="py-16 lg:py-20 bg-emerald-950 text-white">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7">
              <h2 className="font-display text-3xl font-bold tracking-tight mb-4">
                Designed for campuses, offices, and industrial operations
              </h2>
              <p className="text-emerald-100/85 leading-relaxed mb-6 max-w-2xl">
                Stop guessing why monthly utility bills spike. Give facility administrators,
                department heads, and maintenance staff a single source of verified meter data and
                actionable energy governance.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-emerald-50">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Backend-enforced Admin, Dept Head, and Staff RBAC</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>PostgreSQL persistence with scrypt &amp; CSRF protection</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <TrendingDown className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Instant What-If ₹ savings &amp; tariff modeling</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Zap className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>Isolated 90-day Demo Mode for live evaluation</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-emerald-900/60 border border-emerald-800 rounded-xl p-6">
              <h3 className="font-display text-lg font-semibold mb-2">
                Evaluate the full platform immediately
              </h3>
              <p className="text-sm text-emerald-100/80 mb-5">
                Launch Demo Mode with 5 departments, 10 sample users, and 90 days of realistic
                campus telemetry—or create your own organization account.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => enterDemoMode('admin')}
                  className="px-5 py-2.5 text-sm font-semibold bg-white text-emerald-950 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                >
                  Launch Demo Mode
                </button>
                <button
                  type="button"
                  onClick={() => setPage('register')}
                  className="px-5 py-2.5 text-sm font-semibold border border-emerald-500 text-white hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
                >
                  Create Organization
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-slate-900">EnergyWise</span>
            <span aria-hidden="true">·</span>
            <span>Save Energy. Reduce Cost. Build a Smarter Future.</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => enterDemoMode('admin')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Demo Workspace
            </button>
            <button
              type="button"
              onClick={() => setPage('login')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setPage('register')}
              className="hover:text-slate-900 cursor-pointer"
            >
              Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
