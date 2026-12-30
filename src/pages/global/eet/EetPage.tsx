// EET 2.0 — stránka majitele: co odešlo do finanční správy, co ne a zda to sedí s návštěvami.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { RefreshButton } from '../../../components/RefreshButton'
import { EET_REASON, EET_STATUS_LABEL, type EetReceipt, type EetReceiptStatus } from '../../../lib/eet'
import { errMsg } from '../../../lib/errMsg'
import {
  badgeFaintCls,
  badgeNegCls,
  badgeNeutralCls,
  badgePosCls,
  badgeWarnCls,
  btnDangerCls,
  btnNeutralCls,
  btnPinkCls,
  cardPadCls,
  cardTitleCls,
  h1Cls,
  hintCls,
  inputCls,
  mutedCls,
  pageShellCls,
  tileLabelCls,
  tileOnPageCls,
  tileSubCls,
  tileValueCls,
  tileValueNegCls,
  toolbarCardCls,
} from '../../../ui/kit'
import { addDaysYmd, fmtCsDate, fmtTimePrague, todayYmd, ymdPrague } from '../../../utils/date'
import { kc2 } from '../../../utils/money'
import {
  type EetDay,
  type EetDayItem,
  fetchEetDay,
  retryReceipt,
  sendVoucher,
  stornoReceipt,
  syncVisit,
  verifyEet,
} from './fetch'

const STATUS_CLS: Record<EetReceiptStatus, string> = {
  sent: badgePosCls,
  pending: badgeWarnCls,
  rejected: badgeNegCls,
  skipped: badgeNeutralCls,
}
const KIND: Record<EetReceipt['kind'], string> = {
  visit: 'návštěva',
  voucher_sale: 'prodej voucheru',
  storno: 'storno',
}
const YMD = /^\d{4}-\d{2}-\d{2}$/

/** Tlačítko, které se před nevratnou akcí zeptá druhým klepnutím. */
const ConfirmButton = ({
  label,
  question,
  busy,
  onConfirm,
}: {
  label: string
  question: string
  busy: boolean
  onConfirm: () => void
}) => {
  const [ask, setAsk] = useState(false)
  if (!ask) {
    return (
      <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => setAsk(true)}>
        {label}
      </button>
    )
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-[12.5px] font-semibold text-ink-body">{question}</span>
      <button
        type="button"
        className={btnDangerCls}
        disabled={busy}
        onClick={() => {
          setAsk(false)
          onConfirm()
        }}
      >
        Ano
      </button>
      <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => setAsk(false)}>
        Ne
      </button>
    </span>
  )
}

const ReceiptRow = ({
  r,
  busy,
  onRetry,
  onStorno,
}: {
  r: EetReceipt
  busy: boolean
  onRetry?: () => void
  onStorno?: () => void
}) => (
  <div className="border-t border-line-soft py-3 first:border-t-0" data-eet-receipt={r.documentId}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="whitespace-nowrap text-[12.5px] font-semibold text-ink-soft">
        {fmtCsDate(ymdPrague(r.datTrzby))} {fmtTimePrague(r.datTrzby)}
      </span>
      <span className="min-w-[160px] flex-1 text-[14px] font-bold text-ink">
        {r.label || KIND[r.kind]} <span className={mutedCls}>· {KIND[r.kind]}</span>
      </span>
      <span className="text-[14px] font-extrabold text-ink">{kc2(r.celkKc)}</span>
      <span className={STATUS_CLS[r.status]}>{EET_STATUS_LABEL[r.status]}</span>
      {!r.live && r.kind !== 'storno' && <span className={badgeFaintCls}>stornováno / nahrazeno</span>}
      {onRetry && (
        <button type="button" className={btnNeutralCls} disabled={busy} onClick={onRetry}>
          Odeslat znovu
        </button>
      )}
      {onStorno && (
        <ConfirmButton
          label="Storno"
          question={
            r.kind === 'voucher_sale'
              ? 'Odeslat storno? Samotný voucher zneplatněte zvlášť ve Strapi.'
              : 'Odeslat storno do finanční správy?'
          }
          busy={busy}
          onConfirm={onStorno}
        />
      )}
    </div>
    <div className={`${mutedCls} mt-1 break-all`}>
      č. {r.poradCis}
      {r.cerpKc ? ` · voucherem ${kc2(r.cerpKc)}` : ''}
      {r.pok ? ` · POK ${r.pok}` : ''}
      {r.status === 'pending' && r.attempts > 0 ? ` · pokusů: ${r.attempts}` : ''}
    </div>
    {r.error && (
      <div className="mt-1 text-[12.5px] font-semibold text-neg">
        {r.errorCode != null ? `Chyba ${r.errorCode}: ` : ''}
        {r.error}
      </div>
    )}
    {r.warnings.map((w) => (
      <div key={w.code} className="mt-1 text-[12.5px] font-semibold text-warn">
        Upozornění {w.code}: {w.text}
      </div>
    ))}
  </div>
)

