// Затраты салона (s236, план EXPENSES_NEXT_SESSION_PROMPT.md, Фаза 1).
//
// Читает и пишет только серверная ручка движка (`/engine/admin/costs`, руководство):
// белый список полей, автор из сессии, журнал, одобрение владельцем правок
// управляющей. Сырой `/api/costs` на запись закрыт сервером всем сессиям.
//
// 🟥 Итоги месяца кэшируются (прошлый месяц — навсегда, monthDataCache), поэтому
// после каждой записи, правки, удаления и одобрения сбрасывается кэш месяца
// СТАРОЙ и НОВОЙ даты затраты — иначе «Результат за месяц» показывал бы старое.
//
// Фаза 2 (s237): чеки (фото/PDF в закрытом каталоге сервера — только fetch с
// сессией → blob, прямой ссылки нет), «Повторить с прошлого месяца» (пачка — всё
// или ничего), сигналы для «Сегодня».
//
// Фаза 3 (s238): сверка с кассой (расходы кассы без затраты, «это не затрата»),
// чеки месяца одним ZIP, сравнение с прошлым месяцем по категориям (считается здесь).
import { ApiError, makeApiFetch } from '../../../lib/apiFetch'
import { API_URL } from '../../../lib/config'
import { getToken } from '../../../services/auth'
import { invalidateGlobalMonthData } from '../../dashboard/fetch/monthDataCache'

export type CostPayment = 'card' | 'cash' | 'transfer' | 'owner'
/** Ставка DPH: 21 / 12 / без DPH / вручную (смешанный чек — сумма без DPH вводится руками). */
export type CostVat = 21 | 12 | 0 | 'manual'
export type CostRequestAction = 'edit' | 'delete' | 'file_delete' | 'create'

// Порядок — порядок селекта в форме.
export const PAYMENT_LABELS: Record<CostPayment, string> = {
  card: 'Karta salonu',
  cash: 'Hotovost z kasy',
  transfer: 'Převod',
  owner: 'Zaplatil majitel osobně',
}
export const PAYMENT_ORDER = Object.keys(PAYMENT_LABELS) as CostPayment[]

/** Что просит запрос — для пометок «ждёт одобрения: …». */
export const REQUEST_LABELS: Record<CostRequestAction, string> = {
  edit: 'změna',
  delete: 'smazání',
  file_delete: 'smazání účtenky',
  create: 'nový náklad ze skladu',
}

export const VAT_OPTIONS: { value: CostVat; label: string }[] = [
  { value: 21, label: '21 %' },
  { value: 12, label: '12 %' },
  { value: 0, label: 'bez DPH' },
  { value: 'manual', label: 'ručně' },
]

/**
 * Категория затраты на экране по-чешски. 🟥 В базе и в запросах — русское значение
 * (enum `cost.category` в Strapi, по нему же считают склад и «Ekonomika reklamy»):
 * переводится только подпись, само значение не менять.
 */
const CATEGORY_LABELS: Record<string, string> = {
  Маркетинг: 'Marketing',
  Материалы: 'Materiál',
  Оборудование: 'Vybavení',
  Услуги: 'Služby',
  Коммунальные: 'Energie a služby',
  Персонал: 'Personál',
  Продукты: 'Potraviny',
  Интерьер: 'Interiér',
  'Оптовые закупки': 'Velkoobchodní nákupy',
  Другое: 'Jiné',
}
export const categoryLabel = (c: string | null | undefined): string => (c && CATEGORY_LABELS[c]) || c || '—'

/** Подтверждение суммы — выше этого (максимум за 1,5 года — 17 000); потолок сервера — 300 000. */
export const CONFIRM_SUM_KC = 30000
export const MAX_SUM_KC = 300000

/** Поля, которые правятся. */
export interface CostFields {
  date: string
  name: string
  category: string
  sum: number
  noDph: number
  payment: CostPayment | null
  comment: string | null
}

