import { useEffect, useState } from 'react'

import { ClientsStackedBarChart } from '../components/ClientsStackedBarChart'
import { WeekdayLineChart } from '../components/WeekdayLineChart'
import { getClientStats, type ClientStats } from '../fetch/clientStats'
import { Cell } from '../../../dashboard/components/Cell'
import { StatSection } from '../../components/StatSection'
import { TableWrapper } from '../../components/TableWrapper'
import { tileLabelCls, tileValueAccentCls, tileValueCls } from '../../../../ui/kit'
import { RefreshButton } from '../../../../components/RefreshButton'

const SummaryCard = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
  <div className={'bg-white rounded-xl shadow-md p-4 flex-1 min-w-[140px]'}>
    <div className={tileLabelCls}>{label}</div>
    <div className={accent ? tileValueAccentCls : tileValueCls}>{value}</div>
  </div>
)

export default function ClientsTab() {
  const [data, setData] = useState<ClientStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = async (force = false) => {
    setLoading(true)
    setError(null)
    try {
      setData(await getClientStats(force))
    } catch {
      setError('Nepodařilo se načíst data. Zkuste to znovu.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  if (loading) {
    return <div className={'py-12 text-center text-sm text-ink-faint'}>Načítání…</div>
  }

  if (error || !data) {
    return (
      <div className={'py-12 text-center'}>
        <p className={'text-sm text-neg mb-4'}>{error ?? 'Žádná data'}</p>
        <RefreshButton onClick={() => load(true)} loading={loading} />
      </div>
    )
  }

  const { monthlyRows, currentRow, monthlyTotals, weekdayRows, weekdayWindowLabel } = data
  const chartData = [...monthlyRows, currentRow]
  const minNewPct = Math.min(...monthlyRows.map((r) => r.newPct))
  const maxVisitsPerDay = Math.max(...weekdayRows.map((r) => r.clientsPerDay))
  const minVisitsPerDay = Math.min(...weekdayRows.map((r) => r.clientsPerDay))

  return (
    <>
      <div className={'mb-6 flex justify-end'}>
        <RefreshButton onClick={() => load(true)} loading={loading} />
      </div>

      <StatSection title={'Noví a opakovaní klienti podle měsíců'} id={'clients-monthly'} defaultOpen>
        <p className={'text-[12.5px] leading-[1.55] font-medium text-ink-hint mb-3.5'}>
          Podle data návštěvy, unikátní klienti, bez zrušených rezervací. „Nový“ — první návštěva v celé historii připadla na tento měsíc; „Opakovaný“ — byl zde už dříve (podruhé a vícekrát).
        </p>

        <div className={'flex flex-wrap gap-3 mb-6'}>
          <SummaryCard
            label={'Klientů celkem (6 měs.)'}
            value={String(monthlyTotals.total)}
          />
          <SummaryCard label={'Noví (6 měs.)'} value={String(monthlyTotals.newClients)} accent />
          <SummaryCard label={'Opakovaní (6 měs.)'} value={String(monthlyTotals.returning)} />
          <SummaryCard label={'Nových průměrně / měs.'} value={String(monthlyTotals.avgNewPerMonth)} />
          <SummaryCard label={'Podíl nových'} value={`${monthlyTotals.newPct}%`} />
        </div>

        <div className={'mb-6'}>
          <ClientsStackedBarChart data={chartData} />
        </div>

        <TableWrapper>
          <table className={'w-full text-left min-w-[620px]'}>
            <thead>
              <tr>
                <Cell title={'Měsíc'} asHeader />
                <Cell title={'Celkem'} asHeader />
                <Cell title={'Noví'} asHeader />
                <Cell title={'Opakovaní'} asHeader />
                <Cell title={'% nových'} asHeader />
              </tr>
            </thead>
            <tbody>
              {monthlyRows.map((r) => (
                <tr
                  key={r.month}
                  className={
                    r.newPct > 50
                      ? 'bg-red-200 hover:bg-red-300 transition-colors'
                      : r.newPct === minNewPct
                        ? 'bg-green-200 hover:bg-green-300 transition-colors'
                        : 'hover:bg-surface-hover transition-colors'
                  }
                >
                  <Cell title={r.label} />
                  <Cell title={String(r.total)} />
                  <Cell title={String(r.newClients)} />
                  <Cell title={String(r.returning)} />
                  <Cell title={`${r.newPct}%`} />
                </tr>
              ))}
              <tr className={'hover:bg-surface-hover transition-colors'}>
                <Cell title={`${currentRow.label} (probíhá)`} className={'text-ink-faint italic'} />
                <Cell title={String(currentRow.total)} className={'text-ink-faint italic'} />
                <Cell title={String(currentRow.newClients)} className={'text-ink-faint italic'} />
                <Cell title={String(currentRow.returning)} className={'text-ink-faint italic'} />
                <Cell title={`${currentRow.newPct}%`} className={'text-ink-faint italic'} />
              </tr>
              <tr className={'bg-surface-tile font-bold'}>
                <Cell title={'Celkem (6 měs.)'} className={'font-bold'} />
                <Cell title={String(monthlyTotals.total)} className={'font-bold'} />
                <Cell title={String(monthlyTotals.newClients)} className={'font-bold'} />
                <Cell title={String(monthlyTotals.returning)} className={'font-bold'} />
                <Cell title={`${monthlyTotals.newPct}%`} className={'font-bold'} />
              </tr>
            </tbody>
          </table>
        </TableWrapper>
      </StatSection>

      <StatSection title={'Vytížení podle dnů v týdnu'} id={'clients-weekday'} defaultOpen>
        <p className={'text-[12.5px] leading-[1.55] font-medium text-ink-hint mb-3.5'}>
          Za období {weekdayWindowLabel}. „Návštěvy“ — klient se počítá jednou za den; „prac. dnů“ — kolik takových dnů v týdnu bylo v období.
        </p>

        <div className={'mb-6'}>
          <WeekdayLineChart data={weekdayRows} />
        </div>

        <TableWrapper>
          <table className={'w-full text-left min-w-[620px]'}>
            <thead>
              <tr>
                <Cell title={'Den v týdnu'} asHeader />
                <Cell title={'Rezervací'} asHeader />
                <Cell title={'Návštěv klientů'} asHeader />
                <Cell title={'Prac. dnů'} asHeader />
                <Cell title={'Rezerv./den'} asHeader />
                <Cell title={'Návštěv/den'} asHeader />
              </tr>
            </thead>
            <tbody>
              {weekdayRows.map((r) => (
                <tr
                  key={r.dow}
                  className={
                    r.clientsPerDay === maxVisitsPerDay
                      ? 'bg-green-200 hover:bg-green-300 transition-colors'
                      : r.clientsPerDay === minVisitsPerDay
                        ? 'bg-red-200 hover:bg-red-300 transition-colors'
                        : 'hover:bg-surface-hover transition-colors'
                  }
                >
                  <Cell title={r.label} />
                  <Cell title={String(r.reservations)} />
                  <Cell title={String(r.clients)} />
                  <Cell title={String(r.workingDays)} />
                  <Cell title={String(r.reservationsPerDay)} />
                  <Cell title={String(r.clientsPerDay)} />
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      </StatSection>
    </>
  )
}
