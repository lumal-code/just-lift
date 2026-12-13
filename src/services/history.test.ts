import { expect, it } from 'vitest';
import { fixture } from '../test/fixtures';
import { previousSets } from './previousSetLookup';
import { dateGroup } from './dateGrouping';
it('prefers stable IDs over newer fallback matches and excludes drafts and future sessions', () => {
  const data = fixture();
  const current = {
    ...data.sessions[0],
    id: 'current',
    startedAt: '2026-12-12T10:00:00.000Z',
    status: 'draft' as const,
    finishedAt: null,
  };
  for (const [id, time, status, identity] of [
    ['fallback', '2026-12-11', 'completed', null],
    ['draft', '2026-12-11', 'draft', data.exerciseResults[0].templateExerciseId],
    ['future', '2026-12-13', 'completed', data.exerciseResults[0].templateExerciseId],
  ] as const) {
    data.sessions.push({ ...data.sessions[0], id, startedAt: `${time}T10:00:00.000Z`, status });
    data.exerciseResults.push({
      ...data.exerciseResults[0],
      id,
      sessionId: id,
      templateExerciseId: identity,
    });
    data.setResults.push({
      ...data.setResults[0],
      id,
      sessionId: id,
      exerciseResultId: id,
      rawEntry: '99x9',
    });
  }
  expect(previousSets(data, current, data.exerciseResults[0])).toEqual({ 0: '75x8' });
  expect(
    previousSets(data, current, { ...data.exerciseResults[0], templateExerciseId: 'unmatched' }),
  ).toEqual({ 0: '99x9' });
});
it('does not backfill a missing set index from older sessions', () => {
  const data = fixture();
  const recent = { ...data.sessions[0], id: 'recent', startedAt: '2026-12-11T10:00:00.000Z' };
  data.sessions.push(recent);
  data.exerciseResults.push({ ...data.exerciseResults[0], id: 'recent', sessionId: 'recent' });
  const current = { ...recent, id: 'current', startedAt: '2026-12-12T10:00:00.000Z' };
  expect(previousSets(data, current, data.exerciseResults[0])).toEqual({});
});
it('groups local days, months, previous years, and year boundaries', () => {
  const now = new Date(2026, 0, 1, 13);
  expect(dateGroup(new Date(2026, 0, 1, 5).toISOString(), now)).toBe('Today');
  expect(dateGroup(new Date(2025, 11, 31, 13).toISOString(), now)).toBe('Yesterday');
  expect(dateGroup(new Date(2025, 10, 20).toISOString(), now)).toBe('November 2025');
  expect(dateGroup(new Date(2026, 0, 2).toISOString(), new Date(2026, 5, 1))).toBe('January');
});
