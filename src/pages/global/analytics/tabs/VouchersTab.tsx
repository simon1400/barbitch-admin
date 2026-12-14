import { useState, useEffect, useCallback } from 'react'
import { Cell } from '../../../dashboard/components/Cell'
import { StatSection } from '../../components/StatSection'
import { TableWrapper } from '../../components/TableWrapper'
import { fmtCsDate, daysText } from '../../../../utils/date'
import { getVouchersReport, type VouchersReport } from '../fetch/vouchersReport'

import { kc } from '../../../../utils/money'
const fmtDate = fmtCsDate
const ageDays = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return Math.floor((Date.now() - new Date(y, m - 1, day).getTime()) / 86400000)
}

export default function VouchersTab() {
  const [data, setData] = useState<VouchersReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await getVouchersReport())
    } catch {
      setError('Nepodařilo se načíst vouchery ze Strapi')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <div className="text-ink-soft py-8 text-center">Načítání…</div>
  if (error || !data) return <div className="text-neg py-8 text-center">{error}</div>

  return (
    <>
      <div className="flex gap-4 flex-wrap mb-6">
        <div className="bg-white rounded-lg shadow-sm px-4 py-3">
          <div className="text-xs text-ink-faint">Prodáno (zaplaceno) celkem</div>
          <div className="text-2xl font-bold text-ink">{data.paidTotalCount}</div>
          <div className="text-xs text-ink-faint mt-1">{kc(data.paidTotalSum)}</div>
        </div>
        <div className="bg-white rounded-lg shadow-sm px-4 py-3">
          <div className="text-xs text-ink-faint">Uplatněno</div>
          <div className="text-2xl font-bold text-pos">{data.realizedTotalCount}</div>
          <div className="text-xs text-ink-faint mt-1">{kc(data.realizedTotalSum)}</div>
        </div>
        <div className="bg-white rounded-lg shadow-sm px-4 py-3">
          <div className="text-xs text-ink-faint">Nevyužito (zaplaceno, neuplatněno)</div>
          <div className="text-2xl font-bold text-brand">{data.outstandingCount}</div>
          <div className="text-xs text-ink-faint mt-1">
            závazek {kc(data.outstandingSum)}
          </div>
        </div>
        {/* s329: доплаты за бумажные ваучеры — не номинал, отдельная выручка (печать, доставка) */}
        <div className="bg-white rounded-lg shadow-sm px-4 py-3">
          <div className="text-xs text-ink-faint">Příplatky za tištěné (tisk/doprava)</div>
          <div className="text-2xl font-bold text-ink">{kc(data.surchargeTotalSum)}</div>
          <div className="text-xs text-ink-faint mt-1">
            tisk {kc(data.paperFeeTotalSum)} · doprava {kc(data.deliveryFeeTotalSum)}
          </div>
          <div className="text-xs text-ink-faint">{data.surchargeTotalCount} voucherů · není zahrnuto v částkách výše</div>
        </div>
      </div>

      <StatSection title="Podle měsíců (posledních 12)" id="vouchers-monthly" defaultOpen>
        <TableWrapper>
          <table className="w-full text-left min-w-[680px]">
            <thead>
              <tr>
                <Cell title="Měsíc" asHeader />
                <Cell title="Objednáno" asHeader />
                <Cell title="Zaplaceno" asHeader />
                <Cell title="Částka prodejů" asHeader />
                <Cell title="Uplatněno" asHeader />
                <Cell title="Částka uplatnění" asHeader />
                <Cell title="Tisk" asHeader />
                <Cell title="Doprava" asHeader />
              </tr>
            </thead>
            <tbody>
              {data.byMonth.map((m) => (
                <tr key={m.month} className="hover:bg-surface-hover transition-colors">
                  <Cell title={m.label} className="font-medium" />
                  <Cell title={m.orderedCount ? String(m.orderedCount) : '—'} />
                  <Cell title={m.paidCount ? String(m.paidCount) : '—'} />
                  <Cell
                    title={m.paidSum ? kc(m.paidSum) : '—'}
                    className={m.paidSum ? 'text-brand' : ''}
                  />
                  <Cell title={m.realizedCount ? String(m.realizedCount) : '—'} />
                  <Cell title={m.realizedSum ? kc(m.realizedSum) : '—'} />
                  <Cell title={m.paperFeeSum ? kc(m.paperFeeSum) : '—'} />
                  <Cell title={m.deliveryFeeSum ? kc(m.deliveryFeeSum) : '—'} />
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      </StatSection>

      <StatSection
        title={`Nevyužité vouchery (${data.outstandingCount})`}
        id="vouchers-outstanding"
      >
        {data.outstanding.length === 0 ? (
          <div className="text-ink-soft py-8 text-center">Všechny zaplacené vouchery jsou využité.</div>
        ) : (
          <TableWrapper>
            <table className="w-full text-left min-w-[620px]">
              <thead>
                <tr>
                  <Cell title="Voucher" asHeader />
                  <Cell title="Kupující" asHeader />
                  <Cell title="Pro" asHeader />
                  <Cell title="Částka" asHeader />
                  <Cell title="Zaplacen" asHeader />
                  <Cell title="Stáří" asHeader />
                </tr>
              </thead>
              <tbody>
                {data.outstanding.map((v) => {
                  const age = v.datePay ? ageDays(v.datePay) : 0
                  return (
                    <tr key={v.documentId || v.id} className="hover:bg-surface-hover transition-colors">
                      <Cell title={v.idVoucher} className="font-mono text-xs" />
                      <Cell title={v.name} className="font-medium" />
                      <Cell title={v.forWhom || '—'} />
                      <Cell title={kc(v.sum)} className="text-brand" />
                      <Cell title={fmtDate(v.datePay)} />
                      <Cell
                        title={daysText(age)}
                        className={age > 300 ? 'text-neg font-semibold' : ''}
                      />
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </TableWrapper>
        )}
      </StatSection>
    </>
  )
}
