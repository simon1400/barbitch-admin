import { useState, useEffect, useCallback } from 'react'
import { Select } from '../../../dashboard/components/Select'
import { Cell } from '../../../dashboard/components/Cell'
import { StatSection } from '../../components/StatSection'
import { TableWrapper } from '../../components/TableWrapper'
import {
  badgeFaintCls,
  badgeNegCls,
  badgePosCls,
  badgeWarnCls,
  bodyBoldCls,
  btnNeutralCls,
  cardCls,
  hintCls,
  iconBtnCls,
  pillCls,
  toolbarCardCls,
} from '../../../../ui/kit'
import {
  getMasterLoad,
  getMasterLoadRange,
  fmtHours,
  type MasterLoadResult,
  type MasterLoadRow,
} from '../fetch/masterLoad'
import {
  addDays,
  WEEKDAYS_CS,
  dowOfYmd,
  fmtCsDate,
  fmtCsShort,
  startOfWeek,
  todayDate,
  ymd,
} from '../../../../utils/date'

const pctBadgeCls = (pct: number | null): string => {
  if (pct === null) return badgeFaintCls
  if (pct >= 75) return badgePosCls
  if (pct >= 45) return badgeWarnCls
  return badgeNegCls
}

const PctChip = ({ pct }: { pct: number | null }) => (
  <span className={`whitespace-nowrap ${pctBadgeCls(pct)}`}>{pct === null ? '—' : `${pct} %`}</span>
)

const dowOf = (date: string) => WEEKDAYS_CS[dowOfYmd(date)]

type Mode = 'month' | 'week'

export default function LoadTab() {
  const now = todayDate()
  const [mode, setMode] = useState<Mode>('month')
  const [month, setMonth] = useState<number>(now.getMonth())
  const [year, setYear] = useState<number>(now.getFullYear())
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(todayDate()))
  const [data, setData] = useState<MasterLoadResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  const weekEnd = addDays(weekStart, 6)
  const todayStr = ymd(now)
  // Колонка «до сегодня» — только если период захватывает будущее (иначе равна общей)
  const showPast =
    mode === 'month'
      ? month === now.getMonth() && year === now.getFullYear()
      : todayStr >= ymd(weekStart) && todayStr < ymd(weekEnd)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(
        mode === 'month'
          ? await getMasterLoad(month, year)
          : await getMasterLoadRange(ymd(weekStart), ymd(addDays(weekStart, 6))),
      )
    } catch {
      setData(null)
      setError('Nepodařilo se načíst data')
    } finally {
      setLoading(false)
    }
  }, [mode, month, year, weekStart])

  useEffect(() => {
    load()
  }, [load])

  const colSpan = showPast ? 7 : 6

  const modeBtn = (m: Mode, label: string) => (
    <button type="button" onClick={() => setMode(m)} className={pillCls(mode === m)}>
      {label}
    </button>
  )

  const isCurrentWeek = ymd(weekStart) === ymd(startOfWeek(now))

  return (
    <>
      <div className={toolbarCardCls}>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex gap-1.5">
            {modeBtn('month', 'Měsíc')}
            {modeBtn('week', 'Týden')}
          </div>
          {mode === 'month' ? (
            <Select month={month} setMonth={setMonth} year={year} setYear={setYear} />
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWeekStart(addDays(weekStart, -7))}
                className={`${iconBtnCls} text-[16px]`}
                aria-label="Předchozí týden"
              >
                ‹
              </button>
              <span className={`${bodyBoldCls} whitespace-nowrap min-w-[150px] text-center`}>
                {fmtCsShort(weekStart)} – {fmtCsShort(weekEnd)}.{weekEnd.getFullYear()}
              </span>
              <button
                type="button"
                onClick={() => setWeekStart(addDays(weekStart, 7))}
                className={`${iconBtnCls} text-[16px]`}
                aria-label="Následující týden"
              >
                ›
              </button>
              {!isCurrentWeek && (
                <button
                  type="button"
                  onClick={() => setWeekStart(startOfWeek(todayDate()))}
                  className={btnNeutralCls}
                >
                  Aktuální
                </button>
              )}
            </div>
          )}
        </div>
        <span className={hintCls}>
          Kapacita = hodiny salonu − bloky „Nepracovní doba“ v kalendáři · Obsazeno = rezervace (kromě zrušených)
        </span>
      </div>

      <StatSection title="Vytížení masterů podle slotů" id="master-load" defaultOpen>
        {loading ? (
          <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">Načítání…</div>
        ) : error ? (
          <div className="py-12 text-center text-[13px] font-semibold text-brand-alert">{error}</div>
        ) : !data || data.rows.length === 0 ? (
          <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">
            Za vybrané období nejsou žádná data.
          </div>
        ) : (
          <TableWrapper>
            <table className="w-full text-left">
              <thead>
                <tr>
                  <Cell title="Master" asHeader />
                  <Cell title="Prac. dny" asHeader />
                  <Cell title="Kapacita" asHeader />
                  <Cell title="Obsazeno" asHeader />
                  <Cell title="Rezervace" asHeader />
                  <Cell title="Vytížení" asHeader />
                  {showPast && <Cell title="Vytížení do dneška" asHeader />}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <LoadRow
                    key={r.employeeId}
                    row={r}
                    showPast={showPast}
                    colSpan={colSpan}
                    expanded={expanded === r.employeeId}
                    onToggle={() =>
                      setExpanded(expanded === r.employeeId ? null : r.employeeId)
                    }
                  />
                ))}
                <tr className="bg-surface-tile font-bold">
                  <Cell title="Celkem" className="font-bold" />
                  <Cell title={String(data.totals.workingDays)} className="font-bold" />
                  <Cell title={fmtHours(data.totals.capacityMin)} className="font-bold" />
                  <Cell title={fmtHours(data.totals.bookedMin)} className="font-bold" />
                  <Cell title={String(data.totals.bookings)} className="font-bold" />
                  <td className="p-4 border-b border-line-soft">
                    <PctChip pct={data.totals.pct} />
                  </td>
                  {showPast && (
                    <td className="p-4 border-b border-line-soft">
                      <PctChip pct={data.totals.pastPct} />
                    </td>
                  )}
                </tr>
              </tbody>
            </table>
          </TableWrapper>
        )}
      </StatSection>
    </>
  )
}

