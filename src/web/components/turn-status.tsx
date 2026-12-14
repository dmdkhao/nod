import { uiText } from '../lib/platform';
import { CircleCheck, CircleDashed, LoaderCircle, MessageCircle, CircleAlert } from './icons';
import type { TurnStatus } from '../../shared/contracts';

export const statusLabels: Record<TurnStatus, string> = {
  queued: uiText('Queued', '排队中'),
  running: uiText('Working', '执行中'),
  waiting: uiText('Needs your input', '等待你确认'),
  succeeded: uiText('Done', '已完成'),
  failed: uiText('Could not finish', '未能完成'),
  cancelled: uiText('Stopped', '已停止'),
};

export function StatusIcon({ status }: { status: TurnStatus }) {
  if (status === 'running') return <LoaderCircle size={16} className="spin" aria-hidden="true" />;
  if (status === 'waiting') return <MessageCircle size={16} aria-hidden="true" />;
  if (status === 'succeeded') return <CircleCheck size={16} aria-hidden="true" />;
  if (status === 'failed') return <CircleAlert size={16} aria-hidden="true" />;
  return <CircleDashed size={16} aria-hidden="true" />;
}
