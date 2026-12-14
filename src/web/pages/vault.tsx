import { uiText } from '../lib/platform';
import { PageTitle } from '../components/page-title';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ActionMenu, ActionMenuItem } from '../components/action-menu';
import { ChevronRight, CreditCard, Globe, Import, KeyRound, Plus } from '../components/icons';
import type { VaultListEntry } from '../../shared/contracts';
import { usePageData } from '../hooks/use-page-data';
import { usePhone } from '../hooks/use-phone';
import { VaultDetails } from '../components/vault-details';
import { VaultSiteAccess } from '../components/vault-site';
import { VaultEntryIcon, VaultSurface } from '../components/vault-surface';
import { formatCardExpiry, VaultItemForm } from '../components/vault-item-form';
import { VaultCardPayments } from '../components/vault-card';
import { VaultImportDialog } from '../components/vault-import-dialog';
import { originLabel } from '../lib/vault-name';
import { cn } from '../lib/utils';
import { Loading, Notice, SearchField } from '../components/ui';

function subtitle(item: VaultListEntry) {
  if (item.kind === 'card')
    return `${item.brand} •••• ${item.last4} · ${formatCardExpiry(item.expiryMonth, item.expiryYear)}`;
  if (item.unreadable) return 'Can’t be opened';
  return item.username || originLabel(item.origin);
}

function requested() {
  const search =
    window.location.pathname === '/vault' && !window.location.hash ? window.location.search : '';
  return {
    add: search === '?add=login' ? 'login' : search === '?add=card' ? 'card' : null,
    item: /^\?item=([\w-]+)$/.exec(search)?.[1],
  } as const;
}

