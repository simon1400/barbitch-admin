// Вкладка «Odhlášení» на странице «Email kampaň» (s335, просьба владельца): отписки
// общие для всех писем салона (напоминания, просьбы об отзыве, рассылки), поэтому
// переехали сюда из аналитики «Напоминания о визите». Данные — lib/unsubscribes.ts.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pagination } from '../../components/Pagination'
import { RefreshButton } from '../../components/RefreshButton'
import { errMsg } from '../../lib/errMsg'
import { Cell } from '../dashboard/components/Cell'
import { TableWrapper } from '../global/components/TableWrapper'
import {
  fetchOptOuts,
  fetchUnsubscribeLogs,
  searchClientsForOptOut,
  setReminderOptOut,
  UNSUB_ORIGIN_LABELS,
  UNSUB_REASON_LABELS,
  UNSUB_VIA_LABELS,
  type ClientBrief,
  type UnsubscribeLog,
  type UnsubscribeReason,
} from '../../lib/unsubscribes'
import {
  badgeFaintCls,
  badgeMutedCls,
  badgeNegCls,
  badgeNeutralCls,
  badgePosCls,
  badgeWarnCls,
  btnPinkCls,
  cardTitleCls,
  formCardCls,
  hintCls,
  inputCls,
  tabPillCls,
  tileCls,
  tileLabelCls,
  tileSubCls,
  tileValueCls,
} from '../../ui/kit'
import { fmtCsDate, fmtTimePrague, ymdPrague } from '../../utils/date'
import { fetchLastVisits, type LastVisit } from './lastVisits'

const SUB_TABS = [
  { key: 'reasons', label: 'Důvody' },
  { key: 'history', label: 'Historie' },
  { key: 'all', label: 'Všechny odhlášené' },
] as const
type SubTab = (typeof SUB_TABS)[number]['key']

// ячейки как у Cell (таблицы аналитики, s165): строка 13.5px/600, вторая — мельче и бледнее
const tdCls = 'px-3 py-[10px] border-b border-line-soft align-top'
const mainCls = 'block text-[13.5px] font-semibold text-ink-body'
const subCls = 'block text-[12px] font-medium text-ink-faint'
const smallBtnCls =
  'text-[12px] font-semibold px-2 py-1 rounded-md border border-line-btn bg-white text-ink-muted hover:bg-line-soft disabled:opacity-50 whitespace-nowrap'
const DAY_MS = 86400000
const PAGE_SIZE = 20

/** Страница списка: номер сам поджимается, если строк стало меньше (обновили, вернули e-maily). */
function usePaged<T>(rows: T[]) {
  const [page, setPage] = useState(1)
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pageCount)
  const pageRows = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  return { page: current, setPage, pageRows }
}

// метка причины: «ушла к другим / не просила» — красным, «много писем» — жёлтым, остальное спокойно
const REASON_BADGE: Record<UnsubscribeReason, string> = {
  too_often: badgeWarnCls,
  not_interested: badgeMutedCls,
  not_coming: badgeMutedCls,
  other_salon: badgeNegCls,
  never_signed: badgeNegCls,
  other: badgeNeutralCls,
}

function ReasonBadge({ log }: { log: UnsubscribeLog | null | undefined }) {
  if (!log) return <span className={badgeFaintCls}>ručně</span>
  if (log.action !== 'unsubscribe') return <span className={subCls}>—</span>
  if (!log.reason) return <span className={badgeFaintCls}>bez důvodu</span>
  return (
    <span className={`${REASON_BADGE[log.reason]} whitespace-nowrap`}>{UNSUB_REASON_LABELS[log.reason]}</span>
  )
}

/** null — ещё грузится, 'error' — историю визитов прочитать не удалось. */
type Visits = Map<string, LastVisit> | null | 'error'

/** Последний визит клиентки: дата и мастер. */
function LastVisitCell({ visits, docId }: { visits: Visits; docId: string }) {
  if (visits === null) return <span className={subCls}>…</span>
  if (visits === 'error') return <span className={subCls}>—</span>
  const v = visits.get(docId)
  if (!v) return <span className={subCls}>zatím nebyla</span>
  return (
    <>
      <span className={`${mainCls} whitespace-nowrap`}>{fmtCsDate(v.date)}</span>
      <span className={subCls}>{v.master || '—'}</span>
    </>
  )
}

