import { todayDate, todayYmd, ymd } from '../../utils/date'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  badgePlainCls,
  btnPinkCls,
  h1Cls,
  inputBaseCls,
  kickerCls,
  labelCls,
  mutedCls,
  pageShellCls,
  toolbarCardCls,
} from '../../ui/kit'
import { OwnerProtection } from './components/OwnerProtection'
import { StatSection } from './components/StatSection'
import {
  checkShift,
  publishShift,
  revertShift,
  fetchMonthlyResult,
  previewShiftResult,
  korekceCarryover,
  getMonthlyCardProfit,
  FLAG_META,
  VERIFY_FLAGS,
  type ShiftCheckResult,
  type PublishFailure,
  type RevertResult,
  type ShiftDelta,
} from './fetch/shiftClose'
import { reportShiftResult } from './fetch/shift/journal'
import { dayPayrollCarry } from './fetch/shift/dayPayrollCarry'
import {
  ComparisonCard,
  ServiceProvidedCard,
  CashCard,
  WorkTimeCard,
  TasksDoneCard,
  EetDayCard,
  PayrollCard,
  PublishSection,
  UpsellCommissionCard,
  InternalPayrollCard,
} from './components/shiftClose'
// 🟥 Нативное поле даты вместо react-datepicker: библиотека тянула 207 KB плюс
// свой CSS ради ОДНОГО поля на этой странице. В календаре нативное поле давно
// используется, у чешской локали браузер сам рисует dd.mm.yyyy, а на телефоне
// открывается системный пикер.
//
// ⚠️ Значение разбирается ТОЛЬКО локальным конструктором: `new Date('2026-09-08')`
// — это полночь UTC, и в отрицательном часовом поясе сверка смены уехала бы на
// день назад (та же гоча, что чинили в графике месяца, s182). Дальше по коду
// дата идёт в `checkShift`, где форматируется локальным `format(date,'yyyy-MM-dd')`.
const toDateInput = ymd

