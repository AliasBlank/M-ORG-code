import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Dashboard from './pages/Dashboard/Dashboard';
import ProjectPage from './pages/Project/ProjectPage';
import DocumentationPage from './pages/Documentation/DocumentationPage';
import AuthPage from './pages/Auth/AuthPage';
import SideNav from './components/SideNav/SideNav';
import TopNav from './components/TopNav/TopNav';
import { MichiganLogo } from '@/components/TopNav/MichiganLogo';
import AccountMenu from '@/components/TopNav/AccountMenu';
import ErrorReporterProvider from './components/ErrorBoundary/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';

/** Server state cache shared by every page. Data is refreshed after each write, not on window focus. */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
  },
});

function AuthenticatedShell() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#00274c] text-white">
        <div className="flex flex-col items-center gap-3">
          <MichiganLogo />
          <p className="text-sm text-slate-300">Loading M-ORG…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <div className="h-screen flex flex-col max-w-full overflow-hidden">
      <TopNav title="M-ORG" logo={<MichiganLogo />} actions={<AccountMenu />} />
      <div className="flex flex-1 min-h-0">
        <SideNav />
        <div className="flex-1 flex flex-col min-w-0">
          <main className="flex-1 overflow-auto bg-[var(--c3-style-basic-bg-page)]">
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/projects/:projectId" element={<ProjectPage />} />
              <Route path="/documentation" element={<DocumentationPage />} />
              <Route
                path="*"
                element={
                  <div className="flex h-full items-center justify-center p-8 text-center text-[var(--c3-style-basic-fg-neutral)]">
                    <p>Page not found.</p>
                  </div>
                }
              />
            </Routes>
          </main>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ErrorReporterProvider>
        <AuthProvider>
          <AuthenticatedShell />
        </AuthProvider>
      </ErrorReporterProvider>
    </QueryClientProvider>
  );
}