export function Vault({ hidden = false }: { hidden?: boolean }) {
  const {
    data: entries,
    error: loadError,
    loading,
    refresh,
    update,
  } = usePageData<VaultListEntry[]>('/api/vault');
  const phone = usePhone();
  const [request] = useState(requested);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const [importing, setImporting] = useState(false);
  const [adding, setAdding] = useState<'login' | 'card' | null>(request.add);
  const [selectedId, setSelectedId] = useState<string | null | undefined>(request.item);
  const [fromUsage, setFromUsage] = useState(request.item);
  const [savingNew, setSavingNew] = useState(false);
  const [chosen, setChosen] = useState(Boolean(request.add || request.item));
  const returnTo = useRef<string | null>(null);
  const newTrigger = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  const returnFromImportMenu = useRef(false);
  const items = entries ?? [];
  const empty = Boolean(entries) && !items.length;
  const split = !phone && !empty;
  const deferredQuery = useDeferredValue(query);
  const indexed = useMemo(
    () =>
      [...items]
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((item) => ({
          item,
          haystack: [
            item.label,
            subtitle(item),
            item.kind === 'card' ? '' : originLabel(item.origin),
          ]
            .join(' ')
            .toLowerCase(),
        })),
    [items],
  );
  const search = deferredQuery.trim().toLowerCase();
  const visible = useMemo(
    () =>
      search
        ? indexed.filter((entry) => entry.haystack.includes(search)).map((entry) => entry.item)
        : indexed.map((entry) => entry.item),
    [indexed, search],
  );
  const selected =
    items.find((item) => item.id === selectedId) ??
    (selectedId === undefined && split && !adding ? visible[0] : undefined);
  const pageMode = Boolean(adding || selected) && !split;
  const backToUsage = Boolean(fromUsage) && selected?.id === fromUsage;

  useEffect(() => {
    if (importing || !returnFromImportMenu.current) return;
    returnFromImportMenu.current = false;
    newTrigger.current?.focus({ preventScroll: true });
  }, [importing]);

  useEffect(() => {
    if (hidden || !window.location.search) return;
    const { add, item } = requested();
    window.history.replaceState(null, '', '/vault');
    if (add) {
      setAdding(add);
      setChosen(true);
    } else if (item) {
      setAdding(null);
      setSelectedId(item);
      setFromUsage(item);
      setChosen(true);
    }
  }, [hidden]);

  useEffect(() => {
    if (pageMode || !returnTo.current) return;
    const id = returnTo.current;
    returnTo.current = null;
    (id === 'new'
      ? newTrigger.current
      : [...document.querySelectorAll<HTMLElement>('[data-vault-item]')].find(
          (item) => item.dataset.vaultItem === id,
        )
    )?.focus();
  }, [pageMode, adding, selectedId]);

  function save(entry: VaultListEntry) {
    update((current) => [entry, ...(current ?? []).filter((value) => value.id !== entry.id)]);
    void refresh();
  }

  function open(item: VaultListEntry) {
    setAdding(null);
    setChosen(true);
    setSelectedId(item.id);
  }

  function closeDetail() {
    if (split) return;
    if (backToUsage) {
      setChosen(false);
      setSelectedId(null);
      setFromUsage(undefined);
      window.history.back();
      return;
    }
    returnTo.current = selectedId ?? null;
    setChosen(false);
    setSelectedId(null);
  }

  function start(kind: 'login' | 'card') {
    setMenu(false);
    setChosen(true);
    setAdding(kind);
  }

  function closeAdd() {
    if (savingNew) return;
    returnTo.current = 'new';
    setChosen(false);
    setAdding(null);
  }

  function removed(id: string) {
    const entry = entries?.find((value) => value.id === id);
    const remaining =
      entry?.kind === 'login'
        ? entries?.filter(
            (value) => value.id !== id && value.kind === 'login' && value.origin === entry.origin,
          )
        : undefined;
    const next =
      remaining?.find((value) => value.kind === 'login' && !value.unreadable) ?? remaining?.[0];
    update((current) => current?.filter((value) => value.id !== id) ?? current);
    returnTo.current = next?.id ?? 'new';
    setSelectedId(next?.id ?? null);
    void refresh();
  }

  function row(item: VaultListEntry) {
    const current = split && selected?.id === item.id;
    return (
      <button
        key={item.id}
        type="button"
        className={cn('button vault-item', current ? 'button-secondary' : 'button-ghost')}
        data-vault-item={item.id}
        aria-current={current ? 'true' : undefined}
        onClick={() => open(item)}
      >
        <span className="vault-item-icon" aria-hidden="true">
          <VaultEntryIcon entry={item} size={24} />
        </span>
        <span className="vault-item-text">
          <strong>{item.label}</strong>
          <span>{subtitle(item)}</span>
        </span>
        {!split && <ChevronRight className="vault-item-chevron" size={16} aria-hidden="true" />}
      </button>
    );
  }

  const detail = adding ? (
    <VaultSurface
      key={`new-${adding}`}
      label={
        adding === 'card'
          ? uiText('New payment card', '新增支付卡')
          : uiText('New login', '新增登录信息')
      }
      autoFocus={false}
      onClose={closeAdd}
    >
      <VaultItemForm
        kind={adding}
        onCancel={closeAdd}
        onSavingChange={setSavingNew}
        onSaved={(entry) => {
          setSavingNew(false);
          save(entry);
          setAdding(null);
          setSelectedId(entry.id);
        }}
      />
    </VaultSurface>
  ) : selected ? (
    <VaultDetails
      key={selected.id}
      entry={selected}
      visible={!hidden}
      autoFocus={chosen && selectedId === selected.id}
      backLabel={backToUsage ? uiText('Usage', '用量') : uiText('Vault', '保险库')}
      onClose={closeDetail}
      onSaved={(entry) => {
        save(entry);
        setSelectedId(entry.id);
      }}
      onDeleted={removed}
    >
      {() => (
        <>
          {selected.kind === 'login' && <VaultSiteAccess origin={selected.origin} />}
          {selected.kind === 'card' && <VaultCardPayments cardId={selected.id} />}
        </>
      )}
    </VaultDetails>
  ) : null;

  return (
    <div
      className={cn(
        'content-page secondary-page vault-page',
        split && 'is-split',
        pageMode && 'is-detail',
      )}
      hidden={hidden}
    >
      {!pageMode && (
        <header className="page-heading secondary-heading">
          <PageTitle path="/vault" />
          <div className="secondary-heading-actions">
            <ActionMenu
              label={uiText('Add to Vault', '添加到保险库')}
              open={menu}
              onOpenChange={setMenu}
              contentClassName="vault-new-menu"
              onCloseAutoFocus={(event) => {
                if (!openingDialog.current) return;
                openingDialog.current = false;
                event.preventDefault();
              }}
              trigger={
                <button ref={newTrigger} type="button" className="button button-primary button-sm">
                  <Plus size={16} aria-hidden="true" />
                  {uiText('Add', '添加')}
                </button>
              }
            >
              <ActionMenuItem onClick={() => start('login')}>
                <Globe size={16} aria-hidden="true" />
                {uiText('Login', '登录信息')}
              </ActionMenuItem>
              <ActionMenuItem onClick={() => start('card')}>
                <CreditCard size={16} aria-hidden="true" />
                {uiText('Payment card', '支付卡')}
              </ActionMenuItem>
              <ActionMenuItem
                onClick={() => {
                  openingDialog.current = true;
                  returnFromImportMenu.current = true;
                  setMenu(false);
                  setImporting(true);
                }}
              >
                <Import size={16} aria-hidden="true" />
                {uiText('Import passwords', '导入密码')}
              </ActionMenuItem>
            </ActionMenu>
          </div>
        </header>
      )}
      {loadError && <Notice>{loadError}</Notice>}
      <div className="vault-layout">
        {!pageMode && empty && (
          <div className="statement vault-start">
            <p className="statement-summary">
              {uiText('Nod has no logins and no cards yet.', '保险库里还没有登录信息或支付卡。')}
            </p>
            <div className="vault-doors">
              {[
                {
                  icon: Import,
                  label: uiText('Import passwords', '导入密码'),
                  detail: uiText(
                    'From Chrome, 1Password or another manager',
                    '从 Chrome、1Password 或其他密码管理器导入',
                  ),
                  run: () => setImporting(true),
                },
                {
                  icon: KeyRound,
                  label: uiText('Add a login', '添加登录信息'),
                  detail: uiText('Nod signs in when a task needs it', '执行任务时按需登录'),
                  run: () => start('login'),
                },
                {
                  icon: CreditCard,
                  label: uiText('Add a card', '添加支付卡'),
                  detail: uiText(
                    'You approve each payment with its security code',
                    '每次付款都需要你输入安全码确认',
                  ),
                  run: () => start('card'),
                },
              ].map(({ icon: Icon, label, detail, run }) => (
                <button key={label} type="button" className="vault-door" onClick={run}>
                  <span className="vault-door-icon" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <span className="vault-door-text">
                    <strong>{label}</strong>
                    <span>{detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {!pageMode && !empty && (
          <div className="vault-browser">
            <SearchField
              className="vault-search"
              type="search"
              value={query}
              placeholder={uiText('Search', '搜索')}
              aria-label={uiText('Search logins and cards', '搜索登录信息和支付卡')}
              onChange={(event) => setQuery(event.target.value)}
            />
            {!entries ? (
              loading && (
                <Loading label={uiText('Opening logins and cards…', '正在打开登录信息和支付卡…')} />
              )
            ) : visible.length ? (
              <div className="vault-items">{visible.map(row)}</div>
            ) : (
              items.length > 0 && (
                <p className="vault-no-results">No items match “{query.trim()}”.</p>
              )
            )}
          </div>
        )}
        {detail && <div className="vault-detail-column">{detail}</div>}
      </div>
      <VaultImportDialog
        open={importing}
        onOpenChange={setImporting}
        onImported={() => void refresh()}
      />
    </div>
  );
}
