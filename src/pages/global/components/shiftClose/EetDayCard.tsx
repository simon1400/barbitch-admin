// EET 2.0 na „Uzavření směny“: jen když za den něco chybí nebo se neodeslalo. Uzavření neblokuje.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useAppContext } from '../../../../context/useAppContext'
import { fetchEetSummary, type EetSummary } from '../../eet/fetch'

export function EetDayCard({ date }: { date: string }) {
  const { userRole } = useAppContext()
  const [state, setState] = useState<{ date: string; data: EetSummary | null; failed: boolean } | null>(null)

  useEffect(() => {
    let stale = false
    fetchEetSummary(date)
      .then((data) => !stale && setState({ date, data, failed: false }))
      .catch(() => !stale && setState({ date, data: null, failed: true }))
    return () => {
      stale = true
    }
  }, [date])

  if (!state || state.date !== date) return null
  const box = 'rounded-xl border border-warn-line bg-warn-bg px-5 py-4 mb-3.5 text-[13px] font-semibold text-ink-body'
  if (state.failed) {
    return (
      <div className={box} data-eet-day="failed">
        Stav EET se nepodařilo načíst.
      </div>
    )
  }
  const s = state.data
  if (!s?.enabled) return null
  const parts = [
    s.pending ? `čeká na odeslání: ${s.pending}` : '',
    s.rejected ? `odmítnuto: ${s.rejected}` : '',
    s.missing ? `chybí v EET: ${s.missing}` : '',
    s.mismatch ? `nesedí částka: ${s.mismatch}` : '',
  ].filter(Boolean)
  if (!parts.length) return null
  return (
    <div className={box} data-eet-day="warn">
      <p className="m-0 text-[14px] font-extrabold text-ink">EET: tržby tohoto dne nejsou v pořádku</p>
      <p className="m-0 mt-1">{parts.join(' · ')}</p>
      {userRole === 'owner' ? (
        <Link to={`/global/eet?date=${date}`} className="text-brand-dark">
          Otevřít EET →
        </Link>
      ) : (
        <p className="m-0 mt-1">Dejte vědět majiteli.</p>
      )}
    </div>
  )
}