/** Чек затраты (имя на диске сервер не отдаёт). */
export interface CostFile {
  id: string
  fileName: string
  mime: string | null
  size: number
  uploadedBy: string | null
  createdAt: string | null
}

export interface CostRow extends CostFields {
  documentId: string
  vat: CostVat
  /** логин того, кто внёс; null — внесено в панели Strapi */
  author: string | null
  viaPanel: boolean
  files: CostFile[]
  pendingRequest: { id: string; action: CostRequestAction; fileId: string | null; requestedBy: string | null } | null
  createdAt: string | null
  updatedAt: string | null
}

export interface CostRequest {
  id: string
  /** create — null, пока владелец не одобрил */
  costDocId: string | null
  action: CostRequestAction
  /** s252, create: чья ступень — управляющей (сначала) или владельца */
  stage: 'manager' | 'owner' | null
  /** create: откуда — заказ склада */
  source: string | null
  sourceDocId: string | null
  managerApprovedBy: string | null
  managerApprovedAt: string | null
  /** create: чеки, приложенные к запросу (до одобрения) */
  files: CostFile[]
  /** file_delete — какой чек */
  fileId: string | null
  changes: Partial<CostFields> | null
  before: CostFields | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  requestedBy: string | null
  createdAt: string | null
  /** затрата сейчас; null — её уже нет */
  cost: CostRow | null
}

export interface CostsMonth {
  month: string
  rows: CostRow[]
  categories: string[]
  payments: CostPayment[]
  /** владелец — все ожидающие запросы, управляющая — свои */
  pending: CostRequest[]
}

export interface CostSuggestion {
  name: string
  category: string | null
  vat: CostVat
  payment: CostPayment | null
  lastSum: number
  lastDate: string
  count: number
}

/** Тело создания / правки: всё, что в форме. */
export interface CostInput {
  date: string
  name: string
  category: string
  sum: number
  noDph: number
  payment: CostPayment
  comment: string
}

const CODE_MESSAGES: Record<string, string> = {
  owner_only: 'Tato akce je dostupná jen majiteli.',
  unauthorized: 'Přihlášení vypršelo — přihlaste se znovu.',
  bad_month: 'Neplatný měsíc.',
  name_required: 'Napište název.',
  name_too_long: 'Název je příliš dlouhý (max. 120 znaků).',
  bad_category: 'Vyberte kategorii.',
  bad_sum: 'Částka — celé kladné číslo v korunách.',
  sum_too_big: 'Částka je vyšší než 300 000 Kč — zkontrolujte, zda tam není nula navíc.',
  bad_no_dph: 'Částka bez DPH — celé koruny, ne více než částka.',
  payment_required: 'Vyberte způsob platby.',
  bad_payment: 'Neznámý způsob platby.',
  bad_date: 'Neplatné datum.',
  date_too_far: 'Datum je příliš daleko v budoucnosti.',
  text_too_long: 'Komentář je příliš dlouhý (max. 500 znaků).',
  no_changes: 'Nic se nezměnilo.',
  not_found: 'Náklad nenalezen — možná už byl smazán.',
  approval_required: 'Změnit nebo smazat náklad lze jen se schválením majitele.',
  owner_direct: 'Majitel upravuje a maže náklady rovnou, bez žádosti.',
  bad_action: 'Neznámý typ žádosti.',
  request_pending: 'K tomuto nákladu už existuje žádost — počkejte na rozhodnutí majitele.',
  request_not_found: 'Žádost nenalezena.',
  request_closed: 'Žádost už je vyřízená nebo stažená.',
  not_your_request: 'Stáhnout žádost může jen ten, kdo ji podal.',
  cost_changed: 'Náklad se po podání žádosti změnil — zkontrolujte aktuální data a rozhodněte znovu.',
  request_at_owner: 'Žádost už byla předána majiteli.',
  // Фаза 2: чеки, повтор
  file_required: 'Vyberte soubor.',
  file_empty: 'Soubor je prázdný.',
  file_too_big: 'Soubor je větší než 10 MB.',
  bad_file_type: 'Účtenka musí být foto (JPG, PNG, WEBP) nebo PDF.',
  too_many_files: 'K nákladu nejvýše 5 účtenek.',
  file_not_found: 'Účtenka nenalezena — možná už byla smazána.',
  file_missing: 'Soubor účtenky na serveru nenalezen.',
  storage_not_configured: 'Úložiště účtenek na serveru není nastaveno.',
  batch_empty: 'Vyberte alespoň jeden náklad.',
  batch_too_big: 'Najednou nejvýše 30 nákladů.',
  // Фаза 3: сверка с кассой, ZIP
  bad_key: 'Neplatný řádek pokladny.',
  cash_row_not_found: 'Řádek pokladny nenalezen — možná byl změněn. Obnovte porovnání.',
  already_skipped: 'Tento řádek pokladny už je označen.',
  skip_not_found: 'Označení nenalezeno — možná už bylo zrušeno.',
  no_receipts: 'Za tento měsíc nejsou žádné účtenky.',
  zip_too_big: 'Účtenek za měsíc je na jeden archiv příliš mnoho.',
}

