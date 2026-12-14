import { useState } from 'react'
import { btnDangerCls, btnNeutralCls, hintCls, inputCls, labelCls } from '../../../../../ui/kit'
import { fmtCsDate } from '../../../../../utils/date'
import {
  bookingsOf,
  eraseStaff,
  fetchLeavePreview,
  leaveStaff,
  rateText,
  type BookingRef,
  type LeavePreview,
  type StaffCard,
} from '../../fetch/staff'
import { ConflictList } from '../timeoff/ConflictList'
import { ErrorLine, OkLine, SectionCard } from './ui'

const BLOCKER_TEXT: Record<string, string> = {
  staff_left: 'Zaměstnanec už ukončil práci.',
  self_leave: 'Sám sobě ukončit práci nelze.',
  owner_account: 'Účet majitele se z karty nemění.',
  future_bookings: 'Existují budoucí rezervace — nejdřív je přesuňte k jiným masterům.',
}

// «Завершить работу» (работающим) и «Стереть личные данные» (ушедшим через 3 года).
// Удаления карточки нет вовсе — на ней вся зарплатная история.
export function LeaveSection({ card, onCard }: { card: StaffCard; onCard: (c: StaffCard) => void }) {
  return card.left ? <EraseBlock card={card} onCard={onCard} /> : <LeaveBlock card={card} onCard={onCard} />
}

