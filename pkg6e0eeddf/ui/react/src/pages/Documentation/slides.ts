/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import type React from 'react';

import {
  AiSlide,
  ArchitectureSlide,
  BenefitsSlide,
  HomeSlide,
  HowToSlide,
  ProblemSlide,
  ProjectPageSlide,
  RoadmapSlide,
  SolutionSlide,
  TitleSlide,
} from './slideBodies';

/** One slide of the Documentation deck. */
export interface SlideDef {
  id: string;
  /** Short name for the slide list and the progress label. */
  title: string;
  /** Suggested speaking time; the deck's slides add up to five minutes. */
  seconds: number;
  /** What to say, shown in the presenter notes. */
  notes: string;
  Body: React.ComponentType;
}

/** The five-minute tour of M-ORG, in order. */
export const SLIDES: SlideDef[] = [
  {
    id: 'title',
    title: 'M-ORG',
    seconds: 20,
    notes:
      'Hi, this is M-ORG, a project organizer built on the C3 AI platform. In one sentence: every project gets one hub that pulls in its scattered context, plus an AI agent that knows only that project.',
    Body: TitleSlide,
  },
  {
    id: 'problem',
    title: 'The problem',
    seconds: 30,
    notes:
      "If you run more than one project, its context lives in Slack, email, meeting docs, Drive, and your calendar. To catch up you search five apps, and deadlines and action items slip through the cracks. That's the problem M-ORG solves.",
    Body: ProblemSlide,
  },
  {
    id: 'solution',
    title: 'Meet M-ORG',
    seconds: 30,
    notes:
      'M-ORG has three ideas. See: one home page with every deadline, critical message, to-do, and event, each project in its own color. Ask: each project has an agent that answers only from that project. Act: the AI suggests to-dos, and you or the agent complete them.',
    Body: SolutionSlide,
  },
  {
    id: 'how-to',
    title: 'How to use it',
    seconds: 40,
    notes:
      'Using it takes four steps. One, click New project on Home or in the sidebar. Two, a five-step wizard asks for Slack channels, meeting docs and the Google account they live in, Drive links, email keywords and senders, and notes. Only the name is required. Three, the AI summary and suggested to-dos appear right away and refresh when new material arrives. Four, you review, prioritize, and act.',
    Body: HowToSlide,
  },
  {
    id: 'project-page',
    title: 'Inside a project',
    seconds: 35,
    notes:
      'Each project has its own page, listed in the sidebar. The Overview has the AI summary, a to-do snapshot, upcoming events, and recent emails and meeting docs. Emails are highlighted by keyword or sender, matching whole words so "venue" never matches "revenue". Any item can be flagged critical. The Settings button lets you edit details and drag the Overview cards into your own order.',
    Body: ProjectPageSlide,
  },
  {
    id: 'ai',
    title: 'AI to-dos & agent',
    seconds: 35,
    notes:
      'This is the to-do board. The AI reads the project and suggests to-dos with priorities from 1 to 5, which you can accept, change, or dismiss. Cards in Agent to-dos have a Send to agent button: the agent drafts the agenda, summary, or plan and moves the card to Ready for review, so you always approve the result. The chat agent cites only this project.',
    Body: AiSlide,
  },
  {
    id: 'home',
    title: 'The home page',
    seconds: 30,
    notes:
      'Back on Home, the critical feed shows deadlines coming up in the next 7, 14, or 30 days, plus anything you flagged. The calendar combines every project, with month, week, day, and agenda views, filters, and Google Calendar sync. My to-dos collects your work from every project. Colors and sidebar order are fully yours.',
    Body: HomeSlide,
  },
  {
    id: 'architecture',
    title: 'Implementation',
    seconds: 35,
    notes:
      "For feasibility: this isn't a mock-up. It runs on the C3 AI platform with 11 entity types and 16 server methods in Python and JavaScript. It uses the platform's LLM client and runs a scheduled job every three minutes for new to-dos. Each AI call gets one project's data, the integrations are read-only links, and secrets stay on the server.",
    Body: ArchitectureSlide,
  },
  {
    id: 'benefits',
    title: 'Benefits',
    seconds: 30,
    notes:
      'The benefits: you catch up in seconds instead of searching, deadlines surface before they hit, the AI stays grounded and reviewable, and the layout fits how you work. These numbers are live from the app right now.',
    Body: BenefitsSlide,
  },
  {
    id: 'roadmap',
    title: "What's next",
    seconds: 15,
    notes:
      'Next up is pasting Slack threads, whose backend is already built. After that, Gmail and Drive sync and a daily digest email. Try it yourself: click New project and add one link. Thanks, and Go Blue!',
    Body: RoadmapSlide,
  },
];

/** The deck's total speaking time, in seconds. */
export const DECK_SECONDS = SLIDES.reduce((total, slide) => total + slide.seconds, 0);