const costsFetch = makeApiFetch('/api/engine/admin', CODE_MESSAGES, (s) => `Chyba ${s}`)

const enc = encodeURIComponent

/** Ответ ручки файла с ошибкой → ApiError с текстом из словаря (строку «Строка N:» сервер добавляет сам). */
const failFrom = async (res: Response): Promise<never> => {
  const json = await res.json().catch(() => null)
  const code = json?.error?.code || 'internal'
  throw new ApiError(res.status, code, CODE_MESSAGES[code] || json?.error?.message || `Chyba ${res.status}`)
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** month — 0-based, как у useMonthYear. */
export const monthKey = (month: number, year: number) => `${year}-${pad2(month + 1)}`

/** Сумма без DPH по ставке — так же, как сервер (`noDphFor`). */
export const noDphFor = (sum: number, vat: number): number => (vat ? Math.round(sum / (1 + vat / 100)) : sum)

/** «Nájem», «najem » и «NAJEM» — одно название (как ключ автодополнения на сервере). */
export const nameKey = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')

// Кэш итогов месяца — по дате затраты (она может быть вне открытого месяца).
const invalidateMonthOf = (ymd: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(ymd ?? ''))
  if (m) invalidateGlobalMonthData(Number(m[2]) - 1, Number(m[1]))
}

export const fetchCostsMonth = async (month: number, year: number): Promise<CostsMonth> => {
  const res = await costsFetch<CostsMonth>('GET', `/costs?month=${monthKey(month, year)}`)
  return {
    month: res?.month ?? monthKey(month, year),
    rows: Array.isArray(res?.rows) ? res.rows : [],
    categories: Array.isArray(res?.categories) ? res.categories : [],
    payments: Array.isArray(res?.payments) ? res.payments : PAYMENT_ORDER,
    pending: Array.isArray(res?.pending) ? res.pending : [],
  }
}

export const fetchCostSuggestions = async (): Promise<CostSuggestion[]> => {
  const res = await costsFetch<{ items: CostSuggestion[] }>('GET', '/costs/suggest')
  return Array.isArray(res?.items) ? res.items : []
}

export const createCost = async (input: CostInput): Promise<CostRow> => {
  const res = await costsFetch<{ row: CostRow }>('POST', '/costs', input)
  invalidateMonthOf(input.date)
  return res.row
}

/** Правка владельцем — сразу. Сбрасывается кэш и старого, и нового месяца (дату могли перенести). */
export const updateCost = async (row: Pick<CostRow, 'documentId' | 'date'>, changes: Partial<CostInput>): Promise<CostRow> => {
  const res = await costsFetch<{ row: CostRow }>('PATCH', `/costs/${encodeURIComponent(row.documentId)}`, changes)
  invalidateMonthOf(row.date)
  invalidateMonthOf(res.row?.date)
  return res.row
}

