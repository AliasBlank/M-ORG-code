/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Dashboard from './pages/Dashboard/Dashboard';
import ProjectPage from './pages/Project/ProjectPage';
import DocumentationPage from './pages/Documentation/DocumentationPage';
import SideNav from './components/SideNav/SideNav';
import TopNav from './components/TopNav/TopNav';
import { MichiganLogo } from '@/components/TopNav/MichiganLogo';
import AccountMenu from '@/components/TopNav/AccountMenu';
import ErrorReporterProvider from './components/ErrorBoundary/ErrorBoundary';

/** Server state cache shared by every page. Data is refreshed after each write, not on window focus. */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
  },
});

/**
 * Application shell.
 *
 * The chrome — {@link TopNav} across the top and {@link SideNav} down the left —
 * is rendered here, OUTSIDE `<Routes>`, so it is present on **every** page. The
 * router only ever swaps the `<main>` content; the top bar and side nav are part
 * of the shell and cannot be dropped by an individual page. Per the C3 Design
 * System, the TopNavBar is expected on every screen — keep it mounted here and
 * do not move it inside a route.
 */
export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ErrorReporterProvider>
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
      </ErrorReporterProvider>
    </QueryClientProvider>
  );
}
