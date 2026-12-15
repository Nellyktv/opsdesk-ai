import type { Failure } from '@opsdesk/shared';

export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly issues?: Failure['issues'],
  ) {
    super(code);
  }
}
export const missing = () => new Problem(404, 'NOT_FOUND');
export const forbidden = () => new Problem(403, 'FORBIDDEN');
export const stale = () => new Problem(409, 'STALE');
