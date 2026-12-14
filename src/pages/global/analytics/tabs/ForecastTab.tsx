import { useState, useEffect, useCallback } from 'react'
import { Cell } from '../../../dashboard/components/Cell'
import { RevenueBarChart } from '../components/RevenueBarChart'
import { TableWrapper } from '../../components/TableWrapper'
import { getForecast, type ForecastData } from '../fetch/forecast'
import {
  badgeNegCls,
  badgePosCls,
  bodyBoldCls,
  cardCls,
  cardPadCls,
  cardTitleCls,
  hintCls,
  mutedCls,
  pillCls,
  tileAccentCls,
  tileCls,
  tileLabelAccentCls,
  tileLabelCls,
  tileSubCls,
} from '../../../../ui/kit'

import { kc } from '../../../../utils/money'
import { RefreshButton } from '../../../../components/RefreshButton'

// Прирост в % против базы; null когда база 0 (сравнивать не с чем)
const growthPct = (cur: number, base: number): number | null =>
  base > 0 ? Math.round((cur / base - 1) * 100) : null

const PctBadge = ({ pct, title }: { pct: number; title?: string }) => (
  <span
    title={title}
    className={`whitespace-nowrap cursor-default ${pct >= 0 ? badgePosCls : badgeNegCls}`}
  >
    {pct >= 0 ? `+${pct} %` : `${pct} %`}
  </span>
)

// Рост от ×3 (+200 %) показываем множителем «×11,7» — проценты вроде «+1073 %»
// нечитаемы. База сравнения — в title-тултипе.
const fmtFactor = (cur: number, base: number) =>
  `×${(cur / base).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })}`

const GrowthBadge = ({ cur, base, title }: { cur: number; base: number; title?: string }) => {
  const p = growthPct(cur, base)
  if (p === null) return null
  if (p >= 200) {
    return (
      <span title={title} className={`whitespace-nowrap cursor-default ${badgePosCls}`}>
        {fmtFactor(cur, base)}
      </span>
    )
  }
  return <PctBadge pct={p} title={title} />
}

const PERIOD_PRESETS = [3, 6, 12]

