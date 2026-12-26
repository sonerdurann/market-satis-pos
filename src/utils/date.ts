/**
 * Business dates must not be derived with toISOString(): that method uses UTC
 * and moves 00:00–02:59 Turkish transactions into the previous day.
 */
const ISTANBUL_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function businessDate(value: Date | string | number = new Date()): string {
  const parts = ISTANBUL_FORMATTER.formatToParts(new Date(value));
  const byType = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

export function businessMonth(value: Date | string | number = new Date()): string {
  return businessDate(value).slice(0, 7);
}

export function businessHour(value: Date | string | number = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  return Number(parts.find(p => p.type === "hour")?.value ?? "0");
}
