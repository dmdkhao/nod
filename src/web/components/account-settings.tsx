import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Ellipsis } from './icons';
import type { AccountControls, AccountTab } from './account-menu';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Notice,
  Switch,
} from './ui';
import { DataSharing } from './data-sharing';
import { LocalFilesSettings } from './local-files-settings';
import { ComputerUseSettings } from './computer-use-settings';
import { platform, uiText } from '../lib/platform';
import { ModelSettings } from './models';
import { VoiceSettings } from './voice-settings';
import { Memory, type MemoryNavigationState } from '../pages/memory';
import { GeneralPreferences, QuietHours } from './settings-preferences';
import { SettingsDraftContext, useSettingsDrafts } from './settings-drafts';
import { ActionMenu, ActionMenuItem } from './action-menu';
import { BrowserNotificationSettings } from './browser-notifications';
import { useDesktopSettings } from './desktop-settings';
import {
  desktopRuntimeAvailable,
  desktopSettingsAvailable,
  removeDesktopData,
} from '../lib/desktop';
import { guardNavigation } from '../lib/navigation';
import { captureAnalytics, type AnalyticsProperties } from '../lib/analytics';
import { errorMessage } from '../lib/api';

import { isSettingsPage, settingsSections } from '../lib/settings-sections';
export { isSettingsPage, settingsSections };

