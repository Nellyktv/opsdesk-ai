import { BookOpen, Bell, ClipboardList, CloudUpload, LayoutDashboard } from 'lucide-react';
import type { Viewer } from '../shared/viewer';
import { accounts } from '@opsdesk/shared';

const ROUTES = [
  { id: 'runs', Icon: LayoutDashboard },
  { id: 'cases', Icon: ClipboardList },
  { id: 'imports', Icon: CloudUpload },
  { id: 'knowledge', Icon: BookOpen },
  { id: 'notices', Icon: Bell },
] as const;
export const allowed = (user: Viewer) =>
  ROUTES.filter(({ id }) =>
    user === 'guest'
      ? ['runs', 'cases', 'knowledge'].includes(id)
      : (id !== 'imports' || user === 'accountant') && (id !== 'notices' || !accounts[user].team),
  );