/** Горизонтальные полосы «подпись — доля — число». */
function Bars({ rows, empty }: { rows: [string, number][]; empty: string }) {
  if (!rows.length) return <div className={hintCls}>{empty}</div>
  const max = rows.reduce((m, [, n]) => Math.max(m, n), 0) || 1
  return (
    <div className="flex flex-col gap-2">
      {rows.map(([label, n]) => (
        <div key={label} className="flex items-center gap-3">
          <span className="text-[13px] font-semibold text-ink-body w-36 sm:w-52 shrink-0 leading-tight">
            {label}
          </span>
          <div className="flex-1 bg-line-soft rounded h-5 overflow-hidden">
            <div className="h-full bg-warn/70 rounded" style={{ width: `${Math.round((n / max) * 100)}%` }} />
          </div>
          <span className="text-[13px] font-bold text-ink w-8 text-right">{n}</span>
        </div>
      ))}
    </div>
  )
}

const countBy = <K extends string>(items: K[], labels: Record<K, string>): [string, number][] => {
  const m = new Map<K, number>()
  for (const k of items) m.set(k, (m.get(k) || 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => [labels[k], n])
}

function Reasons({ logs }: { logs: UnsubscribeLog[] }) {
  const outs = logs.filter((l) => l.action === 'unsubscribe')
  const reasons = countBy(
    outs.flatMap((l) => (l.reason ? [l.reason] : [])),
    UNSUB_REASON_LABELS,
  )
  const origins = countBy(
    outs.flatMap((l) => (l.origin ? [l.origin] : [])),
    UNSUB_ORIGIN_LABELS,
  )
  return (
    <div className="grid gap-3.5 md:grid-cols-2">
      <div className={formCardCls}>
        <h3 className={`${cardTitleCls} mb-3`}>Proč se odhlásily</h3>
        <Bars rows={reasons} empty="Důvod zatím nikdo neuvedl." />
      </div>
      <div className={formCardCls}>
        <h3 className={`${cardTitleCls} mb-3`}>Ze kterého e-mailu</h3>
        <Bars rows={origins} empty="Přes odkaz se zatím nikdo neodhlásil." />
      </div>
    </div>
  )
}

function History({ logs, visits }: { logs: UnsubscribeLog[]; visits: Visits }) {
  const { page, setPage, pageRows } = usePaged(logs)
  if (!logs.length) return <div className={hintCls}>Přes odkaz v e-mailu se zatím nikdo neodhlásil.</div>
  return (
    <div className={formCardCls}>
      <TableWrapper additionalInfo={`Záznamů: ${logs.length}`}>
        <table className="w-full text-left min-w-[860px]" data-testid="unsub-history">
          <thead>
            <tr>
              <Cell title="Kdy" asHeader />
              <Cell title="Klientka" asHeader />
              <Cell title="Poslední návštěva" asHeader />
              <Cell title="Co" asHeader />
              <Cell title="Důvod" asHeader />
              <Cell title="Komentář" asHeader />
            </tr>
          </thead>
          <tbody>
            {pageRows.map((l) => (
              <tr key={l.documentId} className="hover:bg-surface-hover">
                <td className={`${tdCls} whitespace-nowrap`}>
                  <span className={mainCls}>{fmtCsDate(ymdPrague(l.createdAt))}</span>
                  <span className={subCls}>{fmtTimePrague(l.createdAt)}</span>
                </td>
                <td className={tdCls}>
                  <span className={mainCls}>{l.clientName || '—'}</span>
                  <span className={subCls}>{l.email || ''}</span>
                </td>
                <td className={tdCls}>
                  <LastVisitCell visits={visits} docId={l.clientDocId} />
                </td>
                <td className={`${tdCls} whitespace-nowrap`}>
                  <span className={l.action === 'unsubscribe' ? badgeWarnCls : badgePosCls}>
                    {l.action === 'unsubscribe' ? 'odhlásila se' : 'vrátila se'}
                  </span>
                  <span className={`${subCls} mt-1`}>
                    {[l.origin ? UNSUB_ORIGIN_LABELS[l.origin] : null, l.via ? UNSUB_VIA_LABELS[l.via] : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </td>
                <td className={tdCls}>
                  <ReasonBadge log={l} />
                </td>
                <td className={tdCls}>
                  <span className={`${mainCls} !font-medium text-ink-muted whitespace-pre-wrap`}>{l.comment || '—'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrapper>
      <Pagination page={page} total={logs.length} pageSize={PAGE_SIZE} onPage={setPage} unit="záznamů" />
    </div>
  )
}

function AllOptOuts({
  list,
  logs,
  visits,
  busyId,
  onChange,
}: {
  list: ClientBrief[]
  logs: UnsubscribeLog[]
  visits: Visits
  busyId: string | null
  onChange: (c: ClientBrief, optOut: boolean) => Promise<boolean>
}) {
  const [query, setQuery] = useState('')
  const [candidates, setCandidates] = useState<ClientBrief[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  const runSearch = async () => {
    if (query.trim().length < 3) return
    setSearching(true)
    setSearchError(null)
    try {
      setCandidates(await searchClientsForOptOut(query))
    } catch (e) {
      setSearchError(errMsg(e, 'Hledání se nepovedlo'))
    } finally {
      setSearching(false)
    }
  }

  // последняя запись журнала клиентки (по карточке, иначе по e-mail — флаг ставится всем
  // карточкам с этой почтой, а в журнале одна); нет записи → отписали вручную
  const lastLog = useMemo(() => {
    const byDoc = new Map<string, UnsubscribeLog>()
    const byEmail = new Map<string, UnsubscribeLog>()
    for (const l of logs) {
      if (!byDoc.has(l.clientDocId)) byDoc.set(l.clientDocId, l)
      const e = (l.email || '').toLowerCase()
      if (e && !byEmail.has(e)) byEmail.set(e, l)
    }
    return (c: ClientBrief) => byDoc.get(c.documentId) || byEmail.get((c.email || '').toLowerCase()) || null
  }, [logs])

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(q),
    )
  }, [list, filter])
  const { page, setPage, pageRows } = usePaged(shown)

  return (
    <>
      <div className={`${formCardCls} mb-3.5`}>
        <h3 className={`${cardTitleCls} mb-1`}>Odhlásit ručně</h3>
        <p className={`m-0 mb-3 ${hintCls}`}>
          Když klientka napíše „NEZASÍLAT“ nebo o to požádá v salonu — najděte ji podle e-mailu nebo jména.
        </p>
        <div className="flex gap-2 flex-wrap">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runSearch()
            }}
            placeholder="např. jana.novakova@seznam.cz"
            className={`${inputCls} flex-1 min-w-[240px]`}
          />
          <button
            type="button"
            onClick={() => void runSearch()}
            disabled={searching || query.trim().length < 3}
            className={btnPinkCls}
          >
            {searching ? 'Hledám…' : 'Najít'}
          </button>
        </div>
        {searchError && <div className="text-neg text-[13px] mt-2">{searchError}</div>}
        {candidates && candidates.length === 0 && (
          <p className="mt-3 mb-0 text-[13px] text-neg">
            Klientka nenalezena. Adresa musí odpovídat té, která je v kartě klientky.
          </p>
        )}
        {candidates && candidates.length > 0 && (
          <div className="mt-3 flex flex-col gap-2">
            {candidates.map((c) => (
              <div
                key={c.documentId}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-line"
              >
                <div className="text-[13.5px]">
                  <span className="font-bold text-ink">{c.name}</span>
                  <span className="text-ink-soft"> · {c.email || 'bez e-mailu'}</span>
                </div>
                {c.reminderOptOut ? (
                  <span className={badgeWarnCls}>už odhlášená</span>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === c.documentId}
                    onClick={async () => {
                      if (await onChange(c, true)) {
                        setCandidates(null)
                        setQuery('')
                      }
                    }}
                    className={smallBtnCls}
                  >
                    {busyId === c.documentId ? '…' : 'Odhlásit'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={formCardCls}>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
          <h3 className={cardTitleCls}>Odhlášené klientky · {list.length}</h3>
          <input
            type="text"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(1)
            }}
            placeholder="Filtr: jméno, e-mail, telefon"
            className={`${inputCls} w-full md:w-72`}
          />
        </div>
        {shown.length === 0 ? (
          <div className={hintCls}>{list.length ? 'Nic nenalezeno.' : 'Zatím se nikdo neodhlásil.'}</div>
        ) : (
          <>
            <TableWrapper>
              <table className="w-full text-left min-w-[760px]" data-testid="unsub-all">
                <thead>
                  <tr>
                    <Cell title="Klientka" asHeader />
                    <Cell title="Poslední návštěva" asHeader />
                    <Cell title="Telefon" asHeader />
                    <Cell title="Proč" asHeader />
                    <Cell title="" asHeader />
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((c) => {
                    const log = lastLog(c)
                    return (
                      <tr key={c.documentId} className="hover:bg-surface-hover">
                        <td className={tdCls}>
                          <span className={mainCls}>{c.name}</span>
                          <span className={subCls}>{c.email || ''}</span>
                        </td>
                        <td className={tdCls}>
                          <LastVisitCell visits={visits} docId={c.documentId} />
                        </td>
                        <td className={`${tdCls} whitespace-nowrap`}>
                          <span className={`${mainCls} text-ink-muted`}>{c.phone || '—'}</span>
                        </td>
                        <td className={tdCls}>
                          <ReasonBadge log={log?.action === 'unsubscribe' ? log : null} />
                          {log?.action === 'unsubscribe' && (
                            <span className={`${subCls} mt-1`}>{fmtCsDate(ymdPrague(log.createdAt))}</span>
                          )}
                        </td>
                        <td className={`${tdCls} text-right`}>
                          <button
                            type="button"
                            disabled={busyId === c.documentId}
                            onClick={() => void onChange(c, false)}
                            className={smallBtnCls}
                          >
                            {busyId === c.documentId ? '…' : 'Vrátit e-maily'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </TableWrapper>
            <Pagination page={page} total={shown.length} pageSize={PAGE_SIZE} onPage={setPage} unit="klientek" />
          </>
        )}
      </div>
    </>
  )
}

export function Unsubscribes() {
  const [sub, setSub] = useState<SubTab>('reasons')
  const [logs, setLogs] = useState<UnsubscribeLog[]>([])
  const [optOuts, setOptOuts] = useState<ClientBrief[]>([])
  const [visits, setVisits] = useState<Visits>(null)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [l, o] = await Promise.all([fetchUnsubscribeLogs(), fetchOptOuts()])
      setLogs(l)
      setOptOuts(o)
      // история визитов тяжёлая (вся база броней) — таблицы показываем сразу, колонка дорисуется
      void fetchLastVisits([...l.map((x) => x.clientDocId), ...o.map((x) => x.documentId)])
        .then(setVisits)
        .catch(() => setVisits('error'))
      setUpdatedAt(Date.now())
      setLoaded(true)
    } catch (e) {
      setError(errMsg(e, 'Nepodařilo se načíst odhlášení'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const change = async (c: ClientBrief, optOut: boolean): Promise<boolean> => {
    const name = c.name || 'klientku'
    const question = optOut
      ? `Odhlásit ${name}? Nebudou jí chodit připomínky, žádosti o recenzi ani kampaně.`
      : `Vrátit ${name} e-maily? Znovu jí budou chodit připomínky, žádosti o recenzi i kampaně.`
    if (!globalThis.confirm(question)) return false
    setBusyId(c.documentId)
    setFlash(null)
    try {
      await setReminderOptOut(c.documentId, optOut)
      setFlash({ ok: true, text: optOut ? `✓ ${c.name} odhlášena` : `✓ ${c.name} znovu dostává e-maily` })
      await load()
      return true
    } catch (e) {
      setFlash({ ok: false, text: errMsg(e, 'Nepodařilo se uložit') })
      return false
    } finally {
      setBusyId(null)
    }
  }

  const outs = logs.filter((l) => l.action === 'unsubscribe')
  const withReason = outs.filter((l) => l.reason).length
  const monthAgo = Date.now() - 30 * DAY_MS
  const last30 = outs.filter((l) => new Date(l.createdAt).getTime() >= monthAgo).length

  return (
    <div data-testid="unsubscribes">
      <div className="flex items-center justify-end gap-3 mb-3">
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={updatedAt} />
      </div>
      {error && <div className="text-neg text-[13px] mb-3">{error}</div>}
      {flash && (
        <div
          className={`mb-3 p-3 rounded-lg text-[13.5px] font-semibold ${flash.ok ? 'bg-pos-bg text-pos' : 'bg-neg-bg text-neg'}`}
        >
          {flash.text}
        </div>
      )}

      {loaded && (
        <>
          <div className={`${formCardCls} grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4`}>
            <div className={tileCls}>
              <div className={tileLabelCls}>Odhlášeno celkem</div>
              <div className={tileValueCls}>{optOuts.length}</div>
              <div className={tileSubCls}>včetně ručních</div>
            </div>
            <div className={tileCls}>
              <div className={tileLabelCls}>Samy přes e-mail</div>
              <div className={tileValueCls}>{outs.length}</div>
              <div className={tileSubCls}>odkaz nebo tlačítko</div>
            </div>
            <div className={tileCls}>
              <div className={tileLabelCls}>Uvedly důvod</div>
              <div className={tileValueCls}>{withReason}</div>
              <div className={tileSubCls}>z {outs.length}</div>
            </div>
            <div className={tileCls}>
              <div className={tileLabelCls}>Za 30 dní</div>
              <div className={tileValueCls}>{last30}</div>
              <div className={tileSubCls}>přes e-mail</div>
            </div>
          </div>

          <div className="flex gap-1.5 flex-wrap mb-3.5" role="tablist" data-testid="unsub-tabs">
            {SUB_TABS.map((x) => (
              <button
                key={x.key}
                type="button"
                role="tab"
                aria-selected={sub === x.key}
                className={tabPillCls(sub === x.key)}
                onClick={() => setSub(x.key)}
                data-tab={x.key}
              >
                {x.label}
                {x.key === 'all' ? ` · ${optOuts.length}` : x.key === 'history' ? ` · ${logs.length}` : ''}
              </button>
            ))}
          </div>

          {sub === 'reasons' && <Reasons logs={logs} />}
          {sub === 'history' && <History logs={logs} visits={visits} />}
          {sub === 'all' && <AllOptOuts list={optOuts} logs={logs} visits={visits} busyId={busyId} onChange={change} />}
        </>
      )}
    </div>
  )
}