export function AccountSettings({
  account,
  open,
  initialTab,
  openRequest,
  onOpenChange,
  onReplayOnboarding,
  onTabChange,
  onOpenSource,
}: {
  account: AccountControls;
  open: boolean;
  initialTab: AccountTab;
  openRequest: number;
  onOpenChange(open: boolean): void;
  onReplayOnboarding?(): void;
  onTabChange?(tab: AccountTab, replace?: boolean): void;
  onOpenSource?(messageId: string): void;
}) {
  const id = useId();
  const desktop = desktopSettingsAvailable();
  const native = useDesktopSettings(desktop && open);
  const { drafts, register } = useSettingsDrafts();
  const selected =
    settingsSections.find((section) => section.label === initialTab) ?? settingsSections[0];
  const [section, setSection] = useState<string>(selected.id);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState(false);
  const [error, setError] = useState('');
  const [privacyError, setPrivacyError] = useState('');
  const [removing, setRemoving] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const jumped = useRef<{ target: string; top: number } | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const exitAction = useRef<(() => void) | null>(null);
  const memorySourceView = useRef<{ ownerId: string; view: MemoryNavigationState } | null>(null);
  const allowExit = useRef(false);
  const active = useRef(true);
  const current = useRef({ drafts, busy: false });
  const busy =
    saving ||
    voiceBusy ||
    native.busy ||
    account.saving ||
    removing ||
    drafts.some((draft) => draft.busy);
  current.current = { drafts, busy };
  const changed = drafts.filter((draft) => draft.changes.length);
  const changes = changed.flatMap((draft) => draft.changes);
  const recorded = useRef('');
  const runExit = useCallback((action: () => void) => {
    allowExit.current = true;
    action();
    queueMicrotask(() => {
      allowExit.current = false;
    });
  }, []);
  const requestExit = useCallback(
    (action: () => void) => {
      if (current.current.busy) {
        setError('Wait for the current change to finish.');
        return false;
      }
      if (current.current.drafts.some((draft) => draft.changes.length)) {
        exitAction.current = action;
        setReview(true);
        return false;
      }
      runExit(action);
      return true;
    },
    [runExit],
  );
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    return guardNavigation((path, proceed) => {
      if (allowExit.current || isSettingsPage(path.split(/[?#]/, 1)[0])) return true;
      if (!current.current.busy && !current.current.drafts.some((draft) => draft.changes.length))
        return true;
      requestExit(proceed);
      return false;
    });
  }, [open, requestExit]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (
        open &&
        (current.current.busy || current.current.drafts.some((draft) => draft.changes.length))
      )
        event.preventDefault();
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      const overlays = document.querySelectorAll<HTMLElement>(
        '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"][aria-expanded="true"], dialog[open]',
      );
      if (
        [...overlays].some(
          (overlay) =>
            !overlay.closest('[hidden], [inert]') &&
            overlay.dataset.state !== 'closed' &&
            overlay.getClientRects().length &&
            getComputedStyle(overlay).visibility !== 'hidden',
        )
      )
        return;
      event.preventDefault();
      requestExit(() => onOpenChange(false));
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, onOpenChange, requestExit]);
  function jump(target: string, smooth = false, focus = true) {
    const scroller = content.current;
    const heading = document.getElementById(`${id}-${target}`);
    if (!scroller || !heading) return;
    const top = Math.max(
      0,
      Math.min(
        heading.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top +
          scroller.scrollTop -
          32,
        scroller.scrollHeight - scroller.clientHeight,
      ),
    );
    jumped.current = { target, top };
    scroller.scrollTo({
      top,
      behavior:
        smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'smooth'
          : 'instant',
    });
    setSection(target);
    if (focus) heading.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) {
      setReview(false);
      exitAction.current = null;
      return;
    }
    setError('');
    memorySourceView.current = null;
    const frame = requestAnimationFrame(() => jump(selected.id));
    return () => cancelAnimationFrame(frame);
  }, [open, selected.id, openRequest]);
  useEffect(() => {
    const scroller = content.current;
    if (!open || !scroller) return;
    const release = () => {
      jumped.current = null;
    };
    const resized =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            if (jumped.current) jump(jumped.current.target, false, false);
          });
    for (const child of scroller.children) resized?.observe(child);
    const settings = scroller.closest('.account-settings') ?? scroller;
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    for (const name of events)
      settings.addEventListener(name, release, { passive: true, capture: true });
    return () => {
      resized?.disconnect();
      for (const name of events) settings.removeEventListener(name, release, { capture: true });
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const key = `${openRequest}:${section}`;
    if (recorded.current === key) return;
    recorded.current = key;
    captureAnalytics('settings_viewed', {
      tab: section as AnalyticsProperties<'settings_viewed'>['tab'],
    });
  }, [open, openRequest, section]);
  function trackScroll() {
    const scroller = content.current;
    if (!scroller) return;
    if (jumped.current && Math.abs(scroller.scrollTop - jumped.current.top) < 2)
      return setSection(jumped.current.target);
    const top = scroller.getBoundingClientRect().top;
    const reached = settingsSections.filter((candidate) => {
      const heading = document.getElementById(`${id}-${candidate.id}`);
      return heading && heading.getBoundingClientRect().top <= top + 108;
    });
    const atEnd = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 4;
    setSection(atEnd ? 'privacy' : (reached.at(-1)?.id ?? 'general'));
  }
  async function saveAll(leave: boolean) {
    if (current.current.busy) return;
    const pending = current.current.drafts.filter((draft) => draft.changes.length);
    setSaving(true);
    setError('');
    let success = true;
    for (const draft of pending) {
      const latest = current.current.drafts.find((entry) => entry.id === draft.id);
      if (!latest || latest.revision !== draft.revision) {
        if (latest?.changes.length) success = false;
        continue;
      }
      try {
        if (!(await draft.save())) success = false;
      } catch (cause) {
        success = false;
        if (active.current) setError(errorMessage(cause));
      }
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (!active.current) return;
    setSaving(false);
    if (!success || current.current.drafts.some((draft) => draft.changes.length)) {
      setError('Some changes still need attention. Your edits are kept.');
      return;
    }
    setReview(false);
    if (leave && exitAction.current) {
      const action = exitAction.current;
      exitAction.current = null;
      runExit(action);
    }
  }
  function discardAll(leave: boolean) {
    if (current.current.busy) return;
    for (const draft of current.current.drafts) draft.discard();
    setError('');
    setReview(false);
    if (leave && exitAction.current) {
      const action = exitAction.current;
      exitAction.current = null;
      runExit(action);
    }
  }
  const source = (messageId: string, view: MemoryNavigationState) =>
    requestExit(() => {
      memorySourceView.current = { ownerId: account.user.id, view };
      if (onOpenSource) onOpenSource(messageId);
      else window.dispatchEvent(new CustomEvent('nod:focus-message', { detail: { messageId } }));
    });
  return (
    <SettingsDraftContext.Provider value={register}>
      <section
        className="account-settings settings-page"
        hidden={!open}
        aria-labelledby={`${id}-heading`}
      >
        {open && (
          <>
            <aside className="settings-sidebar">
              <header>
                <h1 id={`${id}-heading`} ref={title} tabIndex={-1}>
                  {uiText('Settings', '设置')}
                </h1>
                {onReplayOnboarding && (
                  <ActionMenu
                    label="Settings options"
                    trigger={
                      <Button variant="ghost" size="icon" title="Settings options">
                        <Ellipsis size={18} />
                      </Button>
                    }
                    contentClassName="action-menu-compact"
                  >
                    {(close) => (
                      <ActionMenuItem
                        onClick={() => {
                          close();
                          requestExit(onReplayOnboarding);
                        }}
                      >
                        Replay onboarding
                      </ActionMenuItem>
                    )}
                  </ActionMenu>
                )}
              </header>
              <nav aria-label={uiText('Settings categories', '设置分类')}>
                {settingsSections
                  .filter((tab) => !platform || tab.id !== 'models')
                  .map(({ id: key, label, icon: Icon }) => (
                    <button
                      key={key}
                      type="button"
                      className="settings-nav-item"
                      aria-current={section === key ? 'location' : undefined}
                      onClick={() => {
                        jump(key, true);
                        onTabChange?.(label);
                      }}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span>
                        {uiText(
                          label,
                          {
                            general: '常规',
                            notifications: '通知',
                            models: '模型',
                            voice: '语音与音频',
                            memory: '记忆',
                            computer: '电脑操作',
                            privacy: '隐私与数据',
                          }[key],
                        )}
                      </span>
                      {changed.some((draft) => draft.id.toLowerCase().startsWith(key)) && (
                        <span
                          className="settings-dirty-dot"
                          aria-label={uiText('Unsaved changes', '未保存的更改')}
                        />
                      )}
                    </button>
                  ))}
              </nav>
              <Button
                className="settings-back"
                variant="ghost"
                onClick={() => requestExit(() => onOpenChange(false))}
                title={uiText('Back', '返回')}
                shortcut="Esc"
              >
                <ArrowLeft size={18} aria-hidden="true" />
                {uiText('Back', '返回')}
              </Button>
            </aside>
            <div className="settings-main">
              <div className="settings-scroll" ref={content} onScroll={trackScroll}>
                <div className="account-settings-body">
                  {native.error && (
                    <Notice>
                      {native.error}
                      {!native.settings && (
                        <Button variant="ghost" size="sm" onClick={() => void native.refresh()}>
                          {uiText('Try again', '重试')}
                        </Button>
                      )}
                    </Notice>
                  )}
                  <section className="settings-category" aria-labelledby={`${id}-general`}>
                    <h2 id={`${id}-general`} tabIndex={-1}>
                      {uiText('General', '常规')}
                    </h2>
                    <GeneralPreferences account={account} native={native} desktop={desktop} />
                  </section>
                  <section className="settings-category" aria-labelledby={`${id}-notifications`}>
                    <h2 id={`${id}-notifications`} tabIndex={-1}>
                      {uiText('Notifications', '通知')}
                    </h2>
                    {desktop ? (
                      <section className="account-region">
                        <div className="account-preference-row">
                          <span>{uiText('Notifications', '通知')}</span>
                          <Switch
                            checked={native.settings?.notifications ?? false}
                            disabled={native.busy || !native.settings}
                            aria-label={uiText('Notifications', '通知')}
                            onCheckedChange={(notifications) =>
                              void native.save({ notifications }).catch(() => {})
                            }
                          />
                        </div>
                        <div className="account-preference-row">
                          <span>{uiText('Play a sound', '播放提示音')}</span>
                          <Switch
                            checked={native.settings?.notificationSound ?? false}
                            disabled={
                              native.busy || !native.settings || !native.settings.notifications
                            }
                            aria-label={uiText('Play a sound', '播放提示音')}
                            onCheckedChange={(notificationSound) =>
                              void native.save({ notificationSound }).catch(() => {})
                            }
                          />
                        </div>
                        <p className="field-hint">
                          If they don’t appear, check your computer’s notification and Focus
                          settings.
                        </p>
                      </section>
                    ) : (
                      <BrowserNotificationSettings ownerId={account.user.id} />
                    )}
                    <QuietHours />
                  </section>
                  {!platform && (
                    <section className="settings-category" aria-labelledby={`${id}-models`}>
                      <h2 id={`${id}-models`} tabIndex={-1}>
                        Models
                      </h2>
                      <ModelSettings />
                    </section>
                  )}
                  <section className="settings-category" aria-labelledby={`${id}-voice`}>
                    <h2 id={`${id}-voice`} tabIndex={-1}>
                      {uiText('Voice & audio', '语音与音频')}
                    </h2>
                    <VoiceSettings onBusyChange={setVoiceBusy} />
                  </section>
                  <section
                    className="settings-category settings-memory"
                    aria-labelledby={`${id}-memory`}
                  >
                    <h2 id={`${id}-memory`} tabIndex={-1}>
                      {uiText('Memory', '记忆')}
                    </h2>
                    <Memory
                      onDone={() => requestExit(() => onOpenChange(false))}
                      onOpenSource={source}
                      initialView={
                        memorySourceView.current?.ownerId === account.user.id
                          ? memorySourceView.current.view
                          : undefined
                      }
                    />
                  </section>
                  <section className="settings-category" aria-labelledby={`${id}-computer`}>
                    <h2 id={`${id}-computer`} tabIndex={-1}>
                      {uiText('Computer use', '电脑操作')}
                    </h2>
                    <ComputerUseSettings />
                  </section>
                  <section
                    className="settings-category settings-privacy"
                    aria-labelledby={`${id}-privacy`}
                  >
                    <h2 id={`${id}-privacy`} tabIndex={-1}>
                      {uiText('Privacy & data', '隐私与数据')}
                    </h2>
                    <DataSharing
                      className="settings-data-sharing"
                      usage={account.usageData}
                      traces={account.traces}
                    />
                    <section className="account-region">
                      <div className="account-preference-row">
                        <span>{uiText('Share usage data', '共享用量数据')}</span>
                        <Switch
                          checked={account.usageData}
                          disabled={account.saving}
                          aria-label={uiText('Share usage data', '共享用量数据')}
                          onCheckedChange={(usageData) => {
                            setPrivacyError('');
                            void account.onUsageData(usageData).catch((cause) => {
                              if (active.current) setPrivacyError(errorMessage(cause));
                            });
                          }}
                        />
                      </div>
                      <p className="field-hint">
                        {uiText(
                          'Share how you use Nod, including your onboarding answers and your email if you gave it, without your messages or screen recordings.',
                          '共享使用情况，包括首次设置时的回答和你提供的邮箱地址，不包含消息和屏幕录制。',
                        )}
                      </p>
                    </section>
                    {account.traces !== undefined && (
                      <section className="account-region">
                        <div className="account-preference-row">
                          <span>{uiText('Share conversation traces', '共享对话跟踪记录')}</span>
                          <Switch
                            checked={account.traces}
                            disabled={account.saving}
                            aria-label={uiText('Share conversation traces', '共享对话跟踪记录')}
                            onCheckedChange={(traces) => {
                              setPrivacyError('');
                              void account.onTraces(traces).catch((cause) => {
                                if (active.current) setPrivacyError(errorMessage(cause));
                              });
                            }}
                          />
                        </div>
                        <p className="field-hint">
                          {uiText('Help improve replies.', '帮助改善回复。')}
                        </p>
                        <p className="field-hint">
                          {uiText(
                            'Kept for 14 days. Never used to train AI models.',
                            '保留 14 天，绝不用于训练 AI 模型。',
                          )}
                        </p>
                      </section>
                    )}
                    <LocalFilesSettings />
                    {desktopRuntimeAvailable() && (
                      <section className="account-region">
                        <div className="account-preference-row">
                          <span>{uiText('Remove all data', '移除全部数据')}</span>
                          <Button
                            variant="destructive"
                            disabled={busy}
                            onClick={() =>
                              requestExit(() => {
                                setRemoving(true);
                                setPrivacyError('');
                                void removeDesktopData()
                                  .catch((cause) => {
                                    if (active.current) setPrivacyError(errorMessage(cause));
                                  })
                                  .finally(() => {
                                    if (active.current) setRemoving(false);
                                  });
                              })
                            }
                          >
                            {uiText('Remove all data', '移除全部数据')}
                          </Button>
                        </div>
                        <p className="field-hint">
                          {uiText(
                            'Erase the data on this computer and start setup again.',
                            '清除这台电脑上的数据并重新设置。',
                          )}
                        </p>
                      </section>
                    )}
                    {privacyError && <Notice>{privacyError}</Notice>}
                  </section>
                </div>
              </div>
              {(changes.length > 0 || error) && (
                <footer className="settings-save-bar">
                  <div>
                    {error ? (
                      <p className="settings-save-error" role="alert">
                        {error}
                      </p>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          exitAction.current = null;
                          setReview(true);
                        }}
                      >
                        {changes.length} unsaved {changes.length === 1 ? 'change' : 'changes'}
                      </Button>
                    )}
                  </div>
                  {changes.length > 0 && (
                    <div className="settings-save-actions">
                      <Button variant="ghost" disabled={busy} onClick={() => discardAll(false)}>
                        {uiText('Discard', '放弃更改')}
                      </Button>
                      <Button disabled={busy} onClick={() => void saveAll(false)}>
                        {saving
                          ? uiText('Saving…', '正在保存…')
                          : uiText('Save changes', '保存更改')}
                      </Button>
                    </div>
                  )}
                </footer>
              )}
            </div>
          </>
        )}
      </section>
      <Dialog
        open={open && review}
        onOpenChange={(next) => {
          if (!saving) {
            setReview(next);
            if (!next) exitAction.current = null;
          }
        }}
      >
        <DialogContent
          className="settings-review-dialog"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            reviewTitle.current?.focus();
          }}
        >
          <DialogTitle ref={reviewTitle} tabIndex={-1}>
            {exitAction.current
              ? uiText('Save your changes?', '保存更改吗？')
              : uiText('Unsaved changes', '未保存的更改')}
          </DialogTitle>
          <DialogDescription>
            {exitAction.current
              ? uiText('Review your edits before leaving Settings.', '离开设置前请检查更改。')
              : uiText('These changes haven’t been saved.', '这些更改尚未保存。')}
          </DialogDescription>
          <dl className="settings-change-list">
            {changes.map((change, index) => (
              <div key={`${change.label}-${index}`}>
                <dt>{change.label}</dt>
                <dd>
                  <span>{change.before || 'Not set'}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                  <strong>{change.after || 'Not set'}</strong>
                </dd>
              </div>
            ))}
          </dl>
          {error && <Notice>{error}</Notice>}
          <div className="dialog-actions">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setReview(false);
                exitAction.current = null;
              }}
            >
              {uiText('Keep editing', '继续编辑')}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => discardAll(Boolean(exitAction.current))}
            >
              {uiText('Discard', '放弃更改')}
            </Button>
            <Button disabled={busy} onClick={() => void saveAll(Boolean(exitAction.current))}>
              {saving
                ? uiText('Saving…', '正在保存…')
                : exitAction.current
                  ? uiText('Save and continue', '保存并继续')
                  : uiText('Save changes', '保存更改')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsDraftContext.Provider>
  );
}
