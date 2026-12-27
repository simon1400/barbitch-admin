// Platby dárkových voucherů kartou (Comgate, s275): kdo kdy objednal a zaplatil,
// zda odešel e-mail s PDF, a pro majitele „Vrátit peníze“ (jen nevyužitý voucher).
import type { CardPayment, CardPaymentStatus } from './fetch'

import { useCallback, useEffect, useState } from 'react'

import { RefreshButton } from '../../components/RefreshButton'
import { useAppContext } from '../../context/useAppContext'
import { errMsg } from '../../lib/errMsg'
import {
  badgeMutedCls,
  badgeNegCls,
  badgePosCls,
  badgeWarnCls,
  btnDangerCls,
  btnNeutralCls,
  cardPadCls,
  cardTitleCls,
  hintCls,
  mutedCls,
} from '../../ui/kit'
import {
  canResendPdf,
  CARD_STATUS_LABEL,
  DELIVERY_LABEL,
  fetchCardPayments,
  FULFILLMENT_LABEL,
  refundCardPayment,
  resendVoucherPdf,
} from './fetch'

const STATUS_BADGE: Record<CardPaymentStatus, string> = {
  pending: badgeWarnCls,
  paid: badgePosCls,
  cancelled: badgeMutedCls,
  refunded: badgeNegCls,
}

