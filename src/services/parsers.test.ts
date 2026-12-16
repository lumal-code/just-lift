import { describe, expect, it } from 'vitest';
import { normalizeName, parseTemplate, reconcileExercises } from './templateParser';
import { parseSetEntry } from './setEntryParser';
import { upperDay } from '../test/fixtures';
describe('template parser', () => {
  it('parses the complete sample without changing raw text', () => {
    const p = parseTemplate(upperDay);
    expect(p.title).toBe('Upper Day');
    expect(p.exercises.map((e) => e.setCount)).toEqual([3, 3, 2, 3, 2, 2, 3, 2, 2]);
  });
  it('accepts CRLF, blanks, singular and case variations', () => {
    expect(parseTemplate('\r\n Day \r\n Squat 1 SET\rPull up 20 SeTs\n').exercises).toHaveLength(2);
  });
  it('accepts a bare count, a plain label, and a title-only note', () => {
    expect(
      parseTemplate('Day\nIncline db bench 2\nPull up').exercises.map((e) => [
        e.displayName,
        e.setCount,
      ]),
    ).toEqual([
      ['Incline db bench', 2],
      ['Pull up', 1],
    ]);
    expect(parseTemplate('Day').exercises).toEqual([]);
    expect(() => parseTemplate('')).toThrow();
  });
  it('normalizes only documented punctuation', () =>
    expect(normalizeName("  DB.   incline-bench, 'A' / B  ")).toBe('db inclinebench a / b'));
  it('preserves stable IDs by normalized name and occurrence across reorders', () => {
    const first = reconcileExercises(
      't',
      parseTemplate('Day\nBench 2 sets\nCurl 3 sets\nBench 1 set').exercises,
      [],
    );
    const next = reconcileExercises(
      't',
      parseTemplate('Day\nCURL. 1 set\nBENCH 20 sets\nBench 2 sets').exercises,
      first,
    );
    expect(next.map((e) => e.id)).toEqual([first[1].id, first[0].id, first[2].id]);
    const changed = reconcileExercises(
      't',
      parseTemplate('Day\nNew exercise 1 set').exercises,
      first,
    );
    expect(first.map((e) => e.id)).not.toContain(changed[0].id);
  });
});
describe('set entry parser', () => {
  it.each([
    ['75x8', '75x8'],
    ['15', '0x15'],
    ['75 x 8', '75x8'],
    ['17.5X8', '17.5x8'],
    ['0×8', '0x8'],
    ['bwx8', 'BWx8'],
    ['bw+45.0 x 8', 'BW+45x8'],
    ['075.00x008', '75x8'],
    ['0.50x999', '0.5x999'],
  ])('canonicalizes %s', (input, expected) => expect(parseSetEntry(input).rawEntry).toBe(expected));
  it('represents bodyweight explicitly', () => {
    expect(parseSetEntry('BWx8').weightValue).toBeNull();
    expect(parseSetEntry('BW+45x8').weightValue).toBe(45);
  });
  it('keeps very large decimal weights round-trippable', () => {
    const large = '1000000000000000000000x8';
    expect(parseSetEntry(parseSetEntry(large).rawEntry).rawEntry).toBe(large);
  });
  it.each([
    '-1x8',
    '75x0',
    '75x1000',
    '75x1.5',
    '0',
    'x8',
    '75x',
    'BW-x8',
    'NaNx8',
    '.5x8',
    '75.x8',
    '75x8x8',
  ])('rejects %s', (value) => expect(() => parseSetEntry(value)).toThrow());
});
