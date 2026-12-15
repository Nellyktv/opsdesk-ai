import { BookOpen, Bell, ClipboardList, CloudUpload, LayoutDashboard } from 'lucide-react';
import { accounts, type Account } from '@opsdesk/shared';

const ROUTES = [
  { id: 'runs', Icon: LayoutDashboard },
  { id: 'cases', Icon: ClipboardList },
  { id: 'imports', Icon: CloudUpload },
  { id: 'knowledge', Icon: BookOpen },
  { id: 'notices', Icon: Bell },
] as const;
export const allowed = (user: Account) =>
  ROUTES.filter(
    ({ id }) =>
      (id !== 'imports' || user === 'accountant') && (id !== 'notices' || !accounts[user].team),
  );
