import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMonthYear } from '../../hooks/useMonthYear'
import { getSessionRole } from '../../services/auth'
import { fmtCsDate, monthEndYmd, todayYmd } from '../../utils/date'
import { btnNeutralCls, btnPinkCls, h1Cls, inputCls, kickerCls, pageShellCls, pillCls, selectCls, toolbarCardCls } from '../../ui/kit'
import { Select } from '../dashboard/components/Select'
import { OwnerProtection } from './components/OwnerProtection'
import { StatSection } from './components/StatSection'
import { ExpensesBarChart } from './components/ExpensesBarChart'
import { CashCheck, type CashPrefill } from './expenses/CashCheck'
import { ExpenseForm, type ExpenseFormResult } from './expenses/ExpenseForm'
import { ExpensesTable } from './expenses/ExpensesTable'
import { PendingRequests } from './expenses/PendingRequests'
import { MonthCompare } from './expenses/MonthCompare'
import { RepeatPanel } from './expenses/RepeatPanel'
import {
  PAYMENT_ORDER,
  downloadReceiptsZip,
  fetchCostSuggestions,
  fetchCostsMonth,
  monthKey,
  nameKey,
  type CostRow,
  type CostsMonth,
  type CostSuggestion,
  categoryLabel,
} from './fetch/expenses'

const EMPTY: CostsMonth = { month: '', rows: [], categories: [], payments: PAYMENT_ORDER, pending: [] }

/** Дата новой затраты: сегодня, если открыт текущий месяц; иначе последний день прошлого / первый будущего. */
const defaultDateFor = (month: number, year: number, today: string): string => {
  const key = monthKey(month, year)
  if (today.startsWith(key)) return today
  return key < today.slice(0, 7) ? monthEndYmd(year, month) : `${key}-01`
}

