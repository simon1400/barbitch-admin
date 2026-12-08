// s329: «Tištěné vouchery – k vyřízení» — zaplacené tištěné vouchery (web i salon): vytisknout →
// označit → připraveno (e-mail) / odesláno Zásilkovnou (e-mail s číslem zásilky) → vydáno / doručeno.
// Kroky jdou na server podmíněně: dvojí kliknutí = jeden přechod a jeden e-mail.
import type { FulfillmentAction, FulfillmentMailKind, FulfillmentStatus, PaperVoucher } from './fetch'

import { useCallback, useEffect, useState } from 'react'

import { RefreshButton } from '../../components/RefreshButton'
import { errMsg } from '../../lib/errMsg'
import { kc } from '../../utils/money'
import {
  badgeMutedCls,
  badgeNegCls,
  badgePosCls,
  badgeWarnCls,
  btnNeutralCls,
  btnPinkCls,
  cardPadCls,
  cardTitleCls,
  hintCls,
  inputCls,
  mutedCls,
} from '../../ui/kit'
import {
  DELIVERY_LABEL,
  FULFILLMENT_LABEL,
  fetchPaperVouchers,
  openVoucherPrint,
  paperVoucherAction,
  resendPaperMail,
} from './fetch'

const STATUS_BADGE: Record<FulfillmentStatus, string> = {
  new: badgeNegCls,
  printed: badgeWarnCls,
  ready: badgeWarnCls,
  shipped: badgeWarnCls,
  done: badgePosCls,
  cancelled: badgeMutedCls,
}

const OPEN: FulfillmentStatus[] = ['new', 'printed', 'ready', 'shipped']

const MAIL_LABEL: Record<FulfillmentMailKind, string> = {
  paid: 'o zaplacení',
  ready: '„připraveno k vyzvednutí“',
  shipped: '„odesláno“ s číslem zásilky',
}

const dm = (ymd: string | null) => (ymd ? ymd.slice(0, 10).split('-').reverse().slice(0, 2).map(Number).join('.') + '.' : '')

const daysSince = (ymd: string | null) => {
  if (!ymd) return 0
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number)
  return Math.max(0, Math.floor((Date.now() - new Date(y, m - 1, d).getTime()) / 86400000))
}

/** Který e-mail k zakázce chybí (a dá se poslat znovu). */
const missingMail = (v: PaperVoucher): FulfillmentMailKind | null => {
  if (!v.email || v.status === 'cancelled' || v.delivery === 'handover') return null
  if (!v.paidMailSentAt) return 'paid'
  if (v.delivery === 'pickup' && ['ready', 'done'].includes(v.status) && v.readyAt && !v.readyMailSentAt) return 'ready'
  if (v.delivery === 'packeta' && ['shipped', 'done'].includes(v.status) && !v.shippedMailSentAt) return 'shipped'
  return null
}

/** Údaje pro kabinet Zásilkovny — jeden blok ke zkopírování. */
const packetaText = (v: PaperVoucher) =>
  [
    `Příjemce: ${v.recipientName || ''}`,
    `Telefon: ${v.phone || ''}`,
    `E-mail: ${v.email || ''}`,
    `Výdejní místo (ID): ${v.pickupPoint?.id || ''}`,
    `Výdejní místo: ${v.pickupPointLine || ''}`,
    `Číslo objednávky: ${v.idVoucher}`,
  ].join('\n')

const PrintTips = () => (
  <details className="mb-3">
    <summary className={`cursor-pointer ${mutedCls}`}>Jak tisknout a skládat</summary>
    <ul className={`m-0 mt-1.5 pl-5 ${hintCls}`}>
      <li>Tiskárna Pantum P2500W, typ papíru <b>Cardstock (Thick)</b>, měřítko <b>100 %</b>, úspora toneru vypnutá.</li>
      <li>Jeden růžový list (160 g) do ručního podavače, lícem podle tiskárny. Netisknout přes AirPrint — nejde v něm vybrat typ papíru.</li>
      <li>Složit na třetiny harmonikou (Z) podle značek na okrajích, logo navrch, do obálky DL.</li>
    </ul>
  </details>
)

