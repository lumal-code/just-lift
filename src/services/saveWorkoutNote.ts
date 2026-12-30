import { db } from '../db/database';
import { noteRecords } from './noteRecords';

export async function saveWorkoutNote(sessionId: string, text: string) {
  await db.transaction(
    'rw',
    db.sessions,
    db.exerciseResults,
    db.setResults,
    db.measurements,
    async () => {
      const session = await db.sessions.get(sessionId);
      if (!session) throw new Error('This workout is no longer available.');
      const records = noteRecords(
        session,
        text,
        await db.exerciseResults.where('sessionId').equals(sessionId).toArray(),
        await db.setResults.where('sessionId').equals(sessionId).toArray(),
        await db.measurements.where('sessionId').equals(sessionId).toArray(),
        new Date().toISOString(),
      );
      const reopen = session.status === 'completed' && records.changedSets;
      await db.sessions.update(sessionId, {
        noteText: text,
        titleSnapshot: records.parsed.title,
        ...(reopen ? { status: 'draft' as const, finishedAt: null } : {}),
      });
      await db.setResults.where('sessionId').equals(sessionId).delete();
      await db.exerciseResults.where('sessionId').equals(sessionId).delete();
      await db.measurements.where('sessionId').equals(sessionId).delete();
      await db.exerciseResults.bulkPut(records.exercises);
      await db.setResults.bulkPut(records.sets);
      await db.measurements.bulkPut(records.measurements);
    },
  );
}
