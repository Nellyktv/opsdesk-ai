import { showcase } from '../shared/viewer';
export const routePaths = {
  runs: '#/runs',
  cases: '#/cases',
  imports: '#/imports',
  knowledge: '#/knowledge',
  notices: '#/notices',
  case: '#/case/',
};
export type Page = Exclude<keyof typeof routePaths, 'case'>;
export const readRoute = () => {
  const link = location.hash;
  const page =
    (Object.keys(routePaths) as Page[]).find((key) => routePaths[key] === link) ?? 'runs';
  return {
    page,
    ticket: !showcase && link.startsWith(routePaths.case) ? link.slice(routePaths.case.length) : '',
  };
};