function LeaveBlock({ card, onCard }: { card: StaffCard; onCard: (c: StaffCard) => void }) {
  const [preview, setPreview] = useState<LeavePreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [leftAt, setLeftAt] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bookings, setBookings] = useState<BookingRef[]>([])

  const openPreview = async () => {
    setLoading(true)
    setError(null)
    try {
      const p = await fetchLeavePreview(card.documentId)
      setPreview(p)
      setLeftAt(p.today)
      setBookings(p.bookings)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const blockers = preview ? preview.blockers : []
  const canLeave = !!preview && !blockers.length && !!leftAt && leftAt <= preview.today && !saving

  const submit = async () => {
    if (!preview || !canLeave) return
    if (!window.confirm(`Ukončit práci „${card.name}“ k ${fmtCsDate(leftAt)}? Přihlášení do administrace se vypne a sazby se uzavřou.`)) return
    setSaving(true)
    setError(null)
    try {
      const res = await leaveStaff(card.documentId, leftAt, card.updatedAt)
      onCard(res)
    } catch (e) {
      setError((e as Error).message)
      const rows = bookingsOf(e)
      if (rows.length) setBookings(rows)
    } finally {
      setSaving(false)
    }
  }

  return (
    <SectionCard title="Ukončit práci" testId="staff-leave">
      {!preview ? (
        <div className="flex items-center gap-3 flex-wrap">
          <button type="button" className={btnDangerCls} onClick={openPreview} disabled={loading || card.self}>
            {loading ? 'Kontroluji…' : 'Ukončit práci…'}
          </button>
          <span className={hintCls}>
            {card.self
              ? 'Sám sobě ukončit práci nelze.'
              : 'Nejdřív ukážeme, co se změní. Karta a celá mzdová historie zůstanou.'}
          </span>
        </div>
      ) : (
        <div data-testid="staff-leave-preview">
          <ul className="m-0 pl-[18px] grid gap-1 text-[13px] font-medium text-ink-body">
            <li>Karta bude neaktivní; master zmizí z kalendáře i z webu.</li>
            <li>
              {preview.account
                ? preview.account.isActive
                  ? 'Přihlášení do administrace se vypne — aktuální relace ihned skončí.'
                  : 'Přihlášení do administrace už je vypnuté.'
                : 'Účet neexistuje.'}
            </li>
            <li>
              {preview.openRates.length
                ? `Datem odchodu se uzavřou: ${preview.openRates.map(rateText).join(', ')}.`
                : 'Žádné otevřené sazby.'}
            </li>
            <li>
              {preview.planBlocks
                ? `Zruší se budoucí bloky plánu směn: ${preview.planBlocks}.`
                : 'Žádné budoucí bloky plánu směn.'}
            </li>
          </ul>
          <ConflictList rows={bookings} title={`Budoucí rezervace (${bookings.length}) — přesuňte je k jiným masterům:`} />
          {blockers
            .filter((b) => b !== 'future_bookings')
            .map((b) => (
              <div key={b} className="mt-2 text-[12.5px] font-semibold text-neg">
                {BLOCKER_TEXT[b] ?? b}
              </div>
            ))}
          <label className="block mt-3 max-w-[220px]">
            <span className={labelCls}>Poslední pracovní den</span>
            <input
              name="leftAt"
              type="date"
              className={`${inputCls} w-full`}
              value={leftAt}
              max={preview.today}
              min={preview.hiredAt ?? undefined}
              onChange={(e) => setLeftAt(e.target.value)}
            />
          </label>
          <div className={`mt-1 ${hintCls}`}>Nejpozději dnešní den — ukončujte v poslední den nebo později.</div>
          <ErrorLine text={error} />
          <div className="mt-4 flex gap-2">
            <button type="button" className={btnDangerCls} onClick={submit} disabled={!canLeave}>
              {saving ? 'Ukládám…' : 'Ukončit práci'}
            </button>
            <button type="button" className={btnNeutralCls} onClick={() => setPreview(null)} disabled={saving}>
              Zrušit
            </button>
            <button type="button" className={btnNeutralCls} onClick={openPreview} disabled={saving || loading}>
              Zkontrolovat znovu
            </button>
          </div>
        </div>
      )}
      {!preview && <ErrorLine text={error} />}
    </SectionCard>
  )
}

function EraseBlock({ card, onCard }: { card: StaffCard; onCard: (c: StaffCard) => void }) {
  const [open, setOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const e = card.erase

  const submit = async () => {
    if (saving || !confirmName.trim()) return
    setSaving(true)
    setError(null)
    try {
      const res = await eraseStaff(card.documentId, confirmName, card.updatedAt)
      onCard(res)
      setOpen(false)
      setOk(
        `Vymazáno: osobní údaje, dokumentů ${res.erased.documents}, poznámek ${res.erased.notes}.`,
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <SectionCard title="Osobní údaje po odchodu" testId="staff-erase">
      {e?.erasedAt ? (
        <div className="text-[13px] font-semibold text-ink-soft">Osobní údaje vymazány {fmtCsDate(e.erasedAt.slice(0, 10))}.</div>
      ) : !card.leftAt ? (
        <div className={hintCls}>Datum odchodu není uvedeno — lhůta pro výmaz se nepočítá. Doplňte ho v sekci „Základní údaje“.</div>
      ) : !e?.due ? (
        <div className={hintCls}>
          Osobní údaje, skeny a poznámky bude možné vymazat od {fmtCsDate(e?.dueAt)} (3 roky po odchodu).
        </div>
      ) : !open ? (
        <div className="flex items-center gap-3 flex-wrap">
          <button type="button" className={btnDangerCls} onClick={() => setOpen(true)}>
            Vymazat osobní údaje…
          </button>
          <span className={hintCls}>Od odchodu uplynuly 3 roky. Jméno, pozice, data a mzdová historie zůstanou.</span>
        </div>
      ) : (
        <div>
          <div className="text-[13px] font-semibold text-ink-body">
            Bez možnosti obnovení se vymažou: osobní údaje, bankovní účet a nouzový kontakt, všechny skeny, poznámky.
          </div>
          <label className="block mt-3 max-w-[360px]">
            <span className={labelCls}>Pro potvrzení zadejte jméno: {card.name}</span>
            <input name="confirmName" className={`${inputCls} w-full`} value={confirmName} onChange={(ev) => setConfirmName(ev.target.value)} />
          </label>
          <ErrorLine text={error} />
          <div className="mt-3 flex gap-2">
            <button type="button" className={btnDangerCls} onClick={submit} disabled={saving || !confirmName.trim()}>
              {saving ? 'Mažu…' : 'Vymazat'}
            </button>
            <button type="button" className={btnNeutralCls} onClick={() => setOpen(false)} disabled={saving}>
              Zrušit
            </button>
          </div>
        </div>
      )}
      <OkLine text={ok} />
    </SectionCard>
  )
}
