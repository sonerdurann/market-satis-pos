export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/** Returns a 14-digit timestamp string in Istanbul local time (YYYYMMDDHHmmss). */
function istanbulStamp(): string {
  const f = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  return f.format(new Date()).replace(/[^\d]/g, '').slice(0, 14);
}

/** A readable document number; collision safety is provided by the UUID id. */
export function newDocumentNo(prefix: string): string {
  const stamp = istanbulStamp();
  return `${prefix}${stamp}${crypto.getRandomValues(new Uint16Array(1))[0].toString().padStart(5, "0")}`;
}