const Row = ({
  v,
  busy,
  onAction,
  onPrint,
  onMail,
}: {
  v: PaperVoucher
  busy: boolean
  onAction: (v: PaperVoucher, action: FulfillmentAction, tracking?: string) => void
  onPrint: (v: PaperVoucher) => void
  onMail: (v: PaperVoucher, kind: FulfillmentMailKind) => void
}) => {
  const [tracking, setTracking] = useState('')
  const [copied, setCopied] = useState(false)
  const open = OPEN.includes(v.status)
  const wait = daysSince(v.datePay)
  const mail = missingMail(v)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(packetaText(v))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Zkopírujte údaje:', packetaText(v))
    }
  }

  return (
    <li className="border-t border-line py-3 first:border-t-0" data-paper={v.idVoucher}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-extrabold text-ink">#{v.idVoucher}</span>
        <span className={STATUS_BADGE[v.status]}>{FULFILLMENT_LABEL[v.status]}</span>
        <span className={badgeMutedCls}>{DELIVERY_LABEL[v.delivery]}</span>
        <span className={badgeMutedCls}>{v.source === 'web' ? 'web' : 'salon'}</span>
        {open && wait >= 2 && <span className={badgeNegCls}>čeká {wait} dny</span>}
      </div>
      <div className="text-[14px] font-semibold text-ink-body mt-1">
        {v.serviceName ? `${v.serviceName} (${kc(v.sum)})` : `Voucher ${kc(v.sum)}`}
        {v.surcharge ? ` + ${kc(v.surcharge)}` : ''} · {v.buyerName} → <b>{v.forName}</b>
      </div>
      <div className={`${mutedCls} mt-0.5 break-all`}>
        zaplaceno {dm(v.datePay)}
        {v.validUntil ? ` · platí do ${v.validUntil}` : ''}
        {v.email ? ` · ${v.email}` : ''}
        {v.phone ? ` · ${v.phone}` : ''}
        {v.printedAt && v.printedBy ? ` · vytiskl(a) ${v.printedBy}` : ''}
        {v.trackingNumber ? ` · zásilka ${v.trackingNumber}` : ''}
        {v.doneBy ? ` · vyřídil(a) ${v.doneBy}` : ''}
      </div>
      {v.used && <div className={`${mutedCls} mt-0.5`}>Voucher už byl využit při návštěvě.</div>}

      {v.delivery === 'packeta' && open && (
        <div className="mt-2 p-3 rounded-lg bg-surface-tile text-[13px] leading-[1.5] text-ink-body">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 whitespace-pre-line break-words">{packetaText(v)}</div>
            <button type="button" className={btnNeutralCls} onClick={() => void copy()}>
              {copied ? '✓ Zkopírováno' : 'Kopírovat'}
            </button>
          </div>
          <p className={`m-0 mt-1 ${hintCls}`}>Zásilku založte v kabinetu Zásilkovny, číslo zásilky vepište níže.</p>
        </div>
      )}

      {mail && (
        <div className="text-[12.5px] font-semibold text-neg mt-1.5 flex flex-wrap items-center gap-2">
          <span>
            E-mail {MAIL_LABEL[mail]} neodešel{v.mailError ? ` (${v.mailError})` : ''}.
          </span>
          <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => onMail(v, mail)}>
            Poslat znovu
          </button>
        </div>
      )}

      {open && (
        <div className="flex flex-wrap items-center gap-2 mt-2">
          {v.printable ? (
            <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => onPrint(v)}>
              🖨 Vytisknout voucher
            </button>
          ) : (
            <span className={`${mutedCls} text-neg`}>Pro tuto částku není tisková šablona</span>
          )}
          {v.status === 'new' && (
            <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => onAction(v, 'printed')}>
              Označit jako vytištěný
            </button>
          )}
          {v.delivery === 'pickup' && (v.status === 'new' || v.status === 'printed') && (
            <button type="button" className={btnPinkCls} disabled={busy} onClick={() => onAction(v, 'ready')}>
              Připraveno – poslat e-mail
            </button>
          )}
          {v.delivery === 'pickup' && (
            <button type="button" className={v.status === 'ready' ? btnPinkCls : btnNeutralCls} disabled={busy} onClick={() => onAction(v, 'done')}>
              Vydáno
            </button>
          )}
          {v.delivery === 'packeta' && (v.status === 'new' || v.status === 'printed') && (
            <>
              <input
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                placeholder="Číslo zásilky (Z …)"
                aria-label="Číslo zásilky"
                className={`${inputCls} !w-[190px]`}
              />
              <button
                type="button"
                className={btnPinkCls}
                disabled={busy || tracking.trim().length < 6}
                onClick={() => onAction(v, 'shipped', tracking)}
              >
                Odesláno – poslat e-mail
              </button>
            </>
          )}
          {v.delivery === 'packeta' && v.status === 'shipped' && (
            <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => onAction(v, 'done')}>
              Doručeno
            </button>
          )}
        </div>
      )}
    </li>
  )
}

