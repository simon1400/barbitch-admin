// Закрытие визита из drawer календаря («Uzavřít návštěvu», вариант D2).
//
// Раньше «✓ Proběhla» просто ставила брони статус checkedOut, а запись «Оказанная
// услуга» админ заводил руками в Strapi CM (имя клиента текстом → опечатки → ложные
// ±2 при сверке смены, услугу и мастера выбирал заново). Теперь кнопка открывает эту
// форму: клиент/мастер/услуга/дата берутся из брони, руками вводятся ТОЛЬКО деньги.
//
// Суммы НЕ автозаполняются осознанно (решение владельца s142, подтверждение s83):
// подсказка показывает расчёт, но ввод остаётся ручным — иначе verify-флаги всегда
// были бы 🟩 и потеряли смысл контроля.
//
// Компонент сам ходит в движок (паттерн LoyaltyCard): GET подсказки/записи,
// POST/PATCH/DELETE чекаута. Смену статуса брони делает сервер — наверх уходит
// только колбэк, чтобы CalendarPage обновил selected и перезагрузил сетку.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CalendarBooking } from './fetch/calendarDay'
import {
  type PayableVoucher,
  type VisitCheckout,
  type VisitCheckoutHint,
  engineCheckout,
  engineCheckoutDelete,
  engineCheckoutPatch,
  fetchPayableVouchers,
  fetchVisitCheckout,
} from './fetch/engineApi'
import { FLAG_META, PRICE_BASIS_NOTE, type VerifyFlag, parseSaleRate } from '../../lib/verifyFlags'
import { KorekceCloseBlock } from './drawer/KorekceCloseBlock'
import { PriceBasisBlock } from './drawer/PriceBasisBlock'
import { type BasisChoice, hintForBasis } from './drawer/priceBasis'
import { EetFormNote, EetStatusLine } from './drawer/EetNote'
import { type EetVisitState, visitEetAmounts } from '../../lib/eet'
import { korekceMust, outSummary, parseKc, transferSummary } from './drawer/korekce'

const round2 = (n: number) => Math.round(n * 100) / 100
import { kc2 } from '../../utils/money'

const inputCls =
  'w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 placeholder:text-gray-400 focus:border-primary focus:outline-none dark:border-[#3f3f3d] dark:bg-[#2a2a28] dark:text-gray-300 dark:placeholder:text-gray-500'
const labelTextCls = 'text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400'
const labelCls = `mb-1 block ${labelTextCls}`
// Чип «сколько по прайсу» рядом с подписью поля. Только показывает число —
// клика/автозаполнения намеренно нет (иначе verify-флаги всегда 🟩, s142/s83).
const hintChipCls =
  'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold leading-none text-pink-700 bg-pink-100 dark:bg-[#e71e6e26] dark:text-[#ff8ab6]'

