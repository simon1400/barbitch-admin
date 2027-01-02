import { NUM_CELL } from '../../../ui/kit'
import { kcNum } from '../../../utils/money'
import { Cell } from '../../dashboard/components/Cell'

import { thresholdHint, type ThresholdSplit } from './thresholdSplit'

// Колонки «Do prahu» / «Nad práh». На телефоне — одна ячейка в две строки, чтобы
// таблица не становилась шире, чем с прежней одной колонкой.
const WIDE = 'hidden sm:table-cell'
const PHONE = 'sm:hidden'
const REST_CELL = `${NUM_CELL} !text-warn font-bold`

export const ThresholdHead = () => (
  <>
    <Cell title={'Do prahu'} asHeader className={`${NUM_CELL} ${WIDE}`} />
    <Cell title={'Nad práh'} asHeader className={`${NUM_CELL} ${WIDE}`} />
    <Cell title={'Do / nad práh'} asHeader className={`${NUM_CELL} ${PHONE}`} />
  </>
)

export const ThresholdCells = ({ split, threshold }: { split: ThresholdSplit; threshold?: number }) => {
  const base = kcNum(split.base)
  const rest = split.rest > 0 ? kcNum(split.rest) : '—'
  const restCls = split.rest > 0 ? REST_CELL : NUM_CELL
  const hint = thresholdHint(split.base, threshold)

  return (
    <>
      <Cell title={base} hint={hint} className={NUM_CELL} tdClassName={WIDE} />
      <Cell title={rest} className={restCls} tdClassName={WIDE} />
      <Cell title={base} secondLine={rest} secondLineClassName={restCls} hint={hint} className={NUM_CELL} tdClassName={PHONE} />
    </>
  )
}
