import { router } from 'expo-router';

import { membersOutline } from './compile';
import type { Prep } from './preps';

/**
 * Open the form that sends this preparation's outline to members, filled in from it:
 * title, text, the day it's to be preached, and the proposition and divisions as the outline.
 * The pastor can change any of it before sending.
 */
export function sendOutline(p: Prep) {
  router.push({
    pathname: '/admin/sermon',
    params: { title: p.title || p.passage, scripture: p.passage, outline: membersOutline(p), ...(p.preach_on ? { preached_on: p.preach_on } : {}) },
  });
}
