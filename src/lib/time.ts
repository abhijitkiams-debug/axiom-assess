/** Format a Date as a datetime-local value in IST (the platform's reference timezone). */
export function toIstInput(d: Date) {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  return ist.toISOString().slice(0, 16);
}
