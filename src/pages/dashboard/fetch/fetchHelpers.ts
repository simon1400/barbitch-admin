import { parseMoney } from '../../../utils/money'
/* eslint-disable @typescript-eslint/no-explicit-any */
import { daysInMonth as daysInMonthOf, todayDate } from '../../../utils/date'
import { strapiQuery } from '../../../lib/strapiQuery'
import { isPublishableUpsellCommission } from '../../../lib/upsellCommission'
import { isEnginePayrollItem, isPublishableEnginePayroll } from '../../../lib/internalPayroll'

import { Axios } from '../../../lib/api'

// Постраничный сбор живёт в lib/strapiPaginate.ts — он общий на весь проект
// (денежные выборки, журнал рассылок, журнал предложений, ваучеры).
// Здесь только реэкспорт: имена `PAGE_SIZE`/`fetchAllPages` разошлись по десятку
// файлов дашборда, и переименование их всех дало бы шум без пользы.
export { PAGE_SIZE, fetchAllPagesAxios as fetchAllPages } from '../../../lib/strapiPaginate'
import { PAGE_SIZE, fetchAllPagesAxios as fetchAllPages } from '../../../lib/strapiPaginate'

export const buildQuery = (
  filters: Record<string, any>,
  fields: string[],
  populate?: Record<string, any>,
  pagination: { page: number; pageSize: number } = { page: 1, pageSize: PAGE_SIZE },
) => {
  return strapiQuery(
    {
      filters,
      fields,
      populate,
      pagination,
    },
  )
}

