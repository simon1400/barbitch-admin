import { useMonthYear } from '../../../../hooks/useMonthYear'
import { useState, useEffect, useCallback } from 'react'
import { Select } from '../../../dashboard/components/Select'
import { Cell } from '../../../dashboard/components/Cell'
import { StatSection } from '../../components/StatSection'
import { TableWrapper } from '../../components/TableWrapper'
import { fmtCsDate } from '../../../../utils/date'
import { getCancellations, type CancellationsData } from '../fetch/cancellations'

import { kc } from '../../../../utils/money'
const fmtH = (min: number) => `${Math.round((min / 60) * 10) / 10} h`
const fmtDate = fmtCsDate

export default function CancellationsTab() {
  const { month, setMonth, year, setYear } = useMonthYear()
  const [data, setData] = useState<CancellationsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await getCancellations(month, year))
    } catch {
      setError('Nepodařilo se načíst data')
    } finally {
      setLoading(false)
    }
  }, [month, year])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <div className="text-ink-soft py-8 text-center">Načítání…</div>

  return (
    <>
      <div className="mb-6 flex justify-between items-center gap-3 flex-wrap sticky top-0 z-40">
        <Select month={month} setMonth={setMonth} year={year} setYear={setYear} />
        <span className="text-xs text-ink-faint">
          No-show = skutečná ztráta · zrušení = horní odhad (termín mohl být znovu obsazen)
        </span>
      </div>

      {error || !data ? (
        <div className="text-neg py-8 text-center">{error}</div>
      ) : (
        <>
          <div className="flex gap-4 flex-wrap mb-6">
            <div className="bg-white rounded-lg shadow-sm px-4 py-3">
              <div className="text-xs text-ink-faint">No-show</div>
              <div className="text-2xl font-bold text-neg">{data.noshow.count}</div>
              <div className="text-xs text-ink-faint mt-1">
                {fmtH(data.noshow.lostMin)} · {kc(data.noshow.lostMoney)}
              </div>
            </div>
            <div className="bg-white rounded-lg shadow-sm px-4 py-3">
              <div className="text-xs text-ink-faint">Zrušené</div>
              <div className="text-2xl font-bold text-warn">{data.cancelled.count}</div>
              <div className="text-xs text-ink-faint mt-1">
                {fmtH(data.cancelled.lostMin)} · {kc(data.cancelled.lostMoney)}
              </div>
            </div>
            <div className="bg-white rounded-lg shadow-sm px-4 py-3">
              <div className="text-xs text-ink-faint">Uskutečněných návštěv</div>
              <div className="text-2xl font-bold text-ink">{data.totalVisits}</div>
              <div className="text-xs text-ink-faint mt-1">
                podíl no-show:{' '}
                {data.totalVisits + data.noshow.count
                  ? Math.round(
                      (data.noshow.count / (data.totalVisits + data.noshow.count)) * 100,
                    )
                  : 0}{' '}
                %
              </div>
            </div>
          </div>

          <StatSection title="Podle masterů" id="cancel-masters" defaultOpen>
            {data.byMaster.length === 0 ? (
              <div className="text-ink-soft py-8 text-center">Za měsíc nejsou žádná zrušení.</div>
            ) : (
              <TableWrapper>
                <table className="w-full text-left min-w-[620px]">
                  <thead>
                    <tr>
                      <Cell title="Master" asHeader />
                      <Cell title="No-show" asHeader />
                      <Cell title="Ztráta (no-show)" asHeader />
                      <Cell title="Zrušené" asHeader />
                      <Cell title="Objem zrušených" asHeader />
                    </tr>
                  </thead>
                  <tbody>
                    {data.byMaster.map((m) => (
                      <tr key={m.name} className="hover:bg-surface-hover transition-colors">
                        <Cell title={m.name} className="font-medium" />
                        <Cell
                          title={m.noshow.count ? String(m.noshow.count) : '—'}
                          className={m.noshow.count ? 'text-neg font-semibold' : ''}
                        />
                        <Cell
                          title={m.noshow.count ? `${fmtH(m.noshow.lostMin)} · ${kc(m.noshow.lostMoney)}` : '—'}
                        />
                        <Cell title={m.cancelled.count ? String(m.cancelled.count) : '—'} />
                        <Cell
                          title={m.cancelled.count ? `${fmtH(m.cancelled.lostMin)} · ${kc(m.cancelled.lostMoney)}` : '—'}
                        />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrapper>
            )}
          </StatSection>

          <StatSection title="Klienti se zrušenými rezervacemi (top 15)" id="cancel-clients">
            {data.topClients.length === 0 ? (
              <div className="text-ink-soft py-8 text-center">Žádná data.</div>
            ) : (
              <TableWrapper>
                <table className="w-full text-left min-w-[620px]">
                  <thead>
                    <tr>
                      <Cell title="Klient" asHeader />
                      <Cell title="No-show" asHeader />
                      <Cell title="Zrušené" asHeader />
                      <Cell title="Částka rezervací" asHeader />
                      <Cell title="Poslední" asHeader />
                    </tr>
                  </thead>
                  <tbody>
                    {data.topClients.map((c) => (
                      <tr key={c.customerId} className="hover:bg-surface-hover transition-colors">
                        <Cell title={c.name} className="font-medium" />
                        <Cell
                          title={c.noshowCount ? String(c.noshowCount) : '—'}
                          className={c.noshowCount ? 'text-neg font-semibold' : ''}
                        />
                        <Cell title={c.cancelledCount ? String(c.cancelledCount) : '—'} />
                        <Cell title={kc(c.lostMoney)} />
                        <Cell title={fmtDate(c.lastDate)} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrapper>
            )}
          </StatSection>

          <StatSection title="Podle dnů v týdnu" id="cancel-weekdays">
            <TableWrapper>
              <table className="w-full text-left min-w-[620px]">
                <thead>
                  <tr>
                    <Cell title="Den" asHeader />
                    <Cell title="No-show" asHeader />
                    <Cell title="Zrušené" asHeader />
                  </tr>
                </thead>
                <tbody>
                  {data.byWeekday.map((d) => (
                    <tr key={d.label} className="hover:bg-surface-hover transition-colors">
                      <Cell title={d.label} className="font-medium" />
                      <Cell title={d.noshow ? String(d.noshow) : '—'} />
                      <Cell title={d.cancelled ? String(d.cancelled) : '—'} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrapper>
          </StatSection>
        </>
      )}
    </>
  )
}
