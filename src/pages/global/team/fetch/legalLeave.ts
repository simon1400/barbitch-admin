// Законный отпуск (dovolená) по чешскому Zákoníku práce за календарный год (s316).
//
// Кто считается: HPP и DPP. Тип и даты — из договоров карточки (`personal.contracts`),
// а если их нет — из ставок (`personal.rates[].typeWork`, начало = самая ранняя ставка
// этого типа, конец = дата ухода). IČO / без договора — не сотрудник, отпуска по закону нет.
//
// Правила (решения владельца 30.11.2026):
//  • HPP: 40 ч/нед → 4 недели = 160 ч за полный год; часть года — 1/52 за каждую полную
//    неделю трудового отношения в году (нужно ≥ 4 недель), округление вверх до часа.
//    День отпуска = 8 ч за каждый Пн–Пт кроме госпраздников.
//  • DPP (с 2024): фиктивная неделя 20 ч → полный год 80 ч; за каждые 20 отработанных
//    часов 1/52 от 80 ч, вверх до часа. Только если DPP длится ≥ 4 недель и в году ≥ 80 ч.
//    Отработанные часы — work-time, но не больше 300 ч за год (законный лимит DPP).
//    День отпуска = средняя смена этого человека по work-time × каждый день записи.
//  • Использовано — записи «Отпуск» с галкой «Оплачивается» (неоплачиваемый = volno,
//    не dovolená), включая уже внесённые будущие дни.
// Перенос неиспользованного отпуска с прошлого года не учитывается (данных нет).
import { fetchAllPagesAxios, PAGE_SIZE } from '../../../../lib/strapiPaginate'
import { Axios } from '../../../../lib/api'
import { isCzechWorkingDay } from './czechTax'
import type { TimeOffRecord } from './timeOff'

export type LegalType = 'hpp' | 'dpp'

export const HPP_WEEKLY_HOURS = 40
export const DPP_WEEKLY_HOURS = 20
export const DPP_YEAR_LIMIT = 300
const MIN_WEEKS = 4

export interface ContractPeriod {
  type: 'hpp' | 'dpp' | 'ico'
  from: string
  to: string | null
}

export interface StaffForLeave {
  documentId: string
  name: string
  isActive: boolean
  leftAt: string | null
  contracts: ContractPeriod[]
  rates: Array<{ typeWork: 'hpp' | 'dpp'; from: string; to: string | null }>
}

export interface WorkDay {
  personalId: string
  date: string
  hours: number
}

export interface LegalLeaveRow {
  personalId: string
  name: string
  type: LegalType
  /** период договора внутри года */
  from: string
  to: string
  /** откуда взят договор: карточка или ставки */
  source: 'contract' | 'rates'
  /** DPP: часы по work-time за год (без лимита) */
  hoursWorked: number | null
  /** DPP: часы в расчёт (≤ 300) */
  hoursCounted: number | null
  /** положено, ч */
  entitlement: number
  /** часов за один день отпуска (null — неизвестно: нет work-time) */
  hoursPerDay: number | null
  usedDays: number
  usedHours: number
  remaining: number
  /** почему отпуска нет / что не так */
  note: string | null
}

const DAY_MS = 86_400_000
const ms = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
const ymdOf = (t: number) => new Date(t).toISOString().slice(0, 10)
const spanDays = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY_MS) + 1
const round1 = (n: number) => Math.round(n * 10) / 10

/** Периоды договоров человека: из карточки, иначе из ставок. IČO отбрасывается. */
export const legalPeriods = (p: StaffForLeave): { periods: Array<{ type: LegalType; from: string; to: string | null }>; source: 'contract' | 'rates' | null } => {
  const fromContracts = p.contracts.filter((c) => c.from)
  if (fromContracts.length) {
    return {
      source: 'contract',
      periods: fromContracts
        .filter((c): c is ContractPeriod & { type: LegalType } => c.type === 'hpp' || c.type === 'dpp')
        .map((c) => ({ type: c.type, from: c.from, to: c.to || p.leftAt || null })),
    }
  }
  const out: Array<{ type: LegalType; from: string; to: string | null }> = []
  for (const type of ['hpp', 'dpp'] as const) {
    const rs = p.rates.filter((r) => r.typeWork === type && r.from)
    if (!rs.length) continue
    const from = rs.map((r) => r.from).sort()[0]
    const open = rs.some((r) => !r.to)
    const lastTo = rs.map((r) => r.to || '').sort().at(-1) || null
    out.push({ type, from, to: p.leftAt || (open ? null : lastTo) })
  }
  return { source: out.length ? 'rates' : null, periods: out }
}

