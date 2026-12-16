// s329/s331: «Tištěné vouchery – k vyřízení» — zaplacené tištěné vouchery (web i salon): vytisknout →
// označit → připraveno (e-mail) / odesláno poštou nebo do AlzaBoxu (e-mail) → vydáno / doručeno.
// Číslo zásilky povinné u doporučeného psaní, u AlzaBoxu nepovinné, obyčejné psaní ho nemá; obyčejné psaní,
// které nedorazilo: „Nedorazilo – poslat znovu“ (zpět do „vytištěno“, zápis do historie).
// Kroky jdou na server podmíněně: dvojí kliknutí = jeden přechod a jeden e-mail.
import type { FulfillmentAction, FulfillmentMailKind, FulfillmentStatus, PaperHistoryEntry, PaperVoucher } from './fetch'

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
  isPostal,
  isShipped,
  isTracked,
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
  shipped: '„odesláno“',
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
  if (isShipped(v.delivery) && ['shipped', 'done'].includes(v.status) && v.shippedAt && !v.shippedMailSentAt) return 'shipped'
  return null
}

/** Údaje pro aplikaci Alza (Pošli to AlzaBoxem) — jeden blok ke zkopírování. */
const alzaboxText = (v: PaperVoucher) =>
  [
    `AlzaBox: ${v.pickupPointLine || ''}`,
    `Příjemce: ${v.recipientName || ''}`,
    `Telefon: ${v.phone || ''}`,
    `E-mail: ${v.email || ''}`,
  ].join('\n')

/** Adresa na obálku — jeden blok ke zkopírování. */
const postText = (v: PaperVoucher) =>
  [v.recipientName || '', v.address?.street || '', `${v.address?.zip || ''} ${v.address?.city || ''}`.trim()].join('\n')

const POST_TIP: Record<string, string> = {
  post: 'Obyčejné psaní: obálka DL se známkou A, do schránky nebo na poštu. Číslo zásilky není.',
  post_registered: 'Doporučené psaní: podat na poště (prioritně), podací číslo z lístku vepište níže.',
}

const ACTION_LABEL: Record<PaperHistoryEntry['action'], string> = {
  printed: 'vytištěno',
  ready: 'připraveno',
  shipped: 'odesláno',
  done: 'vyřízeno',
  resend: 'nedorazilo – poslat znovu',
  tracking: 'doplněno číslo zásilky',
}

