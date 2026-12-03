import 'server-only';
import { readCollection, readSite, readCountryAssignments } from './content/repository';
import { seatStatus } from './delegate-matrix';
import { defaultNavigation } from './navigation';
import type {
  SiteConfig,
  Announcement,
  Committee,
  ProblemCategory,
  Adjudicator,
  Document,
  ScheduleItem,
  FAQItem,
  TeamMember,
  TeamGroup,
  Sponsor,
  Clarification,
  ResultAward,
  GalleryItem,
} from './types';
import { formatEventDate, formatScheduleDay } from './site-config';

import siteConfigData from '../../content/site.json';
import announcementsData from '../../content/announcements.json';
import committeesData from '../../content/committees.json';
import mootCategoriesData from '../../content/moot-categories.json';
import adjudicatorsData from '../../content/adjudicators.json';
import resourcesData from '../../content/resources.json';
import scheduleData from '../../content/schedule.json';
import faqData from '../../content/faq.json';
import teamData from '../../content/team.json';
import teamGroupsData from '../../content/team-groups.json';
import sponsorsData from '../../content/sponsors.json';
import clarificationsData from '../../content/clarifications.json';
import resultsData from '../../content/results.json';
import galleryData from '../../content/gallery.json';
import copyData from '../../content/copy.json';
import { copyReader, type Copy, type CopyPage, type CopyReader } from './copy';

export async function getSiteConfig(): Promise<SiteConfig > {
  const [site,navigation] = await Promise.all([readSite(siteConfigData),readCollection('navigation',defaultNavigation)]);
  // An empty published menu would leave the site with no navigation at all.
  return {...site,navigation:navigation.length?navigation:defaultNavigation};
}

/** The editable words of one page; see src/lib/copy.ts. */
export async function getCopy(page: CopyPage): Promise<CopyReader> {
  const seed = copyData as Copy[];
  return copyReader(page, seed, await readCollection<Copy>('copy', seed));
}

function resolveCanonicalTokens(value: string, site: SiteConfig) {
  return value
    .replaceAll('{{GIMUN_DEADLINE}}', formatEventDate(site.registrationDeadlines.gimun))
    .replaceAll('{{GMC_DEADLINE}}', formatEventDate(site.registrationDeadlines.mootCup));
}

export async function getAnnouncements(): Promise<Announcement[] > {
  const site = await getSiteConfig();
  return (await readCollection<Announcement>('announcements', announcementsData as Announcement[])).sort((a,b) => b.timestamp.localeCompare(a.timestamp)).map((announcement) => ({
    ...announcement,
    body: resolveCanonicalTokens(announcement.body, site),
  }));
}

export async function getCommittees(): Promise<Committee[] > {
  const committees = await readCollection<Committee>('committees', committeesData as Committee[]);
  const assigned = await readCountryAssignments();
  // A delegate named in the matrix fills the seat; the allocation desk and
  // reservations still decide every other seat.
  if (!assigned) return committees.map(c => ({ ...c, countryList: c.countryList.map(country => country.delegate ? { ...country, status: 'assigned' as const } : country) }));
  return committees.map(c => ({ ...c, countryList: c.countryList.map(country => ({ ...country, status: seatStatus(country, { assigned: assigned.allocations.some(a => a.committee_slug === c.slug && a.country === country.country), reserved: assigned.reservations.some(a => a.committee_slug === c.slug && a.country === country.country) }) })) }));
}

export async function getCommitteeBySlug(slug: string): Promise<Committee | undefined > {
  const committees = await getCommittees();
  return committees.find((c) => c.slug === slug || c.id === slug);
}

export async function getProblemCategories(): Promise<ProblemCategory[] > {
  return await readCollection<ProblemCategory>('moot-categories', mootCategoriesData as ProblemCategory[]);
}

export const getMootCategories = getProblemCategories;

/** The moot court's adjudicators, in the order the admin set. */
export async function getAdjudicators(): Promise<Adjudicator[]> {
  return await readCollection<Adjudicator>('adjudicators', adjudicatorsData as Adjudicator[]);
}

export async function getDocuments(): Promise<Document[] > {
  return await readCollection<Document>('resources', resourcesData as Document[]);
}


export async function getSchedule(): Promise<ScheduleItem[] > {
  const site = await getSiteConfig();
  const [year, month, day] = site.eventDates.start.split('-').map(Number);

  return (await readCollection<ScheduleItem>('schedule', scheduleData as ScheduleItem[])).map((item) => {
    const date = new Date(Date.UTC(year, month - 1, day + item.day - 1));
    const dateString = date.toISOString().slice(0, 10);
    return { ...item, dayLabel: `Day ${item.day} — ${formatScheduleDay(dateString)}` };
  });
}

export async function getFAQ(): Promise<FAQItem[] > {
  const site = await getSiteConfig();
  return (await readCollection<FAQItem>('faq', faqData as FAQItem[])).map((faq) => ({
    ...faq,
    answer: resolveCanonicalTokens(faq.answer, site),
  }));
}

export async function getTeam(): Promise<TeamMember[] > {
  return await readCollection<TeamMember>('team', teamData as TeamMember[]);
}

export const getTeamMembers = getTeam;

/** Team categories, in the order the Team page shows them. */
export async function getTeamGroups(): Promise<TeamGroup[]> {
  // A team always has categories; none in the CMS (before migration 0018) means the bundled set applies.
  const groups = await readCollection<TeamGroup>('team-groups', teamGroupsData as TeamGroup[]);
  return groups.length ? groups : (teamGroupsData as TeamGroup[]);
}

export async function getSponsors(): Promise<Sponsor[] > {
  return await readCollection<Sponsor>('sponsors', sponsorsData as Sponsor[]);
}

export async function getClarifications(): Promise<Clarification[] > {
  return await readCollection<Clarification>('clarifications', clarificationsData as Clarification[]);
}

export async function getResults(): Promise<ResultAward[] > {
  if (!(await getSiteConfig()).resultsPublished) return [];
  return await readCollection<ResultAward>('results', resultsData as ResultAward[]);
}

export async function getGallery(): Promise<GalleryItem[] > {
  return await readCollection<GalleryItem>('gallery', galleryData as GalleryItem[]);
}

