// Законный отпуск (dovolená) по чешскому Zákoníku práce за календарный год (s316).
//
// Кто в таблице: только работающие сейчас (isActive, без даты ухода в прошлом).
// Тип договора: HPP — если в карточке договор HPP (или, без договоров, последняя ставка
// HPP); договор IČO — не сотрудник, в таблицу не попадает; ВСЕ ОСТАЛЬНЫЕ — DPP
// (решение владельца 30.11.2026: мастера без договора в карточке — на DPP).
// Начало работы: договор карточки → дата приёма → самая ранняя ставка → без даты = весь год.
//
// Правила (решения владельца 30.11.2026):
//  • HPP: 40 ч/нед → 4 недели = 160 ч за полный год; часть года — 1/52 за каждую полную
//    неделю трудового отношения в году (нужно ≥ 4 недель), округление вверх до часа.
//    День отпуска = 8 ч, только Пн–Пт кроме госпраздников (выходные не тратят отпуск).
//  • DPP: фиксированно 30 ч в каждый месяц работы (месяц считается, если договор
//    действовал хоть один день, и только наступившие месяцы), не больше 300 ч за год.
//    Отпуск: фиктивная неделя 20 ч → за каждые 20 ч 1/52 от 80 ч, вверх до часа;
//    только если договор длится ≥ 4 недель и в году ≥ 80 ч. День отпуска = 8 ч,
//    каждый день записи (DPP работают и в выходные).
//  • Использовано — записи «Отпуск» с галкой «Оплачивается» (неоплачиваемый = volno,
//    не dovolená), включая уже внесённые будущие дни.
// Перенос неиспользованного отпуска с прошлого года не учитывается (данных нет).
import { Axios } from '../../../../lib/api'
import { isCzechWorkingDay } from './czechTax'
import type { TimeOffRecord } from './timeOff'

export type LegalType = 'hpp' | 'dpp'

export const HPP_WEEKLY_HOURS = 40
export const DPP_WEEKLY_HOURS = 20
export const DPP_MONTHLY_HOURS = 30
export const DPP_YEAR_LIMIT = 300
export const DAY_HOURS = 8
const MIN_WEEKS = 4

export interface StaffForLeave {
  documentId: string
  name: string
  isActive: boolean
  leftAt: string | null
  hiredAt: string | null
  contracts: Array<{ type: 'hpp' | 'dpp' | 'ico'; from: string; to: string | null }>
  rates: Array<{ typeWork: 'hpp' | 'dpp'; from: string; to: string | null }>
}

