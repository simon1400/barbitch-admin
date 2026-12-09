// Дашборд «Сегодня» (/today, owner + manager), s214 — Фаза B плана «Управляющая».
//
// Одна страница «что требует внимания»: незакрытые визиты, блоки на согласование,
// дозаписи без результата, незакрытые смены, ваучеры, ожидающие переносы корекций
// дни рождения сотрудников, сроки документов сотрудников, личные данные ушедших
// (стирание через 3 года), затраты (запросы на одобрение, не внесённые постоянные —
// s237), отчёты управляющей (владельцу, s239) и кто сегодня работает. Каждая строка — ссылка туда, где это решается.
// Ничего не пишет. Данные — fetch/todayApi.ts (каждый источник отдельно: сбой
// одного не гасит остальные карточки).
// s245 (запрос управляющей): одна колонка по важности, карточки «всё в порядке» скрыты —
// их названия строкой «✓ В порядке» внизу; в «Кто сегодня работает» — салон / открыто для
// записи / фактически (те же интервалы, что в дайджесте).
// s246: владельцу — карточка «Задачи от управляющей» (после «Поручений управляющей»);
// у управляющей «Поручения от владельца» → «Мои задачи» (+ строка «задачи владельцу: ждут …»).
// s253: строка задачи у управляющей ведёт на `/vykaz?task=` — вкладка «Úkoly», задача раскрыта (лента,
// комментарии); ссылка карточки — на всю вкладку «Úkoly».
// s251: карточка «Склад» (закончилось / ниже минимума) — последней, за «Постоянными расходами».
// s266: «Смена администраторов» (после «Незакрытых смен») — не заполнены касса/часы за неделю,
// расхождения кассы в незакрытых сменах, сообщения передачи смены не прочитаны 3+ дня.
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  badgeMutedCls,
  badgeNegCls,
  badgePosCls,
  badgeWarnCls,
  btnNeutralCls,
  h1Cls,
  hintCls,
  kickerCls,
  pageShellCls,
} from '../../ui/kit'
import { DOW_RU_SHORT, dowOfYmd, fmtCsDate, fmtTimePrague, minToHHMM, todayYmd } from '../../utils/date'
import { kc } from '../../utils/money'
import { getSessionRole } from '../../services/auth'
import { BirthdaysCardView } from '../../components/BirthdaysCard'
import { CONTRACT_LABEL, DOC_KIND_LABEL } from '../global/team/fetch/staff'
import { NotificationButton } from '../calendar/NotificationButton'
import { cardState } from './cardState'
import { TodayCard, TodayRow } from './components/TodayCard'
import { loadToday, type TodayData } from './fetch/todayApi'
import { summarizeDay, type Iv } from './fetch/workingToday'
import { StockCardView } from '../stock/components/StockCard'
import { stockAttentionCount } from '../stock/stockText'
import { RefreshButton } from '../../components/RefreshButton'

/** Автообновление, пока вкладка видна. */
/** s331: доставка бумажного ваучера */
const PAPER_HOW: Record<string, string> = {
  pickup: 'самовывоз',
  post: 'почта, обычное письмо',
  post_registered: 'почта, заказное',
  packeta: 'Zásilkovna',
}

const POLL_MS = 120_000

const dm = (ymd: string | null | undefined): string => (ymd ? `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}` : '—')
const dayLabel = (ymd: string | null | undefined): string => (ymd ? `${DOW_RU_SHORT[dowOfYmd(ymd)]} ${dm(ymd)}` : '—')
const calLink = (date: string | null | undefined, highlight?: string | null): string =>
  `/calendar?date=${date || ''}${highlight ? `&highlight=${highlight}` : ''}`

const smallCls = 'text-[11.5px] font-semibold text-ink-faint'
const ivText = (iv: Iv | null): string => (iv ? `${minToHHMM(iv[0])}–${minToHHMM(iv[1])}` : '—')

/** Карточка для строки «В порядке»: то же, что уходит в TodayCard; `show: false` — карточка этой роли не рисуется. */
interface CardDef {
  title: string
  count: number | null
  error?: string | null
  show?: boolean
}
const staffLink = (personal: string): string => `/global/team/staff/${encodeURIComponent(personal)}`
/** «просрочен 5 дн.» / «сегодня последний день» / «через 12 дн.» */
const daysLeftText = (n: number): string =>
  n < 0 ? `просрочен ${-n} дн.` : n === 0 ? 'сегодня последний день' : `через ${n} дн.`