// «Затраты» (s236): владелец и управляющая добавляют затраты сами (раньше — только
// панель Strapi). Правка и удаление: владелец — сразу, управляющая — запросом на
// одобрение владельца. Страница — сборка: запросы, форма, график, таблица.
// s238 (Фаза 3): чеки месяца одним ZIP, сверка с кассой, сравнение с прошлым месяцем.
const ExpensesPage = () => {
  const { month, setMonth, year, setYear } = useMonthYear()
  const isOwner = getSessionRole() === 'owner'
  const [data, setData] = useState<CostsMonth>(EMPTY)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<CostSuggestion[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [formRow, setFormRow] = useState<CostRow | null | 'new'>(null)
  // новая затрата сохранена — форма открывается заново пустой
  const [formNonce, setFormNonce] = useState(0)
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  // s237: только затраты без чека — видно, что приложить перед отправкой účetní
  const [noReceipt, setNoReceipt] = useState(false)
  const [repeating, setRepeating] = useState(false)
  // s238: новая затрата из строки кассы — что подставить в форму
  const [prefill, setPrefill] = useState<CashPrefill | null>(null)
  const [zipping, setZipping] = useState(false)
  // сколько раз месяц перечитан — сверка и сравнение перечитываются вместе с ним
  const [loads, setLoads] = useState(0)
  const formRef = useRef<HTMLDivElement>(null)
  // ответ старого месяца не ложится поверх нового (быстрое листание)
  const seq = useRef(0)

  const key = monthKey(month, year)

  const load = useCallback(async () => {
    const my = ++seq.current
    setIsLoading(true)
    setError(null)
    try {
      const res = await fetchCostsMonth(month, year)
      if (my === seq.current) {
        setData(res)
        setLoads((n) => n + 1)
      }
    } catch (e) {
      if (my === seq.current) {
        setError((e as Error).message)
        setData(EMPTY)
      }
    } finally {
      if (my === seq.current) setIsLoading(false)
    }
  }, [month, year])

  useEffect(() => {
    load()
  }, [load])

  // смена месяца закрывает форму и повтор — они про другой месяц
  useEffect(() => {
    setFormRow(null)
    setRepeating(false)
    setPrefill(null)
  }, [key])

  const loadSuggestions = useCallback(() => {
    fetchCostSuggestions()
      .then(setSuggestions)
      .catch(() => setSuggestions([]))
  }, [])

  useEffect(() => {
    loadSuggestions()
  }, [loadSuggestions])

  const visible = useMemo(() => {
    const q = nameKey(search)
    return data.rows.filter(
      (r) =>
        (!category || r.category === category) &&
        (!q || nameKey(`${r.name} ${r.comment ?? ''}`).includes(q)) &&
        (!noReceipt || r.files.length === 0),
    )
  }, [data.rows, category, search, noReceipt])
  const withoutReceipt = useMemo(() => data.rows.filter((r) => r.files.length === 0).length, [data.rows])
  const receiptCount = useMemo(() => data.rows.reduce((n, r) => n + r.files.length, 0), [data.rows])

  // график — по всем строкам месяца (фильтр — кликом по столбцу)
  const chartData = useMemo(() => {
    const byCat = new Map<string, { name: string; sum: number; noDph: number }>()
    for (const r of data.rows) {
      const c = byCat.get(r.category) ?? { name: r.category, sum: 0, noDph: 0 }
      c.sum += r.sum
      c.noDph += r.noDph
      byCat.set(r.category, c)
    }
    return [...byCat.values()]
  }, [data.rows])

  const openForm = (row: CostRow | 'new', from: CashPrefill | null = null) => {
    setNotice(null)
    setRepeating(false)
    // из строки кассы (или обратно к пустой) — форма заново, даже если уже открыта
    if (row === 'new' && (from || prefill)) setFormNonce((n) => n + 1)
    setPrefill(from)
    setFormRow(row)
    formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  const downloadZip = async () => {
    setNotice(null)
    setZipping(true)
    try {
      await downloadReceiptsZip(month, year)
    } catch (e) {
      setNotice(`Nepodařilo se stáhnout účtenky: ${(e as Error).message}`)
    } finally {
      setZipping(false)
    }
  }

  const onDone = (r: ExpenseFormResult) => {
    setFormRow(r.kind === 'created' ? 'new' : null)
    setPrefill(null)
    if (r.kind === 'created') setFormNonce((n) => n + 1)
    const other = (ymd: string) => !ymd.startsWith(key)
    if (r.kind === 'created') {
      const base = other(r.row.date)
        ? `Náklad byl přidán k ${fmtCsDate(r.row.date)} — je to jiný měsíc, zde není vidět.`
        : `Přidáno: „${r.row.name}“.`
      setNotice(
        r.fileErrors.length
          ? `${base} Účtenka se nenahrála (${r.fileErrors.join('; ')}) — otevřete náklad a přiložte ji znovu.`
          : base,
      )
      loadSuggestions()
    } else if (r.kind === 'updated') {
      setNotice(other(r.row.date) ? `Uloženo. Náklad přesunut na ${fmtCsDate(r.row.date)}.` : 'Uloženo.')
    } else if (r.kind === 'deleted') {
      setNotice(`Náklad „${r.row.name}“ smazán.`)
    } else {
      setNotice(
        r.action === 'delete'
          ? 'Žádost o smazání odeslána majiteli.'
          : r.action === 'file_delete'
            ? 'Žádost o smazání účtenky odeslána majiteli.'
            : 'Žádost o změnu odeslána majiteli — do schválení zůstává náklad beze změny.',
      )
    }
    load()
  }

  const editing = formRow !== null && formRow !== 'new' ? formRow : null

  return (
    <OwnerProtection>
      <div className={pageShellCls}>
        <div className={kickerCls}>Barbitch Admin</div>
        <h1 className={h1Cls}>Náklady</h1>

        <div className={toolbarCardCls}>
          <Select month={month} setMonth={setMonth} year={year} setYear={setYear} />
          <select
            name="category"
            aria-label="Kategorie"
            className={selectCls}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Všechny kategorie</option>
            {data.categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
          <input
            name="search"
            type="search"
            aria-label="Hledat podle názvu"
            placeholder="Hledat podle názvu"
            className={`${inputCls} min-w-0 flex-1 sm:flex-none sm:w-[220px]`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className={pillCls(noReceipt)}
            aria-pressed={noReceipt}
            data-filter="no-receipt"
            onClick={() => setNoReceipt((v) => !v)}
          >
            Bez účtenky{data.rows.length ? ` (${withoutReceipt})` : ''}
          </button>
          <button
            type="button"
            className={`${btnNeutralCls} ml-auto`}
            data-action="receipts-zip"
            disabled={zipping || receiptCount === 0}
            title={receiptCount === 0 ? 'V tomto měsíci nejsou žádné účtenky' : 'Všechny účtenky měsíce v jednom archivu — pro účetní'}
            onClick={downloadZip}
          >
            {zipping ? 'Připravuji archiv…' : `Účtenky ZIP${receiptCount ? ` (${receiptCount})` : ''}`}
          </button>
          <button
            type="button"
            className={btnNeutralCls}
            onClick={() => {
              setNotice(null)
              setFormRow(null)
              setRepeating(true)
              formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
            }}
          >
            Zopakovat minulý měsíc
          </button>
          <button type="button" className={btnPinkCls} onClick={() => openForm('new')}>
            + Náklad
          </button>
        </div>

        <PendingRequests
          pending={data.pending}
          isOwner={isOwner}
          categories={data.categories}
          payments={data.payments}
          onChanged={(msg) => {
            if (msg) setNotice(msg)
            load()
          }}
        />

        <div ref={formRef}>
          {repeating && (
            <RepeatPanel
              key={key}
              month={month}
              year={year}
              payments={data.payments}
              onCancel={() => setRepeating(false)}
              onDone={(rows) => {
                setRepeating(false)
                setNotice(rows.length === 1 ? 'Přidán 1 náklad.' : `Přidáno nákladů: ${rows.length}.`)
                loadSuggestions()
                load()
              }}
            />
          )}
          {formRow !== null && (
            <ExpenseForm
              key={editing ? `${editing.documentId}:${editing.updatedAt}:${editing.pendingRequest?.id ?? ''}` : `new:${key}:${formNonce}`}
              row={editing}
              isOwner={isOwner}
              categories={data.categories}
              payments={data.payments}
              suggestions={suggestions}
              monthRows={data.rows}
              defaultDate={defaultDateFor(month, year, todayYmd())}
              prefill={editing ? null : prefill}
              onDone={onDone}
              onCancel={() => {
                setFormRow(null)
                setPrefill(null)
              }}
              onFilesChanged={load}
            />
          )}
        </div>

        {notice && (
          <div role="status" className="mb-3.5 text-[12.5px] font-semibold text-ink-soft">
            {notice}
          </div>
        )}

        {!isLoading && chartData.length > 0 && (
          <div className={'mb-3.5'}>
            <ExpensesBarChart
              data={chartData}
              title={'Náklady podle kategorií'}
              onSelect={(c) => setCategory((cur) => (cur === c ? '' : c))}
            />
          </div>
        )}

        <CashCheck
          ym={data.month}
          token={loads}
          onCreateCost={(p) => openForm('new', p)}
          onOpenCost={(id) => {
            const row = data.rows.find((r) => r.documentId === id)
            if (row) openForm(row)
          }}
        />

        <MonthCompare
          ym={data.month}
          token={loads}
          rows={data.rows}
          onSelect={(c) => setCategory((cur) => (cur === c ? '' : c))}
        />

        <StatSection title={'Tabulka nákladů'} id={'expenses'} count={visible.length} defaultOpen>
          {error && (
            <div role="alert" className="mb-3 text-[12.5px] font-semibold text-neg">
              Nepodařilo se načíst náklady: {error}
            </div>
          )}
          {isLoading ? (
            <div className={'py-12 text-center text-[13px] font-semibold text-ink-faint'}>Načítání…</div>
          ) : error ? null : visible.length === 0 ? (
            <div className={'py-12 text-center text-[13px] font-semibold text-ink-faint'}>
              {data.rows.length === 0
                ? 'Za vybraný měsíc nejsou žádné náklady'
                : noReceipt && !category && !search
                  ? 'Všechny náklady měsíce mají přiloženou účtenku'
                  : 'Nic nenalezeno — zrušte filtr'}
            </div>
          ) : (
            <ExpensesTable rows={visible} selectedId={editing?.documentId ?? null} onOpen={openForm} />
          )}
        </StatSection>
      </div>
    </OwnerProtection>
  )
}

export default ExpensesPage
