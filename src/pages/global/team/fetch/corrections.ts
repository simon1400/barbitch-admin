// Корректировки зарплат (s215, Фаза C плана «Управляющая»): штрафы, доп. заработок,
// списания, авансы, выплаты, налоги — из админки, а не из Strapi CM.
//
// Пишет только серверная ручка движка (`/engine/admin/corrections`, руководство):
// она публикует запись, как CM, и пишет журнал. Сырой `/api/<коллекция>` здесь
// не используется — без журнала не видно, кто и когда завёл штраф.
//
// 🟥 Итоги месяца кэшируются (прошлый месяц — навсегда, monthDataCache), поэтому
// после записи/удаления сбрасывается кэш месяца записи — иначе «Зарплаты»
// показывали бы старую сумму до ручного «Обновить».
//
// s285: у аванса, выплаты и налога есть `period` («за какой месяц», YYYY-MM):
// владелец платит в следующем месяце за прошлый. `date` — реальный день выплаты,
// а в «Зарплаты» и список месяца запись попадает по периоду. У старых строк
// сервер отдаёт период = месяц даты.
import { makeApiFetch } from '../../../../lib/apiFetch'
import { invalidateGlobalMonthData } from '../../../dashboard/fetch/monthDataCache'
import { kc } from '../../../../utils/money'
import { monthEndYmd, monthLabelCs } from '../../../../utils/date'

export type CorrectionKind = 'penalty' | 'add-money' | 'payroll' | 'avans' | 'salary' | 'tax'

export interface CorrectionKindMeta {
  label: string
  /** как запись влияет на выплату: '−' уменьшает начисленное, '+' добавляет, 'выплачено' — уже выдано */
  effect: string
  /** без комментария сервер не примет (за что штраф / премия / списание) */
  textRequired: boolean
  textLabel: string
  /** запись засчитывается за месяц `period`, а не за месяц даты (s285) */
  hasPeriod: boolean
}

// Порядок — порядок селекта в форме.
export const CORRECTION_KINDS: Record<CorrectionKind, CorrectionKindMeta> = {
  penalty: { label: 'Pokuta', effect: '−', textRequired: true, textLabel: 'Za co', hasPeriod: false },
  'add-money': { label: 'Příplatek', effect: '+', textRequired: true, textLabel: 'Za co', hasPeriod: false },
  payroll: { label: 'Odpis ze mzdy', effect: '−', textRequired: true, textLabel: 'Za co', hasPeriod: false },
  avans: { label: 'Záloha', effect: 'vyplaceno', textRequired: false, textLabel: 'Komentář', hasPeriod: true },
  salary: { label: 'Výplata mzdy', effect: 'vyplaceno', textRequired: false, textLabel: 'Komentář', hasPeriod: true },
  tax: { label: 'Daně', effect: 'za zaměstnance', textRequired: false, textLabel: 'Komentář', hasPeriod: true },
}

/** Вид налога — enum `tax.type` схемы Strapi. Порядок — порядок селекта. */
export type TaxType = 'all' | 'social' | 'health' | 'income'
export const TAX_TYPE_LABELS: Record<TaxType, string> = {
  all: 'všechny daně a odvody',
  social: 'soc. pojištění',
  health: 'zdrav. pojištění',
  income: 'daň z příjmů',
}

export const KIND_ORDER = Object.keys(CORRECTION_KINDS) as CorrectionKind[]

/** Откуда взялась запись движка — подпись вместо кнопки «Удалить». */
export const SOURCE_LABELS: Record<string, string> = {
  upsell: 'provize za dozápis',
  internal: 'interní služba',
  korekce: 'korekce',
}

export interface CorrectionRow {
  kind: CorrectionKind
  documentId: string
  date: string | null
  /** за какой месяц (YYYY-MM) — только у аванса/выплаты/налога; у остальных null */
  period: string | null
  sum: number
  text: string
  /** только у налога: вид (enum схемы) */
  taxType: TaxType | null
  personal: { documentId: string; name: string } | null
  source: string | null
  /** нет опубликованной версии — в зарплаты ещё не попала */
  draft: boolean
  /** запись ведёт движок (source) — удалить нельзя */
  readOnly: boolean
  createdAt: string | null
}

export interface CorrectionInput {
  kind: CorrectionKind
  personal: string
  date: string
  /** обязателен у аванса/выплаты/налога (YYYY-MM), у остальных не отправляется */
  period?: string
  sum: number
  text: string
  /** обязателен у налога, у остальных не отправляется */
  taxType?: TaxType
}