export const deleteCost = async (row: Pick<CostRow, 'documentId' | 'date'>): Promise<void> => {
  await costsFetch('DELETE', `/costs/${encodeURIComponent(row.documentId)}`)
  invalidateMonthOf(row.date)
}

/** Запрос управляющей: деньги не меняются до одобрения — кэш не трогаем. */
export const requestCostChange = async (
  row: Pick<CostRow, 'documentId'>,
  action: 'edit' | 'delete',
  changes?: Partial<CostInput>,
): Promise<CostRequest> => {
  const res = await costsFetch<{ request: CostRequest }>(
    'POST',
    `/costs/${encodeURIComponent(row.documentId)}/requests`,
    action === 'edit' ? { action, changes } : { action },
  )
  return res.request
}

/** Запрос управляющей на удаление чека — до одобрения чек остаётся. */
export const requestCostFileDelete = async (row: Pick<CostRow, 'documentId'>, fileId: string): Promise<CostRequest> => {
  const res = await costsFetch<{ request: CostRequest }>('POST', `/costs/${enc(row.documentId)}/requests`, {
    action: 'file_delete',
    fileId,
  })
  return res.request
}

export const cancelCostRequest = async (id: string): Promise<void> => {
  await costsFetch('DELETE', `/costs/requests/${encodeURIComponent(id)}`)
}

/** Одобрение: применённая правка или удаление — сброс кэша обоих месяцев (удаление чека денег не меняет). */
/** s252: `changes` — поправки к новой затрате со склада (сумма, оплата…) при одобрении. */
export const approveCostRequest = async (id: string, changes?: Partial<CostInput>): Promise<{ row: CostRow | null; deleted: string | null }> => {
  const res = await costsFetch<{ row: CostRow | null; deleted: string | null; before: CostFields | null }>(
    'POST',
    `/costs/requests/${encodeURIComponent(id)}/approve`,
    changes ? { changes } : undefined,
  )
  invalidateMonthOf(res.before?.date)
  invalidateMonthOf(res.row?.date)
  return { row: res.row ?? null, deleted: res.deleted ?? null }
}

export const rejectCostRequest = async (id: string, note: string): Promise<void> => {
  await costsFetch('POST', `/costs/requests/${encodeURIComponent(id)}/reject`, { note })
}

// ── чеки ────────────────────────────────────────────────────────────────

export const MAX_COST_FILES = 5
export const MAX_COST_FILE_BYTES = 10 * 1024 * 1024
export const ACCEPT_RECEIPT = 'image/*,application/pdf'
/** Что сервер примет (по сигнатуре). HEIC и прочее — нет. */
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

/** Деньги не меняются — кэш месяцев не трогаем. Поле файла — `files`, Content-Type ставит браузер. */
export const uploadCostFile = async (row: Pick<CostRow, 'documentId'>, file: File): Promise<CostFile> => {
  const fd = new FormData()
  fd.append('files', file, file.name)
  const res = await fetch(`${API_URL}/api/engine/admin/costs/${enc(row.documentId)}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken() || ''}` },
    body: fd,
  })
  if (!res.ok) return failFrom(res)
  return (await res.json()).file
}

/** s252: чек ждущего запроса на новую затрату (склад) — как чек затраты, objectURL. */
export const downloadRequestFile = async (requestId: string, fileId: string): Promise<string> => {
  const res = await fetch(`${API_URL}/api/engine/admin/costs/requests/${enc(requestId)}/files/${enc(fileId)}`, {
    headers: { Authorization: `Bearer ${getToken() || ''}` },
    cache: 'no-store',
  })
  if (!res.ok) return failFrom(res)
  return URL.createObjectURL(await res.blob())
}

/** Чек — только fetch с Bearer (у ссылки нет заголовка). objectURL освобождать через revokeObjectURL. */
export const downloadCostFile = async (row: Pick<CostRow, 'documentId'>, fileId: string): Promise<string> => {
  const res = await fetch(`${API_URL}/api/engine/admin/costs/${enc(row.documentId)}/files/${enc(fileId)}`, {
    headers: { Authorization: `Bearer ${getToken() || ''}` },
    cache: 'no-store',
  })
  if (!res.ok) return failFrom(res)
  return URL.createObjectURL(await res.blob())
}

