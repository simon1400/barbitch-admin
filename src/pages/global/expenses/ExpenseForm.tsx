import { useMemo, useState } from 'react'
import { fmtCsDate } from '../../../utils/date'
import { kc } from '../../../utils/money'
import {
  btnDangerCls,
  btnNeutralCls,
  btnPinkCls,
  cardTitleCls,
  formCardCls,
  hintCls,
  inputCls,
  labelCls,
  pillCls,
} from '../../../ui/kit'
import {
  CONFIRM_SUM_KC,
  MAX_SUM_KC,
  PAYMENT_LABELS,
  REQUEST_LABELS,
  VAT_OPTIONS,
  createCost,
  deleteCost,
  diffInput,
  findDuplicates,
  nameKey,
  noDphFor,
  requestCostChange,
  updateCost,
  uploadCostFile,
  type CostInput,
  type CostPayment,
  type CostRow,
  type CostSuggestion,
  type CostVat,
  categoryLabel,
} from '../fetch/expenses'
import type { CashPrefill } from './CashCheck'
import { ReceiptList, ReceiptPicker } from './Receipts'

/** Что произошло — странице, чтобы перечитать месяц и показать сообщение. */
export type ExpenseFormResult =
  /** fileErrors — затрата создана, но эти чеки не загрузились */
  | { kind: 'created'; row: CostRow; fileErrors: string[] }
  | { kind: 'updated'; row: CostRow }
  | { kind: 'deleted'; row: CostRow }
  | { kind: 'requested'; action: 'edit' | 'delete' | 'file_delete'; row: CostRow }

const parseSum = (s: string): number => {
  const v = s.replace(/\s/g, '').replace(',', '.')
  return v === '' ? NaN : Number(v)
}

const isWhole = (n: number) => Number.isInteger(n) && n >= 0

