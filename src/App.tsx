import React from 'react';
import { X } from 'lucide-react';
import { AIAnalyzerView, WhatIfSimulatorView } from './components/AIAnalyzerAndSimulator';
import { EnergyAnalyticsView, EnergyPredictionView } from './components/AnalyticsAndPrediction';
import { LoginPage, RegisterPage } from './components/AuthPages';
import { DashboardView } from './components/DashboardView';
import { DataManagementView, ReportsView } from './components/DataAndReports';
import {
  DepartmentComparisonView,
  WastageReportingView,
} from './components/DepartmentsAndWastage';
import { LandingPage } from './components/LandingPage';
import { SidebarLayout } from './components/SidebarLayout';
import { SettingsView, UserManagementView } from './components/UsersAndSettings';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';

const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useWorkspace();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-20 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none"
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
    return <LoginPage />;
  }
  if (page === 'register') {
    return <RegisterPage />;
  }

  if (!user && !isDemoMode) {
    return <LoginPage />;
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

  return <SidebarLayout>{renderWorkspacePage()}</SidebarLayout>;
};

export default function App() {
  return (
    <WorkspaceProvider>
      <AppContent />
      <ToastContainer />
    </WorkspaceProvider>
  );
}
