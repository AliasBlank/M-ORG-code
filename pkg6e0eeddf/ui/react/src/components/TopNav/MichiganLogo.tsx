/*
 * Copyright 2009-2026 C3 AI (www.c3.ai). All Rights Reserved.
 * Confidential and Proprietary C3 Materials.
 * This material, including without limitation any software, is the confidential trade secret and proprietary
 * information of C3 and its licensors. Reproduction, use and/or distribution of this material in any form is
 * strictly prohibited except as set forth in a written license agreement with C3 and/or its authorized distributors.
 * This material may be covered by one or more patents or pending patent applications.
 */

import React from 'react';

/**
 * A University of Michigan style Block M for the top bar's brand slot. It fills with `currentColor`, so it takes the
 * bar's maize text color in both themes. This is a drawn approximation; swap in the official artwork from the
 * University's brand portal if the app is published.
 */
export function MichiganLogo() {
  return (
    <svg viewBox="0 0 120 86" fill="currentColor" role="img" aria-label="University of Michigan">
      <polygon points="0,0 36,0 60,34 84,0 120,0 120,20 110,20 110,66 120,66 120,86 74,86 74,66 82,66 82,42 60,72 38,42 38,66 46,66 46,86 0,86 0,66 10,66 10,20 0,20" />
    </svg>
  );
}
