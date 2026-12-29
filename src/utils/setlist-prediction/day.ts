const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Concerts are listed by their day in Japan. */
export const todayInJapan = (now: Date = new Date()): string =>
  now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });

export const isUpcomingDay = (day: string, today: string = todayInJapan()): boolean => day >= today;

/** A plain day is read as midnight in Greenwich, which is the day before in America. */
export const formatDay = (day: string): string =>
  new Date(DAY.test(day) ? `${day}T00:00:00` : day).toLocaleDateString();
