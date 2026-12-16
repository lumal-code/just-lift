import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { db, readDataset } from '../db/database';
import { fixture } from '../test/fixtures';
import { replaceBackup } from '../services/backupService';
import { startSession } from '../services/workouts';
import { Workout } from './Workout';
import { History } from './History';
import { TemplateEditor } from './Templates';
beforeEach(async () => {
  await replaceBackup({ ...fixture(), schemaVersion: 1, exportedAt: new Date().toISOString() });
});
it('uses one textarea and never saves a visible ghost as entered text', async () => {
  const session = await startSession(fixture().templates[0]);
  const data = await readDataset();
  render(
    <Workout
      data={data}
      session={session}
      back={vi.fn()}
      home={vi.fn()}
      refresh={vi.fn()}
      report={vi.fn()}
      dirty={vi.fn()}
    />,
  );
  const note = screen.getByRole('textbox', { name: 'Workout note' });
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  expect(note).not.toHaveValue(expect.stringContaining('75x8'));
  expect(screen.getByText('75x8')).toHaveClass('note-ghost');
  await userEvent.click(note);
  expect(await db.setResults.where('sessionId').equals(session.id).count()).toBe(0);
  fireEvent.change(note, { target: { value: 'Upper Day\nBench 3\n80x8\nCurl\n15\n' } });
  await waitFor(async () =>
    expect(await db.setResults.where('sessionId').equals(session.id).count()).toBe(2),
  );
  expect(note).toHaveFocus();
  const sets = await db.setResults.where('sessionId').equals(session.id).toArray();
  expect(sets.map((s) => s.rawEntry).sort()).toEqual(['0x15', '80x8']);
});
it('saves edits to labels and latest text on Done without changing the completion date', async () => {
  const data = await readDataset();
  const home = vi.fn();
  const report = vi.fn();
  render(
    <Workout
      data={data}
      session={data.sessions[0]}
      back={vi.fn()}
      home={home}
      refresh={vi.fn()}
      report={report}
      dirty={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'Renamed day\nIncline db bench 2\n15' },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(home).toHaveBeenCalled());
  expect(report).not.toHaveBeenCalled();
  expect(await db.sessions.get(data.sessions[0].id)).toMatchObject({
    titleSnapshot: 'Renamed day',
    noteText: 'Renamed day\nIncline db bench 2\n15',
    finishedAt: data.sessions[0].finishedAt,
  });
  expect((await db.exerciseResults.toArray())[0]).toMatchObject({
    id: data.exerciseResults[0].id,
    templateExerciseId: data.exerciseResults[0].templateExerciseId,
    displayNameSnapshot: 'Incline db bench',
  });
});
it('accepts optional counts and plain exercise names in the template editor', async () => {
  render(<TemplateEditor back={vi.fn()} saved={vi.fn()} refresh={vi.fn()} report={vi.fn()} />);
  await userEvent.type(screen.getByRole('textbox'), 'Day{Enter}Incline db bench 2{Enter}Pull up');
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(screen.queryByRole('alert')).toBeNull();
});
it('flushes valid existing template changes when leaving before debounce', async () => {
  const report = vi.fn();
  const view = render(
    <TemplateEditor
      template={fixture().templates[0]}
      back={vi.fn()}
      saved={vi.fn()}
      refresh={async () => {}}
      report={report}
    />,
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Day\nBench 4' } });
  view.unmount();
  await waitFor(async () =>
    expect((await db.templates.get(fixture().templates[0].id))?.title).toBe('Day'),
  );
  expect(report).not.toHaveBeenCalled();
});
it('searches by title, exercise, and set entry', async () => {
  render(
    <History
      data={fixture()}
      open={vi.fn()}
      compose={vi.fn()}
      settings={vi.fn()}
      remove={vi.fn()}
    />,
  );
  const input = screen.getByRole('searchbox');
  for (const text of ['Upper', 'bench', '75x8']) {
    await userEvent.clear(input);
    await userEvent.type(input, text);
    expect(screen.getByText('Upper Day')).toBeVisible();
  }
  await userEvent.clear(input);
  await userEvent.type(input, 'missing');
  expect(screen.getByText('No workouts found')).toBeVisible();
});