/** Пересечение периода с годом; null — не пересекается (или закончился до начала). */
const clipToYear = (from: string, to: string | null, year: number) => {
  const a = from > `${year}-01-01` ? from : `${year}-01-01`
  const b = !to || to > `${year}-12-31` ? `${year}-12-31` : to
  return a <= b ? { from: a, to: b } : null
}

/** Дни записи отпуска внутри [from, to]. */
const daysOf = (rec: TimeOffRecord, from: string, to: string): string[] => {
  const a = rec.startDate > from ? rec.startDate : from
  const b = rec.endDate < to ? rec.endDate : to
  const out: string[] = []
  for (let t = ms(a); t <= ms(b); t += DAY_MS) out.push(ymdOf(t))
  return out
}

/** HPP: положено часов за период внутри года. */
export const hppEntitlement = (from: string, to: string, weekly = HPP_WEEKLY_HOURS): number => {
  const annual = 4 * weekly
  const weeks = Math.min(52, Math.floor(spanDays(from, to) / 7))
  if (weeks < MIN_WEEKS) return 0
  return Math.min(annual, Math.ceil(round1((weeks * annual) / 52)))
}

/** DPP: положено часов по отработанным (уже с лимитом 300). */
export const dppEntitlement = (hoursCounted: number): number => {
  if (hoursCounted < MIN_WEEKS * DPP_WEEKLY_HOURS) return 0
  const units = Math.floor(hoursCounted / DPP_WEEKLY_HOURS)
  return Math.min(4 * DPP_WEEKLY_HOURS, Math.ceil(round1((units * 4 * DPP_WEEKLY_HOURS) / 52)))
}

export const buildLegalLeave = (
  staff: StaffForLeave[],
  workDays: WorkDay[],
  timeOffs: TimeOffRecord[],
  year: number,
  today: string,
): { rows: LegalLeaveRow[]; noContract: string[] } => {
  const rows: LegalLeaveRow[] = []
  const noContract: string[] = []

  for (const p of staff) {
    const { periods, source } = legalPeriods(p)
    if (!source) {
      if (p.isActive) noContract.push(p.name)
      continue
    }
    const vac = timeOffs.filter((r) => r.type === 'vacation' && r.paid && r.personal?.documentId === p.documentId)

    for (const type of ['hpp', 'dpp'] as const) {
      const mine = periods.filter((x) => x.type === type)
      const clipped = mine.map((x) => clipToYear(x.from, x.to, year)).filter((x): x is { from: string; to: string } => !!x)
      if (!clipped.length) continue
      const from = clipped.map((c) => c.from).sort()[0]
      const to = clipped.map((c) => c.to).sort().at(-1)!
      const inPeriods = (d: string) => clipped.some((c) => d >= c.from && d <= c.to)

      if (type === 'hpp') {
        const entitlement = clipped.reduce((s, c) => s + hppEntitlement(c.from, c.to), 0)
        const perDay = HPP_WEEKLY_HOURS / 5
        const days = new Set<string>()
        for (const r of vac) for (const c of clipped) for (const d of daysOf(r, c.from, c.to)) if (isCzechWorkingDay(d)) days.add(d)
        const usedHours = days.size * perDay
        rows.push({
          personalId: p.documentId,
          name: p.name,
          type,
          from,
          to,
          source,
          hoursWorked: null,
          hoursCounted: null,
          entitlement: Math.min(4 * HPP_WEEKLY_HOURS, entitlement),
          hoursPerDay: perDay,
          usedDays: days.size,
          usedHours,
          remaining: Math.min(4 * HPP_WEEKLY_HOURS, entitlement) - usedHours,
          note: entitlement === 0 ? `меньше ${MIN_WEEKS} недель договора в году — отпуск не положен` : null,
        })
        continue
      }

      // DPP
      const wd = workDays.filter((w) => w.personalId === p.documentId && inPeriods(w.date))
      const hoursWorked = round1(wd.reduce((s, w) => s + (Number(w.hours) || 0), 0))
      const workedDates = new Set(wd.filter((w) => Number(w.hours) > 0).map((w) => w.date))
      const hoursPerDay = workedDates.size ? round1(hoursWorked / workedDates.size) : null
      const hoursCounted = Math.min(hoursWorked, DPP_YEAR_LIMIT)
      // ≥ 4 недель — по самому длинному договору DPP целиком (не только внутри года), по сегодня
      const longest = Math.max(...mine.map((x) => spanDays(x.from, x.to && x.to < today ? x.to : today)))
      const longEnough = longest >= MIN_WEEKS * 7
      const entitlement = longEnough ? dppEntitlement(hoursCounted) : 0
      const days = new Set<string>()
      for (const r of vac) for (const c of clipped) for (const d of daysOf(r, c.from, c.to)) days.add(d)
      const usedHours = hoursPerDay == null ? 0 : round1(days.size * hoursPerDay)
      // часы этого года вне всех договоров человека — обычно неверная дата начала/ухода
      const outside = round1(
        workDays
          .filter((w) => w.personalId === p.documentId && w.date.startsWith(`${year}-`))
          .filter((w) => !periods.some((x) => w.date >= x.from && (!x.to || w.date <= x.to)))
          .reduce((s, w) => s + (Number(w.hours) || 0), 0),
      )
      const notes: string[] = []
      if (!wd.length) notes.push('часы не ведутся (нет записей work-time) — отпуск посчитать нельзя')
      else if (!longEnough) notes.push(`договор короче ${MIN_WEEKS} недель — отпуск не положен`)
      else if (hoursCounted < MIN_WEEKS * DPP_WEEKLY_HOURS) notes.push(`меньше ${MIN_WEEKS * DPP_WEEKLY_HOURS} ч за год — отпуск не положен`)
      if (outside > 0) notes.push(`ещё ${String(outside).replace('.', ',')} ч в work-time вне дат договора — проверьте дату начала/ухода`)
      const note = notes.length ? notes.join('; ') : null
      rows.push({
        personalId: p.documentId,
        name: p.name,
        type,
        from,
        to,
        source,
        hoursWorked,
        hoursCounted,
        entitlement,
        hoursPerDay,
        usedDays: days.size,
        usedHours,
        remaining: round1(entitlement - usedHours),
        note,
      })
    }
  }

  rows.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'cs'))
  return { rows, noContract: noContract.sort((a, b) => a.localeCompare(b, 'cs')) }
}

