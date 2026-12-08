/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useMemo, useState } from 'react';
import { FolderKanban, Plus } from 'lucide-react';

import { Alert, AlertAppearanceIcon, AlertContent, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyBlock, LoadingBlock } from '@/components/project/ProjectDisplay';
import { SectionHeader } from '@/components/project/SectionHeader';
import { errorMessage } from '@/lib/projectFormat';
import { splitProjects } from '@/lib/projectOrder';
import NewProjectWizard from '@/pages/NewProject/NewProjectWizard';
import { useProjects } from '@/pages/Project/projectQueries';
import CalendarPanel from './CalendarPanel';
import CriticalFeed from './CriticalFeed';
import MyTodosPanel from './MyTodosPanel';
import ProjectStrip from './ProjectStrip';

/** Home page: the project strip, a calendar of every project, and the critical feed. */
const Dashboard: React.FC = () => {
  const [wizardOpen, setWizardOpen] = useState(false);
  const projectsQuery = useProjects();
  const projects = useMemo(() => projectsQuery.data?.objs ?? [], [projectsQuery.data]);
  // The strip follows the sidebar: the user's own order, completed projects last.
  const stripProjects = useMemo(() => {
    const { open, completed } = splitProjects(projects);
    return [...open, ...completed];
  }, [projects]);

  const newProjectButton = (
    <Button size="lg" leadingIcon={<Plus />} onClick={() => setWizardOpen(true)}>
      New project
    </Button>
  );

  let content: React.ReactNode;
  if (projectsQuery.isLoading) {
    content = <LoadingBlock label="Loading projects…" />;
  } else if (projectsQuery.isError) {
    content = (
      <Alert variant="soft" appearance="destructive">
        <AlertAppearanceIcon appearance="destructive" />
        <AlertContent>
          <AlertTitle>Projects could not be loaded</AlertTitle>
          <AlertDescription>{errorMessage(projectsQuery.error)}</AlertDescription>
        </AlertContent>
      </Alert>
    );
  } else if (projects.length === 0) {
    content = (
      <EmptyBlock
        icon={FolderKanban}
        title="No projects yet"
        description="Create a project, then connect its Slack channels, meeting docs, Drive links, email rules, and notes. Its deadlines and meetings will show up on the calendar here."
        action={newProjectButton}
      />
    );
  } else {
    content = (
      <>
        <section aria-labelledby="home-projects" className="flex min-w-0 flex-col gap-4">
          <SectionHeader
            title={<span id="home-projects">Projects</span>}
            description={`${projects.length} project${projects.length === 1 ? '' : 's'}, in your sidebar order. Use the color dot on a card to recolor it.`}
          />
          <ProjectStrip projects={stripProjects} />
        </section>
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
          <CalendarPanel projects={projects} />
          {/* On narrow screens what needs attention comes before the calendar. */}
          <div className="order-first flex min-w-0 flex-col gap-8 xl:order-none">
            <CriticalFeed projects={projects} />
            <MyTodosPanel />
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="flex min-h-full min-w-0 flex-col">
      <PageHeader
        title="Home"
        description="Deadlines, to-dos, and calendars across all your projects."
        actions={newProjectButton}
      />
      <div className="flex min-w-0 flex-col gap-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{content}</div>
      <NewProjectWizard open={wizardOpen} onOpenChange={setWizardOpen} />
    </div>
  );
};

export default Dashboard;
