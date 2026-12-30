import type { OwnLinkRules } from './link-rules.ts';
import { ChartLinks } from './links/chart-links.ts';
import type { LinkRules } from './module-types.ts';
import { OURS } from './ours.ts';

export type { ChartLink, CrosshairAt, LinkRules } from './module-types.ts';

const rules: OwnLinkRules = { [OURS]: 'links', create: (chart) => new ChartLinks(chart) };

/** What one of several charts on a page can do for the others, for `link` of a chart. */
export const links: LinkRules = rules;