// ── загрузка ────────────────────────────────────────────────────────────────

interface RawStaff {
  documentId: string
  name: string
  isActive: boolean | null
  leftAt: string | null
  contracts?: Array<{ type: 'hpp' | 'dpp' | 'ico'; from: string; to: string | null }> | null
  rates?: Array<{ typeWork: 'hpp' | 'dpp'; from: string; to: string | null }> | null
}

interface RawWorkTime {
  date: string
  sum: number | string | null
  personal: { documentId: string } | null
}

/** Сотрудники, работавшие в году: активные + ушедшие не раньше 1 января. */
export const fetchStaffForLeave = async (year: number): Promise<StaffForLeave[]> => {
  const data: RawStaff[] = await Axios.get(
    '/api/personals?status=published&fields[0]=name&fields[1]=isActive&fields[2]=leftAt' +
      '&populate[contracts][fields][0]=type&populate[contracts][fields][1]=from&populate[contracts][fields][2]=to' +
      '&populate[rates][fields][0]=typeWork&populate[rates][fields][1]=from&populate[rates][fields][2]=to' +
      '&pagination[pageSize]=300&sort=name:asc',
  )
  return (data || [])
    .filter((p) => p.isActive !== false || (p.leftAt && p.leftAt >= `${year}-01-01`))
    .map((p) => ({
      documentId: p.documentId,
      name: p.name,
      isActive: p.isActive !== false,
      leftAt: p.leftAt || null,
      contracts: (p.contracts || []).map((c) => ({ type: c.type, from: c.from, to: c.to || null })),
      rates: (p.rates || []).map((r) => ({ typeWork: r.typeWork, from: r.from, to: r.to || null })),
    }))
}

export const fetchWorkDays = async (year: number): Promise<WorkDay[]> => {
  const rows = await fetchAllPagesAxios<RawWorkTime>(
    '/api/work-times',
    (page) =>
      `filters[date][$gte]=${year}-01-01&filters[date][$lte]=${year}-12-31` +
      `&fields[0]=date&fields[1]=sum&populate[personal][fields][0]=name` +
      `&pagination[page]=${page}&pagination[pageSize]=${PAGE_SIZE}&sort=date:asc`,
  )
  return rows
    .filter((r) => r.personal?.documentId)
    .map((r) => ({ personalId: r.personal!.documentId, date: r.date, hours: Number(r.sum) || 0 }))
}
