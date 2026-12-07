// Блок «Naplánované kampaně» (s323): отложенные рассылки api::scheduled-campaign.
// Создаются сидом в Strapi; здесь — список, «Zrušit» (только planned) и
// «Poslat test mně» (тестовое письмо на CAMPAIGN_PREVIEW_EMAIL + счёт получателей).
import { useCallback, useEffect, useState } from 'react'
import { RefreshButton } from '../../components/RefreshButton'
import { errMsg } from '../../lib/errMsg'
import {
  cancelScheduledCampaign,
  fetchScheduledCampaigns,
  testScheduledCampaign,
  type ScheduledCampaign,
  type ScheduledStatus,
  type SegmentCounts,
} from '../../lib/campaignApi'
import {
  badgeMutedCls,
  badgeNegCls,
  badgeNeutralCls,
  badgePosCls,
  badgeWarnCls,
  btnDangerCls,
  btnNeutralCls,
  cardTitleCls,
  formCardCls,
  hintCls,
} from '../../ui/kit'

const STATUS: Record<ScheduledStatus, { label: string; cls: string }> = {
  planned: { label: 'Naplánováno', cls: badgeNeutralCls },
  sending: { label: 'Odesílá se', cls: badgeWarnCls },
  sent: { label: 'Odesláno', cls: badgePosCls },
  cancelled: { label: 'Zrušeno', cls: badgeMutedCls },
  failed: { label: 'Neodesláno / zastaveno', cls: badgeNegCls },
}

const STOP_REASON: Record<string, string> = {
  missed: 'server ji nestihl o víc než 12 h — nic neodešlo',
  quota: 'došla kvóta Resend',
  timeout: 'nedokončeno do 36 h',
  errors: 'opakovaná chyba odeslání',
  segment_error: 'chyba výběru příjemců',
}

const when = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('cs-CZ', {
        timeZone: 'Europe/Prague',
        weekday: 'short',
        day: 'numeric',
        month: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso))
    : '—'

