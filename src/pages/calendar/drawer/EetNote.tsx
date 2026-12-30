// EET 2.0 v uzavření návštěvy: stav odeslané tržby a „Do EET půjde: X Kč“ ještě před uložením.
import { EET_REASON, EET_STATUS_LABEL, type EetAmounts, type EetReceipt, type EetReceiptStatus } from '../../../lib/eet'
import { kc2 } from '../../../utils/money'

const STATUS_CLS: Record<EetReceiptStatus, string> = {
  sent: 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-300',
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  rejected: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300',
  skipped: 'bg-gray-200 text-gray-700 dark:bg-[#3a3a38] dark:text-gray-300',
}

/** Uzavřená návštěva: značka stavu. */
export const EetStatusLine = ({ receipt }: { receipt: EetReceipt | null }) => (
  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]" data-eet-status={receipt?.status ?? 'none'}>
    {receipt ? (
      <>
        <span className={`rounded px-1.5 py-0.5 font-semibold ${STATUS_CLS[receipt.status]}`} title={receipt.pok ?? undefined}>
          {EET_STATUS_LABEL[receipt.status]}
        </span>
        <span className="text-gray-600 dark:text-gray-400">{kc2(receipt.celkKc)}</span>
      </>
    ) : (
      <span className="text-gray-500 dark:text-gray-400">Do EET neodesláno</span>
    )}
  </div>
)

/** Formulář: co odejde do finanční správy, až se uloží. */
export const EetFormNote = ({
  next,
  receipt,
  manual,
  onManual,
}: {
  /** null — částky ještě nejsou vyplněné */
  next: EetAmounts | null
  /** platná tržba upravované návštěvy */
  receipt: EetReceipt | null
  manual: boolean
  onManual: (v: boolean) => void
}) => {
  const inEet = receipt?.status === 'sent' || receipt?.status === 'pending'
  const changed = inEet && next && (next.celkKc !== receipt.celkKc || next.cerpKc !== (receipt.cerpKc ?? 0))
  const amount = next && (next.reason ? `nic (${EET_REASON[next.reason]})` : kc2(next.celkKc))

  return (
    <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-[#252523] dark:text-gray-400" data-eet-note>
      {inEet ? (
        changed ? (
          <span className="font-semibold text-amber-800 dark:text-amber-300" data-eet-change>
            Změna částky půjde do finanční správy: storno −{kc2(receipt.celkKc)}
            {next.reason ? '' : ` a nová tržba ${kc2(next.celkKc)}`}.
          </span>
        ) : (
          <>V EET už je {kc2(receipt.celkKc)} — beze změny.</>
        )
      ) : manual ? (
        <>Do EET se nic neodešle.</>
      ) : (
        <>
          Do EET půjde: <b className="text-gray-800 dark:text-gray-200">{amount ?? '—'}</b>
          {next && next.cerpKc > 0 && ` (z toho voucher ${kc2(next.cerpKc)})`}
        </>
      )}
      {!inEet && !next?.reason && (
        <label className="mt-1.5 flex items-center gap-2">
          <input
            type="checkbox"
            checked={manual}
            onChange={(e) => onManual(e.target.checked)}
            className="accent-primary"
            data-eet-manual
          />
          Už evidováno ručně v MOJE eet
        </label>
      )}
      {!inEet && manual && receipt && next && next.celkKc !== receipt.celkKc && (
        <p className="m-0 mt-1 font-semibold text-amber-800 dark:text-amber-300">Opravte částku i v MOJE eet.</p>
      )}
    </div>
  )
}
