import { strapiQuery } from '../../../../lib/strapiQuery'
import { monthLabelRu, todayDate, ym } from '../../../../utils/date'
import { fetchAllPagesAxios } from '../../../../lib/strapiPaginate'

// Отчёт по ваучерам (Strapi коллекция vouchers).
// Жизненный цикл: dateOrder (заказан) → datePay (оплачен) → dateRealized (использован).
// «Висит» (liability) = оплачен, но не использован — обязательство салона.

interface VoucherRecord {
  id: number
  documentId: string
  name: string
  forWhom: string
  sum: number
  dateOrder: string
  datePay: string | null
  dateRealized: string | null
  idVoucher: string
  paymentStatus: string | null
  /** s329: doplatek za tištěný voucher (tisk/doprava) — zvláštní výnos, ne nominál */
  surcharge: number
  surchargeRefunded: boolean
  /** s331: rozpad doplatku — tisk a obálka / doprava */
  paperFee: number
  deliveryFee: number
}

interface VoucherMonthRow {
  month: string // 'YYYY-MM'
  label: string
  orderedCount: number
  paidCount: number
  paidSum: number
  realizedCount: number
  realizedSum: number
  /** s329: doplatky za tištěné vouchery (по месяцу оплаты) */
  surchargeSum: number
  /** s331: из них печать / доставка */
  paperFeeSum: number
  deliveryFeeSum: number
}

export interface VouchersReport {
  paidTotalCount: number
  paidTotalSum: number
  realizedTotalCount: number
  realizedTotalSum: number
  outstandingCount: number
  outstandingSum: number
  /** s329: доплаты за бумажные ваучеры (печать/доставка), отдельная выручка; номиналы не трогаются */
  surchargeTotalCount: number
  surchargeTotalSum: number
  /** s331: доплаты раздельно — печать и конверт / доставка (почта, Zásilkovna) */
  paperFeeTotalSum: number
  deliveryFeeTotalSum: number
  outstanding: VoucherRecord[] // оплачены, не реализованы — по возрасту
  byMonth: VoucherMonthRow[] // последние 12 месяцев
}



/** Цена печати (strapi PAPER_FEE). Для заказов этапа A без разбивки: первые 30 Kč — печать, остальное — доставка. */
const PAPER_FEE = 30
const feesOf = (v: Record<string, unknown>) => {
  const surcharge = Number(v.surcharge) || 0
  if (v.paperFee !== null && v.paperFee !== undefined) {
    return { paperFee: Number(v.paperFee) || 0, deliveryFee: Number(v.deliveryFee) || 0 }
  }
  const paperFee = Math.min(PAPER_FEE, surcharge)
  return { paperFee, deliveryFee: surcharge - paperFee }
}

const fetchAllVouchers = async (): Promise<VoucherRecord[]> => {
  const result: VoucherRecord[] = []
  const data = await fetchAllPagesAxios<Record<string, unknown>>('/api/vouchers', (page) =>
    strapiQuery(
      {
        fields: ['name', 'for', 'sum', 'dateOrder', 'datePay', 'dateRealized', 'idVoucher', 'paymentStatus', 'surcharge', 'surchargeRefunded', 'paperFee', 'deliveryFee'],
        sort: ['dateOrder:desc'],
        pagination: { page, pageSize: 500 },
      },
    ),
  )
  for (const v of data) {
    result.push({
      id: Number(v.id) || 0,
      documentId: String(v.documentId ?? ''),
      name: String(v.name ?? '—'),
      forWhom: String(v.for ?? ''),
      sum: Number(v.sum) || 0,
      dateOrder: String(v.dateOrder ?? ''),
      datePay: v.datePay ? String(v.datePay) : null,
      dateRealized: v.dateRealized ? String(v.dateRealized) : null,
      idVoucher: String(v.idVoucher ?? ''),
      paymentStatus: v.paymentStatus ? String(v.paymentStatus) : null,
      surcharge: Number(v.surcharge) || 0,
      surchargeRefunded: v.surchargeRefunded === true,
      ...feesOf(v),
    })
  }
  return result
}

export const getVouchersReport = async (): Promise<VouchersReport> => {
  const vouchers = await fetchAllVouchers()

  let paidTotalCount = 0
  let paidTotalSum = 0
  let realizedTotalCount = 0
  let realizedTotalSum = 0
  let surchargeTotalCount = 0
  let surchargeTotalSum = 0
  let paperFeeTotalSum = 0
  let deliveryFeeTotalSum = 0
  const outstanding: VoucherRecord[] = []
  const months = new Map<string, VoucherMonthRow>()

  const monthRow = (m: string): VoucherMonthRow => {
    let row = months.get(m)
    if (!row) {
      row = {
        month: m,
        label: monthLabelRu(m),
        orderedCount: 0,
        paidCount: 0,
        paidSum: 0,
        realizedCount: 0,
        realizedSum: 0,
        surchargeSum: 0,
        paperFeeSum: 0,
        deliveryFeeSum: 0,
      }
      months.set(m, row)
    }
    return row
  }

  for (const v of vouchers) {
    if (v.dateOrder) monthRow(v.dateOrder.slice(0, 7)).orderedCount++
    // s329: доплата — выручка за печать/доставку; при возврате после отправки/выдачи она остаётся
    if (v.datePay && v.surcharge > 0 && !v.surchargeRefunded) {
      surchargeTotalCount++
      surchargeTotalSum += v.surcharge
      paperFeeTotalSum += v.paperFee
      deliveryFeeTotalSum += v.deliveryFee
      const r = monthRow(v.datePay.slice(0, 7))
      r.surchargeSum += v.surcharge
      r.paperFeeSum += v.paperFee
      r.deliveryFeeSum += v.deliveryFee
    }
    // Возвращённый ваучер не продан и не «висит»: деньги ушли обратно клиенту
    if (v.paymentStatus === 'refunded') continue
    if (v.datePay) {
      paidTotalCount++
      paidTotalSum += v.sum
      const r = monthRow(v.datePay.slice(0, 7))
      r.paidCount++
      r.paidSum += v.sum
      if (!v.dateRealized) outstanding.push(v)
    }
    if (v.dateRealized) {
      realizedTotalCount++
      realizedTotalSum += v.sum
      const r = monthRow(v.dateRealized.slice(0, 7))
      r.realizedCount++
      r.realizedSum += v.sum
    }
  }

  outstanding.sort((a, b) => (a.datePay! < b.datePay! ? -1 : 1)) // старые сверху

  // последние 12 месяцев включая текущий
  const now = todayDate()
  const byMonth: VoucherMonthRow[] = []
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const m = ym(d)
    byMonth.push(months.get(m) ?? monthRow(m))
  }

  return {
    paidTotalCount,
    paidTotalSum,
    realizedTotalCount,
    realizedTotalSum,
    outstandingCount: outstanding.length,
    outstandingSum: outstanding.reduce((a, v) => a + v.sum, 0),
    surchargeTotalCount,
    surchargeTotalSum,
    paperFeeTotalSum,
    deliveryFeeTotalSum,
    outstanding,
    byMonth,
  }
}
