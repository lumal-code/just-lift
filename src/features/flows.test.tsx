import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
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
it('uses one editable note and never saves a visible ghost as entered text', async () => {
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
  expect(note.textContent).not.toContain('75x8');
  expect(note.querySelector('[data-ghost="75x8"]')).toBeInTheDocument();
  await userEvent.click(note);
  expect(await db.setResults.where('sessionId').equals(session.id).count()).toBe(0);
  note.textContent = 'Upper Day\nBench 3\n80x8\nCurl\n15\n';
  fireEvent.input(note);
  await waitFor(async () =>
    expect(await db.setResults.where('sessionId').equals(session.id).count()).toBe(2),
  );
  expect(note).toHaveFocus();
  const sets = await db.setResults.where('sessionId').equals(session.id).toArray();
  expect(sets.map((s) => s.rawEntry).sort()).toEqual(['0x15', '80x8']);
});
it('saves new set entries and finishes the reopened workout on Done', async () => {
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
  screen.getByRole('textbox').textContent = 'Renamed day\nIncline db bench 2\n15';
  fireEvent.input(screen.getByRole('textbox'));
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(home).toHaveBeenCalled());
  expect(report).not.toHaveBeenCalled();
  expect(await db.sessions.get(data.sessions[0].id)).toMatchObject({
    titleSnapshot: 'Renamed day',
    noteText: 'Renamed day\nIncline db bench 2\n  15',
    finishedAt: expect.any(String),
    status: 'completed',
  });
  expect((await db.exerciseResults.toArray())[0]).toMatchObject({
    id: data.exerciseResults[0].id,
    templateExerciseId: data.exerciseResults[0].templateExerciseId,
    displayNameSnapshot: 'Incline db bench',
  });
});
it('accepts plain exercise names without asking for set counts', async () => {
  render(<TemplateEditor back={vi.fn()} saved={vi.fn()} refresh={vi.fn()} report={vi.fn()} />);
  screen.getByRole('textbox').textContent = 'Day\nIncline db bench\nPull up';
  fireEvent.input(screen.getByRole('textbox'));
  expect(screen.queryByText(/set count/)).toBeNull();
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
  screen.getByRole('textbox').textContent = 'Day\nBench 4';
  fireEvent.input(screen.getByRole('textbox'));
  view.unmount();
  await waitFor(async () =>
    expect((await db.templates.get(fixture().templates[0].id))?.title).toBe('Day'),
  );
  expect(report).not.toHaveBeenCalled();
});
it('separates drafts from completed workouts and offers direct management without search', async () => {
  const data = fixture();
  const draft = {
    ...data.sessions[0],
    id: 'draft',
    status: 'draft' as const,
    finishedAt: null,
    titleSnapshot: 'Current workout',
  };
  data.sessions.push(draft);
  const open = vi.fn();
  const finish = vi.fn().mockResolvedValue(undefined);
  const remove = vi.fn();
  render(
    <History
      data={data}
      open={open}
      compose={vi.fn()}
      settings={vi.fn()}
      remove={remove}
      finish={finish}
    />,
  );
  expect(screen.queryByRole('searchbox')).toBeNull();
  const active = screen.getByRole('region', { name: 'In Progress' });
  expect(active).toHaveTextContent('Current workout');
  expect(active).not.toHaveTextContent('Upper Day');
  await userEvent.click(screen.getByRole('button', { name: /Current workout/ }));
  expect(open).toHaveBeenCalledWith(draft);
  await userEvent.click(screen.getByRole('button', { name: /^Finish$/ }));
  expect(finish).toHaveBeenCalledWith(draft);
  await userEvent.click(within(active).getByRole('button', { name: /^Delete$/ }));
  expect(remove).toHaveBeenCalledWith(draft);
});
