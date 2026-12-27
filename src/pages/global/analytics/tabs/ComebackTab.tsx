import { fmtTimePrague } from '../../../../utils/date'
import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Cell } from '../../../dashboard/components/Cell'
import { TableWrapper } from '../../components/TableWrapper'
import {
  getComebackReport,
  setReminderOptOut,
  dayKeyPrague,
  fmtDay,
  type ComebackDay,
  type ComebackReport,
  type ComebackRow,
} from '../fetch/comebackReminders'
import { CONVERSION_DAYS } from '../fetch/conversion'
import { Pagination } from '../../../../components/Pagination'
import { RefreshButton } from '../../../../components/RefreshButton'
import { badgePosCls, badgeWarnCls, cardCls, tabPillCls } from '../../../../ui/kit'

// s335: блоки страницы разложены по вкладкам (была одна длинная лента), отписки
// уехали в «Email kampaň» → «Odhlášení» — они общие для всех писем салона.
const TABS = [
  { key: 'dny', label: 'Podle dnů' },
  { key: 'pisma', label: 'Komu odešly e-maily' },
] as const
type TabKey = (typeof TABS)[number]['key']
const UNSUB_PAGE = '/email-campaign?tab=odhlaseni'

const PAGE = 20
const DAYS_PAGE = 14

// белая карточка вкладки — как была у StatSection до s335
const tabCardCls = `${cardCls} px-6 pt-[18px] pb-5 mb-3.5`
const tdCls = 'px-3 py-[10px] border-b border-line-soft align-top'
const mainCls = 'block text-[13.5px] font-semibold text-ink-body'
const subCls = 'block text-[12px] font-medium text-ink-faint'

const Card = ({
  label,
  value,
  hint,
  accent,
}: {
  label: string
  value: string
  hint?: ReactNode
  accent?: string
}) => (
  <div className={'bg-white rounded-lg shadow-sm px-4 py-3 min-w-[150px]'}>
    <div className={'text-xs text-ink-faint'}>{label}</div>
    <div className={`text-2xl font-bold ${accent || 'text-ink'}`}>{value}</div>
    {hint && <div className={'text-xs text-ink-faint mt-1'}>{hint}</div>}
  </div>
)

const DayBars = ({ days }: { days: ComebackDay[] }) => {
  const [page, setPage] = useState(1)
  // шкала общая для всех страниц — иначе полоски разных страниц не сравнить
  const max = days.reduce((m, d) => Math.max(m, d.sent), 0) || 1
  return (
    <div className={'flex flex-col gap-2'}>
      {days.slice((page - 1) * DAYS_PAGE, page * DAYS_PAGE).map((d) => (
        <div key={d.day} className={'flex items-center gap-3'}>
          <span className={'text-xs text-ink-soft w-20 shrink-0'}>{fmtDay(d.day)}</span>
          <div className={'flex-1 bg-line-soft rounded h-5 overflow-hidden'}>
            <div
              // прозрачность у токена палитры работает (в отличие от старого primary, s103/s166)
              className={'h-full bg-brand/80 rounded'}
              style={{ width: `${Math.round((d.sent / max) * 100)}%` }}
            />
          </div>
          <span className={'text-xs font-semibold text-ink w-8 text-right'}>{d.sent}</span>
          <span className={'text-xs text-pos w-20 text-right'}>
            {d.converted ? `+${d.converted} rez.` : ''}
          </span>
        </div>
      ))}
      <Pagination page={page} total={days.length} pageSize={DAYS_PAGE} onPage={setPage} unit={'dní s odesláním'} />
    </div>
  )
}

