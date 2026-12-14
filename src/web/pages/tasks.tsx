import { useEffect, useId, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  CalendarClock,
  ChevronDown,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleSlash,
  Clock,
  Globe2,
  Hourglass,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  MessageSquare,
} from '../components/icons';
import type {
  Activity,
  Schedule,
  Task,
  TaskDetail,
  WorkspaceCommand,
} from '../../shared/contracts';
import { taskHeadline, taskLabels } from '../../shared/task-status';
import { InlineName } from '../components/inline-name';
import { WorkspaceCommandDialog, WorkspaceCommandLine } from '../components/workspace-command';
import { pageDataCache } from '../lib/page-data-cache';
import { api } from '../lib/api';
import { PageTitle } from '../components/page-title';
import { NewPlan, PlanToast, ScheduleTask } from '../components/plan-controls';
import { Button, Loading, Notice } from '../components/ui';
import { MessageText } from '../components/message';
import { usePageData } from '../hooks/use-page-data';
import { captureAnalytics } from '../lib/analytics';
import { formatDateTime, useDateFormat } from '../lib/date-format';
import { post, errorMessage } from '../lib/api';
import { ScheduleRow } from './schedule';
import { ScheduleIdeas } from '../components/schedule-ideas';
import { platform, uiText } from '../lib/platform';
import { WorkModel } from '../components/model-choices';

const icons = {
  queued: Clock,
  failed: CircleAlert,
  working: LoaderCircle,
  needs_you: MessageCircle,
  waiting: Hourglass,
  scheduled: CalendarClock,
  done: CircleCheck,
  cancelled: CircleSlash,
};
const closed = (task: Task) => task.status === 'done' || task.status === 'cancelled';
const showMessage = (messageId: string) =>
  window.dispatchEvent(new window.CustomEvent('nod:focus-message', { detail: { messageId } }));

