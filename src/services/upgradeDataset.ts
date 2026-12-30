import type { Dataset } from '../db/schema';
import { noteRecords } from './noteRecords';
import { parseTemplate, reconcileExercises } from './templateParser';
import { parseWorkoutNote, renderWorkoutNote } from './workoutNote';

// Rebuild only derived records. Original note/template text, identities, and
// timestamps stay intact when older backups or databases gain tracker support.
export function upgradeDataset(data: Dataset): Dataset {
  const result: Dataset = {
    ...data,
    exerciseResults: [],
    setResults: [],
    measurements: [],
    sessions: data.sessions.map((session) => ({ ...session })),
    templateExercises: data.templates.flatMap((template) =>
      reconcileExercises(
        template.id,
        parseTemplate(template.rawText).exercises,
        data.templateExercises.filter((exercise) => exercise.templateId === template.id),
      ),
    ),
  };
  for (const session of result.sessions) {
    const exercises = data.exerciseResults.filter((exercise) => exercise.sessionId === session.id);
    const sets = data.setResults.filter((set) => set.sessionId === session.id);
    if (session.noteText === undefined) {
      const reconstructed = renderWorkoutNote(session, exercises, sets);
      if (!parseWorkoutNote(reconstructed).trackers.length) {
        result.exerciseResults.push(...exercises);
        result.setResults.push(...sets);
        continue;
      }
      session.noteText = reconstructed;
    }
    const records = noteRecords(
      session,
      session.noteText,
      exercises,
      sets,
      [],
      session.finishedAt ?? session.startedAt,
    );
    result.exerciseResults.push(...records.exercises);
    result.setResults.push(...records.sets);
    result.measurements.push(...records.measurements);
  }
  return result;
}
