import { useEffect, useState } from 'react'
import { fmtCsDate, todayYmd } from '../../../../../utils/date'
import { mutedCls } from '../../../../../ui/kit'
import { Cell } from '../../../../dashboard/components/Cell'
import { StatSection } from '../../../components/StatSection'
import { TableWrapper } from '../../../components/TableWrapper'
import {
  buildLegalLeave,
  fetchStaffForLeave,
  DAY_HOURS,
  DPP_MONTHLY_HOURS,
  DPP_YEAR_LIMIT,
  type StaffForLeave,
  type LegalLeaveRow,
} from '../../fetch/legalLeave'
import type { TimeOffRecord } from '../../fetch/timeOff'

const h = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
const daysWord = (n: number) => (n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní')
const monthsWord = (n: number) => (n === 1 ? 'měsíc' : n >= 2 && n <= 4 ? 'měsíce' : 'měsíců')

// «Отпуск {год}» (s316): одна таблица по работающим сотрудникам — законный отпуск
// HPP/DPP (положено / использовано / осталось) + дни больничного. Правила — fetch/legalLeave.ts.
export function LegalLeaveSection({ year, timeOffs }: { year: number; timeOffs: TimeOffRecord[] }) {
  const [staff, setStaff] = useState<StaffForLeave[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let alive = true
    fetchStaffForLeave()
      .then((s) => alive && setStaff(s))
      .catch(() => alive && setError(true))
    return () => {
      alive = false
    }
  }, [])

  const rows = staff ? buildLegalLeave(staff, timeOffs, year, todayYmd()) : null

  return (
    <StatSection title={`Dovolená ${year}`} id="timeoff-legal" count={rows?.length} defaultOpen>
      {error ? (
        <div role="alert" className="py-12 text-center text-[13px] font-semibold text-neg">
          Nepodařilo se načíst zaměstnance — obnovte stránku.
        </div>
      ) : !rows ? (
        <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">Načítání…</div>
      ) : rows.length === 0 ? (
        <div className="py-8 text-center text-[13px] font-semibold text-ink-faint">Žádní pracující zaměstnanci.</div>
      ) : (
        <>
          <TableWrapper>
            <table className="w-full text-left min-w-[760px]" data-testid="timeoff-legal">
              <thead>
                <tr>
                  <Cell title="Zaměstnanec" asHeader />
                  <Cell title="Smlouva" asHeader />
                  <Cell title="Nárok, h" asHeader className="text-right" />
                  <Cell title="Využito" asHeader className="text-right" />
                  <Cell title="Zbývá, h" asHeader className="text-right" />
                  <Cell title="Nemoc, dnů" asHeader className="text-right" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <LegalRow key={r.personalId} row={r} />
                ))}
              </tbody>
            </table>
          </TableWrapper>
          <p className={`${mutedCls} mt-3`}>
            HPP: 160 h za celý rok (40 h/týden), za část roku — 1/52 za každý týden; den dovolené = {DAY_HOURS} h, jen Po–Pá bez svátků. DPP: {DPP_MONTHLY_HOURS} h za každý měsíc práce (nejvýše {DPP_YEAR_LIMIT} h za rok), dovolená 80 h/52 za každých 20 h — je potřeba ≥ 4 týdny práce a ≥ 80 h; den dovolené = {DAY_HOURS} h, kterýkoli den. Kdo nemá v kartě smlouvu, počítá se jako DPP. Počítají se placené záznamy „Dovolená“ včetně zapsaných budoucích. Zůstatek z minulého roku není zahrnut.
          </p>
        </>
      )}
    </StatSection>
  )
}

function LegalRow({ row: r }: { row: LegalLeaveRow }) {
  const used = r.usedDays === 0 ? '—' : `${r.usedDays} ${daysWord(r.usedDays)} = ${h(r.usedHours)} h`
  return (
    <tr data-legal={r.personalId}>
      <td className="px-3 py-[10px] border-b border-line-soft">
        <div className="text-[14px] font-bold text-ink">{r.name}</div>
        {r.note && <div className="text-[11.5px] font-semibold text-warn mt-0.5">{r.note}</div>}
      </td>
      <td className="px-3 py-[10px] border-b border-line-soft text-[13px] font-semibold text-ink-body">
        <span className="font-extrabold">{r.type.toUpperCase()}</span>
        {r.start && <> od {fmtCsDate(r.start)}</>}
        {r.months != null && (
          <span className="block text-[11px] font-semibold text-ink-faint">
            {r.months} {monthsWord(r.months)} × {DPP_MONTHLY_HOURS} h = {h(r.months * DPP_MONTHLY_HOURS)} h
            {r.hoursCounted != null && r.hoursCounted < r.months * DPP_MONTHLY_HOURS && <> (do výpočtu {h(r.hoursCounted)})</>}
          </span>
        )}
      </td>
      <Cell title={h(r.entitlement)} className="text-right font-bold text-info" />
      <Cell title={used} className="text-right" />
      <Cell
        title={h(r.remaining)}
        className={`text-right text-[14px] font-extrabold ${r.remaining < 0 ? 'text-neg' : 'text-pos'}`}
      />
      <Cell
        title={r.sickDays ? String(r.sickDays) : '—'}
        className={`text-right ${r.sickDays ? 'text-warn font-bold' : 'text-ink-disabled'}`}
      />
    </tr>
  )
}
