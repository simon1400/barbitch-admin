// Вкладка «Klienti dne»: кто сейчас в салоне и кто придёт позже, варианты дозаписи
// и отметка результата предложения (s199). Вынесено из UpsellPage в s366.
import { Fragment, useCallback, useEffect, useState } from 'react'

import { errMsg } from '../../../lib/errMsg'
import {
  cardCls,
  chipCls,
  countBadgeCls,
  headMicroCls,
  hintCls,
  iconBtnCls,
  mutedCls,
} from '../../../ui/kit'
import { WEEKDAYS_CS, addDaysYmd, dowOfYmd, fmtCsDate, todayYmd } from '../../../utils/date'
import { ClientCard } from './ClientCard'
import { ChevronLeft, ChevronRight } from './icons'
import {
  createUpsell,
  fetchUpsellDay,
  saveUpsellResult,
  type UpsellClient,
  type UpsellDay,
  type UpsellManualOutcome,
  type UpsellOffer,
  type UpsellService,
} from '../fetch/upsellApi'
import { confirmText, plural } from '../labels'
import { RefreshButton } from '../../../components/RefreshButton'

const sepCls = 'text-ink-disabled'
const tabCountCls = 'text-[11px] font-bold rounded-full px-1.5 py-px leading-[16px] min-w-[20px] text-center'

/** Вкладки клиентов дня (только сегодня). */
type GroupKey = 'in-salon' | 'later' | 'left'

interface Props {
  /** Сколько клиентов сегодня без отметки — счётчик на вкладке модуля. */
  onPending: (n: number) => void
}