const stamp = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()}.${d.getMonth() + 1}. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const History = ({ items }: { items: PaperHistoryEntry[] }) => (
  <details className="mt-1">
    <summary className={`cursor-pointer ${mutedCls}`}>Historie ({items.length})</summary>
    <ul className={`m-0 mt-1 pl-5 ${hintCls}`}>
      {items.map((h, i) => (
        <li key={i}>
          {stamp(h.at)} · {ACTION_LABEL[h.action] || h.action} · {h.by}
          {h.tracking ? ` · ${h.tracking}` : ''}
          {h.note ? ` — ${h.note}` : ''}
        </li>
      ))}
    </ul>
  </details>
)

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
  onAction: (v: PaperVoucher, action: FulfillmentAction, tracking?: string, note?: string) => void
  onPrint: (v: PaperVoucher) => void
  onMail: (v: PaperVoucher, kind: FulfillmentMailKind, tracking?: string) => void
}) => {
  const [tracking, setTracking] = useState('')
  // s347: číslo zásilky k e-mailu „odesláno“, který neodešel („Odesláno“ kliknuto dřív, než bylo číslo)
  const [mailTracking, setMailTracking] = useState(v.trackingNumber || '')
  const [copied, setCopied] = useState(false)
  const open = OPEN.includes(v.status)
  const wait = daysSince(v.datePay)
  const mail = missingMail(v)

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Zkopírujte údaje:', text)
    }
  }
  const postal = isPostal(v.delivery)
  const tracked = isTracked(v.delivery)
  const mailWithTracking = mail === 'shipped' && (tracked || v.delivery === 'alzabox')
  const resend = () => {
    const note = window.prompt(
      `Obyčejné psaní s voucherem #${v.idVoucher} nedorazilo?\n\nZakázka se vrátí do „vytištěno“ — vytiskněte voucher znovu a pošlete ho (zdarma). Při dalším „Odesláno“ odejde zákaznici nový e-mail.\n\nPoznámka do historie (nepovinné):`,
      '',
    )
    if (note === null) return
    onAction(v, 'resend', undefined, note)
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
        {v.surcharge ? ` + ${kc(v.surcharge)}` : ''} · {v.buyerName ? `${v.buyerName} → ` : 'pro '}
        <b>{v.forName}</b>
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

      {v.delivery === 'alzabox' && open && (
        <div className="mt-2 p-3 rounded-lg bg-surface-tile text-[13px] leading-[1.5] text-ink-body">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 whitespace-pre-line break-words">{alzaboxText(v)}</div>
            <button type="button" className={btnNeutralCls} onClick={() => void copy(alzaboxText(v))}>
              {copied ? '✓ Zkopírováno' : 'Kopírovat'}
            </button>
          </div>
          <p className={`m-0 mt-1 ${hintCls}`}>
            Obálku pošlete v aplikaci Alza (Pošli to AlzaBoxem) do tohoto boxu. Číslo zásilky můžete vepsat níže — nepovinné.
          </p>
        </div>
      )}

      {postal && open && (
        <div className="mt-2 p-3 rounded-lg bg-surface-tile text-[13px] leading-[1.5] text-ink-body">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 whitespace-pre-line break-words font-semibold">{postText(v)}</div>
            <button type="button" className={btnNeutralCls} onClick={() => void copy(postText(v))}>
              {copied ? '✓ Zkopírováno' : 'Kopírovat adresu'}
            </button>
          </div>
          <p className={`m-0 mt-1 ${hintCls}`}>{POST_TIP[v.delivery]}</p>
        </div>
      )}

      {mail && (
        <div className="text-[12.5px] font-semibold text-neg mt-1.5 flex flex-wrap items-center gap-2">
          <span>
            E-mail {MAIL_LABEL[mail]} neodešel{v.mailError ? ` (${v.mailError})` : ''}.
          </span>
          {mailWithTracking && (
            <input
              value={mailTracking}
              onChange={(e) => setMailTracking(e.target.value)}
              placeholder={v.delivery === 'post_registered' ? 'Podací číslo (RR …CZ)' : 'Číslo zásilky (nepovinné)'}
              aria-label={v.delivery === 'post_registered' ? 'Podací číslo' : 'Číslo zásilky'}
              className={`${inputCls} !w-[190px]`}
            />
          )}
          <button
            type="button"
            className={btnNeutralCls}
            disabled={busy || (mailWithTracking && tracked && mailTracking.trim().length < 6)}
            onClick={() => onMail(v, mail, mailWithTracking && mailTracking.trim() ? mailTracking : undefined)}
          >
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
          {isShipped(v.delivery) && (v.status === 'new' || v.status === 'printed') && (
            <>
              {(tracked || v.delivery === 'alzabox') && (
                <input
                  value={tracking}
                  onChange={(e) => setTracking(e.target.value)}
                  placeholder={v.delivery === 'post_registered' ? 'Podací číslo (RR …CZ)' : 'Číslo zásilky (nepovinné)'}
                  aria-label={v.delivery === 'post_registered' ? 'Podací číslo' : 'Číslo zásilky'}
                  className={`${inputCls} !w-[190px]`}
                />
              )}
              <button
                type="button"
                className={btnPinkCls}
                disabled={busy || (tracked && tracking.trim().length < 6)}
                onClick={() => onAction(v, 'shipped', tracked || tracking.trim() ? tracking : undefined)}
              >
                Odesláno – poslat e-mail
              </button>
            </>
          )}
          {isShipped(v.delivery) && v.status === 'shipped' && (
            <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => onAction(v, 'done')}>
              Doručeno
            </button>
          )}
        </div>
      )}
      {v.delivery === 'post' && (v.status === 'shipped' || v.status === 'done') && (
        <div className="mt-2">
          <button type="button" className={btnNeutralCls} disabled={busy} onClick={resend}>
            Nedorazilo – poslat znovu
          </button>
        </div>
      )}
      {(v.history?.length ?? 0) > 0 && <History items={v.history!} />}
    </li>
  )
}

const CONFIRM: Partial<Record<FulfillmentAction, (v: PaperVoucher) => string>> = {
  ready: (v) => `Voucher #${v.idVoucher} je vytištěný a připravený?\n\nZákaznici odejde e-mail, že si ho může vyzvednout.`,
  done: (v) =>
    isShipped(v.delivery)
      ? `Zásilka s voucherem #${v.idVoucher} je doručená / vyzvednutá?`
      : `Voucher #${v.idVoucher} jste předali zákaznici?\n\nPo vydání se při vrácení peněz vrací jen cena voucheru, bez doplatku.`,
  shipped: (v) =>
    v.delivery === 'alzabox'
      ? `Voucher #${v.idVoucher} je odeslaný do AlzaBoxu?\n\nZákaznici odejde e-mail, že je na cestě (kód k vyzvednutí jí pošle Alza).`
      : v.delivery === 'post_registered'
        ? `Voucher #${v.idVoucher} je podaný na poště doporučeně?\n\nZákaznici odejde e-mail s podacím číslem.`
        : `Voucher #${v.idVoucher} je odeslaný obyčejným psaním?\n\nZákaznici odejde e-mail, že je na cestě.`,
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

  const onAction = (v: PaperVoucher, action: FulfillmentAction, tracking?: string, note?: string) => {
    const ask = CONFIRM[action]
    if (ask && !window.confirm(ask(v))) return
    void run(v, () => paperVoucherAction(v.documentId, action, tracking, note))
  }

  const onPrint = (v: PaperVoucher) => {
    // okno hned při kliknutí — po čekání na server by ho prohlížeč zablokoval
    const win = window.open('', '_blank')
    void run(v, () => openVoucherPrint(v.documentId, win))
  }

  const onMail = (v: PaperVoucher, kind: FulfillmentMailKind, tracking?: string) =>
    void run(v, () => resendPaperMail(v.documentId, kind, tracking))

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
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={updatedAt} />
      </div>
      <p className={`m-0 mb-2 ${hintCls}`}>
        Zaplacené tištěné vouchery z webu i ze salonu. Vytisknout na růžový papír → označit → připravit k
        vyzvednutí, nebo odeslat poštou / do AlzaBoxu. E-maily zákaznici odcházejí samy při kroku.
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