// Форма затраты: создание (руководство) и правка. Правку и удаление владелец делает
// сразу; управляющая отправляет запрос на одобрение. Сервер перепроверяет всё то же
// самое — здесь только чтобы кнопка не отправляла заведомо пустое, плюс два
// предупреждения, которых сервер не делает: возможный дубль и большая сумма.
export function ExpenseForm({
  row,
  isOwner,
  categories,
  payments,
  suggestions,
  monthRows,
  defaultDate,
  prefill = null,
  onDone,
  onCancel,
  onFilesChanged,
}: {
  /** null — новая затрата */
  row: CostRow | null
  isOwner: boolean
  categories: string[]
  payments: CostPayment[]
  suggestions: CostSuggestion[]
  /** записи открытого месяца — для предупреждения о дубле */
  monthRows: CostRow[]
  defaultDate: string
  /** новая затрата из строки кассы (сверка): дата, сумма, название, оплата «из кассы» */
  prefill?: CashPrefill | null
  onDone: (r: ExpenseFormResult) => void
  onCancel: () => void
  /** к существующей затрате приложили или удалили чек — перечитать месяц */
  onFilesChanged: () => void
}) {
  const fromCash = row === null ? prefill : null
  const [date, setDate] = useState(row?.date ?? fromCash?.date ?? defaultDate)
  const [name, setName] = useState(row?.name ?? fromCash?.name ?? '')
  const [category, setCategory] = useState(row?.category ?? '')
  const [sum, setSum] = useState(row ? String(row.sum) : fromCash ? String(fromCash.sum) : '')
  const [vat, setVat] = useState<CostVat>(row?.vat ?? 21)
  const [manualNoDph, setManualNoDph] = useState(row && row.vat === 'manual' ? String(row.noDph) : '')
  const [payment, setPayment] = useState<CostPayment | ''>(row?.payment ?? (fromCash ? 'cash' : ''))
  const [comment, setComment] = useState(row?.comment ?? '')
  const [showComment, setShowComment] = useState(!!row?.comment)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // дубль показан — второе нажатие сохраняет
  const [dupAck, setDupAck] = useState(false)
  // чеки новой затраты — грузятся сразу после создания
  const [receipts, setReceipts] = useState<File[]>([])

  const editing = row !== null
  const locked = editing && !isOwner && row.pendingRequest !== null

  const sumNum = parseSum(sum)
  const sumOk = Number.isInteger(sumNum) && sumNum > 0 && sumNum <= MAX_SUM_KC
  const noDph = vat === 'manual' ? parseSum(manualNoDph) : sumOk ? noDphFor(sumNum, vat) : NaN
  const noDphOk = isWhole(noDph) && sumOk && noDph <= sumNum

  const canSave =
    !saving && !locked && !!date && name.trim() !== '' && !!category && sumOk && noDphOk && payment !== ''

  const duplicates = useMemo(
    () => (sumOk ? findDuplicates(monthRows, { date, name, sum: sumNum }, row?.documentId) : []),
    [monthRows, date, name, sumNum, sumOk, row?.documentId],
  )

  // автодополнение: выбранное название подставляет категорию, ставку, оплату и сумму
  const applySuggestion = (value: string) => {
    setName(value)
    setDupAck(false)
    if (editing) return
    const s = suggestions.find((x) => nameKey(x.name) === nameKey(value))
    if (!s) return
    if (s.category && categories.includes(s.category)) setCategory(s.category)
    setVat(s.vat)
    if (s.payment) setPayment(s.payment)
    if (sum === '') setSum(String(s.lastSum))
    if (s.vat === 'manual') setManualNoDph('')
  }

  const input = (): CostInput => ({
    date,
    name: name.trim(),
    category,
    sum: sumNum,
    noDph,
    payment: payment as CostPayment,
    comment: comment.trim(),
  })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    if (duplicates.length > 0 && !dupAck) {
      setDupAck(true)
      return
    }
    if (sumNum > CONFIRM_SUM_KC && !window.confirm(`Částka ${kc(sumNum)} — víc než obvykle. Je to správně?`)) return
    setSaving(true)
    setError(null)
    try {
      if (!editing) {
        const created = await createCost(input())
        const fileErrors: string[] = []
        for (const f of receipts) {
          try {
            await uploadCostFile(created, f)
          } catch (err) {
            fileErrors.push(`„${f.name}“: ${(err as Error).message}`)
          }
        }
        onDone({ kind: 'created', row: created, fileErrors })
        return
      }
      const changes = diffInput(row, input())
      if (Object.keys(changes).length === 0) {
        setError('Nic se nezměnilo.')
        return
      }
      if (isOwner) {
        onDone({ kind: 'updated', row: await updateCost(row, changes) })
      } else {
        await requestCostChange(row, 'edit', changes)
        onDone({ kind: 'requested', action: 'edit', row })
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!row) return
    const what = `„${row.name}“ ${kc(row.sum)} z ${fmtCsDate(row.date)}`
    const q = isOwner
      ? `Smazat náklad ${what}? Nelze vrátit zpět.`
      : `Odeslat majiteli žádost o smazání ${what}?`
    if (!window.confirm(q)) return
    setSaving(true)
    setError(null)
    try {
      if (isOwner) {
        await deleteCost(row)
        onDone({ kind: 'deleted', row })
      } else {
        await requestCostChange(row, 'delete')
        onDone({ kind: 'requested', action: 'delete', row })
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const saveLabel = saving ? (receipts.length && !editing ? 'Ukládám a nahrávám účtenku…' : 'Ukládám…') : !editing ? 'Přidat' : isOwner ? 'Uložit' : 'Odeslat ke schválení'

  return (
    <form onSubmit={submit} className={`${formCardCls} mb-3.5`} data-testid="expense-form">
      <h2 className={`${cardTitleCls} mb-4`}>
        {editing ? `Náklad „${row.name}“` : 'Nový náklad'}
      </h2>

      {editing && (
        <div className={`${hintCls} mb-3`}>
          Zapsal(a): {row.author ?? 'panel Strapi'}
          {!isOwner && ' · změny a smazání se projeví po schválení majitelem'}
        </div>
      )}
      {fromCash && (
        <div className={`${hintCls} mb-3`} data-testid="from-cash">
          Z pokladny {fmtCsDate(fromCash.date)}: −{kc(fromCash.sum)}
          {fromCash.name ? ` · ${fromCash.name}` : ''} — zkontrolujte název, kategorii a DPH.
        </div>
      )}
      {locked && (
        <div role="status" className="mb-3 text-[12.5px] font-semibold text-warn">
          K tomuto nákladu už existuje žádost ({row.pendingRequest ? REQUEST_LABELS[row.pendingRequest.action] : ''}) — počkejte na rozhodnutí majitele, nebo ji stáhněte.
        </div>
      )}

      <fieldset disabled={locked || saving} className="m-0 p-0 border-0 min-w-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="block">
            <span className={labelCls}>Datum</span>
            <input
              name="date"
              type="date"
              className={`${inputCls} w-full`}
              value={date}
              onChange={(e) => {
                setDate(e.target.value)
                setDupAck(false)
              }}
            />
          </label>
          <label className="block">
            <span className={labelCls}>Název</span>
            <input
              name="name"
              className={`${inputCls} w-full`}
              value={name}
              maxLength={120}
              list="expense-names"
              autoComplete="off"
              onChange={(e) => applySuggestion(e.target.value)}
            />
            <datalist id="expense-names">
              {suggestions.map((s) => (
                <option key={nameKey(s.name)} value={s.name}>
                  {`${kc(s.lastSum)} · ${fmtCsDate(s.lastDate)}`}
                </option>
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className={labelCls}>Kategorie</span>
            <select
              name="category"
              className={`${inputCls} w-full`}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">— vyberte —</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Způsob platby</span>
            <select
              name="payment"
              className={`${inputCls} w-full`}
              value={payment}
              onChange={(e) => setPayment(e.target.value as CostPayment | '')}
            >
              <option value="">— vyberte —</option>
              {payments.map((p) => (
                <option key={p} value={p}>
                  {PAYMENT_LABELS[p] ?? p}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Částka s DPH, Kč</span>
            <input
              name="sum"
              inputMode="numeric"
              className={`${inputCls} w-full`}
              value={sum}
              placeholder="0"
              onChange={(e) => {
                setSum(e.target.value)
                setDupAck(false)
              }}
            />
          </label>
          <div>
            <span className={labelCls}>DPH</span>
            <div className="flex flex-wrap items-center gap-1.5 mt-1" role="radiogroup" aria-label="DPH">
              {VAT_OPTIONS.map((o) => (
                <button
                  key={String(o.value)}
                  type="button"
                  role="radio"
                  aria-checked={vat === o.value}
                  data-vat={String(o.value)}
                  className={pillCls(vat === o.value)}
                  onClick={() => {
                    setVat(o.value)
                    if (o.value === 'manual' && manualNoDph === '' && noDphOk) setManualNoDph(String(noDph))
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {vat === 'manual' ? (
              <label className="block mt-2">
                <span className={labelCls}>Částka bez DPH, Kč</span>
                <input
                  name="noDph"
                  inputMode="numeric"
                  className={`${inputCls} w-full`}
                  value={manualNoDph}
                  onChange={(e) => setManualNoDph(e.target.value)}
                />
              </label>
            ) : (
              <div className={`${hintCls} mt-2`} data-testid="no-dph">
                Bez DPH: {noDphOk ? kc(noDph) : '—'}
              </div>
            )}
          </div>
          {showComment ? (
            <label className="block sm:col-span-2">
              <span className={labelCls}>Komentář (nepovinné)</span>
              <input
                name="comment"
                className={`${inputCls} w-full`}
                value={comment}
                maxLength={500}
                onChange={(e) => setComment(e.target.value)}
              />
            </label>
          ) : (
            <div className="sm:col-span-2">
              <button type="button" className={btnNeutralCls} onClick={() => setShowComment(true)}>
                + Komentář
              </button>
            </div>
          )}
          {!editing && <ReceiptPicker files={receipts} onChange={setReceipts} />}
        </div>
      </fieldset>

      {editing && (
        <ReceiptList
          row={row}
          isOwner={isOwner}
          onFilesChanged={onFilesChanged}
          onRequested={() => onDone({ kind: 'requested', action: 'file_delete', row })}
        />
      )}

      {sum !== '' && !sumOk && (
        <div className="mt-2 text-[12px] font-normal text-neg">
          {Number.isFinite(sumNum) && sumNum > MAX_SUM_KC
            ? 'Více než 300 000 Kč — zkontrolujte, zda tam není nula navíc.'
            : 'Částka — celé kladné číslo v korunách.'}
        </div>
      )}
      {vat === 'manual' && manualNoDph !== '' && !noDphOk && sumOk && (
        <div className="mt-2 text-[12px] font-normal text-neg">Částka bez DPH — celé koruny, ne více než částka.</div>
      )}
      {duplicates.length > 0 && (
        <div role="status" data-testid="dup-warning" className="mt-3 text-[12.5px] font-semibold text-warn">
          Vypadá jako duplicita: {duplicates.map((d) => `„${d.name}“ ${kc(d.sum)}`).join(', ')} ze dne {fmtCsDate(date)} už existuje.{dupAck ? ' Klikněte znovu, pokud chcete přesto uložit.' : ''}
        </div>
      )}
      {error && (
        <div role="alert" className="mt-3 text-[12px] font-semibold text-neg">
          {error}
        </div>
      )}

      <div className="mt-4 flex items-center gap-3 flex-wrap">
        <button type="submit" className={btnPinkCls} disabled={!canSave}>
          {saveLabel}
        </button>
        <button type="button" className={btnNeutralCls} onClick={onCancel} disabled={saving}>
          {editing ? 'Zavřít' : 'Zrušit'}
        </button>
        {editing && (
          <button type="button" className={`${btnDangerCls} ml-auto`} onClick={remove} disabled={saving || locked}>
            {isOwner ? 'Smazat' : 'Požádat o smazání'}
          </button>
        )}
      </div>
      {!editing && (
        <p className={`${hintCls} mt-3 mb-0`}>
          Náklad se hned započítá do „Výsledku za měsíc“ podle svého data.
          {!isOwner && ' Opravit nebo smazat ho pak lze jen se schválením majitele — zkontrolujte částku.'}
        </p>
      )}
    </form>
  )
}
