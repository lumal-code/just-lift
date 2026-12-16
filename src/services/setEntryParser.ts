export function parseSetEntry(input: string) {
  let compact = input.replace(/\s/g, '');
  if (/^\d+$/.test(compact)) compact = `0x${compact}`;
  const match = /^(BW(?:\+\d+(?:\.\d+)?)?|\d+(?:\.\d+)?)[x×](\d+)$/i.exec(compact);
  if (!match) throw new Error('Use weight x reps, like 75x8 or BWx8.');
  const reps = Number(match[2]);
  if (reps < 1 || reps > 999) throw new Error('Use 1 through 999 reps.');
  const weight = match[1].toUpperCase();
  const weightValue = weight === 'BW' ? null : Number(weight.replace('BW+', ''));
  if (weightValue !== null && !Number.isFinite(weightValue))
    throw new Error('Weight is too large.');
  const numericText = weight
    .replace('BW+', '')
    .replace(/^0+(?=\d)/, '')
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
  // Keep decimal text intact instead of letting Number switch large weights to exponent notation.
  const weightText =
    weight === 'BW' ? 'BW' : `${weight.startsWith('BW+') ? 'BW+' : ''}${numericText}`;
  return { rawEntry: `${weightText}x${reps}`, weightText, weightValue, reps };
}