const czk = (n: number) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`

const excludedText = (c: SegmentCounts | null | undefined) => {
  if (!c) return ''
  const p: string[] = []
  if (c.futureBooking) p.push(`budoucí rezervace ${c.futureBooking}`)
  if (c.recentVisit) p.push(`návštěva < 21 dní ${c.recentVisit}`)
  if (c.noVisit) p.push(`bez návštěvy ${c.noVisit}`)
  if (c.optOut) p.push(`odhlášené ${c.optOut}`)
  if (c.blacklisted) p.push(`blacklist ${c.blacklisted}`)
  if (c.invalid) p.push(`neplatný e-mail ${c.invalid}`)
  return p.join(', ')
}

export const ScheduledCampaigns = () => {
  const [rows, setRows] = useState<ScheduledCampaign[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await fetchScheduledCampaigns())
    } catch (e) {
      setError(errMsg(e, 'Nepodařilo se načíst kampaně'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const onCancel = async (c: ScheduledCampaign) => {
    if (!window.confirm(`Zrušit kampaň „${c.name}“ (${when(c.sendAt)})? Znovu se sama nespustí.`)) return
    setBusy(c.documentId)
    setNote(null)
    try {
      await cancelScheduledCampaign(c.documentId)
      setNote(`Kampaň „${c.name}“ zrušena.`)
      await load()
    } catch (e) {
      setError(errMsg(e, 'Zrušení selhalo'))
    } finally {
      setBusy(null)
    }
  }

  const onTest = async (c: ScheduledCampaign) => {
    setBusy(c.documentId)
    setNote(null)
    setError(null)
    try {
      const p = await testScheduledCampaign(c.documentId)
      const test = p.test.sent
        ? `Test odešel na ${p.test.to}.`
        : `Test neodešel (${p.test.reason || 'chyba'}).`
      setNote(`„${c.name}“: příjemců teď ${p.counts.total}. ${test}`)
      await load()
    } catch (e) {
      setError(errMsg(e, 'Test se nepodařilo odeslat'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={`${formCardCls} max-w-4xl mb-5`}>
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2 className={cardTitleCls}>Naplánované kampaně</h2>
        <RefreshButton onClick={() => void load()} loading={loading} />
      </div>
      <p className={`m-0 mb-4 ${hintCls}`}>
        Odcházejí samy od uvedeného času po 200 e-mailech každých 10 minut (jen 10:00–13:50). Den předem
        přijde test na e-mail a počet příjemců do Telegramu.
      </p>

      {error && <div className="mb-3 p-3 rounded-lg border bg-neg-bg border-neg-line text-red-800 text-sm">{error}</div>}
      {note && <div className="mb-3 p-3 rounded-lg border bg-pos-bg border-pos-line text-green-800 text-sm">{note}</div>}
      {!loading && rows.length === 0 && !error && <p className={hintCls}>Žádné naplánované kampaně.</p>}

      <div className="flex flex-col gap-3">
        {rows.map((c) => {
          const st = STATUS[c.campaignStatus] || STATUS.planned
          const r = c.result
          const counts = r.segmentCounts || r.preview?.counts || null
          const started = c.campaignStatus !== 'planned' && c.campaignStatus !== 'cancelled'
          return (
            <div key={c.documentId} className="rounded-[10px] border border-line px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <div className="min-w-0">
                  <div className="font-extrabold text-ink text-[15px]">{c.name}</div>
                  <div className="text-[13px] text-ink-soft">
                    {when(c.sendAt)} · {c.segmentLabel}
                  </div>
                </div>
                <span className={st.cls}>{st.label}</span>
              </div>
              <div className="text-[13px] text-ink-body mt-1.5">
                Předmět: <strong>{c.subject}</strong>
              </div>

              <div className="text-[13px] text-ink-body mt-1.5">
                {started ? (
                  <>
                    Odesláno <strong>{r.sent}</strong>
                    {r.queued != null && <> z {r.queued}</>}
                    {r.failed > 0 && <> · chyba {r.failed}</>}
                    {r.skipped > 0 && <> · vyřazeno při odeslání {r.skipped}</>}
                    {r.stopReason && <> · {STOP_REASON[r.stopReason] || r.stopReason}</>}
                  </>
                ) : counts ? (
                  <>
                    Příjemců při posledním výpočtu: <strong>{counts.total}</strong>
                    {r.preview?.at && <span className="text-ink-soft"> ({when(r.preview.at)})</span>}
                  </>
                ) : (
                  <span className="text-ink-soft">Počet příjemců ukáže „Poslat test mně“.</span>
                )}
              </div>
              {counts && excludedText(counts) && (
                <div className="text-[12.5px] text-ink-soft mt-0.5">Vyřazeno: {excludedText(counts)}</div>
              )}

              {c.stats && (
                <div className="text-[13px] text-ink-body mt-1.5 flex flex-col gap-0.5">
                  <div>
                    Rezervace přes odkaz z e-mailu: <strong>{c.stats.byLink.count}</strong>
                    {c.stats.byLink.count > 0 && <> · {czk(c.stats.byLink.sum)}</>}
                  </div>
                  <div>
                    Příjemkyně, které se objednaly do 7 dní po e-mailu (jakkoli):{' '}
                    <strong>{c.stats.after7d.clients}</strong>
                    {c.stats.after7d.count > 0 && (
                      <>
                        {' '}
                        · rezervací {c.stats.after7d.count} · {czk(c.stats.after7d.sum)}
                      </>
                    )}
                    {!c.stats.windowClosed && <span className="text-ink-soft"> (7 dní ještě neuběhlo)</span>}
                  </div>
                </div>
              )}

              {c.campaignStatus === 'planned' && (
                <div className="flex flex-wrap gap-2 mt-3">
                  <button
                    type="button"
                    className={btnNeutralCls}
                    disabled={busy !== null}
                    onClick={() => void onTest(c)}
                  >
                    {busy === c.documentId ? 'Počítám…' : 'Poslat test mně'}
                  </button>
                  <button
                    type="button"
                    className={btnDangerCls}
                    disabled={busy !== null}
                    onClick={() => void onCancel(c)}
                  >
                    Zrušit
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
