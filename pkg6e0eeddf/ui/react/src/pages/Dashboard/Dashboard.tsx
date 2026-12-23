/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { LoadingBlock } from '@/components/project/ProjectDisplay';
import { errorMessage } from '@/lib/projectFormat';
import NewProjectWizard from '@/pages/NewProject/NewProjectWizard';
import { useProjects } from '@/pages/Project/projectQueries';
import BrainSection from './BrainSection';
import CalendarPanel from './CalendarPanel';
import CriticalFeed from './CriticalFeed';
import MyTodosPanel from './MyTodosPanel';

/**
 * Home page: the project brain (one region per active project) with the calendar section below it, and the critical
 * feed and My to-dos beside them.
 */
const Dashboard: React.FC = () => {
  const [wizardOpen, setWizardOpen] = useState(false);
  const projectsQuery = useProjects();
  const projects = useMemo(() => projectsQuery.data?.objs ?? [], [projectsQuery.data]);
  const activeCount = projects.filter((project) => project.status !== 'Completed').length;

  let brainStatus: React.ReactNode = null;
  if (projectsQuery.isLoading) {
    brainStatus = <LoadingBlock label="Loading projects…" />;
  } else if (projectsQuery.isError) {
    brainStatus = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Projects could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(projectsQuery.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  }

  return (
    <div className="flex min-h-full min-w-0 flex-col">
      <PageHeader
        title="Home"
        description="Your projects, deadlines, and to-dos at a glance."
        actions={
          <Button size="lg" leadingIcon={<Plus />} onClick={() => setWizardOpen(true)}>
            New project
          </Button>
        }
      />
      <div className="grid min-w-0 grid-cols-1 gap-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="flex min-w-0 flex-col gap-8">
          <BrainSection
            projects={projects}
            activeCount={activeCount}
            status={brainStatus}
            onNewProject={() => setWizardOpen(true)}
          />
          <CalendarPanel projects={projects} />
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <CriticalFeed projects={projects} />
          <MyTodosPanel />
        </div>
      </div>

      <NewProjectWizard open={wizardOpen} onOpenChange={setWizardOpen} />
    </div>
  );
};

export default Dashboard;
