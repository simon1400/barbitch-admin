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
      + ваучеры: {c.vouchers} на {kc(c.vouchersSum)}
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
      <h2 className={`${cardTitleCls} mb-3`}>По кампаниям</h2>
      {data.campaigns.length === 0 && <div className={hintCls}>За период нет ни расхода, ни броней из рекламы.</div>}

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
              <Line label="Расход" value={kc(c.spend)} />
              <Line label="Выручка" value={kc(c.revenue)} />
              <Line label="PNO" value={pnoOf(c)} />
              <Line label="Итог" value={signedKc(c.result)} cls={resultCls(c.result)} />
              <Line label="Броней" value={num(c.bookings)} />
              <Line label="Новых" value={num(c.newClients)} />
              <Line label="За новую" value={cacOf(c)} />
              <Line label="Отмен" value={num(c.cancelled)} />
            </div>
            <VoucherNote c={c} />
          </div>
        ))}
      </div>

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full min-w-[860px]" data-table="ad-campaigns">
          <thead>
            <tr>
              <th className={`${thL} min-w-[150px]`}>Кампания</th>
              <th className={thR}>Расход</th>
              <th className={thR}>Броней</th>
              <th className={thR}>Новых</th>
              <th className={thR}>За новую</th>
              <th className={thR} title="Брони с меткой рекламы: состоявшиеся и в календаре">
                Прямая
              </th>
              <th className={thR} title="Вместе с последующими визитами новых клиенток">
                С повторн.
              </th>
              <th className={thR}>PNO</th>
              <th className={thR}>Итог</th>
              <th className={thL}>Совет</th>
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
                <td className={numCls} title={`Состоялось ${c.done}, в календаре ${c.active}, отменено ${c.cancelled}, не пришли ${c.noshow}`}>
                  {c.bookings}
                  {c.cancelled > 0 && <div className="text-[12px] text-ink-muted">отмен {c.cancelled}</div>}
                </td>
                <td className={numCls}>
                  {c.newClients}
                  {c.returned > 0 && <div className="text-[12px] text-ink-muted">вернулось {c.returned}</div>}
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
        PNO — сколько крон рекламы приходится на 100 Kč выручки: прямой и с повторными визитами. До {s.growPno} % — наращивать, до {s.holdPno} % —
        держать, выше {s.cutPno} % — резать. Пока потрачено меньше {kc(s.minSpend)}, совета нет.
      </div>
    </section>
  )
}
