export function normalizeName(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,'\-]/g, '');
}
export function parseExerciseLabel(text: string) {
  const match = /^(.+?)\s+(\d+)(?:\s+sets?)?$/i.exec(text.trim());
  const count = match ? Number(match[2]) : 1;
  // An optional trailing count is a convenience, never a requirement to write a note.
  const hasCount = !!match && count >= 1 && count <= 20;
  const displayName = hasCount ? match![1].trim() : text.trim();
  return {
    displayName,
    normalizedName: normalizeName(displayName),
    setCount: hasCount ? count : 1,
  };
}
