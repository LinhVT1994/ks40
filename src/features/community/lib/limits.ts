import { MAIN_SITE_ROUTES } from './host';

/** Limits for the feed, shared by the web forms, the server and the MCP tools. */
export const FEED_LIMITS = {
  post: 5000,
  comment: 1000,
  images: 4,
  spaceName: 60,
  spaceDescription: 200,
  /** Public channels one member (not an admin) may make. */
  channelsPerMember: 3,
  /** Posts one member may make per hour, on the web and over MCP together. */
  postsPerHour: 30,
  commentsPerHour: 120,
  /** Groups one member may own. */
  groupsOwned: 10,
  pageSize: 20,
} as const;

/** Slugs a channel or group may not take: the feed's own paths, and Lenote's pages (on community.lenote.dev they share one namespace). */
export const RESERVED_FEED_SLUGS = new Set(['post', 'join', 'new', 'admin', 'api', 'members', 'me', 'community', 'login', 'register', 'onboarding', 'oauth', ...MAIN_SITE_ROUTES]);