function LoadRow({
  row,
  showPast,
  colSpan,
  expanded,
  onToggle,
}: {
  row: MasterLoadRow
  showPast: boolean
  colSpan: number
  expanded: boolean
  onToggle: () => void
}) {
  return (
    <>
      <tr className="hover:bg-surface-hover transition-colors cursor-pointer" onClick={onToggle}>
        <td className="p-4 border-b border-line-soft">
          <span className="flex items-center gap-2 text-[13.5px] font-bold text-ink">
            <span className="text-brand">{expanded ? '−' : '+'}</span>
            {row.name}
          </span>
        </td>
        <Cell title={String(row.workingDays)} />
        <Cell title={fmtHours(row.capacityMin)} />
        <Cell title={fmtHours(row.bookedMin)} />
        <Cell title={String(row.bookings)} />
        <td className="p-4 border-b border-line-soft">
          <PctChip pct={row.pct} />
        </td>
        {showPast && (
          <td className="p-4 border-b border-line-soft">
            <PctChip pct={row.pastPct} />
          </td>
        )}
      </tr>
      {expanded && (
        <tr>
          <td colSpan={colSpan} className="p-0 border-b border-line-soft bg-surface-tile">
            <div className="p-4">
              <div className={`${cardCls} overflow-x-auto`}>
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      <Cell title="Den" asHeader />
                      <Cell title="Kapacita" asHeader />
                      <Cell title="Bloky" asHeader />
                      <Cell title="Obsazeno" asHeader />
                      <Cell title="Rezervace" asHeader />
                      <Cell title="Vytížení" asHeader />
                    </tr>
                  </thead>
                  <tbody>
                    {row.days.map((d) => (
                      <tr key={d.date} className="hover:bg-surface-hover transition-colors">
                        <td className="p-4 border-b border-line-soft">
                          <span className="block text-[13.5px] font-bold text-ink">
                            {fmtCsDate(d.date)}{' '}
                            <span className="text-[11px] font-semibold text-ink-faint">
                              {dowOf(d.date)}
                            </span>
                          </span>
                        </td>
                        <Cell title={fmtHours(d.capacityMin)} />
                        <Cell title={d.blockedMin > 0 ? fmtHours(d.blockedMin) : '—'} />
                        <Cell title={fmtHours(d.bookedMin)} />
                        <Cell title={String(d.bookings)} />
                        <td className="p-4 border-b border-line-soft">
                          <PctChip pct={d.pct} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
