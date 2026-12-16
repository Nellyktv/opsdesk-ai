import type { Account } from '@opsdesk/shared';

export type Viewer = Account | 'guest';
export const showcase =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1';
