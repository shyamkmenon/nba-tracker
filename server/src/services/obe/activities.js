// The 16-step course-file checklist (from the PHP seed), in order.
import { readFileSync } from 'node:fs';

const seed = JSON.parse(readFileSync(new URL('../../seed/obe-seed.json', import.meta.url), 'utf8'));
export const ACTIVITIES = [...seed.activities].sort((a, b) => a.sortOrder - b.sortOrder).map((a) => ({ key: a.key, label: a.label }));
export const ACTIVITY_KEYS = ACTIVITIES.map((a) => a.key);
export const ACTIVITY_LABEL = Object.fromEntries(ACTIVITIES.map((a) => [a.key, a.label]));
