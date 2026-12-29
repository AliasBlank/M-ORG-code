/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React, { Suspense, useMemo } from 'react';
import { Brain } from 'lucide-react';

import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadingBlock } from '@/components/project/ProjectDisplay';
import { SectionHeader } from '@/components/project/SectionHeader';
import { useStoredState } from '@/hooks/useStoredState';
import type { Project } from '@/Interfaces';
import BrainMap from './BrainMap';

// three.js is large, so the 3D brain loads only when it is shown.
const Brain3D = React.lazy(() => import('./Brain3D'));

type BrainView = '3d' | '2d';

/** Whether this browser can draw WebGL (some locked-down or very old devices cannot). */
function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Shows the 2D brain if the 3D one fails to start (for example, when the graphics context is lost). */
class FallbackTo2D extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

interface BrainSectionProps {
  projects: Project[];
  activeCount: number;
  /** Shown instead of the brain while projects load or when they fail to load. */
  status?: React.ReactNode;
  onNewProject: () => void;
}

/** The Home page's project brain card, with a 3D / 2D switch remembered in this browser. */
export default function BrainSection({ projects, activeCount, status, onNewProject }: BrainSectionProps) {
  const canDraw3d = useMemo(webglAvailable, []);
  const [stored, setStored] = useStoredState<BrainView>('m-org.brain.view', '3d');
  const view: BrainView = canDraw3d ? stored : '2d';

  const flat = <BrainMap projects={projects} onNewProject={onNewProject} />;
  let body: React.ReactNode = status ?? flat;
  if (!status && view === '3d') {
    body = (
      <FallbackTo2D fallback={flat}>
        <Suspense fallback={<LoadingBlock label="Loading the 3D brain…" />}>
          <Brain3D projects={projects} onNewProject={onNewProject} />
        </Suspense>
      </FallbackTo2D>
    );
  }

  return (
    <Card className="min-w-0 gap-5 p-4 sm:p-6">
      <SectionHeader
        icon={Brain}
        title="Your project brain"
        description={
          activeCount
            ? `${activeCount} active project${activeCount === 1 ? '' : 's'}${view === '3d' ? ', each a lobe or part of one' : ''}. Hover over (or tap) a region to preview it, and click it to open the project.`
            : 'Create a project and it becomes a region of the brain.'
        }
        actions={
          canDraw3d ? (
            <Tabs value={view} onValueChange={(value) => setStored(value as BrainView)} size="sm">
              <TabsList aria-label="Brain view">
                <TabsTrigger value="3d" className="px-3">
                  3D
                </TabsTrigger>
                <TabsTrigger value="2d" className="px-3">
                  2D
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null
        }
      />
      {body}
    </Card>
  );
}