const fromDateInput = (v: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

export default function ShiftClosePage() {
  // 🟥 День САЛОНА, не браузера: из Нью-Йорка в ночь на 1 сентября страница
  // открывалась на 31 августа — поймано проверкой в браузере (s186).
  // ?date=YYYY-MM-DD — ссылка «Незакрытые смены» из дашборда «Сегодня» (s214)
  const [selectedDate, setSelectedDate] = useState<Date>(
    () => fromDateInput(new URLSearchParams(window.location.search).get('date') || '') ?? todayDate(),
  )
  const [result, setResult] = useState<ShiftCheckResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [cardSum, setCardSum] = useState('')
  const [extraIncome, setExtraIncome] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [published, setPublished] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [publishFailures, setPublishFailures] = useState<PublishFailure[]>([])
  const [publishSkipped, setPublishSkipped] = useState<PublishFailure[]>([])
  const [profitDelta, setProfitDelta] = useState<{
    before: number
    after: number
    diffBefore: number
    diffAfter: number
  } | null>(null)

  const [reverting, setReverting] = useState(false)
  const [revertResult, setRevertResult] = useState<RevertResult | null>(null)
  const [revertError, setRevertError] = useState<string | null>(null)

  const [previewing, setPreviewing] = useState(false)
  const [previewDelta, setPreviewDelta] = useState<ShiftDelta | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)

  const handleCheck = async () => {
    setLoading(true)
    setError(null)
    setResult(null)
    setPublished(false)
    setPublishError(null)
    setPublishFailures([])
    setPublishSkipped([])
    setProfitDelta(null)
    setRevertResult(null)
    setRevertError(null)
    setPreviewDelta(null)
    setPreviewError(null)
    try {
      const data = await checkShift(selectedDate)
      setResult(data)
      // Pre-fill the optional "Extra příjem" with the value already saved for the month,
      // so it isn't overwritten with 0 — the owner edits it only if needed.
      const cp = await getMonthlyCardProfit(data.date)
      setExtraIncome(cp && cp.extraIncome ? String(cp.extraIncome) : '')
    } catch (e) {
      console.error(e)
      setError('Chyba při kontrole směny. Zkuste to znovu.')
    } finally {
      setLoading(false)
    }
  }

  const handleRevert = async () => {
    if (!result) return
    const ok = window.confirm(
      'Vrátit uzavření směny?\n\nVšechny publikované záznamy tohoto dne se vrátí do konceptu ' +
        '(data zůstanou, nic se nesmaže). Poté je můžete upravit ve Strapi a směnu znovu uzavřít.',
    )
    if (!ok) return

    setReverting(true)
    setRevertError(null)
    setRevertResult(null)
    try {
      const r = await revertShift(result.date)
      setRevertResult(r)
      // Records are drafts again — reset publish state and refresh the check.
      setPublished(false)
      setProfitDelta(null)
      setPublishFailures([])
      setPublishError(null)
      const data = await checkShift(selectedDate)
      setResult(data)
      // Card-profit was zeroed by the revert — reflect that in the pre-filled field.
      const cp = await getMonthlyCardProfit(data.date)
      setExtraIncome(cp && cp.extraIncome ? String(cp.extraIncome) : '')
    } catch (e) {
      console.error(e)
      setRevertError('Chyba při vrácení uzavření. Zkuste to znovu.')
    } finally {
      setReverting(false)
    }
  }

  const handlePreview = async () => {
    if (!result) return
    setPreviewing(true)
    setPreviewError(null)
    setPreviewDelta(null)
    try {
      const d = await previewShiftResult(
        result.date,
        Number(cardSum) || 0,
        Number(extraIncome) || 0,
        result.serviceProvided.items,
      )
      setPreviewDelta(d)
    } catch (e) {
      console.error(e)
      setPreviewError('Chyba při výpočtu náhledu. Zkuste to znovu.')
    } finally {
      setPreviewing(false)
    }
  }

  const handlePublishShift = async () => {
    if (!cardSum || isNaN(Number(cardSum)) || Number(cardSum) <= 0) {
      setPublishError('Nejdříve zadejte částku na kartu')
      return
    }
    if (!result) return

    setPublishing(true)
    setPublishError(null)
    setPublishFailures([])
    setPublishSkipped([])
    setPublished(false)
    setProfitDelta(null)
    setPreviewDelta(null)
    setPreviewError(null)
    try {
      const date = new Date(result.date)
      const month = date.getMonth()
      const year = date.getFullYear()

      const before = await fetchMonthlyResult(month, year)
      // перенос доли коррекции (s210) уже сидит в «до» — см. shift/korekceCarryover
      const carry = await korekceCarryover(result.serviceProvided.items)
      // списания дня, опубликованные до закрытия (s312) — считать ДО publishShift
      const early = await dayPayrollCarry(result.date)
      const { failures, skipped } = await publishShift(result.date, Number(cardSum), Number(extraIncome) || 0)
      setPublishSkipped(skipped)
      const after = await fetchMonthlyResult(month, year)

      setProfitDelta({
        before: before.result + carry.result + early.result,
        after: after.result,
        diffBefore: before.difference + carry.difference + early.difference,
        diffAfter: after.difference,
      })
      // результат смены — в журнал, для главной владельца (s258); при провалах смена не закрыта
      if (failures.length === 0) reportShiftResult(result.date, before.result + carry.result + early.result, after.result)

      if (failures.length > 0) {
        setPublishFailures(failures)
        setPublishError(
          `Některé záznamy (${failures.length}) se nepodařilo publikovat — opravte je ve Strapi a zkuste znovu.`,
        )
        // NOT marking as published — user must fix the records first
      } else {
        setPublished(true)
      }
    } catch (e) {
      console.error(e)
      setPublishError('Chyba při publikaci. Zkuste to znovu.')
    } finally {
      setPublishing(false)
    }
  }

  // 'ok' = vše v pořádku, 'warn' = chybí záznam / nesoulad / žluté/fialové flagy, 'error' = 🟥 ztráta
  type OverallLevel = 'ok' | 'warn' | 'error'
  const overall: OverallLevel | null = result
    ? (() => {
        const fc = result.serviceProvided.flagCounts
        // Highest severity flag in any record wins
        let topSeverity: 0 | 1 | 2 = 0
        for (const f of VERIFY_FLAGS) {
          if (fc[f] > 0 && FLAG_META[f].severity > topSeverity) {
            topSeverity = FLAG_META[f].severity
          }
        }
        if (topSeverity === 2) return 'error'
        const baseOk =
          result.cash.found &&
          result.serviceProvided.found &&
          result.workTime.found &&
          result.comparison.match
        if (!baseOk) return 'warn'
        if (topSeverity === 1) return 'warn'
        if (result.serviceProvided.unverified > 0) return 'warn'
        return 'ok'
      })()
    : null

  const overallMessages: Record<OverallLevel, string> = {
    ok: 'Směna vypadá kompletní',
    warn: 'Některé záznamy chybí, neshodují se nebo vyžadují kontrolu',
    error: 'Pozor: některé služby mají chyby v platbách (🟥 ztráta)',
  }

  const overallStyles: Record<OverallLevel, { bg: string; icon: string }> = {
    ok: { bg: 'bg-pos-bg border-pos-line', icon: '✅' },
    warn: { bg: 'bg-warn-bg border-warn-line', icon: '⚠️' },
    error: { bg: 'bg-neg-bg border-neg-line', icon: '🟥' },
  }

  return (
    <OwnerProtection>
      <div className={pageShellCls}>
        <div className={kickerCls}>Barbitch Admin</div>
        <h1 className={h1Cls}>Uzavření směny</h1>

        {/* Тулбар: дата смены + запуск проверки */}
        <div className={toolbarCardCls}>
          <div className="flex items-end gap-3 flex-wrap">
            <div>
              <label className={labelCls}>Datum</label>
              <input
                type="date"
                value={toDateInput(selectedDate)}
                max={todayYmd()}
                onChange={(e) => {
                  const d = fromDateInput(e.target.value)
                  if (d) setSelectedDate(d)
                }}
                className={`${inputBaseCls} rounded-lg px-3 py-[9px] text-[14px] w-[165px]`}
              />
            </div>
            <button type="button" onClick={handleCheck} disabled={loading} className={btnPinkCls}>
              {loading ? 'Kontroluji...' : 'Zkontrolovat'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-neg-bg text-neg text-[13px] font-semibold px-4 py-2.5 mb-3.5">
            {error}
          </div>
        )}

        {loading && (
          <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">
            Kontroluji…
          </div>
        )}

        {result && !loading && result.errors.length > 0 && (
          <div className="rounded-xl border border-neg bg-neg-bg px-5 py-4 mb-3.5">
            <p className="m-0 text-[14px] font-extrabold text-neg">
              Data dne se nenačetla úplně — kontrole nelze věřit
            </p>
            <ul className="mt-1.5 mb-0 pl-5 text-[13px] font-semibold text-neg">
              {result.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            <p className="mt-2 mb-0 text-[12px] font-semibold text-ink-muted">
              Uzavření směny je zablokované. Zkuste „Zkontrolovat“ znovu; pokud chyba trvá,
              jde nejspíš o přihlášení nebo výpadek serveru.
            </p>
          </div>
        )}

        {result && !loading && (
          <>
            {/* Overall status */}
            {overall && (
              <div className={`rounded-xl px-5 py-4 mb-3.5 border ${overallStyles[overall].bg}`}>
                <div className="flex items-start gap-3">
                  <span className="text-[20px] leading-none mt-0.5">
                    {overallStyles[overall].icon}
                  </span>
                  <div className="flex-1">
                    <p className="m-0 text-[14px] font-extrabold text-ink">
                      {overallMessages[overall]}
                    </p>
                    <p className={`m-0 mt-0.5 ${mutedCls}`}>
                      Datum: {result.date}
                    </p>
                    {(() => {
                      const fc = result.serviceProvided.flagCounts
                      const visible = VERIFY_FLAGS.filter(
                        (f) => f !== 'ok' && f !== 'sleva' && fc[f] > 0,
                      )
                      const hasUnverified = result.serviceProvided.unverified > 0
                      if (visible.length === 0 && !hasUnverified) return null
                      return (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {visible.map((f) => (
                            <span
                              key={f}
                              className={badgePlainCls}
                            >
                              {FLAG_META[f].emoji} {FLAG_META[f].label}: {fc[f]}
                            </span>
                          ))}
                          {hasUnverified && (
                            <span className={badgePlainCls}>
                              Neověřeno: {result.serviceProvided.unverified}
                            </span>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                </div>
              </div>
            )}

            <ComparisonCard result={result} />

            <EetDayCard date={result.date} />

            <StatSection title="Kontrola záznamů" id="checks" defaultOpen>
              <div className="grid gap-3.5">
                {/* s266: касса и часы администраторок правятся в модуле «Směna» (не в панели Strapi) */}
                <Link to={`/smena?date=${result.date}`} className="text-sm font-semibold text-brand-dark" data-smena-link>
                  Pokladnu a hodiny administrátorek opravíte v modulu Směna →
                </Link>
                <CashCard data={result.cash} />
                {/* Отдельная таблица «Rezervace v kalendáři» убрана: записи закрываются
                    прямо в календаре → услуга/čas/cena брони видны в тултипе чипа ⇄,
                    а брони БЕЗ записи показывает ComparisonCard («Pouze v kalendáři»). */}
                <ServiceProvidedCard
                  data={result.serviceProvided}
                  calendarBookings={result.calendar.events}
                  shiftDate={result.date}
                />
                <WorkTimeCard data={result.workTime} />
                {/* s263: задачи администраторек, отмеченные «hotovo» в этот день */}
                <TasksDoneCard date={result.date} />
                <PayrollCard data={result.payroll} />
                <UpsellCommissionCard data={result.upsell} shiftDate={result.date} />
                <InternalPayrollCard data={result.internalPayroll} shiftDate={result.date} />
              </div>
            </StatSection>

            <PublishSection
              cardSum={cardSum}
              setCardSum={setCardSum}
              extraIncome={extraIncome}
              setExtraIncome={setExtraIncome}
              publishing={publishing}
              published={published}
              loadErrors={result.errors}
              publishError={publishError}
              publishFailures={publishFailures}
              publishSkipped={publishSkipped}
              profitDelta={profitDelta}
              onPublish={handlePublishShift}
              reverting={reverting}
              revertResult={revertResult}
              revertError={revertError}
              onRevert={handleRevert}
              previewing={previewing}
              previewDelta={previewDelta}
              previewError={previewError}
              onPreview={handlePreview}
            />
          </>
        )}
      </div>
    </OwnerProtection>
  )
}
