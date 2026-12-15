import { ArrowDownToLine, ClipboardCheck, Scale, Wallet } from 'lucide-react';
export const METRICS = [
  { key: 'expected', Icon: Wallet },
  { key: 'paid', Icon: ArrowDownToLine },
  { key: 'difference', Icon: Scale },
  { key: 'count', Icon: ClipboardCheck },
] as const;
export const COLUMNS = ['id', 'expected', 'paid', 'difference', 'status', 'state'] as const;
export const PAGE_SIZE = 25;
