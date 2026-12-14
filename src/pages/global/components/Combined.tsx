import { kcNum, dec } from '../../../utils/money'
import type { CombinedResult } from '../../dashboard/fetch/teamSplit'

import { findCommonZeroKeys } from '../../../utils/findCommonZeroKeys'
 import { NAME_CELL, NEG_CELL, NUM_CELL, RESULT_CELL } from '../../../ui/kit'

import { Cell } from '../../dashboard/components/Cell'

import { TableWrapper } from './TableWrapper'

// Таблица «Совместители» — сотрудники, работающие И мастером, И администратором.
// Всё считается в одной строке: часы как администратор + заработок с клиентов + чай +
// штрафы/списывания/налоги. Логика результата/остатка/превышения — как в Masters/Administrators.
export const Combined = ({
  data,
  sumCombined,
}: {
  data: CombinedResult[]
  sumCombined: number
}) => {
  const emptyKeys = new Set(findCommonZeroKeys(data))

  const hasAdvanceOrSalary = !emptyKeys.has('advance') || !emptyKeys.has('salaries')

  // Результат строки = заработок с клиентов + чай + админ-часы + доп - штрафы - списывания
  const rowResult = (item: CombinedResult) =>
    item.sum + item.sumTip + item.adminEarnings + item.extraProfit - item.penalty - item.payrolls

  const totalExcess = data.reduce((sum, item) => {
    const result = rowResult(item)
    const remaining = result - item.advance - item.salaries
    const threshold = item.excessThreshold ?? 0
    const baseForExcess = hasAdvanceOrSalary ? remaining : result
    const excess = baseForExcess > threshold ? baseForExcess - threshold : 0
    return sum + excess
  }, 0)

  return (
    <TableWrapper
      totalSum={`${kcNum(sumCombined)} Kč`}
      totalLabel={'Celková částka'}
      additionalInfo={totalExcess > 0 ? `Celkové překročení: ${kcNum(totalExcess)} Kč` : undefined}
    >
      <table className={'w-full text-left min-w-[720px]'}>
        <thead>
          <tr>
            <Cell title={'Jméno'} asHeader />
            <Cell title={'Kl.'} asHeader className={NUM_CELL} />
            <Cell title={'Výd.'} asHeader className={NUM_CELL} />
            {!emptyKeys.has('sumTip') && <Cell title={'Dýška'} asHeader className={NUM_CELL} />}
            <Cell title={'Hodin'} asHeader className={NUM_CELL} />
            <Cell title={'Admin'} asHeader className={NUM_CELL} />
            {!emptyKeys.has('penalty') && <Cell title={'Pok.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('extraProfit') && <Cell title={'Přípl.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('payrolls') && <Cell title={'Odp.'} asHeader className={NUM_CELL} />}
            <Cell title={'Výsledek'} asHeader className={NUM_CELL} />
            {!emptyKeys.has('advance') && <Cell title={'Záloha'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('salaries') && <Cell title={'Výpl.'} asHeader className={NUM_CELL} />}
            {totalExcess > 0 && <Cell title={'Překročení'} asHeader className={NUM_CELL} />}
            {(!emptyKeys.has('advance') || !emptyKeys.has('salaries')) && <Cell title={'Zbývá'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('taxes') && <Cell title={'Daně'} asHeader className={NUM_CELL} />}
          </tr>
        </thead>
        <tbody>
          {data.map((item) => {
            const result = rowResult(item)
            const remaining = result - item.advance - item.salaries
            const threshold = item.excessThreshold ?? 0
            const baseForExcess = hasAdvanceOrSalary ? remaining : result
            const excess = baseForExcess > threshold ? baseForExcess - threshold : 0
            const splitName = item.name.split(' ')

            return (
              <tr key={item.name} className={'hover:bg-surface-hover transition-colors'}>
                <Cell
                  title={`${splitName[0][0]}. ${splitName[1]}`}
                  className={NAME_CELL}
                  onClick={() => navigator.clipboard.writeText(item.name)}
                />
                <Cell title={`${item.countClient}`} className={NUM_CELL} />
                <Cell title={`${kcNum(item.sum)}`} className={NUM_CELL} />
                {!emptyKeys.has('sumTip') && (
                  <Cell title={item.sumTip ? `${kcNum(item.sumTip)}` : ''} className={NUM_CELL} />
                )}
                <Cell title={`${dec(item.hours)} hod`} className={NUM_CELL} />
                <Cell title={`${kcNum(item.adminEarnings)}`} className={NUM_CELL} />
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
                {totalExcess > 0 && (
                  <Cell
                    className={excess > 0 ? `${NUM_CELL} text-warn font-bold` : NUM_CELL}
                    title={excess > 0 ? `+${kcNum(excess)}` : '-'}
                  />
                )}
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
