/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Eye, FolderX, Settings, Share2, Sparkles, Trash2 } from 'lucide-react';

import {
  Alert,
  AlertAppearanceIcon,
  AlertClose,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyBlock, LoadingBlock, StatusBadge } from '@/components/project/ProjectDisplay';
import { ConfirmModal } from '@/components/project/RecordFormModal';
import { useErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ProjectColorDot } from '@/components/project/ProjectColor';
import { projectColor } from '@/lib/projectColors';
import { C3_TYPES, removeRecord } from '@/lib/projectApi';
import { errorMessage } from '@/lib/projectFormat';
import AgentTab from './AgentTab';
import DriveTab from './DriveTab';
import EmailsTab from './EmailsTab';
import MeetingDocsTab from './MeetingDocsTab';
import NotesTab from './NotesTab';
import OverviewTab from './OverviewTab';
import ProjectSettingsModal, { ProjectSettingsSection } from './ProjectSettingsModal';
import ShareProjectModal from './ShareProjectModal';
import {
  projectKeys,
  useGenerateTodos,
  useMatchingEmails,
  useProject,
  useRefreshProject,
  useTasks,
} from './projectQueries';
import { isProjectTab, ProjectTab } from './projectTabs';
import SlackTab from './SlackTab';
import TodosTab from './TodosTab';

// New projects whose to-dos were generated on arrival, so re-mounts do not start a second run.
const autoTodos = new Set<string>();

interface RouteState {
  justCreated?: boolean;
  failedItems?: number;
}

function TabCount({ value }: { value?: number }) {
  if (value == null) return null;
  return (
    <span className="ml-1.5 rounded-full bg-[var(--c3-style-basic-bg-secondary)] px-1.5 text-c3-regular-label-l4 text-[var(--c3-style-basic-fg-secondary)]">
      {value}
    </span>
  );
}

