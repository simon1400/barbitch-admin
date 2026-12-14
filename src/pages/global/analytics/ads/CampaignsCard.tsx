// Таблица кампаний: на телефоне — карточки, на компьютере — таблица.
import { cardCls, cardTitleCls, colHeadCls, hintCls, mutedCls } from '../../../../ui/kit'
import { kc, num } from '../../../../utils/money'
import type { AdCampaign, AdEconomics } from '../fetch/adEconomics'
import { LIGHT, PLATFORM_LABEL, kcOrDash, pctText, resultCls, signedKc } from './shared'

const cellCls = 'py-2 pr-3 text-[13px] font-semibold text-ink-body align-top'
const numCls = `${cellCls} text-right whitespace-nowrap w-px`
const thL = `${colHeadCls} text-left pb-1 pr-3`
const thR = `${colHeadCls} text-right pb-1 pr-3 whitespace-nowrap`

// без расхода «0 %» и «0 Kč за новую» читались бы как отличный результат
const pnoOf = (c: AdCampaign) => (c.spend > 0 ? pctText(c.pno) : '—')
const cacOf = (c: AdCampaign) => (c.spend > 0 ? kcOrDash(c.cac) : '—')

const Light = ({ c }: { c: AdCampaign }) => (
  <span className={`${LIGHT[c.light].cls} whitespace-nowrap`} title={LIGHT[c.light].hint} data-light={c.light}>
    {LIGHT[c.light].label}
  </span>
)

const VoucherNote = ({ c }: { c: AdCampaign }) =>
  c.vouchers > 0 ? (
    <div className="text-[12px] text-ink-muted">
      + vouchery: {c.vouchers} za {kc(c.vouchersSum)}
    </div>
  ) : null

const Line = ({ label, value, cls = 'text-ink' }: { label: string; value: string; cls?: string }) => (
  <div className="flex justify-between gap-2 text-[13px]">
    <span className="text-ink-muted font-medium">{label}</span>
    <span className={`font-bold whitespace-nowrap ${cls}`}>{value}</span>
  </div>
)

export function CampaignsCard({ data }: { data: AdEconomics }) {
  const { settings: s } = data
  return (
    <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="campaigns">
      <h2 className={`${cardTitleCls} mb-3`}>Podle kampaní</h2>
      {data.campaigns.length === 0 && <div className={hintCls}>Za období nejsou žádné výdaje ani rezervace z reklamy.</div>}

      <div className="md:hidden flex flex-col gap-3">
        {data.campaigns.map((c) => (
          <div key={c.key} className="border-t border-line-soft pt-3 first:border-0 first:pt-0" data-campaign={c.key}>
            <div className="flex items-start justify-between gap-2 mb-1.5">
              <div className="min-w-0">
                <div className="text-[14px] font-extrabold text-ink break-words">{c.name}</div>
                <div className={mutedCls}>{PLATFORM_LABEL[c.platform]}</div>
              </div>
              <Light c={c} />
            </div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-1">
              <Line label="Výdaje" value={kc(c.spend)} />
              <Line label="Tržby" value={kc(c.revenue)} />
              <Line label="PNO" value={pnoOf(c)} />
              <Line label="Výsledek" value={signedKc(c.result)} cls={resultCls(c.result)} />
              <Line label="Rezervací" value={num(c.bookings)} />
              <Line label="Nových" value={num(c.newClients)} />
              <Line label="Za novou" value={cacOf(c)} />
              <Line label="Zrušených" value={num(c.cancelled)} />
            </div>
            <VoucherNote c={c} />
          </div>
        ))}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[860px]" data-table="ad-campaigns">
          <thead>
            <tr>
              <th className={`${thL} min-w-[150px]`}>Kampaň</th>
              <th className={thR}>Výdaje</th>
              <th className={thR}>Rezervací</th>
              <th className={thR}>Nových</th>
              <th className={thR}>Za novou</th>
              <th className={thR} title="Rezervace se značkou reklamy: uskutečněné i v kalendáři">
                Přímé
              </th>
              <th className={thR} title="Včetně dalších návštěv nových klientek">
                S opakov.
              </th>
              <th className={thR}>PNO</th>
              <th className={thR}>Výsledek</th>
              <th className={thL}>Doporučení</th>
            </tr>
          </thead>
          <tbody>
            {data.campaigns.map((c) => (
              <tr key={c.key} className="border-t border-line-soft" data-campaign-row={c.key}>
                <td className={cellCls}>
                  <div className="font-bold text-ink break-words">{c.name}</div>
                  <div className="text-[12px] text-ink-muted">{PLATFORM_LABEL[c.platform]}</div>
                  <VoucherNote c={c} />
                </td>
                <td className={numCls}>{kc(c.spend)}</td>
                <td className={numCls} title={`Uskutečněno ${c.done}, v kalendáři ${c.active}, zrušeno ${c.cancelled}, nepřišlo ${c.noshow}`}>
                  {c.bookings}
                  {c.cancelled > 0 && <div className="text-[12px] text-ink-muted">zrušených {c.cancelled}</div>}
                </td>
                <td className={numCls}>
                  {c.newClients}
                  {c.returned > 0 && <div className="text-[12px] text-ink-muted">vrátilo se {c.returned}</div>}
                </td>
                <td className={numCls}>{cacOf(c)}</td>
                <td className={numCls}>{kc(c.revenueDone + c.revenueActive)}</td>
                <td className={numCls}>{kc(c.revenue)}</td>
                <td className={`${numCls} !font-extrabold !text-ink`}>{pnoOf(c)}</td>
                <td className={`${numCls} !font-extrabold ${c.result < 0 ? '!text-neg' : '!text-pos'}`}>{signedKc(c.result)}</td>
                <td className={cellCls}>
                  <Light c={c} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={`${hintCls} mt-3`}>
        PNO — kolik korun reklamy připadá na 100 Kč tržeb: přímých a včetně opakovaných návštěv. Do {s.growPno} % — navyšovat, do {s.holdPno} % — držet, nad {s.cutPno} % — omezit. Dokud je utraceno méně než {kc(s.minSpend)}, doporučení se nezobrazí.
      </div>
    </section>
  )
}