export default function ForecastTab() {
  const [data, setData] = useState<ForecastData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [periodN, setPeriodN] = useState<number | 'all'>(6)

  const load = useCallback(async (force = false) => {
    setLoading(true)
    setError(null)
    try {
      setData(await getForecast(force))
    } catch {
      setError('Nepodařilo se načíst data')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading)
    return <div className='py-12 text-center text-[13px] font-semibold text-ink-faint'>Načítání…</div>
  if (error || !data)
    return <div className='py-12 text-center text-[13px] font-semibold text-brand-alert'>{error}</div>

  const tempo = growthPct(data.actualToDate, data.prevMonthToSameDay)
  // прогнозы сравниваются с ИТОГОМ прошлого месяца (оба — оценка целого месяца;
  // сравнение с «той же датой» тут было бы нечестным: целый месяц vs часть)
  const runRateVsPrev = growthPct(data.forecastRunRate, data.prevMonthTotal)
  const bookedVsPrev = growthPct(data.forecastBooked, data.prevMonthTotal)
  const monthProgress = Math.round((data.daysPassed / data.daysTotal) * 100)
  const vsPrevTitle = `proti výsledku minulého měsíce: ${kc(data.prevMonthTotal)}`

  // ---- Динамика за период (история = все полные месяцы, срез выбирается кнопками) ----
  const history = data.history
  const period = periodN === 'all' ? history : history.slice(-periodN)
  const prevPeriod = periodN === 'all' ? [] : history.slice(-2 * periodN, -periodN)
  // сравнивать периоды честно можно только когда предыдущий период ПОЛНЫЙ (та же длина)
  const hasPrevPeriod = periodN !== 'all' && prevPeriod.length === periodN
  const periodRevenue = period.reduce((a, h) => a + h.revenue, 0)
  const periodVisits = period.reduce((a, h) => a + h.visits, 0)
  const prevRevenue = prevPeriod.reduce((a, h) => a + h.revenue, 0)
  const prevVisits = prevPeriod.reduce((a, h) => a + h.visits, 0)
  const first = period[0]
  const last = period[period.length - 1]
  const periodGrowth = period.length >= 2 && first ? growthPct(last.revenue, first.revenue) : null
  const avgMonthRevenue = period.length ? Math.round(periodRevenue / period.length) : 0
  const periodLabel = first && last ? `${first.label} — ${last.label}` : ''

  return (
    <>
      {/* Верхняя строка: дисклеймер + обновить */}
      <div className='flex items-center justify-between gap-3 mb-3 flex-wrap'>
        <span className={mutedCls}>
          Částky = ceny rezervací (bez slev a doprodejů) — odhad tempa, ne pokladna.
        </span>
        <RefreshButton onClick={() => load(true)} loading={loading} />
      </div>

      {/* Герой-карточка: формула прогноза */}
      <div className={cardPadCls}>
        <div className='flex items-center justify-between gap-3 mb-2'>
          <span className={bodyBoldCls}>
            Den {data.daysPassed} z {data.daysTotal}
          </span>
          <span className={mutedCls}>{monthProgress} % měsíce uplynulo</span>
        </div>
        <div className='h-2 rounded-full bg-line-soft overflow-hidden mb-5'>
          <div
            className='h-full rounded-full bg-gradient-to-r from-brand to-brand-grad-to'
            style={{ width: `${monthProgress}%` }}
          />
        </div>

        <div className='grid grid-cols-1 md:grid-cols-[1fr_20px_1fr_20px_1.2fr] gap-3 items-center'>
          <div>
            <div className={tileLabelCls}>Už vyděláno (skutečnost)</div>
            <div className='text-[22px] font-extrabold text-ink'>
              {kc(data.actualToDate)}
            </div>
            <div className={tileSubCls}>{data.visitsToDate} návštěv od 1. dne měsíce</div>
          </div>
          <span className='text-[18px] font-bold text-ink-disabled text-center'>＋</span>
          <div>
            <div className={tileLabelCls}>Rezervováno do konce měsíce</div>
            <div className='text-[22px] font-extrabold text-ink'>
              {kc(data.futureBooked)}
            </div>
            <div className={tileSubCls}>{data.futureVisits} aktivních rezervací</div>
          </div>
          <span className='text-[18px] font-bold text-ink-disabled text-center'>＝</span>
          <div className={tileAccentCls}>
            <div className={tileLabelAccentCls}>
              Minimální prognóza
            </div>
            <div className='flex items-center gap-2 flex-wrap'>
              <span className='text-[22px] font-extrabold text-brand-dark whitespace-nowrap'>
                {kc(data.forecastBooked)}
              </span>
              {bookedVsPrev !== null && <PctBadge pct={bookedVsPrev} title={vsPrevTitle} />}
            </div>
            <div className='text-[11.5px] font-semibold text-brand-soft mt-[3px]'>
              pokud nepřibudou nové rezervace · % k výsledku minulého měsíce
            </div>
          </div>
        </div>
      </div>

      {/* Вторичные показатели */}
      <div className='grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3.5'>
        <div className={`${cardCls} px-5 py-4`}>
          <div className={tileLabelCls}>Prognóza podle tempa rezervací</div>
          <div className='flex items-center gap-2 flex-wrap'>
            <span className='text-[20px] font-extrabold text-ink whitespace-nowrap'>
              {kc(data.forecastRunRate)}
            </span>
            {runRateVsPrev !== null && <PctBadge pct={runRateVsPrev} title={vsPrevTitle} />}
          </div>
          <div className={tileSubCls}>
            pokud návštěvy půjdou stejným tempem: skutečnost ÷ {data.daysPassed} dní × {data.daysTotal} dní
          </div>
        </div>
        <div className={`${cardCls} px-5 py-4`}>
          <div className={tileLabelCls}>Minulý měsíc ke stejnému dni</div>
          <div className='flex items-center gap-2 flex-wrap'>
            <span className='text-[20px] font-extrabold text-ink whitespace-nowrap'>
              {kc(data.prevMonthToSameDay)}
            </span>
            {tempo !== null && (
              <PctBadge
                pct={tempo}
                title={`naše skutečnost ${kc(data.actualToDate)} proti ${kc(data.prevMonthToSameDay)} k ${data.daysPassed}. dni minulého měsíce`}
              />
            )}
          </div>
          <div className={tileSubCls}>
            k {data.daysPassed}. dni · zelené % = jsme rychlejší než minulý měsíc
          </div>
        </div>
        <div className={`${cardCls} px-5 py-4`}>
          <div className={tileLabelCls}>Minulý měsíc (celkem)</div>
          <div className='text-[20px] font-extrabold text-ink'>
            {kc(data.prevMonthTotal)}
          </div>
          <div className={tileSubCls}>všechny tržby podle rezervací za měsíc</div>
        </div>
        <div className={`${cardCls} px-5 py-4`}>
          <div className={tileLabelCls}>Náklady měsíce</div>
          <div className='text-[20px] font-extrabold text-ink'>
            {kc(data.expensesMonth)}
          </div>
          <div className={tileSubCls}>z kolekce „Náklady“ (aktuální měsíc)</div>
        </div>
      </div>

      {/* Динамика за период */}
      <div className={cardPadCls}>
        <div className='flex items-center justify-between gap-3 flex-wrap mb-1'>
          <h2 className={cardTitleCls}>Vývoj za období</h2>
          <div className='flex gap-1 flex-wrap'>
            {PERIOD_PRESETS.map((n) => (
              <button
                key={n}
                onClick={() => setPeriodN(n)}
                disabled={history.length < n}
                title={history.length < n ? `data jsou jen za ${history.length} měs.` : undefined}
                className={`${pillCls(periodN === n)} disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                {n} měs.
              </button>
            ))}
            <button onClick={() => setPeriodN('all')} className={pillCls(periodN === 'all')}>
              Za celou dobu ({history.length} měs.)
            </button>
          </div>
        </div>
        <div className='text-[12px] font-semibold text-ink-faint mb-4'>
          {periodLabel} · jen celé měsíce (aktuální se nepočítá)
        </div>

        {period.length === 0 ? (
          <div className='py-12 text-center text-[13px] font-semibold text-ink-faint'>
            Za období nejsou žádná data
          </div>
        ) : (
          <>
            {/* Сводка прироста за период */}
            <div className='grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-[18px]'>
              <div className={tileCls}>
                <div className={tileLabelCls}>Tržby za období</div>
                <div className='flex items-center gap-[7px] flex-wrap'>
                  <span className='text-[19px] font-extrabold text-ink whitespace-nowrap'>
                    {kc(periodRevenue)}
                  </span>
                  {hasPrevPeriod && (
                    <GrowthBadge
                      cur={periodRevenue}
                      base={prevRevenue}
                      title={`proti předchozím ${periodN} měs.: ${kc(prevRevenue)}`}
                    />
                  )}
                </div>
                <div className={tileSubCls}>
                  {hasPrevPeriod
                    ? `předch. ${periodN} měs.: ${kc(prevRevenue)}`
                    : 'není s čím porovnat — chybí historie'}
                </div>
              </div>
              <div className={tileCls}>
                <div className={tileLabelCls}>Návštěv za období</div>
                <div className='flex items-center gap-[7px] flex-wrap'>
                  <span className='text-[19px] font-extrabold text-ink'>{periodVisits}</span>
                  {hasPrevPeriod && (
                    <GrowthBadge
                      cur={periodVisits}
                      base={prevVisits}
                      title={`proti předchozím ${periodN} měs.: ${prevVisits} návštěv`}
                    />
                  )}
                </div>
                <div className={tileSubCls}>
                  průměrně {Math.round(periodVisits / period.length)} měsíčně
                </div>
              </div>
              <div className={tileCls}>
                <div className={tileLabelCls}>Růst za období</div>
                <div
                  className={`text-[19px] font-extrabold ${
                    periodGrowth === null
                      ? 'text-ink'
                      : periodGrowth >= 0
                        ? 'text-pos'
                        : 'text-neg'
                  }`}
                >
                  {periodGrowth === null
                    ? '—'
                    : periodGrowth >= 200 && first && last
                      ? fmtFactor(last.revenue, first.revenue)
                      : `${periodGrowth >= 0 ? '+' : ''}${periodGrowth} %`}
                </div>
                <div className={tileSubCls}>
                  {periodGrowth !== null && periodGrowth >= 200
                    ? `měsíční tržby: ${first?.label} → ${last?.label} (kolikrát více)`
                    : `${first?.label} → ${last?.label} (podle měsíčních tržeb)`}
                </div>
              </div>
              <div className={tileCls}>
                <div className={tileLabelCls}>Průměrný měsíc</div>
                <div className='text-[19px] font-extrabold text-ink'>
                  {kc(avgMonthRevenue)}
                </div>
                <div className={tileSubCls}>tržby ÷ {period.length} měs.</div>
              </div>
            </div>

            <div className='mb-2'>
              <RevenueBarChart data={period} />
            </div>
            <p className={`m-0 mb-6 ${hintCls}`}>
              Čára — tržby podle rezervací; návštěvy se zobrazí po najetí myší a v tabulce níže.
            </p>

            <TableWrapper>
              <table className='w-full text-left min-w-[560px]'>
                <thead>
                  <tr>
                    <Cell title="Měsíc" asHeader />
                    <Cell title="Návštěv" asHeader />
                    <Cell title="Tržby podle rezervací" asHeader />
                    <Cell title="K předch. měsíci" asHeader />
                    <Cell title="K začátku období" asHeader />
                  </tr>
                </thead>
                <tbody>
                  {period.map((h, i) => {
                    // MoM первой строки периода считается против месяца ДО периода (из общей истории)
                    const histIdx = history.length - period.length + i
                    const prevRow = histIdx > 0 ? history[histIdx - 1] : null
                    return (
                      <tr key={h.month} className='hover:bg-surface-hover transition-colors'>
                        <Cell title={h.label} className='font-bold text-ink' />
                        <Cell title={String(h.visits)} />
                        <td className='p-4 border-b border-line-soft'>
                          <span className='text-[13.5px] font-bold text-brand-dark whitespace-nowrap'>
                            {kc(h.revenue)}
                          </span>
                        </td>
                        <td className='p-4 border-b border-line-soft'>
                          {prevRow && prevRow.revenue > 0 ? (
                            <GrowthBadge
                              cur={h.revenue}
                              base={prevRow.revenue}
                              title={`${prevRow.label}: ${kc(prevRow.revenue)}`}
                            />
                          ) : (
                            <span className='text-ink-disabled'>—</span>
                          )}
                        </td>
                        <td className='p-4 border-b border-line-soft'>
                          {i > 0 && first && first.revenue > 0 ? (
                            <GrowthBadge
                              cur={h.revenue}
                              base={first.revenue}
                              title={`proti ${first.label}: ${kc(first.revenue)}`}
                            />
                          ) : (
                            <span className='text-ink-disabled'>—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                  <tr className='bg-surface-tile'>
                    <Cell title="Celkem" className='font-bold text-ink' />
                    <Cell title={String(periodVisits)} className='font-bold' />
                    <td className='p-4 border-b border-line-soft'>
                      <span className='text-[14px] font-extrabold text-brand-dark whitespace-nowrap'>
                        {kc(periodRevenue)}
                      </span>
                    </td>
                    <td className='p-4 border-b border-line-soft' />
                    <td className='p-4 border-b border-line-soft' />
                  </tr>
                </tbody>
              </table>
            </TableWrapper>
            <p className={`m-0 mt-3 ${hintCls}`}>
              „K předch. měsíci“ — změna proti předchozímu měsíci. „K začátku období“ — proti prvnímu měsíci období ({first?.label}); ×N = kolikrát je měsíc větší.
              {periodN === 'all' &&
                ' Základ „Za celou dobu“ je měsíc otevření salonu s malými tržbami, proto jsou násobky tak velké.'}
            </p>
          </>
        )}
      </div>
    </>
  )
}
