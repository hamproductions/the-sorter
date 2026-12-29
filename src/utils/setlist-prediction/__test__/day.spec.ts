import { afterEach, describe, expect, it } from 'vitest';
import { formatDay, isUpcomingDay, todayInJapan } from '../day';

const zone = process.env.TZ;
const inJapan = (time: string) => new Date(`${time}+09:00`);
const isListedAt = (day: string, time: string) => isUpcomingDay(day, todayInJapan(inJapan(time)));

afterEach(() => {
  process.env.TZ = zone;
});

describe.each(['Asia/Tokyo', 'America/Los_Angeles', 'UTC'])('concert days, read in %s', (tz) => {
  it.each([
    ['2026-12-30T23:59:59', true],
    ['2026-12-31T08:59:00', true],
    ['2026-12-31T09:01:00', true],
    ['2026-12-31T18:00:00', true],
    ['2026-12-31T23:59:59', true],
    ['2027-01-01T00:00:00', false],
    ['2027-01-01T09:01:00', false]
  ])("New Year's Eve concert at %s in Japan: listed %s", (time, listed) => {
    process.env.TZ = tz;
    expect(isListedAt('2026-12-31', time)).toBe(listed);
  });

  it('shows the day itself, not the day before', () => {
    process.env.TZ = tz;
    expect(formatDay('2026-12-31')).toBe(new Date(2026, 11, 31).toLocaleDateString());
  });
});

describe('formatDay', () => {
  it('still reads a full time', () => {
    const time = '2026-12-31T12:00:00.000Z';
    expect(formatDay(time)).toBe(new Date(time).toLocaleDateString());
  });
});
