import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { db, readDataset } from '../db/database';
import { fixture } from '../test/fixtures';
import { replaceBackup } from '../services/backupService';
import { Workout } from './Workout';
import { History } from './History';
import { TemplateEditor } from './Templates';
import { useState } from 'react';
import type { Dataset } from '../db/schema';
beforeEach(async () => {
  await db.open();
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
});
async function seed() {
  await replaceBackup({ ...fixture(), schemaVersion: 1, exportedAt: new Date().toISOString() });
}
it('progressively reveals and focuses the next field without saving ghost text', async () => {
  await seed();
  const data = fixture();
  const session = {
    ...data.sessions[0],
    id: crypto.randomUUID(),
    startedAt: '2026-12-12T10:00:00.000Z',
    status: 'draft' as const,
    finishedAt: null,
  };
  await db.sessions.add(session);
  await db.exerciseResults.add({
    ...data.exerciseResults[0],
    id: 'new-exercise',
    sessionId: session.id,
  });
  const initial = await readDataset();
  const dirty = vi.fn();
  function Harness() {
    const [data, setData] = useState<Dataset>(initial);
    return (
      <Workout
        data={data}
        session={session}
        back={vi.fn()}
        home={vi.fn()}
        refresh={async () => setData(await readDataset())}
        report={vi.fn()}
        ask={vi.fn()}
        dirty={dirty}
      />
    );
  }
  render(<Harness />);
  const user = userEvent.setup();
  const first = screen.getByRole('textbox', { name: 'Bench, set 1' });
  expect(first).toHaveAttribute('placeholder', '75x8');
  expect(first).toHaveValue('');
  expect(screen.queryByRole('textbox', { name: 'Bench, set 2' })).toBeNull();
  await user.click(first);
  expect(await db.setResults.count()).toBe(1);
  await user.type(first, '77.5x9{Enter}');
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Bench, set 2' })).toHaveFocus());
  expect(await db.setResults.where('sessionId').equals(session.id).count()).toBe(1);
  expect(first).toHaveValue('77.5x9');
});
it('reports the correct incomplete count and does not change finishedAt while editing', async () => {
  const data = fixture();
  const ask = vi.fn();
  const session = { ...data.sessions[0], status: 'draft' as const, finishedAt: null };
  render(
    <Workout
      data={data}
      session={session}
      back={vi.fn()}
      home={vi.fn()}
      refresh={vi.fn()}
      report={vi.fn()}
      ask={ask}
      dirty={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(ask.mock.calls[0][0].title).toBe('Finish with 2 sets unfilled?');
});
it('template errors name the bad line and disable Save', async () => {
  render(<TemplateEditor back={vi.fn()} saved={vi.fn()} refresh={vi.fn()} report={vi.fn()} />);
  await userEvent.type(screen.getByRole('textbox'), 'Day{Enter}Bench 0 sets');
  expect(screen.getByRole('alert')).toHaveTextContent('Line 2');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
});
it('flushes valid existing template changes when leaving before debounce', async () => {
  await seed();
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
  const text = screen.getByRole('textbox');
  await userEvent.clear(text);
  await userEvent.type(text, 'Day{Enter}Bench 4 sets');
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
it('keeps later set positions when deleting a middle set', async () => {
  await seed();
  const original = fixture().setResults[0];
  await db.setResults.bulkAdd(
    [1, 2].map((index) => ({ ...original, id: crypto.randomUUID(), setIndex: index })),
  );
  const data = await readDataset();
  const session = data.sessions[0];
  function Harness() {
    const [snapshot, setData] = useState(data);
    return (
      <Workout
        data={snapshot}
        session={session}
        back={vi.fn()}
        home={vi.fn()}
        refresh={async () => setData(await readDataset())}
        report={vi.fn()}
        ask={vi.fn()}
        dirty={vi.fn()}
      />
    );
  }
  render(<Harness />);
  await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
  await userEvent.click(screen.getByRole('button', { name: 'Delete Bench set 2' }));
  expect(screen.getByRole('textbox', { name: 'Bench, set 2' })).toHaveValue('');
  expect(screen.getByRole('textbox', { name: 'Bench, set 3' })).toHaveValue('75x8');
  expect((await db.setResults.toArray()).map((s) => s.setIndex).sort()).toEqual([0, 2]);
});