/** One project: AI summary, agent, highlighted emails, meeting docs, Slack channels, Drive links, and notes. */
export default function ProjectPage() {
  const { projectId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { reportError } = useErrorBoundary();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeState = (location.state ?? null) as RouteState | null;

  const [welcome, setWelcome] = useState<RouteState | null>(routeState?.justCreated ? routeState : null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<ProjectSettingsSection>('details');
  const openSettings = useCallback((section: ProjectSettingsSection) => {
    setSettingsSection(section);
    setSettingsOpen(true);
  }, []);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [agentQuestion, setAgentQuestion] = useState<{ text: string; nonce: number } | null>(null);
  const clearAgentQuestion = useCallback(() => setAgentQuestion(null), []);

  const projectQuery = useProject(projectId);
  const emails = useMatchingEmails(projectId);
  const tasks = useTasks(projectId);
  const refresh = useRefreshProject(projectId);
  const { mutate: generateTodos } = useGenerateTodos(projectId);
  const justCreated = !!routeState?.justCreated;

  // A new project gets AI to-do suggestions straight away; later material is picked up by the scheduled job.
  useEffect(() => {
    if (justCreated && projectId && !autoTodos.has(projectId)) {
      autoTodos.add(projectId);
      generateTodos(undefined, { onError: (error) => reportError(error) });
    }
  }, [justCreated, projectId, generateTodos, reportError]);

  const openTaskCount = (tasks.data ?? []).filter(
    (task) => task.status !== 'Completed' && task.status !== 'Suggested'
  ).length;
  const suggestionCount = (tasks.data ?? []).filter((task) => task.status === 'Suggested').length;

  const tabParam = searchParams.get('tab');
  const tab: ProjectTab = isProjectTab(tabParam) ? tabParam : 'overview';
  const openTab = (next: ProjectTab) =>
    setSearchParams(next === 'overview' ? {} : { tab: next }, { replace: true, state: location.state });

  const project = projectQuery.data;

  if (projectQuery.isLoading) {
    return <LoadingBlock label="Loading project…" />;
  }

  if (projectQuery.isError || !project) {
    return (
      <div className="flex flex-col gap-4 p-6">
        {projectQuery.isError ? (
          <Alert variant="soft" appearance="destructive">
            <AlertAppearanceIcon appearance="destructive" />
            <AlertContent>
              <AlertTitle>The project could not be loaded</AlertTitle>
              <AlertDescription>{errorMessage(projectQuery.error)}</AlertDescription>
            </AlertContent>
          </Alert>
        ) : (
          <EmptyBlock
            icon={FolderX}
            title="Project not found"
            description="It may have been deleted."
            action={
              <Button variant="outline" appearance="secondary" leadingIcon={<ArrowLeft />} onClick={() => navigate('/')}>
                Back to Home
              </Button>
            }
          />
        )}
      </div>
    );
  }

  const name = project.name || 'Untitled project';
  const accessRole = project.accessRole ?? 'owner';
  const isOwner = accessRole === 'owner';
  const isViewOnly = accessRole === 'view';

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => openTab(value as ProjectTab)}
      variant="bordered"
      className="flex min-h-full min-w-0 flex-col gap-0"
    >
      <PageHeader
        breadcrumbs={[{ label: 'Home', href: '#/' }, { label: name }]}
        title={name}
        badges={
          <span className="inline-flex flex-wrap items-center gap-2">
            <ProjectColorDot color={projectColor(project)} className="size-3" />
            <StatusBadge status={project.status} size="md" />
            {!isOwner ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--c3-style-basic-border-border)] bg-[var(--c3-style-basic-bg-secondary)] px-2.5 py-0.5 text-xs font-semibold text-[var(--c3-style-basic-fg-primary)]">
                {isViewOnly ? <Eye aria-hidden="true" className="size-3" /> : null}
                {isViewOnly ? 'View only' : 'Shared · Can edit'}
                {project.ownerUsername ? ` (@${project.ownerUsername})` : ''}
              </span>
            ) : null}
          </span>
        }
        description={project.description}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              appearance="secondary"
              leadingIcon={<Share2 />}
              title="Share project with teammates by username"
              onClick={() => setShareOpen(true)}
            >
              Share{project.sharedCount ? ` (${project.sharedCount})` : ''}
            </Button>
            {!isViewOnly ? (
              <Button
                variant="outline"
                appearance="secondary"
                leadingIcon={<Settings />}
                title="Project details and Overview layout"
                onClick={() => openSettings('details')}
              >
                Settings
              </Button>
            ) : null}
            {isOwner ? (
              <Button
                variant="ghost"
                appearance="danger"
                size="icon-md"
                aria-label="Delete project"
                title="Delete project"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 />
              </Button>
            ) : null}
          </div>
        }
        tabs={
          <div className="overflow-x-auto overflow-y-hidden pb-px">
            <TabsList aria-label="Project sections" className="min-w-max border-b-0">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="todos">
                To-dos
                <TabCount value={openTaskCount} />
                {suggestionCount > 0 ? (
                  <span
                    title={`${suggestionCount} AI suggestion${suggestionCount === 1 ? '' : 's'} waiting`}
                    className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-[var(--c3-style-basic-bg-accent)] px-1.5 text-c3-regular-label-l4 text-[var(--c3-style-basic-fg-accent)]"
                  >
                    <Sparkles aria-hidden="true" className="size-3" />
                    {suggestionCount}
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="agent" className="gap-1.5">
                <Sparkles aria-hidden="true" />
                Agent
              </TabsTrigger>
              <TabsTrigger value="emails">
                Emails
                <TabCount value={emails.data?.length} />
              </TabsTrigger>
              <TabsTrigger value="meetings">
                Meeting docs
                <TabCount value={project.meetingDocCount} />
              </TabsTrigger>
              <TabsTrigger value="slack">
                Slack channels
                <TabCount value={project.slackChannelCount} />
              </TabsTrigger>
              <TabsTrigger value="drive">
                Drive links
                <TabCount value={project.driveLinkCount} />
              </TabsTrigger>
              <TabsTrigger value="notes">
                Notes &amp; files
                <TabCount value={project.noteCount} />
              </TabsTrigger>
            </TabsList>
          </div>
        }
      />

      <div className="flex min-w-0 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {isViewOnly ? (
          <Alert variant="soft" appearance="info">
            <AlertAppearanceIcon appearance="info" />
            <AlertContent>
              <AlertTitle>View-only shared project</AlertTitle>
              <AlertDescription>
                You can explore all notes, meetings, to-dos, and calendar items here, but editing is restricted to the
                owner{project.ownerUsername ? ` (@${project.ownerUsername})` : ''} and editors.
              </AlertDescription>
            </AlertContent>
          </Alert>
        ) : null}
        {welcome ? (
          <Alert variant="soft" appearance={welcome.failedItems ? 'warning' : 'success'}>
            <AlertAppearanceIcon appearance={welcome.failedItems ? 'warning' : 'success'} />
            <AlertContent>
              <AlertTitle>{name} is ready</AlertTitle>
              <AlertDescription>
                {welcome.failedItems
                  ? `${welcome.failedItems} item(s) could not be saved; add them again from the tabs below. `
                  : ''}
                The AI summary is written from what you added. Anything you skipped is listed under Project setup,
                and you can add more at any time.
              </AlertDescription>
            </AlertContent>
            <AlertClose onClick={() => setWelcome(null)} />
          </Alert>
        ) : null}

        <TabsContent value="overview">
          <OverviewTab
            project={project}
            autoSummarize={!!routeState?.justCreated}
            onOpenTab={openTab}
            onEdit={() => openSettings('details')}
            onCustomize={() => openSettings('layout')}
            onAsk={(question) => {
              setAgentQuestion({ text: question, nonce: Date.now() });
              openTab('agent');
            }}
          />
        </TabsContent>
        <TabsContent value="todos">
          <TodosTab project={project} />
        </TabsContent>
        <TabsContent value="agent">
          <AgentTab project={project} incoming={agentQuestion} onIncomingHandled={clearAgentQuestion} />
        </TabsContent>
        <TabsContent value="emails">
          <EmailsTab project={project} />
        </TabsContent>
        <TabsContent value="meetings">
          <MeetingDocsTab project={project} onEditProject={() => openSettings('details')} />
        </TabsContent>
        <TabsContent value="slack">
          <SlackTab project={project} />
        </TabsContent>
        <TabsContent value="drive">
          <DriveTab project={project} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesTab project={project} />
        </TabsContent>
      </div>

      <ProjectSettingsModal
        project={project}
        open={settingsOpen}
        initialSection={settingsSection}
        onOpenChange={setSettingsOpen}
        onSaved={refresh}
      />
      <ShareProjectModal
        project={project}
        open={shareOpen}
        onOpenChange={setShareOpen}
        onChanged={refresh}
      />
      <ConfirmModal
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${name}?`}
        description="This deletes the project with its Slack channel links, meeting docs, Drive links, notes, and agent conversation. Emails stay in your inbox. This can't be undone."
        confirmLabel="Delete project"
        onConfirm={async () => {
          await removeRecord(C3_TYPES.project, project.id);
          queryClient.removeQueries({ queryKey: projectKeys.detail(project.id) });
          await queryClient.invalidateQueries({ queryKey: projectKeys.list });
          navigate('/');
        }}
      />
    </Tabs>
  );
}
