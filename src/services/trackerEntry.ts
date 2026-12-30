export function parseMeasurement(text: string) {
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*([a-zA-Z%°][a-zA-Z%°/ ]*)?$/.exec(text.trim());
  if (!match) return;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return;
  return { value, valueText: match[1], unit: (match[2] ?? '').trim() };
}
export function trackerHeading(text: string) {
  const match = /^\s*([^:\n]+):\s*(.*)$/.exec(text);
  if (!match || !match[1].trim()) return;
  return { name: match[1].trim(), inline: match[2].trim() };
}