const CODE_MESSAGES: Record<string, string> = {
  owner_only: 'Úpravy mezd jsou dostupné jen vedení salonu.',
  unauthorized: 'Přihlášení vypršelo — přihlaste se znovu.',
  bad_kind: 'Neznámý typ úpravy.',
  personal_required: 'Vyberte zaměstnance.',
  personal_not_found: 'Zaměstnanec nenalezen.',
  bad_date: 'Neplatné datum.',
  date_too_far: 'Datum je příliš daleko v budoucnosti.',
  bad_sum: 'Částka — celé kladné číslo v korunách.',
  sum_too_big: 'Příliš vysoká částka — zkontrolujte, zda tam není nula navíc.',
  text_required: 'Napište, za co.',
  text_too_long: 'Komentář je příliš dlouhý (max. 500 znaků).',
  correction_not_found: 'Záznam už je smazaný.',
  correction_engine_owned: 'Tento záznam spravuje kalendář — zde ho smazat nelze.',
  bad_month: 'Neplatný měsíc.',
  bad_tax_type: 'Vyberte druh daně.',
  period_required: 'Vyberte, za který měsíc je výplata.',
  bad_period: 'Neplatný měsíc výplaty.',
  period_in_future: 'Měsíc výplaty je pozdější než datum vyplacení.',
  period_too_old: 'Měsíc výplaty je příliš dávno — zkontrolujte rok.',
}

const correctionsFetch = makeApiFetch('/api/engine/admin', CODE_MESSAGES, (s) => `Chyba ${s}`)

const pad2 = (n: number) => String(n).padStart(2, '0')

/** month — 0-based, как у useMonthYear. */
export const monthKey = (month: number, year: number) => `${year}-${pad2(month + 1)}`

export const fetchCorrections = async (month: number, year: number, personal?: string): Promise<CorrectionRow[]> => {
  const q = `month=${monthKey(month, year)}${personal ? `&personal=${encodeURIComponent(personal)}` : ''}`
  const res = await correctionsFetch<{ rows: CorrectionRow[] }>('GET', `/corrections?${q}`)
  return Array.isArray(res?.rows) ? res.rows : []
}

/** Месяц, за который запись считается: период (аванс/выплата/налог), иначе месяц даты. */
export const effectiveMonth = (row: { kind: CorrectionKind; date: string | null; period?: string | null }): string | null => {
  if (CORRECTION_KINDS[row.kind]?.hasPeriod && row.period) return row.period
  const m = /^(\d{4}-\d{2})-\d{2}$/.exec(String(row.date ?? ''))
  return m ? m[1] : null
}

// Кэш итогов месяца — по месяцу, за который запись считается (он может быть вне
// открытого месяца: выплата 10.11 за октябрь сбрасывает октябрь, не ноябрь).
const invalidateMonthOf = (ym: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym ?? ''))
  if (m) invalidateGlobalMonthData(Number(m[2]) - 1, Number(m[1]))
}

export const createCorrection = async (input: CorrectionInput): Promise<CorrectionRow> => {
  const res = await correctionsFetch<{ row: CorrectionRow }>('POST', '/corrections', input)
  invalidateMonthOf(effectiveMonth(res.row ?? { kind: input.kind, date: input.date, period: input.period }))
  return res.row
}

export const deleteCorrection = async (
  row: Pick<CorrectionRow, 'kind' | 'documentId' | 'date'> & { period?: string | null },
): Promise<void> => {
  await correctionsFetch('DELETE', `/corrections/${encodeURIComponent(row.kind)}/${encodeURIComponent(row.documentId)}`)
  invalidateMonthOf(effectiveMonth(row))
}

/** Подпись суммы: штраф/списание «−», доп. заработок «+», аванс/выплата без знака (уже выдано). */
export const sumLabel = (row: Pick<CorrectionRow, 'kind' | 'sum'>): string => {
  if (!row.sum) return kc(0)
  const e = CORRECTION_KINDS[row.kind]?.effect
  return `${e === '−' ? '−' : e === '+' ? '+' : ''}${kc(row.sum)}`
}

/** Дата формы по умолчанию: сегодня, если открыт текущий месяц; иначе последний день прошлого / первый будущего. */
export const defaultDateFor = (month: number, year: number, today: string): string => {
  const key = monthKey(month, year)
  if (today.startsWith(key)) return today
  return key < today.slice(0, 7) ? monthEndYmd(year, month) : `${key}-01`
}

/** 'YYYY-MM' − 1 месяц. */
export const prevMonthKey = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${pad2(m - 1)}`
}

/**
 * Месяц выплаты по умолчанию (s285, решение владельца: «оба прошлый»): открыт
 * текущий или будущий месяц → прошлый от сегодняшнего; открыт прошлый → он сам
 * (владелец зашёл в октябрь, чтобы довнести выплату за октябрь).
 */
export const defaultPeriodFor = (month: number, year: number, today: string): string => {
  const key = monthKey(month, year)
  const cur = today.slice(0, 7)
  return key < cur ? key : prevMonthKey(cur)
}

/** «за Окт 2026» — подпись периода в списке. */
export const periodLabel = (ym: string | null | undefined): string => (ym ? `za ${monthLabelCs(ym)}` : '')

/** Итог по типам за видимые строки (черновики не считаются — в зарплатах их нет). */
export const totalsByKind = (rows: CorrectionRow[]): Record<CorrectionKind, number> => {
  const t = { penalty: 0, 'add-money': 0, payroll: 0, avans: 0, salary: 0, tax: 0 } as Record<CorrectionKind, number>
  for (const r of rows) if (!r.draft && r.kind in t) t[r.kind] += r.sum
  return t
}
