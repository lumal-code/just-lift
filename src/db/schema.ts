export interface WorkoutTemplate {
  id: string;
  title: string;
  rawText: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
  isArchived: boolean;
}
export interface TemplateExercise {
  id: string;
  templateId: string;
  displayName: string;
  normalizedName: string;
  setCount: number;
  orderIndex: number;
}
export interface WorkoutSession {
  id: string;
  templateId: string | null;
  titleSnapshot: string;
  templateTextSnapshot: string;
  startedAt: string;
  finishedAt: string | null;
  status: 'draft' | 'completed';
  noteText?: string;
}
export interface ExerciseResult {
  id: string;
  sessionId: string;
  templateExerciseId: string | null;
  displayNameSnapshot: string;
  normalizedNameSnapshot: string;
  plannedSetCount: number;
  orderIndex: number;
}
export interface SetResult {
  id: string;
  exerciseResultId: string;
  sessionId: string;
  setIndex: number;
  rawEntry: string;
  weightText: string;
  weightValue: number | null;
  reps: number;
  completedAt: string;
}
export interface Dataset {
  templates: WorkoutTemplate[];
  templateExercises: TemplateExercise[];
  sessions: WorkoutSession[];
  exerciseResults: ExerciseResult[];
  setResults: SetResult[];
  measurements: Measurement[];
}
export interface Measurement {
  id: string;
  sessionId: string;
  name: string;
  normalizedName: string;
  trackerIndex: number;
  readingIndex: number;
  value: number;
  valueText: string;
  unit: string;
  recordedAt: string;
}
export const emptyDataset = (): Dataset => ({
  templates: [],
  templateExercises: [],
  sessions: [],
  exerciseResults: [],
  setResults: [],
  measurements: [],
});
