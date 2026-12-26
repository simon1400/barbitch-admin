// CRUD наград. Перенесено из LoyaltyPage.tsx (этап 6) дословно.
import { useState } from 'react'
import { BASE_STAMP_KC, stampKcFor, thresholdFor } from '../../../lib/loyaltyRules'
import { num } from '../../../utils/money'
import { Cell } from '../../dashboard/components/Cell'
import { TableWrapper } from '../components/TableWrapper'
import type { Reward, RewardInput } from '../fetch/loyalty'
import { createReward, deleteReward, updateReward } from '../fetch/loyalty'

const DISCOUNT_LABEL = (r: Reward) =>
  r.discountType === 'percent' ? `−${r.discountValue} %` : `−${r.discountValue} Kč`

const EMPTY_REWARD: RewardInput = {
  title: '',
  thresholdKc: 0,
  discountType: 'percent',
  discountValue: 0,
  active: true,
  order: 0,
}

// ── CRUD наград ──

export function RewardsSection({
  cardYear,
  rewards,
  onChanged,
}: {
  cardYear: number
  rewards: Reward[]
  onChanged: () => void
}) {
  const [draft, setDraft] = useState<RewardInput>(EMPTY_REWARD)
  const [busy, setBusy] = useState(false)

  const save = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
      onChanged()
    } catch (e) {
      window.alert(`Chyba: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={'mb-6'}>
      <h3 className={'text-2xl font-bold mb-3'}>Odměny (stupně bitchcard)</h3>
      <p className={'mb-3 text-sm text-ink-soft'}>
        V roce {cardYear} je nálepka za každých {num(stampKcFor(cardYear))} Kč.
        {cardYear < 2027 && ` Od 1. 1. 2027 za každých ${num(stampKcFor(2027))} Kč, přepne se samo.`}
      </p>
      <TableWrapper>
        <table className={'w-full text-left min-w-[620px]'}>
          <thead>
            <tr>
              <Cell title={'Název'} asHeader />
              <Cell title={'Nálepek'} asHeader />
              <Cell title={`Práh Kč ${cardYear}`} asHeader />
              <Cell title={'Sleva'} asHeader />
              <Cell title={'Aktivní'} asHeader />
              <Cell title={''} asHeader />
            </tr>
          </thead>
          <tbody>
            {rewards.map((r) => (
              <tr key={r.documentId} className={'hover:bg-surface-hover'}>
                <Cell title={r.title} className={!r.active ? 'line-through opacity-50' : ''} />
                <Cell title={String(r.thresholdKc / BASE_STAMP_KC)} />
                <Cell title={num(thresholdFor(r.thresholdKc, cardYear))} />
                <Cell title={DISCOUNT_LABEL(r)} className={'text-brand'} />
                <td className={'p-4 border-b border-line-soft'}>
                  <button
                    type={'button'}
                    disabled={busy}
                    className={`text-sm px-2 py-1 rounded-lg border ${r.active ? 'border-emerald-300 text-emerald-700' : 'border-line-btn text-ink-soft'}`}
                    onClick={() => save(() => updateReward(r.documentId, { active: !r.active }))}
                  >
                    {r.active ? 'ANO' : 'NE'}
                  </button>
                </td>
                <td className={'p-4 border-b border-line-soft'}>
                  <button
                    type={'button'}
                    disabled={busy}
                    className={'text-sm text-neg hover:underline'}
                    onClick={() => {
                      if (window.confirm(`Smazat odměnu „${r.title}“?`))
                        void save(() => deleteReward(r.documentId))
                    }}
                  >
                    Smazat
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrapper>
      <div className={'mt-3 flex flex-wrap gap-2 items-center'}>
        <input
          className={'border border-line-btn rounded-lg px-3 py-2 text-sm w-44'}
          placeholder={'Název'}
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        />
        <input
          className={'border border-line-btn rounded-lg px-3 py-2 text-sm w-28'}
          placeholder={'Počet nálepek'}
          value={draft.thresholdKc / BASE_STAMP_KC || ''}
          onChange={(e) => setDraft({ ...draft, thresholdKc: Number(e.target.value.replace(/\D/g, '')) * BASE_STAMP_KC })}
        />
        <select
          className={'border border-line-btn rounded-lg px-2 py-2 text-sm'}
          value={draft.discountType}
          onChange={(e) => setDraft({ ...draft, discountType: e.target.value as Reward['discountType'] })}
        >
          <option value={'percent'}>% sleva</option>
          <option value={'fixed'}>Kč sleva</option>
        </select>
        <input
          className={'border border-line-btn rounded-lg px-3 py-2 text-sm w-28'}
          placeholder={draft.discountType === 'percent' ? '%' : 'Kč'}
          value={draft.discountValue || ''}
          onChange={(e) => setDraft({ ...draft, discountValue: Number(e.target.value.replace(/\D/g, '')) })}
        />
        <button
          type={'button'}
          disabled={busy || !draft.title.trim() || !draft.thresholdKc || !draft.discountValue}
          className={'px-4 py-2 rounded-lg text-sm font-medium text-white bg-brand disabled:opacity-40'}
          onClick={() =>
            save(async () => {
              await createReward({ ...draft, order: rewards.length + 1 })
              setDraft(EMPTY_REWARD)
            })
          }
        >
          + Odměna
        </button>
      </div>
    </div>
  )
}