const ItemRow = ({
  item,
  busy,
  onSend,
  onManual,
}: {
  item: EetDayItem
  busy: boolean
  onSend: () => void
  onManual?: () => void
}) => (
  <div className="border-t border-line-soft py-3 first:border-t-0" data-eet-item={item.docId}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="min-w-[160px] flex-1 text-[14px] font-bold text-ink">
        {item.time ? `${item.time} · ` : ''}
        {item.label}
        {item.master ? <span className={mutedCls}> · {item.master}</span> : null}
      </span>
      <span className="text-[14px] font-extrabold text-ink">{kc2(item.expectedKc)}</span>
      {item.state === 'ok' && <span className={badgePosCls}>sedí</span>}
      {item.state === 'none' && (
        <span className={badgeFaintCls}>neodesílá se{item.reason ? ` — ${EET_REASON[item.reason] ?? item.reason}` : ''}</span>
      )}
      {item.state === 'missing' && <span className={badgeNegCls}>chybí v EET</span>}
      {item.state === 'mismatch' && (
        <span className={badgeNegCls}>v EET je {kc2(item.receipt?.celkKc ?? 0)}</span>
      )}
    </div>
    {(item.state === 'missing' || item.state === 'mismatch') && (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {item.type === 'voucher' && item.salonSale === false && (
          <span className={mutedCls}>Voucher zadaný ručně — odešlete jen platbu v salonu, ne převod na účet.</span>
        )}
        <ConfirmButton
          label={item.state === 'missing' ? 'Odeslat do EET' : 'Opravit v EET'}
          question={
            item.state === 'missing'
              ? `Odeslat ${kc2(item.expectedKc)}?`
              : `Odeslat storno −${kc2(item.receipt?.celkKc ?? 0)} a novou tržbu ${kc2(item.expectedKc)}?`
          }
          busy={busy}
          onConfirm={onSend}
        />
        {onManual && item.state === 'missing' && (
          <ConfirmButton label="Už je v MOJE eet" question="Jen zaznamenat, neodesílat?" busy={busy} onConfirm={onManual} />
        )}
      </div>
    )}
  </div>
)

