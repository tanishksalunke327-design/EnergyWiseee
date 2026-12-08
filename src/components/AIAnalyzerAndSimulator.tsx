import React, { useMemo, useState } from 'react';
import { BrainCircuit, CheckCircle2, RefreshCw, Sparkles } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  calculateWhatIfSimulation,
  formatINR,
  formatKwh,
} from '../lib/energyCalculations';

export const AIAnalyzerView: React.FC = () => {
  const { recommendations, runAiAnalysis, user, readings } = useWorkspace();
  const [running, setRunning] = useState(false);
  const [lastMeta, setLastMeta] = useState<{
    engine: string;
    analyzedAt: string;
    fallbackReason?: string | null;
  } | null>(null);

  const canRunAnalysis = user?.role === 'admin' || user?.role === 'department_head';

  const handleAnalyze = async () => {
    setRunning(true);
    const meta = await runAiAnalysis();
    setRunning(false);
    if (meta) setLastMeta(meta);
  };

  const activeEngine =
    lastMeta?.engine ?? recommendations[0]?.engine ?? 'rule_based';
  const activeTimestamp =
    lastMeta?.analyzedAt ?? recommendations[0]?.analyzedAt ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950">AI Energy Analyzer</h2>
          <p className="text-xs text-slate-500 mt-1">
            Grounded strictly in your recorded meter readings, department baselines, alerts, and
            wastage reports
          </p>
        </div>

        {canRunAnalysis && (
          <button
            type="button"
            disabled={running}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{running ? 'Analyzing Telemetry...' : 'Run Energy Audit'}</span>
          </button>
        )}
      </div>

      {/* Engine Provenance Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2.5">
          {activeEngine === 'gemini_ai' ? (
            <Sparkles className="w-4 h-4 text-blue-700" aria-hidden="true" />
          ) : (
            <BrainCircuit className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          )}
          <span className="text-slate-700">
            Analysis Engine:{' '}
            <strong className="text-slate-950">
              {activeEngine === 'gemini_ai' ? 'Gemini AI' : 'Rule-Based Energy Engine'}
            </strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-slate-600 tabular-nums">
            Records Evaluated: <strong>{readings.length}</strong>
          </span>
        </div>

        <div className="text-slate-500 tabular-nums">
          {activeTimestamp
            ? `Last Analyzed: ${new Date(activeTimestamp).toLocaleString()}`
            : 'Click Run Energy Audit to analyze latest readings'}
        </div>
      </div>

      {lastMeta?.fallbackReason && (
        <div className="p-3.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700">
          {lastMeta.fallbackReason}
        </div>
      )}

      {recommendations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            No AI recommendations generated yet
          </h3>
          <p className="text-sm text-slate-600 mt-1 mb-5">
            Run an audit to inspect your organization&apos;s historical consumption and wastage
            reports.
          </p>
          {canRunAnalysis && (
            <button
              type="button"
              onClick={() => void handleAnalyze()}
              className="px-4 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              Run Energy Audit Now
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {recommendations.map((rec) => (
            <article
              key={rec.id}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span
                    className={`font-semibold uppercase tracking-wide ${
                      rec.priority === 'high'
                        ? 'text-red-700'
                        : rec.priority === 'medium'
                        ? 'text-amber-700'
                        : 'text-emerald-800'
                    }`}
                  >
                    {rec.priority} Priority
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{rec.departmentName || 'Organization-wide'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">Confidence: {rec.confidenceLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{rec.engine === 'gemini_ai' ? 'Gemini AI' : 'Rule-Based Engine'}</span>
                </div>

                <div className="font-mono text-sm font-semibold text-emerald-900 tabular-nums">
                  Est. Savings: {formatKwh(rec.estimatedSavingsKwh)} / {formatINR(rec.estimatedSavingsInr)}
                </div>
              </div>

              <h3 className="font-display text-lg font-semibold text-slate-950">
                {rec.problemDetected}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-xs">
                <div>
                  <p className="font-semibold text-slate-800 mb-1">Evidence from Actual Data</p>
                  <p className="text-slate-600 leading-relaxed">{rec.evidenceFromData}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-800 mb-1">Possible Reason (Hypothesis)</p>
                  <p className="text-slate-600 leading-relaxed">{rec.possibleReason}</p>
                </div>
                <div>
                  <p className="font-semibold text-slate-800 mb-1">Recommended Action</p>
                  <p className="text-slate-600 leading-relaxed">{rec.recommendedAction}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

export const WhatIfSimulatorView: React.FC = () => {
  const { organization, readings } = useWorkspace();

  const recentMonthlyBaseline = useMemo(() => {
    if (readings.length === 0) {
      return { bill: 100000, kwh: 11765, rate: organization?.defaultRatePerKwh ?? 8.5 };
    }
    const totalKwh = readings.reduce((s, r) => s + r.consumptionKwh, 0);
    const uniqueDays = Math.max(1, new Set(readings.map((r) => r.readingDate)).size);
    const monthlyKwh = Math.round((totalKwh / uniqueDays) * 30);
    const rate = organization?.defaultRatePerKwh ?? 8.5;
    return {
      bill: Math.round(monthlyKwh * rate),
      kwh: monthlyKwh,
      rate,
    };
  }, [readings, organization?.defaultRatePerKwh]);

  const [currentBill, setCurrentBill] = useState<string>('100000');
  const [currentKwh, setCurrentKwh] = useState<string>('11765');
  const [reductionPct, setReductionPct] = useState<string>('20');
  const [ratePerKwh, setRatePerKwh] = useState<string>(
    String(organization?.defaultRatePerKwh ?? 8.5)
  );

  const output = useMemo(
    () =>
      calculateWhatIfSimulation({
        currentMonthlyBillInr: Number(currentBill),
        currentMonthlyConsumptionKwh: Number(currentKwh),
        expectedReductionPct: Number(reductionPct),
        electricityRatePerKwh: Number(ratePerKwh),
      }),
    [currentBill, currentKwh, reductionPct, ratePerKwh]
  );

  const chartData = output.valid
    ? [
        {
          scenario: 'Current Baseline',
          bill: Number(currentBill) || 0,
          kwh: Number(currentKwh) || 0,
        },
        {
          scenario: `With ${reductionPct}% Reduction`,
          bill: output.expectedMonthlyBillInr,
          kwh: output.expectedMonthlyConsumptionKwh,
        },
      ]
    : [];

  const applyOrgBaseline = () => {
    setCurrentBill(String(recentMonthlyBaseline.bill));
    setCurrentKwh(String(recentMonthlyBaseline.kwh));
    setRatePerKwh(String(recentMonthlyBaseline.rate));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-950">
            What-If Energy Savings Simulator
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Model monthly and annual electricity bill savings instantaneously in Indian Rupees (₹)
          </p>
        </div>

        <button
          type="button"
          onClick={applyOrgBaseline}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
          Load Organization Monthly Baseline
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="font-display text-base font-semibold text-slate-950">
            Simulation Parameters
          </h3>

          <div>
            <label htmlFor="sim-bill" className="block text-xs font-medium text-slate-700 mb-1.5">
              Current Monthly Electricity Bill (₹)
            </label>
            <input
              id="sim-bill"
              type="number"
              min="0"
              step="500"
              value={currentBill}
              onChange={(e) => setCurrentBill(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="sim-kwh" className="block text-xs font-medium text-slate-700 mb-1.5">
              Current Monthly Consumption (kWh)
            </label>
            <input
              id="sim-kwh"
              type="number"
              min="0"
              step="50"
              value={currentKwh}
              onChange={(e) => setCurrentKwh(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="sim-reduction" className="text-xs font-medium text-slate-700">
                Expected Energy Reduction (%)
              </label>
              <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                {reductionPct}%
              </span>
            </div>
            <input
              id="sim-reduction"
              type="range"
              min="0"
              max="60"
              step="1"
              value={Number(reductionPct) || 0}
              onChange={(e) => setReductionPct(e.target.value)}
              className="w-full accent-emerald-800"
            />
            <input
              type="number"
              aria-label="Expected energy reduction numeric percentage"
              min="0"
              max="90"
              value={reductionPct}
              onChange={(e) => setReductionPct(e.target.value)}
              className="mt-2 w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="sim-rate" className="block text-xs font-medium text-slate-700 mb-1.5">
              Electricity Price per Unit (₹/kWh)
            </label>
            <input
              id="sim-rate"
              type="number"
              min="0.5"
              max="100"
              step="0.25"
              value={ratePerKwh}
              onChange={(e) => setRatePerKwh(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
            />
          </div>

          {!output.valid && output.error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
            >
              {output.error}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Expected Monthly Bill</p>
              <p className="font-mono text-2xl font-bold text-slate-950 mt-1.5 tabular-nums">
                {formatINR(output.expectedMonthlyBillInr)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Monthly Financial Savings</p>
              <p className="font-mono text-2xl font-bold text-emerald-800 mt-1.5 tabular-nums">
                {formatINR(output.monthlySavingsInr)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Yearly Financial Savings</p>
              <p className="font-mono text-2xl font-bold text-emerald-900 mt-1.5 tabular-nums">
                {formatINR(output.yearlySavingsInr)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Expected Consumption</p>
              <p className="font-mono text-xl font-bold text-slate-950 mt-1.5 tabular-nums">
                {formatKwh(output.expectedMonthlyConsumptionKwh)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 sm:col-span-2">
              <p className="text-xs font-medium text-slate-500">Energy Saved Monthly</p>
              <p className="font-mono text-xl font-bold text-blue-700 mt-1.5 tabular-nums">
                {formatKwh(output.energySavedKwh)}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-base font-semibold text-slate-950 mb-4">
              Estimated Bill Comparison (₹/Month)
            </h3>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="scenario" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val) => [formatINR(Number(val ?? 0)), 'Monthly Bill']}
                    contentStyle={{ fontSize: '12px', borderRadius: '8px' }}
                  />
                  <Bar dataKey="bill" fill="#064E3B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