const SendsTable = ({
  rows,
  total,
  busyId,
  onOptOut,
}: {
  rows: ComebackRow[]
  total: number
  busyId: string | null
  onOptOut: (c: { documentId: string; name: string }) => void
}) => (
  <TableWrapper additionalInfo={`Zobrazeno ${rows.length} z ${total}`}>
    <table className={'w-full text-left min-w-[640px]'}>
      <thead>
        <tr>
          <Cell title={'E-mail'} asHeader />
          <Cell title={'Klientka'} asHeader />
          <Cell title={'Minulá návštěva'} asHeader />
          <Cell title={'Výsledek'} asHeader />
          <Cell title={''} asHeader />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.documentId} className={'hover:bg-surface-hover'}>
            <td className={`${tdCls} whitespace-nowrap`}>
              <span className={mainCls}>{fmtDay(dayKeyPrague(r.sentAt))}</span>
              <span className={subCls}>{fmtTimePrague(r.sentAt)}</span>
            </td>
            <td className={tdCls}>
              <span className={mainCls}>{r.clientName || '—'}</span>
              <span className={subCls}>{r.email || ''}</span>
            </td>
            <td className={tdCls}>
              <span className={`${mainCls} whitespace-nowrap`}>{fmtDay(r.lastVisitDate)}</span>
              <span className={subCls}>{r.serviceTitle || ''}</span>
            </td>
            <td className={`${tdCls} whitespace-nowrap`}>
              {r.bookedDate ? (
                <span className={badgePosCls}>✓ objednala se na {fmtDay(r.bookedDate)}</span>
              ) : (
                <span className={subCls}>—</span>
              )}
            </td>
            <td className={`${tdCls} text-right whitespace-nowrap`}>
              {r.optedOut ? (
                <span className={badgeWarnCls}>odhlášena</span>
              ) : (
                <button
                  type={'button'}
                  disabled={busyId === r.clientDocId}
                  onClick={() => onOptOut({ documentId: r.clientDocId, name: r.clientName || '' })}
                  className={
                    'text-[12px] font-semibold px-2 py-1 rounded-md border border-line-btn text-ink-muted hover:bg-line-soft disabled:opacity-50'
                  }
                >
                  {busyId === r.clientDocId ? '…' : 'Odhlásit'}
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </TableWrapper>
)

export default function ComebackTab() {
  const [params, setParams] = useSearchParams()
  const tab: TabKey = params.get('tab') === 'pisma' ? 'pisma' : 'dny'
  const setTab = (key: TabKey) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        if (key === 'dny') next.delete('tab')
        else next.set('tab', key)
        return next
      },
      { replace: true },
    )

  const [data, setData] = useState<ComebackReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)

  const load = useCallback(async (force = false) => {
    setLoading(true)
    setError(null)
    try {
      setData(await getComebackReport(force))
    } catch {
      setError('Nepodařilo se načíst deník připomínek (zkontrolujte práva tokenu na comeback-reminder-log)')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    if (!data) return []
    const q = search.trim().toLowerCase()
    if (!q) return data.rows
    return data.rows.filter(
      (r) =>
        (r.clientName || '').toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q) ||
        (r.serviceTitle || '').toLowerCase().includes(q),
    )
  }, [data, search])

  const applyOptOut = async (clientDocId: string, name: string) => {
    const question = `Odhlásit ${name || 'klientku'} z e-mailů? Už nedostane připomínky, žádosti o recenzi ani kampaně.`
    if (!globalThis.confirm(question)) return
    setBusyId(clientDocId)
    setFlash(null)
    try {
      await setReminderOptOut(clientDocId, true)
      setFlash(`✓ ${name || 'Klient'} — odhlášeno`)
      await load(true)
    } catch {
      setFlash('Nepodařilo se uložit — zkontrolujte práva tokenu na úpravu klienta')
    } finally {
      setBusyId(null)
    }
  }

  if (loading && !data) return <div className={'text-ink-soft py-8 text-center'}>Načítání…</div>
  if (error && !data) return <div className={'text-neg py-8 text-center'}>{error}</div>
  if (!data) return null

  const t = data.totals

  return (
    <>
      <div className={'flex items-center justify-end gap-3 mb-4'}>
        <RefreshButton onClick={() => load(true)} loading={loading} />
      </div>

      {flash && (
        <div className={'mb-4 p-3 rounded-lg bg-pos-bg text-pos text-sm'}>{flash}</div>
      )}

      <div className={'flex gap-4 flex-wrap mb-6'}>
        <Card label={'E-mailů celkem'} value={String(t.sent)} hint={`klientů: ${t.clients}`} />
        <Card label={'Za 7 dní'} value={String(t.last7)} />
        <Card
          label={`Objednaly se do ${CONVERSION_DAYS} dnů`}
          value={String(t.converted)}
          hint={`${String(t.convRate).replace('.', ',')} % příjemkyň`}
          accent={'text-pos'}
        />
        <Card
          label={'Odhlášeno celkem'}
          value={String(t.optOut)}
          accent={'text-warn'}
          hint={
            <Link to={UNSUB_PAGE} className={'underline'}>
              podrobně →
            </Link>
          }
        />
      </div>

      <div className={'flex gap-1.5 flex-wrap mb-4'} role={'tablist'} data-testid={'comeback-tabs'}>
        {TABS.map((x) => (
          <button
            key={x.key}
            type={'button'}
            role={'tab'}
            aria-selected={tab === x.key}
            className={tabPillCls(tab === x.key)}
            onClick={() => setTab(x.key)}
            data-tab={x.key}
          >
            {x.label}
          </button>
        ))}
      </div>

      {tab === 'dny' && (
        <section className={tabCardCls}>
          <h2 className={'m-0 mb-3.5 text-[15px] font-extrabold text-ink'}>Odeslání podle dnů</h2>
          {data.byDay.length ? (
            <DayBars days={[...data.byDay].reverse()} />
          ) : (
            <p className={'text-sm text-ink-faint'}>Zatím žádný e-mail</p>
          )}
        </section>
      )}

      {tab === 'pisma' && (
        <section className={tabCardCls}>
          <h2 className={'m-0 mb-3.5 text-[15px] font-extrabold text-ink'}>Komu odešly e-maily</h2>
          <div className={'mb-3'}>
            <input
              type={'text'}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setLimit(PAGE)
              }}
              placeholder={'Hledat: jméno, e-mail, služba'}
              className={'w-full md:w-80 px-3 py-2 border border-line-btn rounded-lg text-sm'}
            />
          </div>
          <SendsTable
            rows={filtered.slice(0, limit)}
            total={filtered.length}
            busyId={busyId}
            onOptOut={(c) => applyOptOut(c.documentId, c.name)}
          />
          {filtered.length > limit && (
            <button
              type={'button'}
              onClick={() => setLimit(limit + PAGE)}
              className={
                'mt-3 px-3 py-2 rounded-lg text-sm font-semibold border border-line-btn bg-white shadow-sm hover:bg-surface-hover'
              }
            >
              Zobrazit další {Math.min(PAGE, filtered.length - limit)}
            </button>
          )}
          <p className={'mt-3 text-xs text-ink-faint'}>
            „Objednala se“ = klientka si vytvořila rezervaci do {CONVERSION_DAYS} dnů po e-mailu. Přiřazení je přibližné — počítá se každá nová rezervace bez ohledu na kanál.
          </p>
        </section>
      )}
    </>
  )
}
