// Метрики программы лояльности. Перенесено из LoyaltyPage.tsx (этап 6) дословно.
import { useMemo } from 'react'
import { kc, num } from '../../../utils/money'
import { thresholdFor } from '../../../lib/loyaltyRules'
import { cardPadCls, cardTitleCls, tileCls, tileLabelCls, tileSubCls, tileValueCls } from '../../../ui/kit'
import { Cell } from '../../dashboard/components/Cell'
import { TableWrapper } from '../components/TableWrapper'
import type { LoyaltyAccount, LoyaltyMetrics, Reward } from '../fetch/loyalty'

// ── метрики программы ──

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

function StatTile({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub?: string
}) {
  return (
    <div className={tileCls}>
      <div className={tileLabelCls}>{label}</div>
      <div className={tileValueCls}>{value}</div>
      {sub && <div className={tileSubCls}>{sub}</div>}
    </div>
  )
}

export function MetricsSection({
  metrics,
  accounts,
  rewards,
}: {
  metrics: LoyaltyMetrics | null
  accounts: LoyaltyAccount[]
  rewards: Reward[]
}) {
  const minThreshold = useMemo(
    () =>
      rewards.length && metrics
        ? thresholdFor(Math.min(...rewards.map((r) => r.thresholdKc)), metrics.cardYear)
        : 0,
    [rewards, metrics],
  )
  const withEnoughBalance = useMemo(
    () => (minThreshold ? accounts.filter((a) => a.balanceKc >= minThreshold).length : 0),
    [accounts, minThreshold],
  )

  if (!metrics) return null
  const { clientTotal, clientVerified, clientLoggedIn, redemptionsByStatus, discountUsedKc, tiers } =
    metrics

  return (
    <div className={cardPadCls}>
      <h2 className={`${cardTitleCls} mb-3`}>Metriky programu ({metrics.cardYear})</h2>

      <p className={'text-sm font-semibold text-ink-muted mb-2'}>Dosah</p>
      <div className={'grid grid-cols-2 md:grid-cols-4 gap-3 mb-5'}>
        <StatTile label={'Klientů v databázi'} value={num(clientTotal)} />
        <StatTile
          label={'S digitálním účtem'}
          value={num(clientVerified)}
          sub={`${pct(clientVerified, clientTotal)} % databáze (e-mail potvrzen)`}
        />
        <StatTile
          label={'Přihlásilo se do účtu'}
          value={num(clientLoggedIn)}
          sub={`${pct(clientLoggedIn, clientVerified)} % účtů`}
        />
        <StatTile
          label={`Naspořeno ≥ ${minThreshold} Kč`}
          value={num(withEnoughBalance)}
          sub={'dosáhli první odměny'}
        />
      </div>

      <p className={'text-sm font-semibold text-ink-muted mb-2'}>Slevy (náklady programu)</p>
      <div className={'grid grid-cols-2 md:grid-cols-4 gap-3 mb-5'}>
        <StatTile
          label={'Uplatněno slev'}
          value={kc(discountUsedKc)}
          sub={`za rok ${metrics.cardYear} (využité odměny)`}
        />
        <StatTile label={'Vydáno odměn'} value={String(redemptionsByStatus.available)} sub={'dostupné'} />
        <StatTile
          label={'Využito'}
          value={String(redemptionsByStatus.used)}
          sub={`${pct(redemptionsByStatus.used, redemptionsByStatus.available + redemptionsByStatus.used + redemptionsByStatus.expired)} % všech vydaných`}
        />
        <StatTile label={'Vypršelo'} value={String(redemptionsByStatus.expired)} sub={'neuplatněno do 31.12.'} />
      </div>

      {tiers.length > 0 && (
        <>
          <p className={'text-sm font-semibold text-ink-muted mb-2'}>Podle stupňů</p>
          <TableWrapper>
            <table className={'w-full text-left min-w-[620px]'}>
              <thead>
                <tr>
                  <Cell title={'Odměna'} asHeader />
                  <Cell title={'Práh Kč'} asHeader />
                  <Cell title={'Dostupných'} asHeader />
                  <Cell title={'Využito'} asHeader />
                  <Cell title={'Vypršelo'} asHeader />
                  <Cell title={'Slev Kč'} asHeader />
                </tr>
              </thead>
              <tbody>
                {tiers.map((t) => (
                  <tr key={`${t.thresholdKc}-${t.title}`} className={'hover:bg-surface-hover'}>
                    <Cell title={t.title} />
                    <Cell title={String(t.thresholdKc)} />
                    <Cell title={String(t.available)} />
                    <Cell title={String(t.used)} className={'font-medium'} />
                    <Cell title={String(t.expired)} className={'text-ink-faint'} />
                    <Cell title={kc(t.discountUsedKc)} className={'text-brand'} />
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrapper>
        </>
      )}

      <p className={'mt-3 text-xs text-ink-soft'}>
        ⚠️ Čísla popisují <b>dosah a náklady</b> programu, ne jeho příčinný účinek: chybí čistá kontrolní skupina (účastníci vs. ostatní), proto nelze retenci ani útratu přímo porovnávat — rozdíl může být dán tím, že aktivní klienti jsou loajálnější už sami o sobě.
      </p>
    </div>
  )
}
