import { kcNum, dec } from '../../../utils/money'
import type { IFilteredAdminsData } from '../../dashboard/fetch/allAdminsHours'

import { findCommonZeroKeys } from '../../../utils/findCommonZeroKeys'
 import { NAME_CELL, NEG_CELL, NUM_CELL, RESULT_CELL } from '../../../ui/kit'

import { Cell } from '../../dashboard/components/Cell'

import { TableWrapper } from './TableWrapper'

export const Administrators = ({
  data,
  sumAdmins,
}: {
  data: IFilteredAdminsData['summary']
  sumAdmins: number
}) => {
  const emptyKeys = new Set(findCommonZeroKeys(data))

  // Проверяем, есть ли авансы или зарплаты у кого-либо
  const hasAdvanceOrSalary = !emptyKeys.has('advance') || !emptyKeys.has('salaries')

  // Рассчитываем общую сумму превышений
  const totalExcess = data.reduce((sum, item) => {
    const result = item.earned + item.extraProfit - item.penalty - item.payrolls
    const remaining = result - item.advance - item.salaries
    const threshold = item.excessThreshold ?? 0
    // Считаем от остатка если есть авансы/зарплаты, иначе от результата
    const baseForExcess = hasAdvanceOrSalary ? remaining : result
    const excess = baseForExcess > threshold ? baseForExcess - threshold : 0
    return sum + excess
  }, 0)

  return (
    <TableWrapper
      totalSum={`${kcNum(sumAdmins)} Kč`}
      totalLabel={'Celková částka'}
      additionalInfo={totalExcess > 0 ? `Celkové překročení: ${kcNum(totalExcess)} Kč` : undefined}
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
            {totalExcess > 0 && <Cell title={'Překročení'} asHeader className={NUM_CELL} />}
            {(!emptyKeys.has('advance') || !emptyKeys.has('salaries')) && <Cell title={'Zbývá'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('taxes') && <Cell title={'Daně'} asHeader className={NUM_CELL} />}
          </tr>
        </thead>
        <tbody>
          {data.map((item) => {
            // earned = по-сменный расчёт (ставка может смениться посреди месяца)
            const result = item.earned + item.extraProfit - item.penalty - item.payrolls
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
