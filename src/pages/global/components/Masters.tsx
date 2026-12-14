import { kcNum } from '../../../utils/money'
import type { IFilteredData } from '../../dashboard/fetch/allWorks'

import { findCommonZeroKeys } from '../../../utils/findCommonZeroKeys'
import { NAME_CELL, NEG_CELL, NUM_CELL, RESULT_CELL } from '../../../ui/kit'

import { Cell } from '../../dashboard/components/Cell'

import { TableWrapper } from './TableWrapper'

export const Masters = ({
  data,
  sumMasters,
}: {
  data: IFilteredData['summary']
  sumMasters: number
}) => {
  const emptyKeys = new Set(findCommonZeroKeys(data))

  // Проверяем, есть ли авансы или зарплаты у кого-либо
  const hasAdvanceOrSalary = !emptyKeys.has('advance') || !emptyKeys.has('salaries')

  // Рассчитываем общую сумму превышений
  const totalExcess = data.reduce((sum, item) => {
    const result = item.sum + item.sumTip + item.extraProfit - item.penalty - item.payrolls
    const remaining = result - item.advance - item.salaries
    const threshold = item.excessThreshold ?? 0
    // Считаем от остатка если есть авансы/зарплаты, иначе от результата
    const baseForExcess = hasAdvanceOrSalary ? remaining : result
    const excess = baseForExcess > threshold ? baseForExcess - threshold : 0
    return sum + excess
  }, 0)

  return (
    <TableWrapper
      totalSum={`${kcNum(sumMasters)} Kč`}
      totalLabel={'Celková částka'}
      additionalInfo={totalExcess > 0 ? `Celkové překročení: ${kcNum(totalExcess)} Kč` : undefined}
    >
      <table className={'w-full text-left min-w-[720px]'}>
        <thead>
          <tr>
            <Cell title={'Jméno'} asHeader />
            <Cell title={'Kl.'} asHeader className={'text-right'} />
            <Cell title={'Výd.'} asHeader className={'text-right'} />
            {!emptyKeys.has('sumTip') && <Cell title={'Dýška'} asHeader className={'text-right'} />}
            {!emptyKeys.has('penalty') && <Cell title={'Pok.'} asHeader className={'text-right'} />}
            {!emptyKeys.has('extraProfit') && <Cell title={'Přípl.'} asHeader className={'text-right'} />}
            {!emptyKeys.has('payrolls') && <Cell title={'Odp.'} asHeader className={'text-right'} />}
            <Cell title={'Výsledek'} asHeader className={'text-right'} />

            {!emptyKeys.has('advance') && <Cell title={'Záloha'} asHeader className={'text-right'} />}
            {!emptyKeys.has('salaries') && <Cell title={'Výpl.'} asHeader className={'text-right'} />}
            {totalExcess > 0 && <Cell title={'Překročení'} asHeader className={'text-right'} />}
            {(!emptyKeys.has('advance') || !emptyKeys.has('salaries')) && (
              <Cell title={'Zbývá'} asHeader className={'text-right'} />
            )}
            {!emptyKeys.has('taxes') && <Cell title={'Daně'} asHeader className={'text-right'} />}
          </tr>
        </thead>
        <tbody>
          {data.map((item) => {
            const result = item.sum + item.sumTip + item.extraProfit - item.penalty - item.payrolls
            const remaining = result - item.advance - item.salaries
            const threshold = item.excessThreshold ?? 0
            // Считаем превышение от остатка если есть авансы/зарплаты, иначе от результата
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
                  <Cell
                    title={item.sumTip ? `${kcNum(item.sumTip)}` : ''}
                    className={NUM_CELL}
                  />
                )}
                {!emptyKeys.has('penalty') && (
                  <Cell
                    title={item.penalty ? `-${kcNum(item.penalty)}` : ''}
                    className={NEG_CELL}
                  />
                )}
                {!emptyKeys.has('extraProfit') && (
                  <Cell
                    title={item.extraProfit ? `${kcNum(item.extraProfit)}` : ''}
                    className={NUM_CELL}
                  />
                )}
                {!emptyKeys.has('payrolls') && (
                  <Cell
                    title={item.payrolls ? `-${kcNum(item.payrolls)}` : ''}
                    className={NEG_CELL}
                  />
                )}
                <Cell className={RESULT_CELL} title={`${kcNum(result)}`} />

                {!emptyKeys.has('advance') && (
                  <Cell
                    title={item.advance ? `-${kcNum(item.advance)}` : ''}
                    className={NEG_CELL}
                  />
                )}
                {!emptyKeys.has('salaries') && (
                  <Cell
                    title={item.salaries ? `-${kcNum(item.salaries)}` : ''}
                    className={NEG_CELL}
                  />
                )}
                {totalExcess > 0 && (
                  <Cell
                    className={excess > 0 ? `${NUM_CELL} text-warn font-bold` : NUM_CELL}
                    title={excess > 0 ? `+${kcNum(excess)}` : '-'}
                  />
                )}
                {(!emptyKeys.has('advance') || !emptyKeys.has('salaries')) && (
                  <Cell className={RESULT_CELL} title={`${kcNum(remaining)}`} />
                )}
                {!emptyKeys.has('taxes') && (
                  <Cell
                    title={item.taxes ? `${kcNum(item.taxes)}` : ''}
                    className={NUM_CELL}
                  />
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </TableWrapper>
  )
}