/** Удаление чека владельцем — сразу. Управляющая — `requestCostFileDelete`. */
export const deleteCostFile = async (row: Pick<CostRow, 'documentId'>, fileId: string): Promise<void> => {
  await costsFetch('DELETE', `/costs/${enc(row.documentId)}/files/${enc(fileId)}`)
}

// ── «Повторить с прошлого месяца», «Сегодня» ─────────────────────────────

export interface RepeatCandidate {
  sourceId: string
  date: string
  name: string
  category: string
  sum: number
  noDph: number
  vat: CostVat
  payment: CostPayment | null
  /** было в прошлом месяце и в ≥ 2 из 3 прошлых — отмечается заранее */
  recurring: boolean
  usualDay: number | null
}

export const fetchRepeatCandidates = async (month: number, year: number): Promise<RepeatCandidate[]> => {
  const res = await costsFetch<{ items: RepeatCandidate[] }>('GET', `/costs/recurring?month=${monthKey(month, year)}`)
  return Array.isArray(res?.items) ? res.items : []
}

/** Пачка — всё или ничего; сброс кэша каждого затронутого месяца. */
export const createCostsBatch = async (items: CostInput[]): Promise<CostRow[]> => {
  const res = await costsFetch<{ rows: CostRow[] }>('POST', '/costs/batch', { items })
  for (const ym of new Set(items.map((i) => i.date.slice(0, 7)))) invalidateMonthOf(`${ym}-01`)
  return Array.isArray(res?.rows) ? res.rows : []
}

export interface CostsAttention {
  today: string
  /** ожидающих запросов (только владельцу; управляющей — null) */
  pending: number | null
  /** s252: новые затраты со склада ждут решения этой сессии (владельцу — все, управляющей — её ступень) */
  stockReceipts?: number
}

export const fetchCostsAttention = (): Promise<CostsAttention> => costsFetch<CostsAttention>('GET', '/costs/attention')

// ── сверка с кассой, ZIP чеков, сравнение (Фаза 3) ──────────────────────

/** Строка расхода кассы (`cash.flow` < 0); key — день|сумма|комментарий|повтор. */
export interface CashOutflow {
  key: string
  date: string
  /** положительное число — сколько ушло из кассы */
  sum: number
  comment: string | null
}

export interface CashSkipped extends CashOutflow {
  skipId: string
  markedBy: string | null
}

export interface CashCheck {
  month: string
  /** сколько дней кассы в месяце; 0 — смены ещё не закрывали */
  cashDays: number
  matched: number
  /** расходы кассы без затраты той же суммы ±1 день */
  unmatched: CashOutflow[]
  /** помечены «это не затрата» */
  skipped: CashSkipped[]
  /** затраты «из кассы» без строки в кассе */
  cashCostsWithoutRow: { documentId: string; date: string; name: string; sum: number; category: string }[]
}

export const fetchCashCheck = async (month: number, year: number): Promise<CashCheck> => {
  const res = await costsFetch<CashCheck>('GET', `/costs/cash-check?month=${monthKey(month, year)}`)
  return {
    month: res?.month ?? monthKey(month, year),
    cashDays: Number(res?.cashDays) || 0,
    matched: Number(res?.matched) || 0,
    unmatched: Array.isArray(res?.unmatched) ? res.unmatched : [],
    skipped: Array.isArray(res?.skipped) ? res.skipped : [],
    cashCostsWithoutRow: Array.isArray(res?.cashCostsWithoutRow) ? res.cashCostsWithoutRow : [],
  }
}

/** «Это не затрата» (изъятие, размен) — деньги не меняются, кэш месяцев не трогаем. */
export const skipCashRow = async (key: string): Promise<void> => {
  await costsFetch('POST', '/costs/cash-check/skips', { key })
}