export interface LegalLeaveRow {
  personalId: string
  name: string
  type: LegalType
  /** начало работы; null — дата нигде не указана (считается весь год) */
  start: string | null
  /** откуда тип/дата: договор карточки, ставки или «по умолчанию DPP» */
  source: 'contract' | 'rates' | 'default'
  /** DPP: месяцев работы в году и часов в расчёт (30 × месяцы, ≤ 300) */
  months: number | null
  hoursCounted: number | null
  /** положено, ч */
  entitlement: number
  usedDays: number
  usedHours: number
  remaining: number
  /** дни больничного в году (календарные) */
  sickDays: number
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
const pad = (n: number) => String(n).padStart(2, '0')

/** Работает сейчас: активен и нет даты ухода раньше сегодняшнего дня. */
export const isWorking = (p: StaffForLeave, today: string) => p.isActive && (!p.leftAt || p.leftAt >= today)

/** Тип договора, начало и источник (см. шапку файла); null — IČO, не сотрудник. */
export const contractOf = (
  p: StaffForLeave,
): { type: LegalType; start: string | null; source: LegalLeaveRow['source'] } | null => {
  const contracts = p.contracts.filter((c) => c.from).sort((a, b) => a.from.localeCompare(b.from))
  if (contracts.length) {
    const current = contracts.at(-1)!
    if (current.type === 'ico') return null
    const sameType = contracts.filter((c) => c.type === current.type)
    return { type: current.type, start: sameType[0].from, source: 'contract' }
  }
  const rates = p.rates.filter((r) => r.from).sort((a, b) => a.from.localeCompare(b.from))
  if (rates.length) {
    const type = rates.at(-1)!.typeWork === 'hpp' ? 'hpp' : 'dpp'
    const start = rates.filter((r) => (r.typeWork === 'hpp' ? 'hpp' : 'dpp') === type)[0].from
    return { type, start: p.hiredAt && p.hiredAt < start ? p.hiredAt : start, source: 'rates' }
  }
  return { type: 'dpp', start: p.hiredAt || null, source: 'default' }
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

/** DPP: месяцы года, где договор действовал хоть день и которые уже наступили. */
export const dppMonths = (start: string | null, year: number, today: string): number => {
  let n = 0
  for (let m = 1; m <= 12; m++) {
    const first = `${year}-${pad(m)}-01`
    const last = ymdOf(Date.UTC(year, m, 0))
    if (first > today) break
    if (start && start > last) continue
    n++
  }
  return n
}

/** Дни записи внутри [from, to]. */
const daysOf = (rec: TimeOffRecord, from: string, to: string): string[] => {
  const a = rec.startDate > from ? rec.startDate : from
  const b = rec.endDate < to ? rec.endDate : to
  const out: string[] = []
  for (let t = ms(a); t <= ms(b); t += DAY_MS) out.push(ymdOf(t))
  return out
}

export const buildLegalLeave = (
  staff: StaffForLeave[],
  timeOffs: TimeOffRecord[],
  year: number,
  today: string,
): LegalLeaveRow[] => {
  const yStart = `${year}-01-01`
  const yEnd = `${year}-12-31`
  const rows: LegalLeaveRow[] = []

  for (const p of staff) {
    if (!isWorking(p, today)) continue
    const c = contractOf(p)
    if (!c) continue
    if (c.start && c.start > yEnd) continue
    const from = c.start && c.start > yStart ? c.start : yStart
    const mine = timeOffs.filter((r) => r.personal?.documentId === p.documentId)

    const sick = new Set<string>()
    for (const r of mine) if (r.type === 'sick') for (const d of daysOf(r, yStart, yEnd)) sick.add(d)

    const vacDays = new Set<string>()
    for (const r of mine) {
      if (r.type !== 'vacation' || !r.paid) continue
      for (const d of daysOf(r, from, yEnd)) if (c.type === 'dpp' || isCzechWorkingDay(d)) vacDays.add(d)
    }
    const usedHours = vacDays.size * DAY_HOURS

    let entitlement: number
    let months: number | null = null
    let hoursCounted: number | null = null
    let note: string | null = null
    if (c.type === 'hpp') {
      entitlement = hppEntitlement(from, yEnd)
      if (entitlement === 0) note = `méně než ${MIN_WEEKS} týdnů v roce — nárok na dovolenou nevzniká`
    } else {
      months = dppMonths(c.start, year, today)
      hoursCounted = Math.min(months * DPP_MONTHLY_HOURS, DPP_YEAR_LIMIT)
      const longEnough = !c.start || spanDays(c.start, today) >= MIN_WEEKS * 7
      entitlement = longEnough ? dppEntitlement(hoursCounted) : 0
      if (!longEnough) note = `pracuje méně než ${MIN_WEEKS} týdnů — nárok na dovolenou zatím nevznikl`
      else if (entitlement === 0) note = `méně než ${MIN_WEEKS * DPP_WEEKLY_HOURS} h za rok — nárok na dovolenou zatím nevznikl`
    }
    if (c.source === 'default' && !c.start) note = [note, 'datum nástupu není uvedeno — počítá se celý rok'].filter(Boolean).join('; ')

    rows.push({
      personalId: p.documentId,
      name: p.name,
      type: c.type,
      start: c.start,
      source: c.source,
      months,
      hoursCounted,
      entitlement,
      usedDays: vacDays.size,
      usedHours,
      remaining: entitlement - usedHours,
      sickDays: sick.size,
      note,
    })
  }

  return rows.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'cs'))
}

// ── загрузка ────────────────────────────────────────────────────────────────

interface RawStaff {
  documentId: string
  name: string
  isActive: boolean | null
  leftAt: string | null
  hiredAt: string | null
  contracts?: StaffForLeave['contracts'] | null
  rates?: StaffForLeave['rates'] | null
}

/** Все карточки с договорами и ставками; кто работает — решает buildLegalLeave. */
export const fetchStaffForLeave = async (): Promise<StaffForLeave[]> => {
  const data: RawStaff[] = await Axios.get(
    '/api/personals?status=published&fields[0]=name&fields[1]=isActive&fields[2]=leftAt&fields[3]=hiredAt' +
      '&populate[contracts][fields][0]=type&populate[contracts][fields][1]=from&populate[contracts][fields][2]=to' +
      '&populate[rates][fields][0]=typeWork&populate[rates][fields][1]=from&populate[rates][fields][2]=to' +
      '&filters[isActive][$eq]=true&pagination[pageSize]=300&sort=name:asc',
  )
  return (data || []).map((p) => ({
    documentId: p.documentId,
    name: p.name,
    isActive: p.isActive !== false,
    leftAt: p.leftAt || null,
    hiredAt: p.hiredAt || null,
    contracts: (p.contracts || []).map((c) => ({ type: c.type, from: c.from, to: c.to || null })),
    rates: (p.rates || []).map((r) => ({ typeWork: r.typeWork, from: r.from, to: r.to || null })),
  }))
}
