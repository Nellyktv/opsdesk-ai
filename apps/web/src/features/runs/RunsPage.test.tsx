import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { Detail } from '@opsdesk/shared';
import { RunSummary } from './components/RunSummary';
import { money, versionName } from '../../shared/utils/display';
import { allowed } from '../../routes/AllRoutes';

const run: Detail = {
  id: 'test',
  profile: 'shop',
  start: '2026-12-01',
  end: '2026-12-14',
  version: 2,
  active: true,
  totals: { expected: 300, paid: 200, difference: -100, up: 0, down: -100, count: 1 },
  removed: [],
  rows: [
    { id: 'D-01', status: 'missing', expected: 100, paid: 0, difference: -100, ticket: null },
    { id: 'D-02', status: 'matched', expected: 200, paid: 200, difference: 0, ticket: null },
  ],
};
const draw = (data: Detail, onlyIssues = false) =>
  renderToStaticMarkup(
    <RunSummary
      run={data}
      tasks={false}
      onlyIssues={onlyIssues}
      onToggle={vi.fn()}
      onOpen={vi.fn()}
    />,
  );
it('shows discrepancy types as a separate filter', () => {
  const html = draw(run);
  expect(html).toContain('aria-label="Тип расхождения"');
  for (const id of ['short', 'extra', 'missing']) expect(html).toContain('value="' + id + '"');
});
it('hides matching rows while keeping the original totals', () => {
  const html = draw(run, true);
  expect(html).toContain('D-01');
  expect(html).not.toContain('D-02');
  expect(html).toContain(money(300));
});
it('does not show summary metrics when access is scoped to an executor', () => {
  expect(draw({ ...run, totals: null })).not.toContain('data-kind="expected"');
});
it('distinguishes an archive version from the active one', () => {
  expect(versionName({ ...run, active: false })).toContain('v2 · Архив');
  expect(versionName(run)).not.toContain('Архив');
});
it.each(['finance1', 'finance2', 'operations1'] as const)(
  'limits %s navigation to assigned work and guides',
  (user) => {
    expect(allowed(user).map((item) => item.id)).toEqual(['runs', 'cases', 'knowledge']);
  },
);
it('shows imports only to the accountant', () => {
  expect(allowed('accountant').map((item) => item.id)).toContain('imports');
  expect(allowed('director').map((item) => item.id)).not.toContain('imports');
});
it.each([
  [1, '0,01₽'],
  [-1, '-0,01₽'],
  [100, '1₽'],
  [Number.MAX_SAFE_INTEGER, '90071992547409,91₽'],
  [-9007199254740985, '-90071992547409,85₽'],
] as const)('renders %s kopecks exactly', (value, label) => {
  expect(money(value).replace(/\s/gu, '')).toBe(label);
});

it('offers a reset for a filtered view and announces the result count', () => {
  const html = draw(run, true);
  expect(html).toContain('Сбросить фильтры');
  expect(html).toContain('aria-live="polite"');
  expect(draw(run)).not.toContain('Сбросить фильтры');
});

it('provides actual header text for the last column', () => {
  expect(draw(run)).toContain('>Открыть</span>');
});