/** Чипы verify-флагов (та же палитра, что в закрытии смены). */
const FlagChips = ({ flags, manualDeltaKc }: { flags: string[]; manualDeltaKc?: number | null }) => (
  <div className="flex flex-wrap gap-1">
    {flags.map((f) => {
      const meta = FLAG_META[f as VerifyFlag]
      if (!meta) return null
      // 💰 у ручной цены — сама разница (s203)
      const suffix =
        f === 'cena_rucne' && manualDeltaKc != null && manualDeltaKc !== 0
          ? ` ${manualDeltaKc > 0 ? '+' : '−'}${Math.abs(manualDeltaKc)} Kč`
          : ''
      return (
        <span key={f} className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${meta.chipCls}`}>
          {meta.emoji} {meta.label}
          {suffix}
        </span>
      )
    })}
  </div>
)

type FormState = {
  staff: string
  salon: string
  tip: string
  sale: string
  cash: boolean
  internal: boolean
  voucherDocId: string
  comment: string
  // бесплатная коррекция (s210): «opravená část ceny»
  korekceBase: string
  // причина ручного занижения цены (s241); пусто — ещё не выбрана
  priceBasis: BasisChoice
  // EET: platba už je zapsaná ručně v MOJE eet
  eetManual: boolean
}

const EMPTY_FORM: FormState = {
  staff: '',
  salon: '',
  tip: '',
  sale: '',
  cash: true,
  internal: false,
  voucherDocId: '',
  comment: '',
  korekceBase: '',
  priceBasis: '',
  eetManual: false,
}

const isNum = (s: string) => {
  const t = s.trim().replace(',', '.')
  return t !== '' && Number.isFinite(Number(t))
}

export const VisitCloseSection = ({
  b,
  busy,
  open,
  onOpenChange,
  onHasCheckout,
  onClosed,
  onReopened,
}: {
  b: CalendarBooking
  busy: boolean
  // форма открыта извне (кнопка «✓ Proběhla» в футере drawer)
  open: boolean
  onOpenChange: (open: boolean) => void
  // есть ли уже запись о закрытии — футер по этому флагу прячет «↩ Obnovit»
  // (checkout: undefined — načtení selhalo, stav záznamu neznáme)
  onHasCheckout: (has: boolean, checkout: VisitCheckout | null | undefined) => void
  // визит закрыт (бронь → checkedOut) / закрытие отменено (бронь → active)
  onClosed: () => void
  onReopened: () => void
}) => {
  const [checkout, setCheckout] = useState<VisitCheckout | null>(null)
  const [hint, setHint] = useState<VisitCheckoutHint | null>(null)
  // null — EET je na serveru vypnuté
  const [eet, setEet] = useState<EetVisitState | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [confirmUndo, setConfirmUndo] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [vouchers, setVouchers] = useState<PayableVoucher[]>([])
  const boxRef = useRef<HTMLDivElement | null>(null)

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((p) => ({ ...p, [k]: v }))

  // Подсказка/запись зависят от цены брони — рефетч и после применения скидок
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchVisitCheckout(b.documentId)
      .then((res) => {
        if (cancelled) return
        setCheckout(res.checkout)
        setHint(res.hint)
        setEet(res.eet ?? null)
        // Галка «Interní» предзаполняется из брони (решение владельца §1а.5), но
        // остаётся правимой. Только пока визит НЕ закрыт: у закрытого источник
        // истины — сама запись, её значение подставляет форма редактирования.
        if (!res.checkout && res.hint?.internal) set('internal', true)
        // коррекция (s210): по умолчанию переносится весь остаток цены исходного визита
        if (!res.checkout && res.hint?.korekce?.status === 'ok') {
          set('korekceBase', String(res.hint.korekce.remainingBaseKc))
        }
        onHasCheckout(Boolean(res.checkout), res.checkout)
      })
      .catch(() => {
        if (cancelled) return
        setCheckout(null)
        setHint(null)
        setEet(null)
        onHasCheckout(false, undefined)
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [b.documentId, b.totalPrice, b.status, b.korekce, b.korekceOf?.documentId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Смена брони — сбрасываем локальное состояние формы (drawer не размонтируется)
  useEffect(() => {
    setForm(EMPTY_FORM)
    setEditing(false)
    setConfirmUndo(false)
    setError(null)
  }, [b.documentId])

  const formOpen = (open && !checkout) || editing

  // Ваучеры тянем лениво — только когда форма реально открыта
  useEffect(() => {
    if (!formOpen || vouchers.length) return
    fetchPayableVouchers()
      .then(setVouchers)
      .catch(() => setVouchers([]))
  }, [formOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  // Открыли форму — прокручиваем к ней (кнопка-триггер живёт в футере ниже)
  useEffect(() => {
    if (formOpen) boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [formOpen])

  const startEdit = useCallback(() => {
    if (!checkout) return
    setForm({
      staff: checkout.staffSalaries || '',
      salon: checkout.salonSalaries || '',
      tip: checkout.tip || '',
      sale: checkout.sale || '',
      cash: checkout.cash,
      internal: checkout.internal,
      voucherDocId: checkout.voucher?.documentId || '',
      comment: checkout.comment || '',
      korekceBase: checkout.korekce?.baseKc != null ? String(checkout.korekce.baseKc) : '',
      // у записей до s241 причины нет — при правке её нужно выбрать
      priceBasis: checkout.priceBasis || '',
      eetManual: eet?.receipt?.status === 'skipped',
    })
    setError(null)
    setEditing(true)
  }, [checkout, eet])

  const closeForm = () => {
    setEditing(false)
    onOpenChange(false)
    setError(null)
  }

  // Цена брони занижена руками (s241) → причина обязательна: от неё зависит база
  // процента мастера. До выбора подсказок сумм нет — любое число было бы догадкой.
  const needBasis = Boolean(hint?.manualBasis)
  const basisPending = needBasis && !form.priceBasis

  const submit = async () => {
    if (basisPending) {
      setError('Vyberte důvod ruční ceny.')
      return
    }
    if (!isNum(form.staff) || !isNum(form.salon)) {
      setError('Vyplňte cenu mistra i zisk salonu (čísla).')
      return
    }
    if (form.tip.trim() && !isNum(form.tip)) {
      setError('Spropitné musí být číslo.')
      return
    }
    if (!editing && hint?.korekce?.status === 'no_link') {
      setError('Vyberte původní návštěvu v kartě „Korekce po návštěvě“.')
      return
    }
    // перенос доли едет только у бесплатной коррекции с выбранным визитом
    const korekceOn = editing
      ? checkout?.korekce?.mode === 'record' || checkout?.korekce?.mode === 'payroll'
      : hint?.korekce?.status === 'ok'
    if (korekceOn && !((parseKc(form.korekceBase) ?? 0) > 0)) {
      setError('Vyplňte opravenou část ceny.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const payload = {
        staffSalaries: form.staff.trim().replace(',', '.'),
        salonSalaries: form.salon.trim().replace(',', '.'),
        tip: form.tip.trim() ? form.tip.trim().replace(',', '.') : null,
        sale: form.sale.trim() || null,
        cash: form.cash,
        internal: form.internal,
        voucherDocId: form.voucherDocId || null,
        comment: form.comment.trim() || null,
        ...(korekceOn ? { korekce: { baseKc: form.korekceBase.trim().replace(',', '.') } } : {}),
        ...(needBasis && form.priceBasis ? { priceBasis: form.priceBasis } : {}),
        ...(eet ? { eetManual: form.eetManual } : {}),
      }
      const res = editing && checkout
        ? await engineCheckoutPatch(checkout.documentId, payload)
        : await engineCheckout(b.documentId, payload)
      setCheckout(res.checkout)
      // odpověď nenese seznam služeb — ten se úpravou nemění
      setEet((p) => (res.eet ? { ...p, ...res.eet } : p))
      onHasCheckout(true, res.checkout)
      setEditing(false)
      onOpenChange(false)
      if (!editing) onClosed()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const undo = async () => {
    if (!checkout) return
    setSaving(true)
    setError(null)
    try {
      await engineCheckoutDelete(checkout.documentId)
      setCheckout(null)
      setEet((p) => (p ? { ...p, receipt: null } : p))
      setConfirmUndo(false)
      // форму сбрасываем: следующий «✓ Proběhla» должен открыться пустым,
      // а не с суммами отменённого закрытия
      setForm(EMPTY_FORM)
      onHasCheckout(false, null)
      onReopened()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  // Живой пересчёт подсказки: ручная скидка вычитается из ожидаемой оплаты
  // (мастер всегда получает свой процент от полной цены — скидку ест салон, s47)
  const calc = hint ? hintForBasis(hint, form.priceBasis) : null
  const saleKc = calc ? calc.fullPrice * parseSaleRate(form.sale, calc.fullPrice) : 0
  // Интерная услуга: салон себе не берёт ничего — по ГАЛКЕ формы, а не по
  // hint.internal (админ может её снять). Коррекция (s210): доля исправителя / салон 0,
  // у исходного визита — уже с вычетом ушедшей доли.
  const { mustStaff, mustSalon } = calc ? korekceMust(calc, form, saleKc) : { mustStaff: 0, mustSalon: 0 }
  const showMust = Boolean(hint) && !basisPending

  const discountParts: string[] = []
  if (hint && hint.systemDiscountKc > 0) discountParts.push(`systémová sleva −${Math.round(hint.systemDiscountKc)} Kč`)
  // Ручная цена брони (s203) названа прямо — иначе форма писала «bez slev».
  // У бесплатной коррекции 0 Kč — правило, а не ручная цена (как и в записи).
  const manualKc = hint && !['ok', 'same_master'].includes(hint.korekce?.status ?? '') ? Math.round(hint.manualDeltaKc || 0) : 0
  if (manualKc !== 0) discountParts.push(`cena změněna ručně ${manualKc > 0 ? '+' : '−'}${Math.abs(manualKc)} Kč`)
  if (saleKc > 0) discountParts.push(`ruční sleva −${Math.round(saleKc)} Kč`)

  // s274: vybraný voucher na konkrétní službu → nápověda pod výběrem
  const selectedServiceVoucher = vouchers.find((v) => v.documentId === form.voucherDocId && v.serviceName)

  // Kolik půjde do EET — stejný výpočet jako na serveru (lib/eet.ts)
  const selectedVoucher =
    vouchers.find((v) => v.documentId === form.voucherDocId) ??
    (checkout?.voucher?.documentId === form.voucherDocId ? checkout?.voucher : null)
  const eetAmounts =
    eet && isNum(form.staff) && isNum(form.salon)
      ? visitEetAmounts({
          staffSalaries: form.staff,
          salonSalaries: form.salon,
          internal: form.internal,
          correction: editing ? Boolean(checkout?.korekce) : ['ok', 'same_master'].includes(hint?.korekce?.status ?? ''),
          korekceStaffOutKc: editing ? checkout?.korekceStaffOutKc : hint?.korekceOut?.staffOutKc,
          korekceSalonAdjKc: editing ? checkout?.korekceSalonAdjKc : hint?.korekceOut?.salonAdjKc,
          voucher: selectedVoucher ?? null,
          services: eet.services,
        })
      : null

  if (loading) return null
  // Ни записи, ни открытой формы — секции нет (drawer остаётся компактным)
  if (!checkout && !formOpen) return null

  const disabled = busy || saving

  return (
    <div ref={boxRef} className="mt-3 rounded-xl border border-gray-400 p-3 dark:border-[#2e2e2c]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          {checkout && !editing ? 'Návštěva uzavřena' : 'Uzavřít návštěvu'}
        </span>
        {checkout && !editing && (
          <FlagChips flags={checkout.verifyFlags} manualDeltaKc={checkout.manualDeltaKc} />
        )}
      </div>

      {/* ── закрытый визит: суммы + действия ── */}
      {checkout && !editing && (
        <>
          <div className="space-y-1 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-[#252523]">
            <div className="flex justify-between gap-2">
              <span className="text-gray-600 dark:text-gray-400">Cena mistra</span>
              <b className="text-gray-800 dark:text-gray-200">{checkout.staffSalaries} Kč</b>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-gray-600 dark:text-gray-400">Zisk salonu</span>
              <b className="text-gray-800 dark:text-gray-200">{checkout.salonSalaries} Kč</b>
            </div>
            {checkout.tip && (
              <div className="flex justify-between gap-2">
                <span className="text-gray-600 dark:text-gray-400">Spropitné</span>
                <b className="text-gray-800 dark:text-gray-200">{checkout.tip} Kč</b>
              </div>
            )}
            {checkout.sale && (
              <div className="flex justify-between gap-2">
                <span className="text-gray-600 dark:text-gray-400">Sleva</span>
                <b className="text-gray-800 dark:text-gray-200">{checkout.sale}</b>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
              <span className="rounded bg-gray-200 px-1.5 py-0.5 text-gray-700 dark:bg-[#3a3a38] dark:text-gray-300">
                {checkout.cash ? 'Hotově' : 'Kartou'}
              </span>
              {checkout.internal && (
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-indigo-800">🤝 Interní</span>
              )}
              {checkout.voucher && (
                <span className="rounded bg-pink-100 px-1.5 py-0.5 text-pink-800">
                  🎟 #{checkout.voucher.idVoucher}
                  {checkout.voucher.serviceName ? ` · ${checkout.voucher.serviceName}` : ''}
                </span>
              )}
            </div>
            {eet && <EetStatusLine receipt={eet.receipt} />}
            {checkout.priceBasis && (
              <div className="pt-1 text-[11px] text-orange-700 dark:text-orange-300" data-basis-summary>
                💰 Ruční cena: {PRICE_BASIS_NOTE[checkout.priceBasis]}
              </div>
            )}
            {checkout.korekce && (
              <div className="pt-1 text-[11px] text-rose-700 dark:text-rose-300" data-korekce-summary>
                {transferSummary(checkout.korekce)}
              </div>
            )}
            {outSummary(checkout.korekceStaffOutKc, checkout.korekceSalonAdjKc) && (
              <div className="pt-1 text-[11px] text-rose-700 dark:text-rose-300" data-korekce-out-summary>
                {outSummary(checkout.korekceStaffOutKc, checkout.korekceSalonAdjKc)}
              </div>
            )}
          </div>

          {checkout.published ? (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              Směna je už uzavřená — záznam lze upravit jen ve Strapi.
            </p>
          ) : confirmUndo ? (
            <div className="mt-2 space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
              <div className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                Zrušit uzavření návštěvy?
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Záznam o provedené službě se smaže a rezervace se vrátí mezi aktivní.
                {(eet?.receipt?.status === 'sent' || eet?.receipt?.status === 'pending') &&
                  ` Do EET odejde storno −${kc2(eet.receipt.celkKc)}.`}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={undo}
                  className="rounded-md bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-40"
                >
                  Potvrdit
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setConfirmUndo(false)}
                  className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-[#3f3f3d] dark:text-gray-300 dark:hover:bg-[#2e2e2c]"
                >
                  Zpět
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={startEdit}
                className="flex-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 disabled:opacity-40 dark:border-[#3f3f3d] dark:bg-transparent dark:text-gray-300 dark:shadow-none dark:hover:bg-[#2e2e2c]"
              >
                Upravit
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setConfirmUndo(true)}
                className="flex-1 rounded-md border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-50 disabled:opacity-40 dark:border-amber-500/50 dark:text-amber-300 dark:hover:bg-amber-500/10"
              >
                Zrušit uzavření
              </button>
            </div>
          )}
        </>
      )}

      {/* ── форма (создание или правка) ── */}
      {formOpen && (
        <>
          {hint && (
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg bg-gray-50 px-3 py-2 text-xs dark:bg-[#252523]">
              {/* без скидок полная цена = к оплате → одно число, не дублируем */}
              <span className="text-gray-600 dark:text-gray-400">
                {discountParts.length ? (
                  <>
                    Cena služeb <b className="text-gray-800 dark:text-gray-200">{kc2(hint.fullPrice)}</b>
                    {` · ${discountParts.join(' · ')}`}
                  </>
                ) : (
                  'Cena služeb · bez slev'
                )}
              </span>
              <span className="text-gray-600 dark:text-gray-400">
                K zaplacení <b className="text-sm text-primary">{kc2(hint.paidExpected - saleKc)}</b>
              </span>
            </div>
          )}
          {hint && (!editing || checkout?.korekce) && (
            <KorekceCloseBlock hint={hint} base={form.korekceBase} onBase={(v) => set('korekceBase', v)} />
          )}
          {hint && <PriceBasisBlock hint={hint} value={form.priceBasis} onChange={(v) => set('priceBasis', v)} />}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className={labelTextCls}>Cena mistra *</span>
                {hint && showMust && (
                  <span className={hintChipCls} title={`Podle ceníku · ${hint.ratePercent} % z ceny služeb`}>
                    {round2(mustStaff)}
                  </span>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={form.staff}
                onChange={(e) => set('staff', e.target.value)}
                placeholder={showMust ? String(round2(mustStaff)) : ''}
                className={inputCls}
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between gap-1">
                <span className={labelTextCls}>Zisk salonu *</span>
                {hint && showMust && (
                  <span className={hintChipCls} title="Podle ceníku · zbytek po ceně mistra a slevách">
                    {round2(mustSalon)}
                  </span>
                )}
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={form.salon}
                onChange={(e) => set('salon', e.target.value)}
                placeholder={showMust ? String(round2(mustSalon)) : ''}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Spropitné</label>
              <input
                type="text"
                inputMode="decimal"
                value={form.tip}
                onChange={(e) => set('tip', e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Sleva</label>
              <input
                type="text"
                value={form.sale}
                onChange={(e) => set('sale', e.target.value)}
                placeholder="20 % nebo 400"
                className={inputCls}
              />
            </div>
          </div>

          <div className="mt-2">
            <label className={labelCls}>Voucher</label>
            <select
              value={form.voucherDocId}
              onChange={(e) => set('voucherDocId', e.target.value)}
              className={`${inputCls} dark:[color-scheme:dark]`}
            >
              <option value="">— bez voucheru —</option>
              {vouchers.map((v) => (
                <option key={v.documentId} value={v.documentId}>
                  #{v.idVoucher} · {v.serviceName ? `${v.serviceName} (${v.sum} Kč)` : `${v.sum} Kč`} ·{' '}
                  {v.for || v.name}
                </option>
              ))}
            </select>
            {selectedServiceVoucher && (
              <p className="mt-1 text-[11px] text-pink-700 dark:text-pink-300" data-service-voucher-hint>
                🎟 Voucher na službu „{selectedServiceVoucher.serviceName}“ — pokrývá tuto službu celou
                (i když se cena mezitím zvýšila). Doplácí se jen doplňky navíc.
              </p>
            )}
          </div>

          <div className="mt-2">
            <label className={labelCls}>Poznámka</label>
            <textarea
              rows={2}
              value={form.comment}
              onChange={(e) => set('comment', e.target.value)}
              className={`${inputCls} resize-y`}
            />
          </div>

          <div className="mt-2 flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={form.cash}
                onChange={(e) => set('cash', e.target.checked)}
                className="accent-primary"
              />
              Hotově
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={form.internal}
                onChange={(e) => set('internal', e.target.checked)}
                className="accent-primary"
              />
              Interní (mistr mistrové)
            </label>
          </div>

          {eet && (
            <EetFormNote
              next={eetAmounts}
              receipt={editing ? eet.receipt : null}
              manual={form.eetManual}
              onManual={(v) => set('eetManual', v)}
            />
          )}

          {error && (
            <div className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={submit}
              className="flex-1 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-95 disabled:opacity-40"
            >
              {saving ? 'Ukládám…' : editing ? 'Uložit změny' : 'Uzavřít návštěvu'}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={closeForm}
              className="rounded-md border border-gray-300 px-3 py-2 text-xs font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-40 dark:border-[#3f3f3d] dark:text-gray-300 dark:hover:bg-[#2e2e2c]"
            >
              Zpět
            </button>
          </div>
        </>
      )}
    </div>
  )
}
