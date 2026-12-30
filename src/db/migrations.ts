// Version 1 is the initial public schema. Future versions must append an explicit
// version().stores().upgrade() step; never recreate the database during an update.
export const SCHEMA_VERSION = 3;
export const versionOneStores = {
  templates: 'id, lastUsedAt', // IndexedDB cannot index booleans; archived filtering is in memory.
  templateExercises: 'id, templateId',
  sessions: 'id, startedAt, status, templateId',
  exerciseResults: 'id, sessionId, templateExerciseId, normalizedNameSnapshot',
  setResults: 'id, sessionId, exerciseResultId, &[exerciseResultId+setIndex]',
};
export const versionThreeStores = {
  ...versionOneStores,
  measurements: 'id, sessionId, normalizedName, &[sessionId+trackerIndex+readingIndex]',
};