export default function EetPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('date') ?? ''
  const date = YMD.test(raw) ? raw : todayYmd()
  const [data, setData] = useState<EetDay | null>(null)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verifyText, setVerifyText] = useState<{ ok: boolean; text: string } | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const mine = ++seq.current
    setLoading(true)
    try {
      const d = await fetchEetDay(date)
      if (mine !== seq.current) return
      setData(d)
      setUpdatedAt(Date.now())
    } catch (e) {
      if (mine === seq.current) setError(errMsg(e, 'Nepodařilo se načíst EET'))
    } finally {
      if (mine === seq.current) setLoading(false)
    }
  }, [date])

  useEffect(() => {
    setError(null)
    void load()
  }, [load])

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(errMsg(e, 'Akce se nepovedla'))
    }
    await load()
    setBusy(false)
  }

  const verify = async () => {
    setBusy(true)
    setVerifyText(null)
    try {
      const r = await verifyEet()
      const warn = r.warnings.map((w) => ` Upozornění ${w.code}: ${w.text}`).join('')
      setVerifyText({
        ok: r.ok,
        text: r.ok
          ? `Spojení, certifikát i podpis jsou v pořádku — žádná tržba se nezapsala.${warn}`
          : `Ověření neprošlo: ${r.message ?? 'neznámá chyba'}${r.code != null ? ` (kód ${r.code})` : ''}.${warn}`,
      })
    } catch (e) {
      setVerifyText({ ok: false, text: errMsg(e, 'Ověření se nepovedlo') })
    } finally {
      setBusy(false)
    }
  }

  const go = (d: string) => setParams(d === todayYmd() ? {} : { date: d }, { replace: true })
  const day = data?.date === date ? data : null
  const bad = day?.items.filter((i) => i.state === 'missing' || i.state === 'mismatch') ?? []
  const good = day?.items.filter((i) => i.state === 'ok' || i.state === 'none') ?? []
  const syncItem = (i: EetDayItem) => act(() => (i.type === 'visit' ? syncVisit(i.docId) : sendVoucher(i.docId)))

  return (
    <div className={pageShellCls}>
      <h1 className={h1Cls}>EET</h1>

      <div className={toolbarCardCls}>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnNeutralCls} aria-label="Předchozí den" onClick={() => go(addDaysYmd(date, -1))}>
            ←
          </button>
          <input
            type="date"
            aria-label="Den"
            className={inputCls}
            value={date}
            max={todayYmd()}
            onChange={(e) => YMD.test(e.target.value) && go(e.target.value)}
          />
          <button
            type="button"
            className={btnNeutralCls}
            aria-label="Další den"
            disabled={date >= todayYmd()}
            onClick={() => go(addDaysYmd(date, 1))}
          >
            →
          </button>
        </div>
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={updatedAt} />
      </div>

      {error && (
        <div className={`${cardPadCls} text-[13px] font-semibold text-neg`} role="alert">
          {error}
        </div>
      )}
      {!day && loading && <p className={mutedCls}>Načítám…</p>}

      {day && (
        <>
          <section className={cardPadCls} data-eet-state>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={day.enabled ? badgePosCls : badgeNeutralCls}>
                  {day.enabled ? 'Odesílání zapnuto' : 'Odesílání vypnuto'}
                </span>
                <span className={day.env === 'production' ? badgePosCls : badgeWarnCls}>
                  {day.env === 'production' ? 'ostrý provoz' : 'testovací prostředí — tržby se nepočítají'}
                </span>
                {day.start && <span className={mutedCls}>od {fmtCsDate(ymdPrague(day.start))}</span>}
              </div>
              <button type="button" className={btnPinkCls} disabled={busy} onClick={() => void verify()}>
                Ověřit spojení
              </button>
            </div>
            {day.problems.map((p) => (
              <p key={p} className="m-0 mt-2 text-[13px] font-semibold text-neg">
                {p}
              </p>
            ))}
            {day.certs.map((c) => (
              <p
                key={`${c.key}-${c.from}`}
                className={`m-0 mt-2 text-[12.5px] font-semibold ${
                  c.error || c.matchesPayer === false || (c.daysLeft ?? 99) <= 30 ? 'text-neg' : 'text-ink-faint'
                }`}
              >
                {c.error || !c.validTo
                  ? `Certifikát „${c.key}“ se nepodařilo přečíst`
                  : `Certifikát „${c.key}“ platí do ${fmtCsDate(ymdPrague(c.validTo))} (zbývá dní: ${c.daysLeft})${
                      c.matchesPayer === false ? ' — nepatří nastavenému poplatníkovi' : ''
                    }`}
              </p>
            ))}
            {verifyText && (
              <p className={`m-0 mt-2 text-[13px] font-semibold ${verifyText.ok ? 'text-pos' : 'text-neg'}`} data-eet-verify>
                {verifyText.text}
              </p>
            )}
          </section>

          <div className="mb-3.5 grid grid-cols-2 gap-2.5 md:grid-cols-4">
            <div className={tileOnPageCls}>
              <div className={tileLabelCls}>Odesláno</div>
              <div className={tileValueCls}>{kc2(day.totals.sentKc)}</div>
              <div className={tileSubCls}>zpráv: {day.totals.sent}</div>
            </div>
            <div className={tileOnPageCls}>
              <div className={tileLabelCls}>Čeká</div>
              <div className={day.totals.pending ? tileValueNegCls : tileValueCls}>{day.totals.pending}</div>
            </div>
            <div className={tileOnPageCls}>
              <div className={tileLabelCls}>Odmítnuto</div>
              <div className={day.totals.rejected ? tileValueNegCls : tileValueCls}>{day.totals.rejected}</div>
            </div>
            <div className={tileOnPageCls}>
              <div className={tileLabelCls}>Ručně v MOJE eet</div>
              <div className={tileValueCls}>{kc2(day.totals.manualKc)}</div>
            </div>
          </div>

          {day.open.length > 0 && (
            <section className={cardPadCls} data-eet-open>
              <h2 className={cardTitleCls}>Neodeslané za všechny dny</h2>
              <p className={`${hintCls} m-0 mt-1 mb-2`}>
                Čekající se odesílají samy každou minutu. Odmítnuté odešlete znovu až po opravě příčiny.
              </p>
              {day.open.map((r) => (
                <ReceiptRow key={r.documentId} r={r} busy={busy} onRetry={() => void act(() => retryReceipt(r.documentId))} />
              ))}
            </section>
          )}

          <section className={cardPadCls} data-eet-items>
            <h2 className={cardTitleCls}>Porovnání s návštěvami a vouchery</h2>
            <div className="mt-2">
              {day.items.length === 0 && <p className={`${mutedCls} m-0`}>Žádná uzavřená návštěva ani prodaný voucher.</p>}
              {[...bad, ...good].map((i) => (
                <ItemRow
                  key={`${i.type}-${i.docId}`}
                  item={i}
                  busy={busy}
                  onSend={() => void syncItem(i)}
                  onManual={i.type === 'visit' ? () => void act(() => syncVisit(i.docId, true)) : undefined}
                />
              ))}
            </div>
          </section>

          {day.orphans.length > 0 && (
            <section className={cardPadCls} data-eet-orphans>
              <h2 className={cardTitleCls}>V EET je, ale návštěva už ne</h2>
              {day.orphans.map((r) => (
                <ReceiptRow key={r.documentId} r={r} busy={busy} onStorno={() => void act(() => stornoReceipt(r.documentId))} />
              ))}
            </section>
          )}

          <section className={cardPadCls} data-eet-receipts>
            <h2 className={cardTitleCls}>Všechny zprávy dne</h2>
            <div className="mt-2">
              {day.receipts.length === 0 && <p className={`${mutedCls} m-0`}>Nic.</p>}
              {day.receipts.map((r) => (
                <ReceiptRow
                  key={r.documentId}
                  r={r}
                  busy={busy}
                  onStorno={
                    r.live && r.kind === 'voucher_sale' && (r.status === 'sent' || r.status === 'pending')
                      ? () => void act(() => stornoReceipt(r.documentId))
                      : undefined
                  }
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