const CONFIRM: Partial<Record<FulfillmentAction, (v: PaperVoucher) => string>> = {
  ready: (v) => `Voucher #${v.idVoucher} je vytištěný a připravený?\n\nZákaznici odejde e-mail, že si ho může vyzvednout.`,
  done: (v) =>
    v.delivery === 'packeta'
      ? `Zásilka s voucherem #${v.idVoucher} je doručená / vyzvednutá?`
      : `Voucher #${v.idVoucher} jste předali zákaznici?\n\nPo vydání se při vrácení peněz vrací jen cena voucheru, bez doplatku.`,
  shipped: (v) => `Voucher #${v.idVoucher} je odeslaný Zásilkovnou?\n\nZákaznici odejde e-mail s číslem zásilky.`,
}

export const PaperQueueCard = () => {
  const [items, setItems] = useState<PaperVoucher[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [showDone, setShowDone] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setItems(await fetchPaperVouchers())
      setUpdatedAt(Date.now())
    } catch (e) {
      setError(errMsg(e, 'Tištěné vouchery se nepodařilo načíst'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const replace = (fresh: PaperVoucher) =>
    setItems((list) => (list || []).map((x) => (x.documentId === fresh.documentId ? fresh : x)))

  const run = async (v: PaperVoucher, fn: () => Promise<PaperVoucher | void>) => {
    setBusyId(v.documentId)
    setError('')
    try {
      const fresh = await fn()
      if (fresh) replace(fresh)
    } catch (e) {
      setError(errMsg(e, 'Akce se nepovedla'))
      if ((e as { code?: string })?.code === 'stale') await load()
    } finally {
      setBusyId('')
    }
  }

  const onAction = (v: PaperVoucher, action: FulfillmentAction, tracking?: string) => {
    const ask = CONFIRM[action]
    if (ask && !window.confirm(ask(v))) return
    void run(v, () => paperVoucherAction(v.documentId, action, tracking))
  }

  const onPrint = (v: PaperVoucher) => {
    // okno hned při kliknutí — po čekání na server by ho prohlížeč zablokoval
    const win = window.open('', '_blank')
    void run(v, () => openVoucherPrint(v.documentId, win))
  }

  const onMail = (v: PaperVoucher, kind: FulfillmentMailKind) => void run(v, () => resendPaperMail(v.documentId, kind))

  const all = items || []
  const openItems = all.filter((v) => OPEN.includes(v.status))
  const closed = all.filter((v) => !OPEN.includes(v.status))
  const visible = showDone ? [...openItems, ...closed] : openItems

  return (
    <section className={`${cardPadCls} max-w-3xl`} lang="cs" id="tistene-vouchery">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className={cardTitleCls}>
          Tištěné vouchery – k vyřízení{openItems.length ? ` (${openItems.length})` : ''}
        </h2>
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={updatedAt} lang="cs" />
      </div>
      <p className={`m-0 mb-2 ${hintCls}`}>
        Zaplacené tištěné vouchery z webu i ze salonu. Vytisknout na růžový papír → označit → připravit k
        vyzvednutí nebo odeslat Zásilkovnou. E-maily zákaznici odcházejí samy při kroku.
      </p>
      <PrintTips />
      {error && <p className="m-0 mb-2 text-[13px] font-semibold text-neg">{error}</p>}
      {items && openItems.length === 0 && <p className={`m-0 ${mutedCls}`}>Nic k vyřízení.</p>}
      {visible.length > 0 && (
        <ul className="list-none m-0 p-0">
          {visible.map((v) => (
            <Row key={v.documentId} v={v} busy={busyId === v.documentId} onAction={onAction} onPrint={onPrint} onMail={onMail} />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <button
          type="button"
          className={`mt-2 bg-transparent border-0 p-0 cursor-pointer underline ${mutedCls}`}
          onClick={() => setShowDone((x) => !x)}
        >
          {showDone ? 'Skrýt vyřízené' : `Ukázat vyřízené za 7 dní (${closed.length})`}
        </button>
      )}
    </section>
  )
}