export function DayTab({ onPending }: Props) {
  const today = todayYmd()

  const [date, setDate] = useState(today)
  const [tab, setTab] = useState<GroupKey>('in-salon')
  const [day, setDay] = useState<UpsellDay | null>(null)
  const [dayLoading, setDayLoading] = useState(true)
  const [dayError, setDayError] = useState<string | null>(null)

  const [savingClient, setSavingClient] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const loadDay = useCallback(async (d: string) => {
    setDayLoading(true)
    setDayError(null)
    try {
      setDay(await fetchUpsellDay(d))
    } catch (e) {
      setDay(null)
      setDayError(errMsg(e, 'Nepodařilo se načíst den'))
    } finally {
      setDayLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDay(date)
  }, [date, loadDay])

  const book = async (client: UpsellClient, offer: UpsellOffer, svc: UpsellService) => {
    if (busyKey) return
    if (!window.confirm(confirmText(client.clientName, offer, svc))) return
    setBusyKey(`${client.clientDocId}:${offer.employeeDocId}:${svc.serviceDocId}`)
    setNotice(null)
    try {
      const res = await createUpsell({
        anchorBooking: offer.anchorBookingDocId,
        service: svc.serviceDocId,
        employee: offer.employeeDocId,
        mode: offer.mode,
      })
      const extra =
        res.commissionReason === 'no_personal' ? ' Bez karty administrátora — provize se nevytvořila.' : ''
      setNotice({
        ok: true,
        text: `Dozápis vytvořen: ${res.clientName} · ${res.serviceTitle} · ${res.employee.name} · ${res.time}–${res.endTime}.${extra}`,
      })
      await loadDay(date)
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e, 'Nepodařilo se vytvořit dozápis') })
      await loadDay(date)
    } finally {
      setBusyKey(null)
    }
  }

  // результат по клиенту: сервер проверяет «уже пришёл» и пишет одну запись на клиента в день
  const saveResult = async (client: UpsellClient, outcome: UpsellManualOutcome, reason: string, comment: string) => {
    if (savingClient) return false
    setSavingClient(client.clientDocId)
    setNotice(null)
    try {
      const res = await saveUpsellResult({ client: client.clientDocId, outcome, reason, comment })
      const patch = (list: UpsellClient[]) =>
        list.map((c) => (c.clientDocId === res.clientDocId ? { ...c, result: res.result, needsResult: false } : c))
      setDay((d) => (d ? { ...d, clients: patch(d.clients), leftClients: patch(d.leftClients || []) } : d))
      return true
    } catch (e) {
      setNotice({ ok: false, text: errMsg(e, 'Nepodařilo se uložit výsledek') })
      await loadDay(date)
      return false
    } finally {
      setSavingClient(null)
    }
  }

  const clients = day?.clients || []
  const leftClients = day?.leftClients || []
  const pendingCount = [...clients, ...leftClients].filter((c) => c.needsResult).length
  const isToday = date === today
  const pendingToday = isToday ? pendingCount : 0

  useEffect(() => {
    onPending(pendingToday)
  }, [onPending, pendingToday])

  const inSalon = clients.filter((c) => c.inSalon)
  const later = clients.filter((c) => !c.inSalon)

  // s206: сегодня клиенты разложены по вкладкам — в одном длинном списке администраторы терялись.
  // Вкладки показываются все три (место каждой предсказуемо), пустая — выключена. Активной остаётся
  // выбранная, пока в ней кто-то есть; опустела (клиент ушёл после «Обновить») — берём первую непустую.
  const groups: { key: GroupKey; title: string; list: UpsellClient[]; dot: string }[] = [
    { key: 'in-salon', title: 'Nyní v salonu', list: inSalon, dot: 'bg-pos' },
    { key: 'later', title: 'Dnes později', list: later, dot: 'bg-warn' },
    { key: 'left', title: 'Už odešli', list: leftClients, dot: 'bg-ink-muted' },
  ]
  const activeTab = (groups.find((g) => g.key === tab && g.list.length > 0) || groups.find((g) => g.list.length > 0))?.key ?? null

  const renderCards = (list: UpsellClient[]) =>
    list.map((c) => (
      <ClientCard
        key={c.clientDocId}
        client={c}
        busyKey={busyKey}
        onBook={book}
        savingResult={savingClient === c.clientDocId}
        onSaveResult={saveResult}
      />
    ))

  const renderTabs = () => (
    <div role="tablist" aria-label="Klienti dne" className="flex items-center gap-2 flex-wrap mb-4" data-tabs>
      {groups.map((g) => {
        const on = g.key === activeTab
        const pending = g.list.filter((c) => c.needsResult).length
        return (
          <button
            key={g.key}
            type="button"
            role="tab"
            aria-selected={on}
            disabled={g.list.length === 0}
            data-tab={g.key}
            data-count={g.list.length}
            data-pending={pending > 0 ? pending : undefined}
            className={`${chipCls(on)} disabled:opacity-40 disabled:cursor-not-allowed`}
            onClick={() => setTab(g.key)}
            title={pending > 0 ? `Neoznačený výsledek: ${pending}` : undefined}
          >
            <span className={`w-2 h-2 rounded-full ${g.dot}`} />
            {g.title}
            <span className={`${tabCountCls} ${on ? 'bg-white text-brand-dark' : 'bg-surface-input text-ink'}`}>{g.list.length}</span>
            {pending > 0 && <span className={`${tabCountCls} bg-warn-bg text-warn !px-2`}>neoznačeno: {pending}</span>}
          </button>
        )
      })}
    </div>
  )

  const renderPanel = (g: { key: string; list: UpsellClient[] }) => (
    <section role="tabpanel" data-group={g.key} data-count={g.list.length} className="mb-4">
      {renderCards(g.list)}
    </section>
  )

  // не сегодня — одна группа без вкладок, как раньше
  const renderDayGroup = () =>
    clients.length > 0 && (
      <section data-group="day" data-count={clients.length} className="mb-4">
        <div className="flex items-center gap-2 mb-2.5">
          <span className="w-2 h-2 rounded-full bg-ink-muted" />
          <span className="text-[11px] font-bold tracking-[0.08em] uppercase text-ink-muted">Klienti dne</span>
          <span className={countBadgeCls}>{clients.length}</span>
        </div>
        {renderCards(clients)}
      </section>
    )

  return (
    <>
      {/* Навигация по дню, под ней правило одной строкой */}
      <div className="flex flex-col-reverse items-start gap-2.5 mb-4">
        <div className="text-[12.5px] font-semibold text-ink-muted flex items-center gap-2 flex-wrap">
          <span>
            Klientovi <b className="text-ink">−{day?.discountPercent ?? 10} %</b>
          </span>
          <span className={sepCls}>·</span>
          <span>
            vám <b className="text-pos">+{day?.commissionPercent ?? 5} %</b> z plné ceny
          </span>
          <span className={sepCls}>·</span>
          <span>potvrdí se při uzavření směny</span>
          <span className={sepCls}>·</span>
          <span>zrušení nebo no-show provizi ruší</span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" className={iconBtnCls} onClick={() => setDate(addDaysYmd(date, -1))} aria-label="Předchozí den">
            <ChevronLeft />
          </button>
          <div className="h-[34px] px-3.5 rounded-lg border border-line-btn bg-white inline-flex items-center gap-2" data-date={date}>
            <span className={`${headMicroCls} text-ink-muted`}>{WEEKDAYS_CS[dowOfYmd(date)]}</span>
            <span className="text-[14px] font-extrabold text-ink">{fmtCsDate(date)}</span>
            {isToday ? (
              <span className={countBadgeCls}>dnes</span>
            ) : (
              <button type="button" className={`${countBadgeCls} border-0 cursor-pointer hover:bg-brand-wash`} onClick={() => setDate(today)}>
                Dnes
              </button>
            )}
          </div>
          <button type="button" className={iconBtnCls} onClick={() => setDate(addDaysYmd(date, 1))} aria-label="Následující den">
            <ChevronRight />
          </button>
          <span className="w-px h-[22px] bg-line-btn mx-1" />
          {day?.now && (
            <span className={mutedCls}>
              nyní <b className="text-ink">{day.now}</b>
            </span>
          )}
          <RefreshButton onClick={() => loadDay(date)} loading={dayLoading} />
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`${cardCls} px-5 py-3 mb-4 text-[13px] font-bold ${
            notice.ok ? '!bg-pos-bg !border-pos-line text-pos' : '!bg-neg-bg !border-neg-line text-neg'
          }`}
          data-notice={notice.ok ? 'ok' : 'error'}
        >
          {notice.text}
        </div>
      )}

      {isToday && pendingCount > 0 && (
        <div className={`${cardCls} px-5 py-3 mb-4 !bg-warn-bg !border-warn-line text-[13px] font-bold text-warn`} data-pending-total={pendingCount}>
          Neoznačený výsledek u {pendingCount} {plural(pendingCount, ['klienta', 'klientů', 'klientů'])} — přijďte, nabídněte dozápis a označte, jak to dopadlo.
        </div>
      )}

      {dayError && <div className={`${hintCls} text-neg mb-3`}>{dayError}</div>}
      {dayLoading && !day && <div className={mutedCls}>Načítání…</div>}
      {day?.past && <div className={`${hintCls} mb-3`}>Den už skončil — není kam dopisovat.</div>}
      {day && !day.past && clients.length === 0 && leftClients.length === 0 && (
        <div className={`${hintCls} mb-3`}>{isToday ? 'Dnes už žádné klienty nečekáme.' : 'V tento den nejsou žádní klienti.'}</div>
      )}

      {isToday ? (
        <>
          {activeTab && renderTabs()}
          {groups.filter((g) => g.key === activeTab).map((g) => (
            <Fragment key={g.key}>{renderPanel(g)}</Fragment>
          ))}
        </>
      ) : (
        renderDayGroup()
      )}
    </>
  )
}
