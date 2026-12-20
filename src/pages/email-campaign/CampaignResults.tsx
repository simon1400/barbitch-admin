// Вкладка «Výsledky» на странице «Email kampaň» (s326, просьба владельца):
// по каждой отправленной отложенной кампании — плитки и таблица броней, которые
// попали в цифры (по ссылке из письма и/или от получательниц в течение 7 дней):
// кто, к кому, на когда, сколько. Данные — та же ручка owner-only
// GET /api/campaign/scheduled (stats.items).
// s351: рядом плитки с покупками ваучеров (stats.vouchers) — штуки и номинал.
import { useCallback, useEffect, useState } from 'react'
import { RefreshButton } from '../../components/RefreshButton'
import { errMsg } from '../../lib/errMsg'
import { fetchScheduledCampaigns, type ScheduledCampaign } from '../../lib/campaignApi'
import {
  badgeNeutralCls,
  badgePosCls,
  cardTitleCls,
  colHeadCls,
  formCardCls,
  hintCls,
  tileCls,
  tileLabelCls,
  tileSubCls,
  tileValueCls,
} from '../../ui/kit'
import { czk, when } from './format'

const BOOKING_STATUS: Record<string, string> = {
  active: 'naplánováno',
  checkedOut: 'proběhla',
  noshow: 'nepřišla',
}

const th = `${colHeadCls} text-left font-bold px-2.5 py-2 whitespace-nowrap`
const td = 'px-2.5 py-2 align-top'

function CampaignCard({ c }: { c: ScheduledCampaign }) {
  const s = c.stats
  if (!s) return null
  const items = s.items || []
  return (
    <div className={`${formCardCls} mb-4`}>
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-1">
        <h3 className={cardTitleCls}>{c.name}</h3>
        <span className={hintCls}>odesláno {when(c.sentAt)}</span>
      </div>
      <div className={`${hintCls} mb-3`}>Předmět: {c.subject}</div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 mb-4">
        <div className={tileCls}>
          <div className={tileLabelCls}>Odesláno</div>
          <div className={tileValueCls}>{c.result.sent}</div>
          <div className={tileSubCls}>
            z {c.result.queued ?? c.result.sent}
            {c.result.failed > 0 && ` · chyba ${c.result.failed}`}
          </div>
        </div>
        <div className={tileCls}>
          <div className={tileLabelCls}>Přes odkaz z e-mailu</div>
          <div className={tileValueCls}>{s.byLink.count}</div>
          <div className={tileSubCls}>{czk(s.byLink.sum)}</div>
        </div>
        <div className={tileCls}>
          <div className={tileLabelCls}>Objednaly se do 7 dní</div>
          <div className={tileValueCls}>{s.after7d.clients}</div>
          <div className={tileSubCls}>
            rezervací {s.after7d.count} · {czk(s.after7d.sum)}
          </div>
        </div>
        {s.vouchers && (
          <>
            <div className={tileCls} data-testid="campaign-vouchers-link">
              <div className={tileLabelCls}>Vouchery přes odkaz z e-mailu</div>
              <div className={tileValueCls}>{s.vouchers.byLink.count}</div>
              <div className={tileSubCls}>{czk(s.vouchers.byLink.sum)}</div>
            </div>
            <div className={tileCls} data-testid="campaign-vouchers-after">
              <div className={tileLabelCls}>Vouchery — příjemkyně do 7 dní</div>
              <div className={tileValueCls}>{s.vouchers.after7d.count}</div>
              <div className={tileSubCls}>{czk(s.vouchers.after7d.sum)}</div>
            </div>
          </>
        )}
        <div className={tileCls}>
          <div className={tileLabelCls}>Okno 7 dní</div>
          <div className={tileValueCls}>{s.windowClosed ? 'uzavřeno' : 'běží'}</div>
          <div className={tileSubCls}>{s.windowClosed ? 'čísla jsou konečná' : 'čísla ještě porostou'}</div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className={hintCls}>Zatím žádná rezervace.</div>
      ) : (
        <div className="overflow-x-auto -mx-2">
          <table className="w-full border-collapse text-[13.5px] text-ink-body" data-testid="campaign-results-table">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Klientka</th>
                <th className={th}>Mistr</th>
                <th className={th}>Termín</th>
                <th className={th}>Služby</th>
                <th className={`${th} text-right`}>Částka</th>
                <th className={th}>Cesta</th>
                <th className={th}>Objednáno</th>
                <th className={th}>Stav</th>
              </tr>
            </thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.documentId} className="border-b border-line last:border-b-0">
                  <td className={`${td} font-bold text-ink whitespace-nowrap`}>{b.clientName || 'bez jména'}</td>
                  <td className={`${td} whitespace-nowrap`}>{b.employeeName || '—'}</td>
                  <td className={`${td} whitespace-nowrap`}>{b.startsAt ? when(b.startsAt) : b.date || '—'}</td>
                  <td className={td}>{b.services.join(', ') || '—'}</td>
                  <td className={`${td} text-right whitespace-nowrap`}>{czk(b.totalPrice)}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <span className={b.byLink ? badgePosCls : badgeNeutralCls}>
                      {b.byLink ? 'přes odkaz' : 'jinou cestou'}
                    </span>
                    {b.byLink && !b.recipient && (
                      <div className={`${hintCls} mt-0.5`}>není mezi adresáty (jiný e-mail nebo přeposláno)</div>
                    )}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>
                    {when(b.createdAt)}
                    <div className={hintCls}>{b.createdByName ? `zapsal(a) ${b.createdByName}` : 'online'}</div>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{BOOKING_STATUS[b.status] || b.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function CampaignResults() {
  const [rows, setRows] = useState<ScheduledCampaign[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await fetchScheduledCampaigns())
      setUpdatedAt(Date.now())
    } catch (e) {
      setError(errMsg(e, 'Nepodařilo se načíst výsledky'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // новые рассылки сверху
  const started = rows
    .filter((c) => c.stats)
    .sort((a, b) => new Date(b.sentAt || 0).getTime() - new Date(a.sentAt || 0).getTime())

  return (
    <div data-testid="campaign-results">
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className={`m-0 ${hintCls}`}>
          Rezervace přes odkaz z e-mailu a rezervace příjemkyň do 7 dní po odeslání (jakkoli). Zrušené se nepočítají.
          Vouchery: „přes odkaz“ — poslední vstup na web byl z odkazu v e-mailu; „příjemkyně“ — koupila adresátka
          (podle e-mailu kupující, i v salonu). Částka = hodnota voucheru bez doplatku za tisk a dopravu.
        </p>
        <RefreshButton onClick={() => void load()} loading={loading} updatedAt={updatedAt} />
      </div>
      {error && <div className="text-neg text-[13px] mb-3">{error}</div>}
      {!loading && !error && started.length === 0 && (
        <div className={hintCls}>Zatím nebyla odeslána žádná naplánovaná kampaň.</div>
      )}
      {started.map((c) => (
        <CampaignCard key={c.documentId} c={c} />
      ))}
    </div>
  )
}
