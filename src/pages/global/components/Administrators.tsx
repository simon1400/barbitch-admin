import { kcNum, dec } from '../../../utils/money'
import type { IFilteredAdminsData } from '../../dashboard/fetch/allAdminsHours'

import { findCommonZeroKeys } from '../../../utils/findCommonZeroKeys'
 import { NAME_CELL, NEG_CELL, NUM_CELL, RESULT_CELL } from '../../../ui/kit'

import { Cell } from '../../dashboard/components/Cell'

import { TableWrapper } from './TableWrapper'
import { ThresholdCells, ThresholdHead } from './ThresholdCells'
import { splitByThreshold, thresholdTotals } from './thresholdSplit'

export const Administrators = ({
  data,
  sumAdmins,
}: {
  data: IFilteredAdminsData['summary']
  sumAdmins: number
}) => {
  const emptyKeys = new Set(findCommonZeroKeys(data))

  // earned = по-сменный расчёт (ставка может смениться посреди месяца)
  const rowResult = (item: IFilteredAdminsData['summary'][number]) =>
    item.earned + item.extraProfit - item.penalty - item.payrolls

  // Срез по порогу — в порядке строк таблицы
  const splits = data.map((item) => splitByThreshold(rowResult(item), item.excessThreshold))
  const totals = thresholdTotals(splits)

  return (
    <TableWrapper
      totalSum={`${kcNum(sumAdmins)} Kč`}
      totalLabel={'Celková částka'}
      additionalInfo={totals}
    >
      <table className={'w-full text-left min-w-[720px]'}>
        <thead>
          <tr>
            <Cell title={'Jméno'} asHeader />
            <Cell title={'Hodin'} asHeader className={NUM_CELL} />
            <Cell title={'Výdělek'} asHeader className={NUM_CELL} />
            {!emptyKeys.has('penalty') && <Cell title={'Pok.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('extraProfit') && <Cell title={'Přípl.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('payrolls') && <Cell title={'Odp.'} asHeader className={NUM_CELL} />}
            <Cell title={'Výsledek'} asHeader className={NUM_CELL} />
            {!emptyKeys.has('advance') && <Cell title={'Záloha'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('salaries') && <Cell title={'Výpl.'} asHeader className={NUM_CELL} />}
            {totals && <ThresholdHead />}
            {(!emptyKeys.has('advance') || !emptyKeys.has('salaries')) && <Cell title={'Zbývá'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('taxes') && <Cell title={'Daně'} asHeader className={NUM_CELL} />}
          </tr>
        </thead>
        <tbody>
          {data.map((item, i) => {
            const result = rowResult(item)
            const remaining = result - item.advance - item.salaries
            const splitName = item.name.split(' ')

            return (
              <tr key={item.name} className={'hover:bg-surface-hover transition-colors'}>
                <Cell
                  title={`${splitName[0][0]}. ${splitName[1]}`}
                  className={NAME_CELL}
                  onClick={() => navigator.clipboard.writeText(item.name)}
                />
                <Cell title={`${dec(item.sum)} hod`} className={NUM_CELL} />
                <Cell title={`${kcNum(item.earned)}`} className={NUM_CELL} />
                {!emptyKeys.has('penalty') && (
                  <Cell title={item.penalty ? `-${kcNum(item.penalty)}` : ''} className={NEG_CELL} />
                )}
                {!emptyKeys.has('extraProfit') && (
                  <Cell title={item.extraProfit ? `${kcNum(item.extraProfit)}` : ''} className={NUM_CELL} />
                )}
                {!emptyKeys.has('payrolls') && (
                  <Cell title={item.payrolls ? `-${kcNum(item.payrolls)}` : ''} className={NEG_CELL} />
                )}
                <Cell
                  className={RESULT_CELL}
                  title={`${kcNum(result)}`}
                />
                {!emptyKeys.has('advance') && (
                  <Cell title={item.advance ? `-${kcNum(item.advance)}` : ''} className={NEG_CELL} />
                )}
                {!emptyKeys.has('salaries') && (
                  <Cell title={item.salaries ? `-${kcNum(item.salaries)}` : ''} className={NEG_CELL} />
                )}
                {totals && <ThresholdCells split={splits[i]} threshold={item.excessThreshold} />}
                {(!emptyKeys.has('advance') || !emptyKeys.has('salaries')) && (
                  <Cell
                    className={RESULT_CELL}
                    title={`${kcNum(remaining)}`}
                  />
                )}
                {!emptyKeys.has('taxes') && (
                  <Cell title={item.taxes ? `${kcNum(item.taxes)}` : ''} className={NUM_CELL} />
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </TableWrapper>
  )
}
