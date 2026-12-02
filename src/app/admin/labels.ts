import { FIELD_LABELS } from './collection-info';

/** "phaseOverride" -> "Phase override"; known keys get their plain-English name. */
export function fieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** One item of a list, for "Add chair" and "Chair 2". */
const ITEM_LABELS: Record<string, string> = {
  topics: 'Topic', topicDescriptions: 'Topic description', chairs: 'Chair', countryList: 'Country', items: 'Item', actions: 'Button',
  stats: 'Figure', gimunRubric: 'Criterion', registrationForms: 'Form', contacts: 'Contact', videos: 'Video',
};
export const itemLabel = (key: string) => ITEM_LABELS[key] ?? fieldLabel(key).replace(/s$/, '');

type Issue = { path: PropertyKey[]; message: string; code?: string; minimum?: unknown; origin?: string };

/** ["chairs", 0, "name"] -> "Chair 1 › Name". */
export function issueWhere(path: PropertyKey[]): string {
  const parts: string[] = [];
  const keys = path[0] === 'data' ? path.slice(1) : path;
  keys.forEach((key, i) => {
    if (typeof key === 'number') {
      const list = keys[i - 1];
      parts[parts.length - 1] = `${itemLabel(String(list))} ${key + 1}`;
    } else parts.push(fieldLabel(String(key)));
  });
  return parts.join(' › ');
}

/** A validation message an editor can act on, instead of the validator's wording. */
export function issueText(issue: Issue): string {
  if (issue.code === 'too_small' && issue.origin === 'string' && Number(issue.minimum) === 1) return 'Fill this in, or remove it.';
  if (issue.code === 'invalid_type' && /undefined|received undefined/.test(issue.message)) return 'Fill this in.';
  return issue.message;
}

/** Every problem on one line: "Chair 1 › Name: Fill this in, or remove it." */
export function describeIssues(issues: Issue[]): string {
  return issues.map((issue) => `${issueWhere(issue.path) || 'Entry'}: ${issueText(issue)}`).join(' ');
}
