import { KOPECKS_PER_RUBLE, type Version } from '@opsdesk/shared';
import t from '../i18n/ru.json';
const RUB = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const FRACTION_DIGITS = String(KOPECKS_PER_RUBLE).length - 1;
// Передаём десятичную запись без округления дробной части через Number.
export const money = (value: number) =>
  RUB.format(`${value}e-${FRACTION_DIGITS}` as Intl.StringNumericLiteral);
export const date = (iso: string) => iso.split('-').reverse().join('.');
export const versionName = (run: Version) =>
  [
    t[run.profile],
    date(run.start) + ' – ' + date(run.end),
    'v' + run.version,
    run.active ? '' : t.archive,
  ]
    .filter(Boolean)
    .join(' · ');
