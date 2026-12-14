// Откуда взят расход: свежесть Google и Meta, ручной ввод на случай сбоя.
import { useState } from 'react'

import { badgeFaintCls, badgeNegCls, badgePosCls, badgeWarnCls, btnDangerCls, btnNeutralCls, btnPinkCls, cardCls, cardTitleCls, hintCls, inputCls, labelCls, mutedCls, pillCls, selectCls } from '../../../../ui/kit'
import { fmtCsDate, todayYmd, ymdPrague } from '../../../../utils/date'
import { kc } from '../../../../utils/money'
import { addAdSpend, deleteAdSpend, syncMetaSpend, type AdEconomics, type AdPlatform } from '../fetch/adEconomics'
import { PLATFORM_LABEL } from './shared'

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Nepovedlo se, zkuste to znovu')

export function SpendCard({ data, onChanged }: { data: AdEconomics; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [platform, setPlatform] = useState<AdPlatform>('google')
  const [from, setFrom] = useState(todayYmd())
  const [to, setTo] = useState('')
  const [campaignId, setCampaignId] = useState('')
  const [name, setName] = useState('')
  const [sumKc, setSumKc] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setErr(null)
    try {
      await fn()
      await onChanged()
      return true
    } catch (e) {
      setErr(errText(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  const save = async () => {
    const campaign = data.known.google.find((g) => g.id === campaignId)
    const ok = await run('save', () =>
      addAdSpend({ platform, from, to: to || from, sumKc, ...(platform === 'google' ? { campaignId, name: campaign?.name } : { name }) }),
    )
    if (ok) {
      setSumKc('')
      setOpen(false)
    }
  }

  const ready = Boolean(from && sumKc.trim() && (platform === 'google' ? campaignId : name.trim()))

  return (
    <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="spend">
      <h2 className={`${cardTitleCls} mb-3`}>Odkud jsou výdaje</h2>
      <div className="flex flex-col gap-2.5 mb-3">
        {(['google', 'meta'] as const).map((p) => {
          const f = data.freshness[p]
          return (
            <div key={p} className="flex items-start justify-between gap-3" data-freshness={p}>
              <div className="min-w-0 text-[13px] font-semibold text-ink-body">
                <b className="text-ink">{PLATFORM_LABEL[p]}</b>{' '}
                {f.lastDay ? `data do ${fmtCsDate(f.lastDay)}` : 'výdaje zatím nejsou'}
                {f.loadedAt && <span className={mutedCls}> · načteno {fmtCsDate(ymdPrague(f.loadedAt))}</span>}
                {f.error && <div className="text-neg break-words">{f.error}</div>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {f.error ? (
                  <span className={badgeNegCls}>chyba</span>
                ) : !f.connected ? (
                  <span className={badgeWarnCls}>není připojeno</span>
                ) : f.missing > 0 ? (
                  <span className={badgeWarnCls}>chybí {f.missing} dní</span>
                ) : (
                  <span className={badgePosCls}>v pořádku</span>
                )}
                {p === 'meta' && f.connected && (
                  <button type="button" className={`${btnNeutralCls} !px-2.5 !py-1`} disabled={busy != null} onClick={() => void run('meta', syncMetaSpend)} data-meta-sync>
                    {busy === 'meta' ? 'Načítám…' : 'Načíst'}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {data.manual.length > 0 && (
        <div className="flex flex-col gap-1.5 mb-3" data-manual-list>
          <div className={mutedCls}>Zadáno ručně</div>
          {data.manual.map((m) => (
            <div key={m.batchId} className="flex items-center justify-between gap-3 text-[13px] font-semibold text-ink-body">
              <span className="min-w-0 break-words">
                {m.name} <span className={badgeFaintCls}>{PLATFORM_LABEL[m.platform]}</span> · {fmtCsDate(m.from)}
                {m.to !== m.from && ` – ${fmtCsDate(m.to)}`} · <b className="text-ink whitespace-nowrap">{kc(m.sum)}</b>
              </span>
              <button
                type="button"
                className={`${btnDangerCls} !px-2.5 !py-1 shrink-0`}
                disabled={busy != null}
                onClick={() => {
                  if (window.confirm(`Smazat „${m.name}“, ${kc(m.sum)}?`)) void run(m.batchId, () => deleteAdSpend(m.batchId))
                }}
              >
                Smazat
              </button>
            </div>
          ))}
        </div>
      )}

      {!open ? (
        <button type="button" className={btnNeutralCls} onClick={() => setOpen(true)} data-add-spend>
          + Zadat výdaje ručně
        </button>
      ) : (
        <div className="flex flex-col gap-3 border-t border-line-soft pt-3" data-spend-form>
          <div className="flex gap-1.5">
            {(['google', 'meta'] as const).map((p) => (
              <button key={p} type="button" className={pillCls(platform === p)} onClick={() => setPlatform(p)}>
                {PLATFORM_LABEL[p]}
              </button>
            ))}
          </div>
          <label className="block">
            <span className={labelCls}>{platform === 'google' ? 'Kampaň' : 'Název reklamy'}</span>
            {platform === 'google' ? (
              <select className={`${selectCls} w-full`} value={campaignId} onChange={(e) => setCampaignId(e.target.value)} data-field="campaign">
                <option value="">— vyberte —</option>
                {data.known.google.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input className={`${inputCls} w-full`} list="ad-names" value={name} onChange={(e) => setName(e.target.value)} placeholder="jako v Meta, například Služby 4" data-field="name" />
                <datalist id="ad-names">
                  {data.known.meta.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </>
            )}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block">
              <span className={labelCls}>Od</span>
              <input type="date" className={`${inputCls} w-full`} min={data.start} max={todayYmd()} value={from} onChange={(e) => setFrom(e.target.value)} data-field="from" />
            </label>
            <label className="block">
              <span className={labelCls}>Do (pokud jde o období)</span>
              <input type="date" className={`${inputCls} w-full`} min={from} max={todayYmd()} value={to} onChange={(e) => setTo(e.target.value)} data-field="to" />
            </label>
            <label className="block col-span-2 sm:col-span-1">
              <span className={labelCls}>Částka z reklamního účtu, Kč</span>
              <input className={`${inputCls} w-full`} inputMode="decimal" value={sumKc} onChange={(e) => setSumKc(e.target.value)} data-field="sum" />
            </label>
          </div>
          <div className={hintCls}>
            Částka za období se rozdělí rovnoměrně po dnech. Jakmile za tyto dny dorazí automatické načtení, nahradí ruční zadání.
          </div>
          <div className="flex gap-2">
            <button type="button" className={btnPinkCls} disabled={!ready || busy != null} onClick={() => void save()} data-save-spend>
              {busy === 'save' ? 'Ukládám…' : 'Uložit'}
            </button>
            <button type="button" className={btnNeutralCls} onClick={() => setOpen(false)}>
              Zrušit
            </button>
          </div>
        </div>
      )}
      {err && <div className={`${hintCls} text-neg mt-2`}>{err}</div>}
    </section>
  )
}
