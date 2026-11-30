import { useEffect, useState } from 'react'
import { fmtCsDate, todayYmd } from '../../../../../utils/date'
import { mutedCls } from '../../../../../ui/kit'
import { Cell } from '../../../../dashboard/components/Cell'
import { StatSection } from '../../../components/StatSection'
import { TableWrapper } from '../../../components/TableWrapper'
import {
  buildLegalLeave,
  fetchStaffForLeave,
  fetchWorkDays,
  DPP_YEAR_LIMIT,
  type StaffForLeave,
  type WorkDay,
  type LegalLeaveRow,
} from '../../fetch/legalLeave'
import type { TimeOffRecord } from '../../fetch/timeOff'

const h = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
const daysWord = (n: number) => (n === 1 ? 'день' : n >= 2 && n <= 4 ? 'дня' : 'дней')

// «Законный отпуск {год}» (s316): положено / использовано / осталось по HPP и DPP.
// Расчёт и правила — fetch/legalLeave.ts.
export function LegalLeaveSection({ year, timeOffs }: { year: number; timeOffs: TimeOffRecord[] }) {
  const [data, setData] = useState<{ staff: StaffForLeave[]; work: WorkDay[] } | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let alive = true
    setData(null)
    setError(false)
    Promise.all([fetchStaffForLeave(year), fetchWorkDays(year)])
      .then(([staff, work]) => alive && setData({ staff, work }))
      .catch(() => alive && setError(true))
    return () => {
      alive = false
    }
  }, [year])

  const result = data ? buildLegalLeave(data.staff, data.work, timeOffs, year, todayYmd()) : null

  return (
    <StatSection title={`Законный отпуск ${year} (HPP / DPP)`} id="timeoff-legal" count={result?.rows.length} defaultOpen>
      {error ? (
        <div role="alert" className="py-12 text-center text-[13px] font-semibold text-neg">
          Не удалось загрузить договоры и часы — обновите страницу.
        </div>
      ) : !result ? (
        <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">Načítání…</div>
      ) : (
        <>
          {result.rows.length === 0 ? (
            <div className="py-8 text-center text-[13px] font-semibold text-ink-faint">
              В {year} году нет сотрудников с договором HPP или DPP.
            </div>
          ) : (
            <TableWrapper>
              <table className="w-full text-left min-w-[760px]" data-testid="timeoff-legal">
                <thead>
                  <tr>
                    <Cell title="Сотрудник" asHeader />
                    <Cell title="Договор в году" asHeader />
                    <Cell title="Отработано" asHeader className="text-right" />
                    <Cell title="Положено, ч" asHeader className="text-right" />
                    <Cell title="Использовано" asHeader className="text-right" />
                    <Cell title="Осталось, ч" asHeader className="text-right" />
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <LegalRow key={`${r.personalId}:${r.type}`} row={r} />
                  ))}
                </tbody>
              </table>
            </TableWrapper>
          )}
          {result.noContract.length > 0 && (
            <p className={`${mutedCls} mt-3`} data-testid="timeoff-legal-nocontract">
              Без договора HPP/DPP в карточке (IČO или не заполнено — в расчёт не входят): {result.noContract.join(', ')}.
              Договор вносится в «Сотрудники» → карточка → «Договор».
            </p>
          )}
          <p className={`${mutedCls} mt-2`}>
            HPP: 40 ч/нед → 160 ч за полный год, за часть года — 1/52 за каждую неделю; день отпуска = 8 ч (Пн–Пт без
            праздников). DPP: 80 ч/52 за каждые 20 отработанных часов (по work-time, не больше {DPP_YEAR_LIMIT} ч), нужно
            ≥ 4 недель договора и ≥ 80 ч; день отпуска = средняя смена. Считаются только оплачиваемые записи «Отпуск»,
            включая внесённые будущие. Остаток прошлого года не учтён.
          </p>
        </>
      )}
    </StatSection>
  )
}

function LegalRow({ row: r }: { row: LegalLeaveRow }) {
  const worked =
    r.hoursWorked == null
      ? '—'
      : r.hoursCounted != null && r.hoursCounted < r.hoursWorked
        ? `${h(r.hoursWorked)} ч (в расчёт ${h(r.hoursCounted)})`
        : `${h(r.hoursWorked)} ч`
  const used =
    r.usedDays === 0
      ? '—'
      : r.hoursPerDay == null
        ? `${r.usedDays} ${daysWord(r.usedDays)}`
        : `${r.usedDays} ${daysWord(r.usedDays)} = ${h(r.usedHours)} ч`
  return (
    <tr data-legal={`${r.personalId}:${r.type}`}>
      <td className="px-3 py-[10px] border-b border-line-soft">
        <div className="text-[14px] font-bold text-ink">{r.name}</div>
        {r.note && <div className="text-[11.5px] font-semibold text-warn mt-0.5">{r.note}</div>}
      </td>
      <td className="px-3 py-[10px] border-b border-line-soft text-[13px] font-semibold text-ink-body">
        <span className="font-extrabold">{r.type.toUpperCase()}</span> {fmtCsDate(r.from)} — {fmtCsDate(r.to)}
        {r.source === 'rates' && (
          <span className="block text-[11px] font-semibold text-ink-faint" title="Договора в карточке нет — тип и даты взяты из ставок">
            по ставкам
          </span>
        )}
      </td>
      <Cell title={worked} className="text-right" />
      <Cell title={h(r.entitlement)} className="text-right font-bold text-info" />
      <Cell title={used} className="text-right" />
      <Cell
        title={h(r.remaining)}
        className={`text-right text-[14px] font-extrabold ${r.remaining < 0 ? 'text-neg' : 'text-pos'}`}
      />
    </tr>
  )
}
