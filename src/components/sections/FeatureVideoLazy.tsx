'use client';

import dynamic from 'next/dynamic';

/**
 * The featured video's code arrives after the page is interactive: the
 * section sits below the fold and must not add to the home page's first
 * load. The section keeps its height either way, so nothing shifts.
 */
export const FeatureVideoLazy = dynamic(() => import('./FeatureVideo').then((module) => module.FeatureVideo), { ssr: false });
