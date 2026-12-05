/**
 * Format a countdown as HH:MM:SS. Negative or fractional values are clamped
 * to zero/whole seconds so the display never shows a negative deadline.
 */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;

  return [hours, minutes, remaining]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}