export default function TodayPage() {
  const [date, setDate] = useState(todayYmd)
  const [data, setData] = useState<TodayData | null>(null)
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    // после полуночи дашборд сам переезжает на новый день
    const d = todayYmd()
    setDate(d)
    setLoading(true)
    const res = await loadToday(d)
    if (my !== seq.current) return
    setData(res)
    setUpdatedAt(Date.now())
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [load])

  // первая загрузка — «Загрузка…» в карточках; обновление — старые данные остаются на месте
  const first = !data
  const ov = data?.overview
  const overviewErr = ov && !ov.ok ? ov.error : null
  const o = ov?.ok ? ov.data : null

  const visits = o?.unclosedVisits ?? []
  const shifts = o?.openShifts ?? []
  const korekce = o?.korekcePending ?? []
  const paid = o?.vouchers.paidRecent ?? []
  const unpaid = o?.vouchers.unpaid ?? []
  const paper = o?.vouchers.paper ?? []

  const pb = data?.pendingBlocks
  const blocks = pb?.ok ? pb.data : []
  // серия повторений — один пункт, как в модале «Ke schválení»
  const blockGroups = [...new Map(blocks.map((b) => [b.seriesKey || b.documentId, b])).values()]
  const planReqs = data?.planRequests?.ok ? data.planRequests.data : []
  const blocksCount = new Set(blocks.map((b) => b.seriesKey || b.documentId)).size + planReqs.length

  const up = data?.upsell
  const upsellClients = up?.ok ? up.data : []
  const needResult = upsellClients.filter((c) => c.needsResult)

  const bd = data?.birthdays

  const sr = data?.staff
  const staffDocs = sr?.ok ? sr.data.documents : []
  // договоры (фаза 2 карточки): конец ≤ 30 дней / истёк без нового, испытательный ≤ 14 дней
  const staffContracts = sr?.ok ? (sr.data.contracts ?? []) : []
  const eraseDue = sr?.ok ? sr.data.erase : []
  const noLeftAt = sr?.ok ? sr.data.leftWithoutDate : []

  const isOwner = getSessionRole() === 'owner'
  const cp = data?.costs
  const costPending = cp?.ok ? cp.data.pending : null
  // s252: новые затраты со склада ждут решения этой сессии (управляющей — её ступень)
  const stockReceipts = cp?.ok ? (cp.data.stockReceipts ?? 0) : 0

  // «Výkaz práce» (s239): непрочитанные отчёты и дни без отчёта; вопросы — отдельной карточкой
  const rp = data?.reports
  const rep = rp?.ok ? rp.data : null
  const repUnread = rep?.unread ?? []
  const repMissing = rep?.missing ?? []
  const repQuestions = rep?.questions ?? []
  const tk = data?.tasks
  const tkData = tk?.ok ? tk.data : null
  // s246: владельцу — задачи от управляющей ему; управляющей — сколько её задач ждут владельца
  const forMe = tkData?.forMe ?? null
  const toOwner = tkData?.toOwner ?? null
  // s262: управляющей — задачи администраторам (ждут её принятия + просроченные любые)
  const forAdmins = tkData?.admins ?? null
  const adminRows = forAdmins ? [...forAdmins.waiting, ...forAdmins.overdue.filter((t) => !forAdmins.waiting.some((w) => w.documentId === t.documentId))] : []
  const repLink = (personal: string, d: string) =>
    `/global/team/reports?personal=${encodeURIComponent(personal)}&date=${d}`

  const st = data?.stock

  // s266: смена администраторов; часть источника могла упасть (null) — остальное показываем
  const sm = data?.smena
  const smData = sm?.ok ? sm.data : null
  const smMissing = smData?.missing ?? []
  const smDiffs = smData?.discrepancies ?? []
  const smUnread = smData?.handoversUnread ?? []
  const smPartial = !!smData && (smData.missing === null || smData.discrepancies === null || smData.handoversUnread === null)

  const dayPart = data?.day
  const working = dayPart?.ok ? summarizeDay(dayPart.data) : null
  const onDuty = data?.roster[date] || null

  // s245 (запрос управляющей): карточки «всё в порядке» не рисуются — их названия внизу одной
  // строкой; состояние считает `cardState` (тот же, что в карточке). Порядок — по важности:
  // блоки → смены → ваучеры → документы → поручения → дни рождения → кто работает → остальное.
  const defs = {
    blocks: { title: 'Блоки ke schválení', count: pb?.ok ? blocksCount : null, error: pb && !pb.ok ? pb.error : null },
    shifts: { title: 'Незакрытые смены', count: o ? shifts.length : null, error: overviewErr },
    smena: { title: 'Смена администраторов', count: smData ? smMissing.length + smDiffs.length + smUnread.length : null, error: sm && !sm.ok ? sm.error : null },
    // ваучеры: оплаченных нет → «в порядке», даже если есть неоплаченные заказы (это подсказка, не действие)
    // s329: + бумажные ваучеры, которые ещё не напечатаны / не переданы
    vouchers: { title: 'Ваучеры', count: o ? paid.length + paper.length : null, error: overviewErr },
    'staff-docs': { title: 'Документы и договоры — сроки', count: sr?.ok ? staffDocs.length + staffContracts.length : null, error: sr && !sr.ok ? sr.error : null },
    'owner-tasks': {
      // s262: у владельца здесь и поручения администраторам
      title: isOwner ? 'Мои поручения' : 'Мои задачи',
      count: tk?.ok ? (isOwner ? tkData!.overdue.length + tkData!.waiting.length : tkData!.overdue.length + tkData!.urgent.length) : null,
      error: tk && !tk.ok ? tk.error : null,
    },
    // s246: задачи, которые управляющая поставила владельцу, — все в работе
    'tasks-for-me': { title: 'Задачи для меня', count: tk?.ok ? (forMe?.open ?? 0) : null, error: tk && !tk.ok ? tk.error : null, show: isOwner },
    // s262: управляющей — задачи администраторам: ждут её принятия и просроченные
    'admin-tasks': { title: 'Задачи администраторов', count: tk?.ok ? adminRows.length : null, error: tk && !tk.ok ? tk.error : null, show: !isOwner && !!forAdmins },
    visits: { title: 'Незакрытые визиты', count: o ? visits.length : null, error: overviewErr },
    upsell: { title: 'Дозаписи без результата', count: up?.ok ? needResult.length : null, error: up && !up.ok ? up.error : null },
    korekce: { title: 'Korekce — перенос доли ждёт', count: o ? korekce.length : null, error: overviewErr },
    'work-reports': { title: 'Отчёты управляющей', count: rp?.ok ? repUnread.length + repMissing.length : null, error: rp && !rp.ok ? rp.error : null, show: isOwner },
    'cost-requests': {
      title: 'Затраты ждут одобрения',
      count: cp?.ok ? (isOwner ? (costPending ?? 0) : stockReceipts) : null,
      error: cp && !cp.ok ? cp.error : null,
    },
    // s251: закончилось + ниже минимума; s252: + заказы не пришли, приходы без затраты, инвентура со вторника
    stock: { title: 'Склад', count: st?.ok ? stockAttentionCount(st.data) : null, error: st && !st.ok ? st.error : null },
  } satisfies Record<string, CardDef>
  const ORDER: (keyof typeof defs)[] = ['blocks', 'shifts', 'smena', 'vouchers', 'staff-docs', 'owner-tasks', 'tasks-for-me', 'admin-tasks', 'visits', 'upsell', 'korekce', 'work-reports', 'cost-requests', 'stock']
  const okTitles = ORDER.map((id): CardDef => defs[id])
    .filter((d) => d.show !== false && cardState(d.count, first, d.error) === 'ok')
    .map((d) => d.title)

  return (
    <div className={pageShellCls}>
      <div className="flex items-end justify-between gap-4 flex-wrap mb-4">
        <div>
          <div className={kickerCls}>Что требует внимания</div>
          <h1 className={`${h1Cls} !mb-0`}>
            Сегодня · {dayLabel(date)}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {/* s247: push владельцу и управляющей (výkaz, поручения, блоки) — подписка этого устройства */}
          <NotificationButton popup="down-end" menuItem className={`${btnNeutralCls} inline-flex items-center !px-3`} />
          <RefreshButton onClick={() => void load()} loading={loading} updatedAt={updatedAt} />
        </div>
      </div>

      <div className="flex flex-col gap-3.5" data-today-cards>
        {/* 1. Блоки на согласование */}
        <TodayCard
          id="blocks"
          {...defs.blocks}
          loading={first}
          hideOk
          okText="Нет блоков, ждущих согласования"
          link={{ to: `/calendar?date=${blockGroups[0]?.date || date}&pending=1`, label: 'Согласовать в календаре' }}
        >
          {blockGroups.slice(0, 8).map((b) => (
            <TodayRow
              key={b.seriesKey || b.documentId}
              aside={<span className={smallCls}>{b.createdByName}</span>}
            >
              <b className="text-ink">{b.employeeName}</b> · {b.title || 'Blok'}
              {b.kind === 'change' ? (
                <span className={`${badgeWarnCls} ml-1.5`}>правка</span>
              ) : (
                b.seriesKey && <span className={`${badgeMutedCls} ml-1.5`}>серия</span>
              )}
              <div className={smallCls}>
                {dayLabel(b.date)}
                {b.startMin != null && b.endMin != null && ` · ${minToHHMM(b.startMin)}–${minToHHMM(b.endMin)}`}
                {b.kind === 'change' &&
                  b.proposedStartMin != null &&
                  b.proposedEndMin != null &&
                  ` → ${minToHHMM(b.proposedStartMin)}–${minToHHMM(b.proposedEndMin)}`}
              </div>
            </TodayRow>
          ))}
          {blockGroups.length > 8 && <div className={hintCls}>…и ещё {blockGroups.length - 8}</div>}
          {planReqs.slice(0, 8).map((r) => (
            <TodayRow key={`plan|${r.personal}|${r.date}`} to={`/schedule?master=${r.personal}&date=${r.date}`} aside={<span className={smallCls}>{r.by}</span>}>
              <b className="text-ink">{r.employeeName}</b> · график: {r.label}
              <span className={`${badgeWarnCls} ml-1.5`}>план</span>
              <div className={smallCls}>{dayLabel(r.date)}</div>
            </TodayRow>
          ))}
        </TodayCard>

        {/* 2. Незакрытые смены */}
        <TodayCard
          id="shifts"
          {...defs.shifts}
          loading={first}
          hideOk
          okText="Все смены за две недели закрыты"
          link={{ to: '/global/shift-close', label: 'Uzavření směny' }}
        >
          {shifts.map((s) => (
            <TodayRow key={s.date} to={`/global/shift-close?date=${s.date}`}>
              <b className="text-ink">{dayLabel(s.date)}</b>
              <div className={smallCls}>
                черновики: {s.services > 0 && `услуг ${s.services}`}
                {s.services > 0 && s.hours > 0 && ', '}
                {s.hours > 0 && `часов админа ${s.hours}`}
              </div>
            </TodayRow>
          ))}
        </TodayCard>

        {/* s266: смена администраторов — касса/часы не записаны, расхождения, непрочитанные передачи */}
        <TodayCard
          id="smena"
          {...defs.smena}
          loading={first}
          hideOk
          okText="Кассы и часы администраторов за неделю на месте"
          link={{ to: '/smena', label: 'Směna' }}
        >
          {smMissing.map((m) => (
            <TodayRow key={`m|${m.date}`} to={`/smena?date=${m.date}`} aside={<span className={`${badgeNegCls} whitespace-nowrap`}>не заполнено</span>}>
              <b className="text-ink">{dayLabel(m.date)}</b> · нет: {[m.cash ? 'касса' : '', m.workTime ? 'часы' : ''].filter(Boolean).join(' и ')}
              <div className={smallCls}>
                {m.visits > 0 ? `броней ${m.visits}` : 'броней нет'}
                {m.duty && ` · по графику: ${m.duty}`}
              </div>
            </TodayRow>
          ))}
          {smDiffs.map((d) => (
            <TodayRow key={`d|${d.cashDocId}|${d.diff}|${d.reason}`} to={`/smena?date=${d.date}`} aside={<b className="text-neg whitespace-nowrap">{kc(d.diff)}</b>}>
              <b className="text-ink">{dayLabel(d.date)}</b> · расхождение в кассе
              <div className={smallCls}>
                {d.reason || '—'}
                {d.by && ` · ${d.by}`}
              </div>
            </TodayRow>
          ))}
          {smUnread.map((h) => (
            <TodayRow key={`h|${h.documentId}`} to={`/global/shift-close?date=${h.date}`} aside={<span className={`${badgeWarnCls} whitespace-nowrap`}>{h.days} дн.</span>}>
              <b className="text-ink">
                {h.fromName || '—'} → {h.toName || '—'}
              </b>{' '}
              · сообщение смены не прочитано
              <div className={smallCls}>смена {dayLabel(h.date)}</div>
            </TodayRow>
          ))}
          {smPartial && <div className={hintCls}>Часть данных не загрузилась — обновите страницу.</div>}
        </TodayCard>

        {/* 3. Ваучеры */}
        <TodayCard
          id="vouchers"
          {...defs.vouchers}
          loading={first}
          hideOk
          okText="Все potvrzení за неделю ушли"
          link={{ to: '/voucher-confirmation', label: 'Potvrzení voucheru' }}
        >
          {/* s329: бумажные — напечатать и передать / отправить (блок «Tištěné vouchery» в модуле) */}
          {paper.length > 0 && <div className={smallCls}>Бумажные — напечатать и выдать / отправить:</div>}
          {paper.map((v) => (
            <TodayRow key={v.documentId} to="/voucher-confirmation#tistene-vouchery" aside={<b className="text-ink">{kc(v.sum)}</b>}>
              <b className="text-ink">{v.name.trim()}</b>
              {v.for && ` → ${v.for}`}
              <div className={smallCls}>
                № {v.idVoucher} · {PAPER_HOW[v.delivery] || 'самовывоз'}
                {v.where ? ` (${v.recipientName ? `${v.recipientName}, ` : ''}${v.where})` : ''} ·{' '}
                {v.status === 'printed' ? 'напечатан, не передан' : 'не напечатан'} · оплачен {dm(v.datePay)}
                {v.waitDays > 1 && <b className="text-neg"> · ждёт {v.waitDays} раб. дн.</b>}
              </div>
            </TodayRow>
          ))}
          {/* s325: оплаченные картой на сайте получают письмо сами — сюда попадают только те, где оно не ушло */}
          {paid.length > 0 && <div className={smallCls}>Оплачены за 7 дней, potvrzení само не ушло — отправьте его:</div>}
          {paid.map((v) => (
            <TodayRow key={v.documentId} to="/voucher-confirmation" aside={<b className="text-ink">{kc(v.sum)}</b>}>
              <b className="text-ink">{v.name.trim()}</b>
              {v.for && ` → ${v.for}`}
              <div className={smallCls}>
                № {v.idVoucher} · оплачен {dm(v.datePay)} · {v.mailFailed ? <b className="text-ink">картой на сайте, письмо не ушло</b> : 'не через сайт'}
              </div>
            </TodayRow>
          ))}
          {unpaid.length > 0 && <div className={hintCls}>Не оплачено заказов за 30 дней: {unpaid.length}</div>}
        </TodayCard>

        {/* 4. Сроки документов (s227) и договоров (фаза 2) работающих сотрудников */}
        <TodayCard
          id="staff-docs"
          {...defs['staff-docs']}
          loading={first}
          hideOk
          okText={`Ни у кого из работающих срок документов и договоров не кончается в ближайшие ${sr?.ok ? sr.data.horizonDays : 30} дней`}
          link={{ to: '/global/team/staff', label: 'Сотрудники' }}
        >
          {staffDocs.map((d) => (
            <TodayRow
              key={d.documentId}
              to={staffLink(d.personal)}
              aside={
                <span className={`${d.daysLeft < 0 ? badgeNegCls : badgeWarnCls} whitespace-nowrap`}>
                  {daysLeftText(d.daysLeft)}
                </span>
              }
            >
              <b className="text-ink">{d.name}</b> · {d.title || DOC_KIND_LABEL[d.kind] || d.kind}
              <div className={smallCls}>
                {d.title && d.title.toLowerCase() !== (DOC_KIND_LABEL[d.kind] ?? '').toLowerCase() && `${DOC_KIND_LABEL[d.kind] ?? d.kind} · `}
                действует до {fmtCsDate(d.validUntil)}
              </div>
            </TodayRow>
          ))}
          {staffContracts.map((c) => (
            <TodayRow
              key={`${c.personal}-${c.kind}`}
              to={staffLink(c.personal)}
              aside={
                <span className={`${c.daysLeft < 0 ? badgeNegCls : badgeWarnCls} whitespace-nowrap`}>
                  {daysLeftText(c.daysLeft)}
                </span>
              }
            >
              <b className="text-ink">{c.name}</b> ·{' '}
              {c.kind === 'probation_end' ? `испытательный срок (${CONTRACT_LABEL[c.type] ?? c.type})` : `договор ${CONTRACT_LABEL[c.type] ?? c.type}`}
              <div className={smallCls}>
                {c.kind === 'probation_end'
                  ? `кончается ${fmtCsDate(c.date)}`
                  : c.daysLeft < 0
                    ? `закончился ${fmtCsDate(c.date)} — нового договора нет`
                    : `действует до ${fmtCsDate(c.date)}`}
              </div>
            </TodayRow>
          ))}
        </TodayCard>

        {/* 5. Поручения (s240): владельцу — просроченные и ждущие принятия; управляющей — свои в работе */}
        <TodayCard
          id="owner-tasks"
          {...defs['owner-tasks']}
          loading={first}
          hideOk
          okText={
            tkData && tkData.open > 0
              ? `Просроченных нет · в работе ${tkData.open}`
              : isOwner
                ? 'Нет поручений в работе и ждущих принятия'
                : 'Задач в работе нет'
          }
          link={isOwner ? { to: '/global/team/tasks', label: 'Úkoly' } : { to: '/vykaz?tab=ukoly', label: 'Všechny úkoly' }}
        >
          {(isOwner ? [...(tkData?.waiting ?? []), ...(tkData?.overdue ?? [])] : (tkData?.next ?? [])).map((t) => (
            <TodayRow
              key={t.documentId}
              to={`${isOwner ? '/global/team/tasks' : '/vykaz'}?task=${encodeURIComponent(t.documentId)}`}
              aside={
                <span className={`${t.status === 'done' ? badgeWarnCls : t.overdue || t.priority === 'urgent' ? badgeNegCls : badgeMutedCls} whitespace-nowrap`}>
                  {t.status === 'done' ? 'ждёт принятия' : t.overdue ? 'просрочено' : t.priority === 'urgent' ? 'срочно' : 'в работе'}
                </span>
              }
            >
              <b className="text-ink">{t.title}</b>
              <div className={smallCls}>
                {t.dueDate ? `срок ${dm(t.dueDate)}` : 'без срока'}
                {isOwner ? (t.allAdmins ? ' · всем администраторам' : t.personalName ? ` · ${t.personalName}` : '') : ''}
              </div>
            </TodayRow>
          ))}
          {!isOwner && toOwner && (toOwner.open > 0 || toOwner.done > 0) && (
            <div className={`${smallCls} mt-1`} data-to-owner={`${toOwner.open}|${toOwner.done}`}>
              Задачи владельцу: ждут — {toOwner.open}
              {toOwner.done > 0 ? ` · выполнено за неделю — ${toOwner.done}` : ''}
            </div>
          )}
        </TodayCard>

        {/* 5а. Задачи владельцу (s246) — от управляющей и (s259) его собственные; только владельцу */}
        {isOwner && (
          <TodayCard
            id="tasks-for-me"
            {...defs['tasks-for-me']}
            loading={first}
            hideOk
            okText="Задач для вас нет"
            link={{ to: '/global/team/tasks', label: 'Úkoly' }}
          >
            {(forMe?.list ?? []).map((t) => (
              <TodayRow
                key={t.documentId}
                to={`/global/team/tasks?task=${encodeURIComponent(t.documentId)}`}
                aside={
                  <span className={`${t.overdue || t.priority === 'urgent' ? badgeNegCls : badgeMutedCls} whitespace-nowrap`}>
                    {t.overdue ? 'просрочено' : t.priority === 'urgent' ? 'срочно' : 'в работе'}
                  </span>
                }
              >
                <b className="text-ink">{t.title}</b>
                <div className={smallCls}>
                  {t.dueDate ? `срок ${dm(t.dueDate)}` : 'без срока'}
                  {t.personalName ? ` · от ${t.personalName}` : ' · своя'}
                </div>
              </TodayRow>
            ))}
          </TodayCard>
        )}

        {/* 5б. Задачи администраторам (s262) — только управляющей; без `admins` (сбой ручки — ошибка уже на «Мои задачи», старый сервер) — нет */}
        {defs['admin-tasks'].show && (
          <TodayCard
            id="admin-tasks"
            {...defs['admin-tasks']}
            loading={first}
            hideOk
            okText={forAdmins && forAdmins.open > 0 ? `Просроченных нет · в работе ${forAdmins.open}` : 'Задач администраторам в работе нет'}
            link={{ to: '/vykaz?tab=ukoly', label: 'Všechny úkoly' }}
          >
            {adminRows.map((t) => (
              <TodayRow
                key={t.documentId}
                to={`/vykaz?task=${encodeURIComponent(t.documentId)}`}
                aside={
                  <span className={`${t.status === 'done' ? badgeWarnCls : badgeNegCls} whitespace-nowrap`}>{t.status === 'done' ? 'ждёт принятия' : 'просрочено'}</span>
                }
              >
                <b className="text-ink">{t.title}</b>
                <div className={smallCls}>
                  {t.dueDate ? `срок ${dm(t.dueDate)}` : 'без срока'}
                  {t.allAdmins ? ' · всем администраторам' : t.personalName ? ` · ${t.personalName}` : ''}
                </div>
              </TodayRow>
            ))}
          </TodayCard>
        )}

        {/* 6. Дни рождения сотрудников — ближайшие 30 дней, всегда (§0.3) */}
        <BirthdaysCardView
          data={bd?.ok ? bd.data : null}
          loading={first}
          error={bd && !bd.ok ? bd.error : null}
        />

        {/* 7. Кто сегодня работает — с тремя интервалами дня (s245) */}
        <TodayCard
          id="working"
          title="Кто сегодня работает"
          count={null}
          loading={first}
          error={dayPart && !dayPart.ok ? dayPart.error : null}
          link={{ to: '/calendar', label: 'Календарь' }}
        >
          <div className="flex items-center gap-4 flex-wrap text-[13px] font-semibold text-ink-body">
            <span data-on-duty={onDuty || ''}>
              Администратор: <b className="text-ink">{onDuty || 'в графике не указан'}</b>
            </span>
            {working && (
              <span data-salon-load={working.loadPct ?? ''}>
                Загрузка салона: <b className="text-ink">{working.loadPct == null ? '—' : `${working.loadPct} %`}</b>
              </span>
            )}
          </div>
          {working && (
            <div
              className="text-[13px] font-semibold text-ink-body"
              data-day-extents={[working.extents.salon, working.extents.open, working.extents.actual].map(ivText).join('|')}
            >
              Салон <b className="text-ink">{ivText(working.extents.salon)}</b> · открыто для записи{' '}
              <b className="text-ink">{ivText(working.extents.open)}</b> · фактически <b className="text-ink">{ivText(working.extents.actual)}</b>
            </div>
          )}
          {working?.masters
            .slice()
            .sort((a, b) => Number(a.off) - Number(b.off) || (a.firstMin ?? 1e9) - (b.firstMin ?? 1e9))
            .map((m) => (
              <TodayRow
                key={m.id}
                aside={
                  m.off ? (
                    <span className={`${badgeMutedCls} whitespace-nowrap`}>не работает</span>
                  ) : (
                    <span className="text-[13px] font-extrabold text-ink">
                      {m.loadPct == null ? '—' : `${m.loadPct} %`}
                    </span>
                  )
                }
              >
                <span data-master={m.name} data-load={m.loadPct ?? ''} data-off={m.off ? '1' : undefined}>
                  <b className="text-ink">{m.name}</b>
                  {!m.off && (
                    <span className={`${smallCls} ml-2`}>
                      визитов {m.visits}
                      {m.internal > 0 && ` + интерных ${m.internal}`}
                      {m.firstMin != null && m.lastMin != null && ` · ${minToHHMM(m.firstMin)}–${minToHHMM(m.lastMin)}`}
                    </span>
                  )}
                </span>
                {!m.off && (
                  <div className="h-1.5 mt-1 rounded-full bg-line-soft overflow-hidden">
                    <div className="h-full bg-brand rounded-full" style={{ width: `${Math.min(100, m.loadPct ?? 0)}%` }} />
                  </div>
                )}
              </TodayRow>
            ))}
        </TodayCard>

        {/* 8. Визиты без записи об услуге */}
        <TodayCard
          id="visits"
          {...defs.visits}
          loading={first}
          hideOk
          okText="Все прошедшие визиты за неделю закрыты"
          link={{ to: '/calendar', label: 'Календарь' }}
        >
          {visits.map((v) => (
            <TodayRow
              key={v.documentId}
              to={calLink(v.date, v.documentId)}
              aside={
                v.reason === 'checked_out_no_record' ? (
                  <span className={`${badgeNegCls} whitespace-nowrap`}>закрыт без записи</span>
                ) : v.arrived ? (
                  <span className={`${badgeWarnCls} whitespace-nowrap`}>не закрыт</span>
                ) : (
                  <span className={`${badgeWarnCls} whitespace-nowrap`}>не отмечен приход</span>
                )
              }
            >
              <b className="text-ink">{v.client || 'Без имени'}</b>
              {v.internal && ' 🤝'}
              {v.korekce && ' 🔁'}
              <div className={smallCls}>
                {v.date !== date ? `${dayLabel(v.date)} · ` : ''}
                {fmtTimePrague(v.startsAt)} · {v.master}
                {v.services.length > 0 && ` · ${v.services.join(', ')}`}
              </div>
            </TodayRow>
          ))}
        </TodayCard>

        {/* 9. Дозаписи без результата */}
        <TodayCard
          id="upsell"
          {...defs.upsell}
          loading={first}
          hideOk
          okText={
            upsellClients.length
              ? `У всех пришедших клиентов результат отмечен (клиентов дня: ${upsellClients.length})`
              : 'Сегодня клиентов нет'
          }
          link={{ to: '/upsell', label: 'Дозаписи' }}
        >
          {needResult.map((c) => (
            <TodayRow
              key={c.clientDocId}
              to="/upsell"
              aside={
                <span className={`${c.left ? badgeMutedCls : badgePosCls} whitespace-nowrap`}>
                  {c.left ? 'ушла' : 'в салоне'}
                </span>
              }
            >
              <b className="text-ink">{c.clientName}</b>
              <div className={smallCls}>
                {c.bookings.map((b) => `${b.time} ${b.employeeName}`).join(' · ')}
              </div>
            </TodayRow>
          ))}
        </TodayCard>

        {/* 10. Ожидающие переносы корекций */}
        <TodayCard
          id="korekce"
          {...defs.korekce}
          loading={first}
          hideOk
          okText="Нет корекций, ждущих закрытия исходного визита"
        >
          {korekce.map((k) => (
            <TodayRow
              key={k.spDocId}
              to={calLink(k.originalDate, k.originalBookingDocId)}
              aside={<span className={smallCls}>−{kc(k.staffOutKc)}</span>}
            >
              <b className="text-ink">{k.clientName}</b>
              <div className={smallCls}>
                закрыть визит {dayLabel(k.originalDate)} у {k.originalMaster} · korekce {dm(k.korekceDate)} у {k.master}
              </div>
            </TodayRow>
          ))}
        </TodayCard>

        {/* 11. Личные данные ушедших: стирание через 3 года (§8.2) — только когда есть что делать */}
        {eraseDue.length + noLeftAt.length > 0 && (
          <TodayCard
            id="staff-erase"
            title="Личные данные ушедших"
            count={eraseDue.length + noLeftAt.length}
            loading={first}
            link={{ to: '/global/team/staff', label: 'Сотрудники' }}
          >
            {eraseDue.map((r) => (
              <TodayRow
                key={r.personal}
                to={staffLink(r.personal)}
                aside={<span className={`${badgeNegCls} whitespace-nowrap`}>можно стереть</span>}
              >
                <b className="text-ink">{r.name}</b>
                <div className={smallCls}>
                  ушёл(ла) {fmtCsDate(r.leftAt)} · прошло 3 года — сотрите личные данные и сканы в карточке
                </div>
              </TodayRow>
            ))}
            {noLeftAt.map((r) => (
              <TodayRow
                key={r.personal}
                to={staffLink(r.personal)}
                aside={<span className={`${badgeMutedCls} whitespace-nowrap`}>нет даты ухода</span>}
              >
                <b className="text-ink">{r.name}</b>
                <div className={smallCls}>укажите дату ухода — иначе срок стирания не посчитается</div>
              </TodayRow>
            ))}
          </TodayCard>
        )}

        {/* 12–13. Отчёты управляющей (s239) — только владельцу */}
        {isOwner && (
          <TodayCard
            id="work-reports"
            {...defs['work-reports']}
            loading={first}
            hideOk
            okText={
              rep?.todayState.some((t) => t.state === 'open')
                ? 'Все отчёты прочитаны, пропусков нет · за сегодня ещё не сдан (вовремя — до 10:00 завтра)'
                : 'Все отчёты прочитаны, пропусков нет'
            }
            link={{ to: '/global/team/reports', label: 'Výkazy' }}
          >
            {repUnread.map((r) => (
              <TodayRow
                key={r.documentId}
                to={repLink(r.personal, r.date)}
                aside={
                  <span className={`${r.editedAfterReview ? badgeWarnCls : badgeMutedCls} whitespace-nowrap`}>
                    {r.editedAfterReview ? 'исправлен' : 'не прочитан'}
                  </span>
                }
              >
                <b className="text-ink">{dayLabel(r.date)}</b> · {r.name}
                <div className={smallCls}>
                  {r.hours == null ? '—' : `${String(r.hours).replace('.', ',')} ч`} · пунктов {r.items}
                  {r.late === 'late' && ' · сдан поздно'}
                </div>
              </TodayRow>
            ))}
            {repMissing.map((m) => (
              <TodayRow
                key={`${m.personal}|${m.date}`}
                to={repLink(m.personal, m.date)}
                aside={<span className={`${badgeNegCls} whitespace-nowrap`}>нет отчёта</span>}
              >
                <b className="text-ink">{dayLabel(m.date)}</b> · {m.name}
              </TodayRow>
            ))}
          </TodayCard>
        )}
        {isOwner && repQuestions.length > 0 && (
          <TodayCard
            id="work-report-questions"
            title="Вопросы от управляющей"
            count={repQuestions.length}
            loading={first}
            link={{ to: '/global/team/reports', label: 'Výkazy' }}
          >
            {repQuestions.map((q) => (
              <TodayRow key={q.documentId} to={repLink(q.personal, q.date)} aside={<span className={smallCls}>{dm(q.date)}</span>}>
                <span className="whitespace-pre-wrap">{q.text}</span>
                <div className={smallCls}>{q.name} · ответить в отчёте</div>
              </TodayRow>
            ))}
          </TodayCard>
        )}

        {/* 14. Затраты (s237): запросы управляющей — владельцу; s252: затраты со склада — владельцу и управляющей
            (её ступень одобрения). s269: карточка «Постоянные расходы не внесены» убрана по решению владельца */}
        <TodayCard
          id="cost-requests"
          {...defs['cost-requests']}
          loading={first}
          hideOk
          okText="Нет запросов по затратам"
          link={{ to: '/global/expenses', label: 'Затраты' }}
        >
          {isOwner && (costPending ?? 0) - stockReceipts > 0 && (
            <div className="text-[13px] font-semibold text-ink-body">
              Управляющая просит изменить или удалить затрату (или чек): <b className="text-ink">{(costPending ?? 0) - stockReceipts}</b>
            </div>
          )}
          {stockReceipts > 0 && (
            <div className="text-[13px] font-semibold text-ink-body" data-stock-receipts={stockReceipts}>
              {isOwner ? 'Затраты со склада (приход администратора)' : 'Затраты со склада ждут вашего одобрения'}: <b className="text-ink">{stockReceipts}</b>
            </div>
          )}
        </TodayCard>

        {/* s251: склад — закончилось и ниже минимума */}
        <StockCardView data={st?.ok ? st.data : null} loading={first} error={defs.stock.error} hideOk />

        {/* s245: скрытые карточки «всё в порядке» — одной строкой (§0.2) */}
        {okTitles.length > 0 && (
          <div className={`${hintCls} mt-1`} data-ok-list={okTitles.join('|')}>
            ✓ В порядке: {okTitles.join(' · ')}
          </div>
        )}
      </div>
    </div>
  )
}