const fmtWhen = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('cs-CZ', {
        timeZone: 'Europe/Prague',
        day: 'numeric',
        month: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''

const fmtKc = (n: number) => `${n.toLocaleString('cs-CZ')} Kč`

const Row = ({
  p,
  isOwner,
  busy,
  onRefund,
  onResend,
}: {
  p: CardPayment
  isOwner: boolean
  busy: boolean
  onRefund: (p: CardPayment) => void
  onResend: (p: CardPayment) => void
}) => (
  <li className="border-t border-line py-3 first:border-t-0 flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-extrabold text-ink">#{p.idVoucher}</span>
        <span className={STATUS_BADGE[p.status]}>{CARD_STATUS_LABEL[p.status]}</span>
        {p.test && <span className={badgeMutedCls}>TEST</span>}
        {p.voucherUsed && <span className={badgeMutedCls}>využit</span>}
        {p.delivery && p.delivery !== 'email' && (
          <span className={badgeMutedCls}>
            {DELIVERY_LABEL[p.delivery]}
            {p.fulfillmentStatus ? ` · ${FULFILLMENT_LABEL[p.fulfillmentStatus]}` : ''}
          </span>
        )}
      </div>
      <div className="text-[14px] font-semibold text-ink-body mt-1">
        {p.serviceName ? `${p.serviceName} · ` : ''}
        {fmtKc(p.price)}
        {p.surcharge ? ` + ${fmtKc(p.surcharge)} doplatek` : ''} · {p.buyerName ? `${p.buyerName} → ` : 'pro '}
        {p.forName}
      </div>
      <div className={`${mutedCls} mt-0.5 break-all`}>
        {p.email} · objednáno {fmtWhen(p.createdAt)}
        {p.paidAt ? ` · zaplaceno ${fmtWhen(p.paidAt)}` : ''}
        {p.refundedAt
          ? ` · vráceno ${p.refundAmount ? `${fmtKc(p.refundAmount)} ` : ''}${fmtWhen(p.refundedAt)}${p.refundedBy ? ` (${p.refundedBy})` : ''}`
          : ''}
      </div>
      {p.status === 'paid' && !p.mailSentAt && (
        <div className="text-[12.5px] font-semibold text-neg mt-1">
          {p.delivery && p.delivery !== 'email'
            ? `E-mail o zaplacení neodešel${p.mailError ? ` (${p.mailError})` : ''} — „Poslat znovu“ v bloku Tištěné vouchery.`
            : `E-mail s PDF neodešel${p.mailError ? ` (${p.mailError})` : ''} — klikněte na „Poslat e-mail znovu“.`}
        </div>
      )}
      {p.status === 'pending' && p.failReason?.startsWith('mismatch') && (
        <div className="text-[12.5px] font-semibold text-neg mt-1">
          Údaje u Comgate nesedí ({p.failReason.slice(10)}) — zkontrolujte platbu v portálu Comgate.
        </div>
      )}
      {p.status === 'cancelled' && p.failReason && (
        <div className={`${mutedCls} mt-0.5`}>
          {p.failReason === 'expired' ? 'Nezaplaceno do 24 h — zrušeno' : `Důvod: ${p.failReason}`}
        </div>
      )}
    </div>
    <div className="flex flex-wrap gap-2">
      {canResendPdf(p) && (
        <button type="button" className={btnNeutralCls} disabled={busy} onClick={() => onResend(p)}>
          Poslat e-mail znovu
        </button>
      )}
      {isOwner && p.canRefund && (
        <button type="button" className={btnDangerCls} disabled={busy} onClick={() => onRefund(p)}>
          Vrátit peníze
        </button>
      )}
    </div>
  </li>
)

export const CardPaymentsCard = () => {
  const { userRole } = useAppContext()
  const isOwner = userRole === 'owner'
  const [items, setItems] = useState<CardPayment[] | null>(null)
  const [configured, setConfigured] = useState(true)
  const [loading, setLoading] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState('')
  const [showAll, setShowAll] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetchCardPayments()
      setItems(res.items)
      setConfigured(res.configured)
      setUpdatedAt(Date.now())
    } catch (e) {
      setError(errMsg(e, 'Platby se nepodařilo načíst'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const refund = async (p: CardPayment) => {
    // s329: tištěný voucher po odeslání / vydání — vrací se jen nominál, doplatek propadá
    const amount = p.refundNow ?? p.total ?? p.price
    // s331: rozpad — voucher / tisk a obálka / doprava
    const split = p.surcharge
      ? `\n\nZaplaceno ${fmtKc(p.total ?? p.price)} = voucher ${fmtKc(p.price)} + tisk a obálka ${fmtKc(p.paperFee ?? p.surcharge)}` +
        (p.deliveryFee ? ` + doprava ${fmtKc(p.deliveryFee)}` : '') +
        '.'
      : ''
    const kept = p.surchargeKept
      ? `${split}\nVoucher už byl odeslán / předán — tisk a doprava (${fmtKc(p.surchargeKept)}) se nevrací, vrací se jen voucher.`
      : p.surcharge
        ? `${split}\nVrací se celá platba (voucher ještě nebyl odeslán / předán).`
        : ''
    const ok = window.confirm(
      `Vrátit ${fmtKc(amount)} za voucher #${p.idVoucher} (${p.buyerName || p.email})?${kept}\n\nPeníze odejdou zpět na kartu přes Comgate a voucher přestane platit. Nejde vzít zpět.`,
    )
    if (!ok) return
    setBusyId(p.id)
    setError('')
    setNotice('')
    try {
      await refundCardPayment(p.id, amount)
      await load()
    } catch (e) {
      setError(errMsg(e, 'Vrácení se nepovedlo'))
    } finally {
      setBusyId('')
    }
  }

  // Adresu jde opravit (překlep v objednávce); údaj u platby se tím nemění.
  const resend = async (p: CardPayment) => {
    const email = window.prompt(`Poslat PDF voucheru #${p.idVoucher} na adresu:`, p.email)?.trim()
    if (!email) return
    setBusyId(p.id)
    setError('')
    setNotice('')
    try {
      await resendVoucherPdf(p, email)
      await load()
      setNotice(`✓ E-mail s PDF voucheru #${p.idVoucher} odeslán na ${email}`)
    } catch (e) {
      setError(errMsg(e, 'E-mail se nepodařilo odeslat'))
    } finally {
      setBusyId('')
    }
  }

  // Bez rozbalení jen to podstatné: zaplacené, vrácené a čekající; nezaplacené pokusy schované.
  const visible = (items || []).filter((p) => showAll || p.status !== 'cancelled')
  const hidden = (items || []).length - visible.length

  return (
    <section className={`${cardPadCls} max-w-3xl`} lang="cs">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className={cardTitleCls}>Platby kartou (Comgate)</h2>
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={updatedAt} />
      </div>
      <p className={`m-0 mb-2 ${hintCls}`}>
        Objednávky z webu za 90 dní. Po zaplacení se voucher sám označí jako zaplacený a klientce
        odejde e-mail s PDF. Když nedorazí, pošlete ho znovu tlačítkem u platby.
      </p>
      {!configured && (
        <p className="m-0 mb-2 text-[13px] font-semibold text-warn">
          Comgate na serveru zatím není nastavený — objednávky kartou nejdou.
        </p>
      )}
      {error && <p className="m-0 mb-2 text-[13px] font-semibold text-neg">{error}</p>}
      {notice && <p className="m-0 mb-2 text-[13px] font-semibold text-pos">{notice}</p>}
      {items && visible.length === 0 && <p className={`m-0 ${mutedCls}`}>Zatím žádné platby.</p>}
      {visible.length > 0 && (
        <ul className="list-none m-0 p-0">
          {visible.map((p) => (
            <Row key={p.id} p={p} isOwner={isOwner} busy={busyId === p.id} onRefund={refund} onResend={resend} />
          ))}
        </ul>
      )}
      {(hidden > 0 || showAll) && (
        <button
          type="button"
          className={`mt-2 bg-transparent border-0 p-0 cursor-pointer underline ${mutedCls}`}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? 'Skrýt nezaplacené' : `Ukázat i nezaplacené (${hidden})`}
        </button>
      )}
    </section>
  )
}