export const unskipCashRow = async (skipId: string): Promise<void> => {
  await costsFetch('DELETE', `/costs/cash-check/skips/${enc(skipId)}`)
}

/** Чеки месяца одним ZIP — fetch с Bearer → blob → скачивание файлом «doklady-ГГГГ-ММ.zip». */
export const downloadReceiptsZip = async (month: number, year: number): Promise<void> => {
  const key = monthKey(month, year)
  const res = await fetch(`${API_URL}/api/engine/admin/costs/receipts?month=${key}`, {
    headers: { Authorization: `Bearer ${getToken() || ''}` },
    cache: 'no-store',
  })
  if (!res.ok) return failFrom(res)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `doklady-${key}.zip`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Месяц перед `month/year` (month — 0-based). */
export const prevMonthOf = (month: number, year: number): { month: number; year: number } =>
  month === 0 ? { month: 11, year: year - 1 } : { month: month - 1, year }

export interface CategoryCompare {
  category: string
  sum: number
  prevSum: number
  /** прошлый месяц по тот же день (только для текущего месяца), иначе null */
  prevToDay: number | null
}

/**
 * Сравнение по категориям: суммы с DPH этого и прошлого месяца. Для месяца, который
 * ещё идёт (`toDay` — сегодняшнее число), прошлый месяц считается и «по то же число»,
 * иначе неполный месяц всегда выглядел бы дешевле. Сортировка — по большей сумме.
 */
export const compareByCategory = (rows: CostRow[], prevRows: CostRow[], toDay: number | null): CategoryCompare[] => {
  const by = new Map<string, CategoryCompare>()
  const get = (c: string) => {
    let v = by.get(c)
    if (!v) {
      v = { category: c, sum: 0, prevSum: 0, prevToDay: toDay === null ? null : 0 }
      by.set(c, v)
    }
    return v
  }
  for (const r of rows) get(r.category).sum += r.sum
  for (const r of prevRows) {
    const v = get(r.category)
    v.prevSum += r.sum
    if (toDay !== null && Number(r.date.slice(8, 10)) <= toDay) v.prevToDay = (v.prevToDay ?? 0) + r.sum
  }
  return [...by.values()].sort(
    (a, b) => Math.max(b.sum, b.prevSum) - Math.max(a.sum, a.prevSum) || a.category.localeCompare(b.category),
  )
}

/**
 * Затраты месяца для прогноза (analytics/fetch/forecast.ts). Ошибка не глотается:
 * раньше она превращалась в «затрат нет», и прогноз молча завышал результат.
 */
export const getExpenses = async (month: number, year: number): Promise<CostRow[]> =>
  (await fetchCostsMonth(month, year)).rows

/** Что поменялось в форме относительно строки — только эти поля уходят в правку / запрос. */
export const diffInput = (row: CostFields, input: CostInput): Partial<CostInput> => {
  const out: Partial<CostInput> = {}
  const comment = input.comment.trim()
  if (input.date !== row.date) out.date = input.date
  if (input.name.trim() !== row.name) out.name = input.name.trim()
  if (input.category !== row.category) out.category = input.category
  if (input.sum !== row.sum) out.sum = input.sum
  if (input.noDph !== row.noDph) out.noDph = input.noDph
  if (input.payment !== row.payment) out.payment = input.payment
  if (comment !== (row.comment ?? '')) out.comment = comment
  return out
}

/**
 * Возможный дубль: та же дата и то же название или та же сумма — среди записей
 * открытого месяца (кроме самой правимой записи).
 */
export const findDuplicates = (
  rows: CostRow[],
  input: Pick<CostInput, 'date' | 'name' | 'sum'>,
  exceptId?: string,
): CostRow[] => {
  const key = nameKey(input.name)
  return rows.filter(
    (r) =>
      r.documentId !== exceptId &&
      r.date === input.date &&
      ((key !== '' && nameKey(r.name) === key) || (input.sum > 0 && r.sum === input.sum)),
  )
}
