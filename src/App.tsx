import React, { Suspense, lazy } from 'react';
import { X } from 'lucide-react';
import { LandingPage } from './components/LandingPage';
import { SidebarLayout } from './components/SidebarLayout';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';

const LoginPage = lazy(() =>
  import('./components/AuthPages').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./components/AuthPages').then((m) => ({ default: m.RegisterPage }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const EnergyAnalyticsView = lazy(() =>
  import('./components/AnalyticsAndPrediction').then((m) => ({ default: m.EnergyAnalyticsView }))
);
const EnergyPredictionView = lazy(() =>
  import('./components/AnalyticsAndPrediction').then((m) => ({ default: m.EnergyPredictionView }))
);
const AIAnalyzerView = lazy(() =>
  import('./components/AIAnalyzerAndSimulator').then((m) => ({ default: m.AIAnalyzerView }))
);
const WhatIfSimulatorView = lazy(() =>
  import('./components/AIAnalyzerAndSimulator').then((m) => ({ default: m.WhatIfSimulatorView }))
);
const DepartmentComparisonView = lazy(() =>
  import('./components/DepartmentsAndWastage').then((m) => ({
    default: m.DepartmentComparisonView,
  }))
);
const WastageReportingView = lazy(() =>
  import('./components/DepartmentsAndWastage').then((m) => ({ default: m.WastageReportingView }))
);
const DataManagementView = lazy(() =>
  import('./components/DataAndReports').then((m) => ({ default: m.DataManagementView }))
);
const ReportsView = lazy(() =>
  import('./components/DataAndReports').then((m) => ({ default: m.ReportsView }))
);
const UserManagementView = lazy(() =>
  import('./components/UsersAndSettings').then((m) => ({ default: m.UserManagementView }))
);
const SettingsView = lazy(() =>
  import('./components/UsersAndSettings').then((m) => ({ default: m.SettingsView }))
);

const RouteFallback: React.FC = () => (
  <div className="py-16 text-center text-xs text-slate-500">Loading view...</div>
);

const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useWorkspace();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 left-4 lg:left-[272px] z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] sm:w-full pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-sm text-xs font-medium ${
            t.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : t.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          <span>{t.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(t.id)}
            className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

const AppContent: React.FC = () => {
  const { page, loading, user, isDemoMode } = useWorkspace();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <p className="font-display text-lg font-semibold text-emerald-950">EnergyWise</p>
          <p className="text-xs text-slate-500 mt-1">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (page === 'landing') {
    return <LandingPage />;
  }
  if (page === 'login') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <LoginPage />
      </Suspense>
    );
  }
  if (page === 'register') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <RegisterPage />
      </Suspense>
    );
  }

  if (!user && !isDemoMode) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <LoginPage />
      </Suspense>
    );
  }

  const role = user?.role ?? 'staff';

  const renderWorkspacePage = () => {
    switch (page) {
      case 'dashboard':
        return <DashboardView />;
      case 'analytics':
        return role === 'staff' ? <DashboardView /> : <EnergyAnalyticsView />;
      case 'ai-analyzer':
        return <AIAnalyzerView />;
      case 'prediction':
        return role === 'staff' ? <DashboardView /> : <EnergyPredictionView />;
      case 'simulator':
        return <WhatIfSimulatorView />;
      case 'departments':
        return role === 'staff' ? <DashboardView /> : <DepartmentComparisonView />;
      case 'wastage':
        return <WastageReportingView />;
      case 'data':
        return <DataManagementView />;
      case 'reports':
        return role === 'staff' ? <DashboardView /> : <ReportsView />;
      case 'users':
        return role === 'admin' ? <UserManagementView /> : <DashboardView />;
      case 'settings':
        return role === 'admin' ? <SettingsView /> : <DashboardView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <SidebarLayout>
      <Suspense fallback={<RouteFallback />}>{renderWorkspacePage()}</Suspense>
    </SidebarLayout>
  );
};

export default function App() {
  return (
    <WorkspaceProvider>
      <AppContent />
      <ToastContainer />
    </WorkspaceProvider>
  );
}