/** Все 'YYYY-MM' между двумя датами включительно (границы — как в фильтре, по UTC-ISO). */
export const monthsBetween = (first: Date, last: Date): string[] => {
  const out: string[] = []
  let [y, m] = first.toISOString().slice(0, 7).split('-').map(Number)
  const end = last.toISOString().slice(0, 7)
  for (let i = 0; i < 120; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`
    out.push(key)
    if (key >= end) break
    if (++m > 12) { m = 1; y++ }
  }
  return out
}

/**
 * s285: аванс/выплата/налог засчитываются за месяц `period` («за какой месяц»),
 * а не за месяц даты — владелец платит в следующем месяце за прошлый. Строки без
 * периода (до s285 / панель Strapi) — по дате, как раньше.
 * 🟥 `period: { $null: true }` — не `$eq: null` и не `$ne` (память: `$ne`+NULL).
 */
export const periodFilter = (months: string[], date: { $gte: string; $lte: string }) => ({
  $or: [{ period: { $in: months } }, { period: { $null: true }, date }],
})

const buildQueryCost = (
  fields: string[],
  dateField: string,
  firstDay: Date,
  lastDay: Date,
  page = 1,
) =>
  strapiQuery(
    {
      filters: {
        [dateField]: {
          $gte: firstDay.toISOString(),
          $lte: lastDay.toISOString(),
        },
      },
      fields,
      pagination: {
        page,
        pageSize: PAGE_SIZE,
      },
    },
  )

// Все записи коллекции за период (деньги месяца) — с пагинацией.
export const fetchAllCost = <T>(
  endpoint: string,
  fields: string[],
  dateField: string,
  firstDay: Date,
  lastDay: Date,
): Promise<T[]> =>
  fetchAllPages<T>(endpoint, (page) => buildQueryCost(fields, dateField, firstDay, lastDay, page))

// Fetch a single day's DRAFT records of a collection — used to preview a shift close
// (drafts aren't counted by the published-only monthly fetches until they're published).
// dateField 'start' → datetime range, otherwise an exact-day match on a `date` field.
//
// 🟥 s312: в Strapi 5 `status=draft` отдаёт черновую копию и у УЖЕ опубликованных
// документов. Записи, которые сохраняются сразу опубликованными (списание из
// «Корректировок», запись модуля «Směna»), месячные выборки уже посчитали — без
// отсева предпросмотр добавлял их второй раз (23.11: списания 163 Kč → «Разниця»
// +203 вместо +40, «Čistý zisk směny» завышен). Оставляем только черновики без
// опубликованной версии — ровно то, что закрытие смены добавит в месяц.
// (Изменённый черновик у опубликованной записи предпросмотр считает по
// опубликованному значению — так же, как месячные итоги до закрытия.)
export const fetchDayDrafts = async <T>(
  endpoint: string,
  fields: string[],
  dateField: 'date' | 'start',
  dateStr: string,
  populate?: Record<string, any>,
): Promise<T[]> => {
  const filters =
    dateField === 'start'
      ? { start: { $gte: `${dateStr}T00:00:00.000Z`, $lte: `${dateStr}T23:59:59.999Z` } }
      : { date: { $eq: dateStr } }
  const pagination = { page: 1, pageSize: 200 }
  const [drafts, published] = await Promise.all([
    Axios.get(`${endpoint}?${strapiQuery({ filters, fields, populate, pagination, status: 'draft' })}`),
    Axios.get(`${endpoint}?${strapiQuery({ filters, fields: ['id'], pagination, status: 'published' })}`),
  ]) as unknown as [any[], any[]]
  const publishedIds = new Set(
    (Array.isArray(published) ? published : []).map((d: any) => d?.documentId).filter(Boolean),
  )
  return (Array.isArray(drafts) ? drafts : []).filter(
    (d: any) => !d?.documentId || !publishedIds.has(d.documentId),
  ) as T[]
}

// Комиссии за дозаписи дня, которые закрытие смены ОПУБЛИКУЕТ (s197): тот же
// предикат, что у publishShift, — иначе предпросмотр разошёлся бы с итогом.
export const fetchDayUpsellCommissionDrafts = async (dateStr: string): Promise<PersonalSumData[]> => {
  const rows = await fetchDayDrafts<any>('/api/add-moneys', ['sum', 'source'], 'date', dateStr, {
    personal: { fields: ['name'] },
    booking: { fields: ['status'] },
  })
  return (Array.isArray(rows) ? rows : []).filter(isPublishableUpsellCommission)
}

// Черновики «Списывания с зарплаты» дня, которые закрытие смены ОПУБЛИКУЕТ (s203).
// 🟥 Тот же предикат, что у publishShift: ручные записи владельца (без `source`)
// публикуются всегда, а списания за интерные услуги — только у состоявшихся визитов.
// Без этого фильтра предпросмотр «Čistý zisk směny» вычел бы и те списания, которые
// публикация пропустит, и разошёлся бы с фактическим итогом.
export const fetchDayPayrollDrafts = async (dateStr: string): Promise<{ sum: string }[]> => {
  const rows = await fetchDayDrafts<any>('/api/payrolls', ['sum', 'source'], 'date', dateStr, {
    booking: { fields: ['status'] },
  })
  return (Array.isArray(rows) ? rows : []).filter(
    (item: any) => !isEnginePayrollItem(item) || isPublishableEnginePayroll(item),
  )
}

export interface PersonalSumData {
  sum: string
  date?: string // есть у work-times (fields включает 'date') — нужна для по-сменного расчёта ставки
  personal: {
    name: string
    rates?: any
    excessThreshold?: number
  }
}

export const summarizeGeneric = (
  base: Map<string, any>,
  data: PersonalSumData[],
  field: keyof any,
  excludeNames: string[] = [],
) => {
  for (const item of data) {
    const name = item.personal?.name
    if (!name || !base.has(name) || excludeNames.includes(name)) continue
    const sum = parseMoney(item.sum)
    base.get(name)![field] += sum
  }
}

// YYYY-MM-DD по ЛОКАЛЬНЫМ компонентам даты: `toISOString` считает в UTC и у
// полуночи по Праге отдаёт вчерашний день (ключи графика разъезжались бы с
// датами записей).
function formatDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

interface Entry {
  date: string
  salonSalaries: string
  staffSalaries: string
  tip: string | null
}

export interface GroupedSum {
  date: string
  sum: number
}

export function groupAndSumByDateWithGaps(data: Entry[]): GroupedSum[] {
  const map = new Map<string, number>()

  data.forEach(({ date, salonSalaries, staffSalaries, tip }) => {
    const total = Number(salonSalaries) + Number(staffSalaries) + (tip ? Number(tip) : 0)

    map.set(date, (map.get(date) || 0) + total)
  })

  const dates = Array.from(map.keys()).sort((a, b) => new Date(a).getTime() - new Date(b).getTime())

  if (dates.length === 0) return []

  // 🟥 Разбор и форматирование должны быть в ОДНОЙ шкале времени, иначе ключи
  // графика разъедутся с ключами map. `new Date('2026-09-01')` — это полночь
  // UTC, а `formatDate` теперь читает локальные компоненты; поэтому дату
  // собираем локальным конструктором.
  const localDate = (ymd: string) => {
    const [y, m, d] = ymd.split('-').map(Number)
    return new Date(y, (m || 1) - 1, d || 1)
  }

  const result: GroupedSum[] = []
  const currentDate = localDate(dates[0])
  const endDate = localDate(dates[dates.length - 1])
  endDate.setHours(23, 59, 59, 999)

  while (currentDate <= endDate) {
    const dateStr = formatDate(currentDate)
    result.push({
      date: dateStr,
      sum: map.get(dateStr) ?? 0,
    })
    currentDate.setDate(currentDate.getDate() + 1)
  }

  return result
}

export interface InputItemReservation {
  ends_at: string
}

export interface OutputMetrictsItem {
  date: string
  [key: string]: number | string
}

export function groupCountReservationByDate(
  datasets: Record<string, InputItemReservation[]>,
): OutputMetrictsItem[] {
  const result: Record<string, any> = {}

  // проходим по каждому массиву
  Object.entries(datasets).forEach(([key, data]) => {
    data.forEach((item) => {
      const d = new Date(item.ends_at)
      const day = String(d.getDate()).padStart(2, '0')
      const month = String(d.getMonth() + 1).padStart(2, '0')
      const formatted = `${day}.${month}`

      if (!result[formatted]) {
        result[formatted] = { date: formatted }
      }
      result[formatted][`count${key}`] = (result[formatted][`count${key}`] ?? 0) + 1
    })
  })

  // берём любую дату как базу (первый массив)
  const allItems = Object.values(datasets).flat()
  const baseDate = allItems.length ? new Date(allItems[0].ends_at) : todayDate()
  const year = baseDate.getFullYear()
  const month = baseDate.getMonth()
  const daysInMonth = daysInMonthOf(year, month)

  // создаём полный месяц
  const fullMonth: OutputMetrictsItem[] = []
  for (let day = 1; day <= daysInMonth; day++) {
    const d = String(day).padStart(2, '0')
    const m = String(month + 1).padStart(2, '0')
    const formatted = `${d}.${m}`

    fullMonth.push({
      date: formatted,
      ...result[formatted],
      ...Object.keys(datasets).reduce(
        (acc, key) => ({ ...acc, [`count${key}`]: result[formatted]?.[`count${key}`] ?? 0 }),
        {},
      ),
    })
  }

  return fullMonth
}
