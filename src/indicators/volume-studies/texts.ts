/** Why a study shows nothing. A `date` and an `interval` are those that a trader has picked. */
export const texts = {
  belowDay: 'for intervals below a day',
  noBar: 'no bar at {date}',
  notLoaded: 'start of the day not loaded',
  tooMany: 'zoom in to see the days',
  startsAt: 'starts at {date}',
  otherInterval: 'drawn on {interval}',
} as const;

/** What a trader has to do while the bars of a study are picked. */
export const steps = {
  pickFirst: 'pick the first bar',
  pickLast: 'pick the last bar',
} as const;