function TaskActivity({ id }: { id: string }) {
  const data = usePageData<TaskDetail>(`/api/tasks/${id}`);
  if (data.error) return <Notice>Could not load activity. {data.error}</Notice>;
  const rows: Array<TaskDetail['events'][number] & { count: number }> = [];
  for (const event of data.data?.events ?? []) {
    const last = rows.at(-1);
    if (
      last &&
      event.type !== 'message' &&
      event.type !== 'step' &&
      last.type === event.type &&
      last.summary === event.summary &&
      last.site === event.site &&
      last.parentRunId === event.parentRunId
    )
      last.count++;
    else rows.push({ ...event, count: 1 });
  }
  return (
    <ol className="task-activity" role="list">
      {rows.map((event) => (
        <li
          key={event.id}
          data-kind={event.type === 'message' || event.type === 'step' ? event.type : 'tool'}
          data-helper={Boolean(event.parentRunId)}
        >
          {event.type === 'message' || event.type === 'step' ? (
            <Markdown allowedElements={[]} unwrapDisallowed>
              {event.summary}
            </Markdown>
          ) : (
            <span>
              {event.type === 'tool_failed' && (
                <CircleAlert
                  size={14}
                  aria-label={uiText('Failed', '失败')}
                  className="task-activity-failed"
                />
              )}
              {event.parentRunId ? 'Helper · ' : ''}
              {event.summary}
              {event.site ? ` · ${event.site}` : ''}
              {event.count > 1 ? ` ×${event.count}` : ''}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function TaskCommands({ id }: { id: string }) {
  const data = usePageData<{ commands: WorkspaceCommand[] }>(`/api/tasks/${id}/commands`);
  const commands = data.data?.commands ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <section className="task-commands" aria-label={uiText('Workspace commands', '工作区命令')}>
      <p className="task-commands-where">
        <LockKeyhole size={14} aria-hidden="true" />
        Nod runs these in its isolated workspace. You can view them here.
      </p>
      {data.error ? (
        <Notice>{data.error}</Notice>
      ) : !data.data ? (
        <Loading label="Loading commands…" />
      ) : !commands.length ? (
        <p className="task-preview-meta">No commands yet.</p>
      ) : (
        <ol role="list">
          {commands.map((command) => (
            <li
              key={command.id}
              className={
                command.state === 'failed' || (command.exitCode !== null && command.exitCode !== 0)
                  ? 'is-failed'
                  : undefined
              }
            >
              {command.helper && <small>Helper</small>}
              <WorkspaceCommandLine command={command} onOpen={() => setSelected(command.id)} />
            </li>
          ))}
        </ol>
      )}
      {selected && <WorkspaceCommandDialog id={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}

export function TaskCard({ task }: { task: Task }) {
  const headingId = useId();
  const [expanded, setExpanded] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [showCommands, setShowCommands] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState('');
  const format = useDateFormat();
  const Icon = icons[task.status];
  const when = (value: string) => formatDateTime(value, format, { weekday: true });
  const steps = task.steps ?? [];
  const completed =
    task.status === 'done' ? steps.length : Math.min(task.stepIndex ?? 0, steps.length);
  const state = (index: number) =>
    task.status === 'done' || index < completed
      ? 'done'
      : !closed(task) && index === (task.stepIndex ?? 0)
        ? 'current'
        : 'todo';
  const chevron = <ChevronDown size={16} aria-hidden="true" className="task-preview-chevron" />;
  const handoffMessage = task.browserHandoff ? task.questionMessageId : null;
  const startMessage =
    task.status === 'done'
      ? (task.finishMessageId ?? task.messageId)
      : (task.questionMessageId ?? task.messageId);
  const line =
    expanded && task.status === 'needs_you'
      ? task.now || 'Waiting for your answer'
      : taskHeadline(task);
  return (
    <article className="task-preview" data-status={task.status} aria-labelledby={headingId}>
      <h2 className="task-preview-heading">
        <button
          type="button"
          className="task-preview-head"
          aria-expanded={expanded}
          aria-controls={`${headingId}-body`}
          onClick={() => {
            if (!expanded) captureAnalytics('task_action', { action: 'expand' });
            setExpanded(!expanded);
          }}
        >
          <span className="task-preview-top">
            <span className="task-preview-title" id={headingId}>
              {task.title}
            </span>
            <span className="task-status" data-status={task.status}>
              <Icon
                size={16}
                aria-hidden="true"
                className={task.status === 'working' ? 'spin' : undefined}
              />
              {taskLabels[task.status]}
            </span>
            {chevron}
          </span>
          <span className="task-preview-line">
            <Markdown allowedElements={[]} unwrapDisallowed>
              {line}
            </Markdown>
          </span>
        </button>
      </h2>
      <div
        className="task-preview-disclosure"
        id={`${headingId}-body`}
        data-open={expanded}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="task-preview-clip">
          <div className="task-preview-body">
            <InlineName
              value={task.title}
              label="task title"
              save={async (title) => {
                await api(`/api/tasks/${task.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({ title }),
                });
                await pageDataCache.refresh('/api/tasks', true);
              }}
            />
            {task.status === 'needs_you' && task.question && (
              <div className="task-preview-question">
                <MessageText text={task.question} />
              </div>
            )}
            {closed(task) && task.result && (
              <div className="task-preview-result">
                <MessageText text={task.result} />
              </div>
            )}
            {steps.length > 0 && (
              <ol className="task-preview-steps">
                {steps.map((step, index) => {
                  const progress = state(index);
                  const StepIcon =
                    progress === 'done' ? CircleCheck : progress === 'current' ? Icon : Circle;
                  return (
                    <li
                      key={index}
                      data-state={progress}
                      aria-current={progress === 'current' ? 'step' : undefined}
                    >
                      <StepIcon
                        size={16}
                        aria-hidden="true"
                        className={
                          progress === 'current' && task.status === 'working' ? 'spin' : undefined
                        }
                      />
                      <span>{step}</span>
                    </li>
                  );
                })}
              </ol>
            )}
            <p className="task-preview-meta">
              <Clock size={16} aria-hidden="true" />
              <span>
                {task.closedAt
                  ? `${task.status === 'cancelled' ? uiText('Stopped', '已停止') : uiText('Finished', '已完成')} ${formatDateTime(task.closedAt, format)}`
                  : `Started ${formatDateTime(task.createdAt, format)}`}
              </span>
            </p>
            {!closed(task) && (task.waitingFor.length > 0 || task.nextCheck || task.doneWhen) && (
              <ul className="task-facts">
                {task.waitingFor.map((wait) => (
                  <li key={`${wait.who}:${wait.via}`}>
                    <span>Waiting on</span>
                    {wait.who} · {wait.via}
                  </li>
                ))}
                {task.nextCheck && (
                  <li>
                    <span>Next check</span>
                    {when(task.nextCheck)}
                  </li>
                )}
                {task.doneWhen && (
                  <li>
                    <span>Done when</span>
                    {task.doneWhen}
                  </li>
                )}
              </ul>
            )}
            {!platform && !closed(task) && task.work && <WorkModel task={task} />}
            {(task.revision ?? 0) > (task.appliedRevision ?? 0) && !closed(task) && (
              <p className="task-preview-meta">Owner update queued</p>
            )}
            <div className="task-preview-actions">
              {handoffMessage ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    captureAnalytics('task_action', { action: 'open_browser' });
                    showMessage(handoffMessage);
                  }}
                >
                  <Globe2 size={16} aria-hidden="true" />
                  {uiText('Open browser', '打开浏览器')}
                </Button>
              ) : (
                startMessage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      captureAnalytics('task_action', { action: 'show_in_chat' });
                      showMessage(startMessage);
                    }}
                  >
                    <MessageSquare size={16} aria-hidden="true" />
                    {uiText('Show in chat', '在聊天中查看')}
                  </Button>
                )
              )}
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showActivity}
                onClick={() => {
                  if (!showActivity) captureAnalytics('task_action', { action: 'show_activity' });
                  setShowActivity(!showActivity);
                }}
              >
                {showActivity
                  ? uiText('Hide activity', '隐藏活动')
                  : uiText('Show activity', '显示活动')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showCommands}
                onClick={() => {
                  if (!showCommands) captureAnalytics('task_action', { action: 'show_commands' });
                  setShowCommands(!showCommands);
                }}
              >
                {showCommands
                  ? uiText('Hide commands', '隐藏命令')
                  : uiText('Show commands', '显示命令')}
              </Button>
              {!closed(task) && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={stopping}
                  onClick={async () => {
                    captureAnalytics('task_action', { action: 'stop' });
                    setStopping(true);
                    setError('');
                    try {
                      await post(`/api/tasks/${task.id}/stop`);
                    } catch (cause) {
                      setError(errorMessage(cause));
                    } finally {
                      setStopping(false);
                    }
                  }}
                >
                  {stopping
                    ? uiText('Stopping…', '正在停止…')
                    : uiText('Stop this task', '停止任务')}
                </Button>
              )}
            </div>
            {error && <Notice>{error}</Notice>}
            {showActivity && <TaskActivity id={task.id} />}
            {showCommands && <TaskCommands id={task.id} />}
            {task.status === 'done' && <ScheduleTask taskId={task.id} />}
          </div>
        </div>
      </div>
    </article>
  );
}

function LoadError({
  what,
  error,
  refreshing,
  retry,
}: {
  what: string;
  error: string;
  refreshing: boolean;
  retry(): Promise<unknown>;
}) {
  return (
    <Notice>
      Could not load {what}. {error}{' '}
      <Button variant="ghost" size="sm" disabled={refreshing} onClick={() => void retry()}>
        {refreshing ? uiText('Retrying…', '正在重试…') : uiText('Try again', '重试')}
      </Button>
    </Notice>
  );
}

function Pending({ label }: { label: string }) {
  return (
    <div role="status">
      <Loading label={label} />
    </div>
  );
}

export function Scheduled({
  onAsk,
  activity = [],
}: {
  onAsk(text: string): void;
  activity?: Activity[];
}) {
  const schedules = usePageData<Schedule[]>('/api/schedules');
  const tasks = usePageData<Task[]>('/api/tasks');
  const finished = (tasks.data ?? []).filter(closed);
  const running = new Set(activity.flatMap((item) => (item.taskId ? [item.taskId] : [])));
  const open = (tasks.data ?? []).filter(
    (task) =>
      !closed(task) &&
      !(
        task.messageId &&
        (task.status === 'queued' || task.status === 'working' || running.has(task.id))
      ),
  );
  const upcoming = (schedules.data ?? [])
    .filter((schedule) => schedule.enabled && schedule.nextRun)
    .sort((a, b) => a.nextRun!.localeCompare(b.nextRun!) || a.id.localeCompare(b.id));
  const inactive = (schedules.data ?? []).filter((schedule) => !upcoming.includes(schedule));
  const inactiveGroup = useRef<HTMLDetailsElement>(null);
  const showInactiveByDefault = upcoming.length === 0;
  const hasActiveInactiveSchedule = inactive.some(
    (schedule) => schedule.activeRun || activity.some((item) => item.scheduleId === schedule.id),
  );
  useEffect(() => {
    if (hasActiveInactiveSchedule && inactiveGroup.current) inactiveGroup.current.open = true;
  }, [hasActiveInactiveSchedule, showInactiveByDefault]);
  const empty = Boolean(schedules.data && !schedules.data.length);
  return (
    <div className="content-page secondary-page tasks-page">
      <PlanToast />
      <header className="page-heading secondary-heading">
        <PageTitle path="/tasks" />
        <div className="secondary-heading-actions">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onAsk(uiText('Show my rules', '查看我的规则'))}
          >
            {uiText('Rules', '规则')}
          </Button>
          {!empty && <NewPlan onAsk={onAsk} />}
        </div>
      </header>
      <p className="schedule-computer-note">
        {uiText(
          "Scheduled tasks don't run while your computer is off or asleep.",
          '本地演示期间，电脑关机或睡眠时定时任务无法运行。',
        )}
      </p>
      {schedules.error && (
        <LoadError
          what="schedules"
          error={schedules.error}
          refreshing={schedules.refreshing}
          retry={schedules.refresh}
        />
      )}
      {tasks.error && (
        <LoadError
          what="tasks"
          error={tasks.error}
          refreshing={tasks.refreshing}
          retry={tasks.refresh}
        />
      )}
      {!schedules.data ? (
        schedules.loading && <Pending label={uiText('Loading schedules…', '正在加载定时任务…')} />
      ) : (
        <>
          {upcoming.length ? (
            <div className="schedule-list">
              {upcoming.map((schedule) => (
                <ScheduleRow
                  key={schedule.id}
                  schedule={schedule}
                  activity={activity}
                  onAsk={onAsk}
                />
              ))}
            </div>
          ) : empty ? (
            <section className="schedule-empty" aria-labelledby="schedule-empty-title">
              <span className="schedule-empty-icon" aria-hidden="true">
                <CalendarClock size={18} />
              </span>
              <div className="schedule-empty-text">
                <h2 id="schedule-empty-title">
                  {uiText('Create your first schedule', '创建第一个定时任务')}
                </h2>
                <p>
                  {uiText(
                    'Set up a reminder, a regular summary or a check-in. Nod will help you work out what to do and when.',
                    '设置提醒、定期总结或例行检查，助手会帮你确定内容和时间。',
                  )}
                </p>
              </div>
              <NewPlan onAsk={onAsk} />
            </section>
          ) : (
            <p className="muted">{uiText('No upcoming schedules.', '暂无即将执行的定时任务。')}</p>
          )}
          {inactive.length > 0 && (
            <details className="schedule-inactive" ref={inactiveGroup} open={showInactiveByDefault}>
              <summary>
                {uiText('Inactive', '已结束或暂停')} <span>{inactive.length}</span>
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <div className="schedule-list">
                {inactive.map((schedule) => (
                  <ScheduleRow
                    key={schedule.id}
                    schedule={schedule}
                    activity={activity}
                    onAsk={onAsk}
                  />
                ))}
              </div>
            </details>
          )}
        </>
      )}
      {open.length > 0 && (
        <div className="saved-plan-list open-task-list">
          {open.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </div>
      )}
      {finished.length > 0 && (
        <details className="schedule-inactive">
          <summary>
            {uiText('Finished', '已完成')} <span>{finished.length}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="saved-plan-list">
            {finished.map((task) => (
              <TaskCard key={task.id} task={task} />
            ))}
          </div>
        </details>
      )}
      {schedules.data && <ScheduleIdeas first={empty} onAsk={onAsk} />}
    </div>
  );
}
