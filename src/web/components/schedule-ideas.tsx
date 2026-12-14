import { uiText } from '../lib/platform';
import { useState } from 'react';
import type { Connection } from '../../shared/contracts';
import { integrationServices } from '../../shared/integrations';
import { usePageData } from '../hooks/use-page-data';
import { ServiceLogo } from './service-logo';

type Idea = { title: string; when: string; app?: string };

const ideas: Idea[] = [
  {
    title: uiText('Remind me to plan my week', '提醒我制定每周计划'),
    when: uiText('Fridays', '每周五'),
  },
  {
    title: uiText('Recap what we worked on this week', '回顾本周完成的工作'),
    when: uiText('Fridays', '每周五'),
  },
  {
    title: uiText('Send me a short news brief on my industry', '给我一份行业新闻简报'),
    when: uiText('Weekdays', '工作日'),
  },
  {
    title: uiText(
      'Watch a product’s price and tell me when it drops',
      '关注商品价格，降价时提醒我',
    ),
    when: uiText('Every day', '每天'),
  },
  {
    title: uiText('Remind me to send my invoices', '提醒我发送发票'),
    when: uiText('Every month', '每月'),
  },
  {
    title: uiText('Check my competitors’ websites for news', '检查竞争对手网站的最新动态'),
    when: uiText('Every week', '每周'),
  },
  {
    title: uiText('Brief me on my day', '汇总当天安排'),
    when: uiText('Weekday mornings', '工作日上午'),
    app: 'googlecalendar',
  },
  {
    title: uiText('Brief me on tomorrow’s meetings', '汇总明天的会议'),
    when: uiText('Every evening', '每天晚上'),
    app: 'googlecalendar',
  },
  {
    title: uiText('Show me my week and my free time', '查看本周安排和空闲时间'),
    when: uiText('Mondays', '每周一'),
    app: 'googlecalendar',
  },
  {
    title: uiText('Prepare me for my next meeting', '帮我准备下一场会议'),
    when: uiText('Every hour', '每小时'),
    app: 'googlecalendar',
  },
  {
    title: uiText('List the emails that need my reply', '列出需要回复的邮件'),
    when: uiText('Weekdays', '工作日'),
    app: 'gmail',
  },
  {
    title: uiText('Summarize today’s important email', '总结今天的重要邮件'),
    when: uiText('Every evening', '每天晚上'),
    app: 'gmail',
  },
  {
    title: uiText('Summarize the Slack threads that mention me', '汇总 Slack 中提到我的讨论'),
    when: uiText('Every evening', '每天晚上'),
    app: 'slack',
  },
  {
    title: uiText('Remind me what’s still open in Notion', '提醒我尚未完成的 Notion 事项'),
    when: uiText('Fridays', '每周五'),
    app: 'notion',
  },
  {
    title: uiText('Sum up what moved in my Linear issues', '汇总 Linear 事项进展'),
    when: uiText('Weekdays', '工作日'),
    app: 'linear',
  },
  {
    title: uiText('List the Outlook emails that need my reply', '列出需要回复的 Outlook 邮件'),
    when: uiText('Weekdays', '工作日'),
    app: 'outlook',
  },
];
const invitations = ['googlecalendar', 'gmail', 'slack', 'notion', 'linear'];

function shuffled<T>(items: T[]) {
  const list = [...items];
  for (let index = list.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [list[index], list[other]] = [list[other]!, list[index]!];
  }
  return list;
}

export function ScheduleIdeas({ first, onAsk }: { first: boolean; onAsk(text: string): void }) {
  const { data: connections } = usePageData<Connection[]>('/api/apps');
  const { data: personal, loading } = usePageData<{ ideas: Idea[] }>('/api/schedules/ideas');
  const [order] = useState(() => shuffled(ideas));
  const connected = new Set(
    (connections ?? []).filter((item) => item.status === 'connected').map((item) => item.slug),
  );
  const missing = connections && invitations.find((app) => !connected.has(app));
  const invite = missing ? order.find((idea) => idea.app === missing) : undefined;
  const mined = (personal?.ideas ?? [])
    .filter(
      (idea) =>
        (!idea.app || connected.has(idea.app)) &&
        idea.title.toLowerCase() !== invite?.title.toLowerCase(),
    )
    .slice(0, 2);
  const titles = new Set(mined.map((idea) => idea.title.toLowerCase()));
  const fixed = order.filter((idea) => !titles.has(idea.title.toLowerCase()));
  const shown = [
    ...mined,
    ...fixed
      .filter((idea) => !idea.app || connected.has(idea.app))
      .sort((a, b) => Number(Boolean(b.app)) - Number(Boolean(a.app)))
      .slice(0, (invite ? 2 : 3) - mined.length),
    ...(invite ? [invite] : []),
  ];
  if (loading && !personal) return null;
  return (
    <section className="schedule-ideas" aria-labelledby="schedule-ideas-title">
      <h2 id="schedule-ideas-title">
        {first
          ? uiText('Or start from an idea', '也可以从以下建议开始')
          : uiText('Ideas for another schedule', '更多定时任务建议')}
      </h2>
      <div className="task-cards">
        {shown.map((idea) => {
          const app = idea.app && !connected.has(idea.app) ? idea.app : undefined;
          const name = app ? (integrationServices[app]?.name ?? app) : '';
          return (
            <button
              key={idea.title}
              type="button"
              className="task-card"
              onClick={() =>
                onAsk(
                  `${app ? `Help me connect ${name} and schedule this` : 'Help me schedule this'}: ${idea.title}, ${idea.when.toLowerCase()}. Ask me one question at a time for anything you need.`,
                )
              }
            >
              <span className="task-title">{idea.title}</span>
              <span className="task-meta">
                {idea.app && <ServiceLogo slug={idea.app} size={16} />}
                <span>{app ? `${idea.when} · Connect ${name}` : idea.when}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
