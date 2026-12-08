/**
 * Format a countdown in natural language, e.g. "5 minutes",
 * "4 minutes 59 seconds" or "1 hour 2 minutes". Negative or fractional values
 * are clamped so the display never shows a negative deadline.
 */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;

  const plural = (value: number, unit: string) =>
    `${value} ${unit}${value === 1 ? '' : 's'}`;

  const parts: string[] = [];
  if (hours > 0) parts.push(plural(hours, 'hour'));
  if (minutes > 0) parts.push(plural(minutes, 'minute'));
  if (remaining > 0 || parts.length === 0) {
    parts.push(plural(remaining, 'second'));
  }

  return parts.join(' ');
}
