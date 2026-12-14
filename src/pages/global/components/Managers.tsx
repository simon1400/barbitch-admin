import { kcNum } from '../../../utils/money'
import { managerRowResult, type ManagerResult } from '../../dashboard/fetch/teamSplit'

import { findCommonZeroKeys } from '../../../utils/findCommonZeroKeys'
import { NAME_CELL, NEG_CELL, NUM_CELL, RESULT_CELL } from '../../../ui/kit'

import { Cell } from '../../dashboard/components/Cell'

import { TableWrapper } from './TableWrapper'

// Таблица «Управляющие» (s213): оклад + обычные корректировки. Строка есть всегда, даже
// без активности. Услуги как мастер — в порядке исключения.
// s294: с ноября 2026 оклад начисляется по часам закрытых výkazů (+ оплачиваемые отпуска),
// под таблицей — как посчитано (managerPay.ts).
const hoursFmt = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1).replace('.', ','))
const rateFmt = (n: number) => n.toFixed(2).replace('.', ',')
const shortName = (name: string) => {
  const parts = name.split(' ')
  return parts.length > 1 ? `${parts[0][0]}. ${parts[1]}` : name
}

export const Managers = ({ data, sumManagers }: { data: ManagerResult[]; sumManagers: number }) => {
  const emptyKeys = new Set(findCommonZeroKeys(data))
  const hasRemaining = !emptyKeys.has('advance') || !emptyKeys.has('salaries')
  const hourly = data.some((m) => m.pay)

  return (
    <TableWrapper totalSum={`${kcNum(sumManagers)} Kč`} totalLabel={'Celková částka'}>
      <table className={'w-full text-left min-w-[640px]'}>
        <thead>
          <tr>
            <Cell title={'Jméno'} asHeader />
            <Cell title={hourly ? 'Za hodiny' : 'Měsíční plat'} asHeader className={NUM_CELL} />
            {!emptyKeys.has('countClient') && <Cell title={'Kl.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('sum') && <Cell title={'Výd.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('sumTip') && <Cell title={'Dýška'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('adminEarnings') && <Cell title={'Admin'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('penalty') && <Cell title={'Pok.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('extraProfit') && <Cell title={'Přípl.'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('payrolls') && <Cell title={'Odp.'} asHeader className={NUM_CELL} />}
            <Cell title={'Výsledek'} asHeader className={NUM_CELL} />
            {!emptyKeys.has('advance') && <Cell title={'Záloha'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('salaries') && <Cell title={'Výpl.'} asHeader className={NUM_CELL} />}
            {hasRemaining && <Cell title={'Zbývá'} asHeader className={NUM_CELL} />}
            {!emptyKeys.has('taxes') && <Cell title={'Daně'} asHeader className={NUM_CELL} />}
          </tr>
        </thead>
        <tbody>
          {data.map((item) => {
            const result = managerRowResult(item)
            const remaining = result - item.advance - item.salaries

            return (
              <tr key={item.name} className={'hover:bg-surface-hover transition-colors'}>
                <Cell
                  title={shortName(item.name)}
                  className={NAME_CELL}
                  onClick={() => navigator.clipboard.writeText(item.name)}
                />
                <Cell
                  title={item.fixedMissing ? 'není zadán' : `${kcNum(item.fixed)}`}
                  className={item.fixedMissing ? `${NUM_CELL} text-warn font-bold` : NUM_CELL}
                />
                {!emptyKeys.has('countClient') && <Cell title={`${item.countClient}`} className={NUM_CELL} />}
                {!emptyKeys.has('sum') && <Cell title={item.sum ? `${kcNum(item.sum)}` : ''} className={NUM_CELL} />}
                {!emptyKeys.has('sumTip') && (
                  <Cell title={item.sumTip ? `${kcNum(item.sumTip)}` : ''} className={NUM_CELL} />
                )}
                {!emptyKeys.has('adminEarnings') && (
                  <Cell title={item.adminEarnings ? `${kcNum(item.adminEarnings)}` : ''} className={NUM_CELL} />
                )}
                {!emptyKeys.has('penalty') && (
                  <Cell title={item.penalty ? `-${kcNum(item.penalty)}` : ''} className={NEG_CELL} />
                )}
                {!emptyKeys.has('extraProfit') && (
                  <Cell title={item.extraProfit ? `${kcNum(item.extraProfit)}` : ''} className={NUM_CELL} />
                )}
                {!emptyKeys.has('payrolls') && (
                  <Cell title={item.payrolls ? `-${kcNum(item.payrolls)}` : ''} className={NEG_CELL} />
                )}
                <Cell className={RESULT_CELL} title={`${kcNum(result)}`} />
                {!emptyKeys.has('advance') && (
                  <Cell title={item.advance ? `-${kcNum(item.advance)}` : ''} className={NEG_CELL} />
                )}
                {!emptyKeys.has('salaries') && (
                  <Cell title={item.salaries ? `-${kcNum(item.salaries)}` : ''} className={NEG_CELL} />
                )}
                {hasRemaining && <Cell className={RESULT_CELL} title={`${kcNum(remaining)}`} />}
                {!emptyKeys.has('taxes') && (
                  <Cell title={item.taxes ? `${kcNum(item.taxes)}` : ''} className={NUM_CELL} />
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      {data
        .filter((m) => m.pay && !m.fixedMissing)
        .map((m) => {
          const p = m.pay!
          return (
            <p key={`pay-${m.name}`} className={'mt-2 text-[12px] font-normal text-ink-muted'} data-testid={'manager-pay-note'}>
              {shortName(m.name)}: měsíční plat {kcNum(p.monthFixed)} / ({p.workDays} prac. dnů × 8 h) ={' '}
              {rateFmt(p.hourRate)} Kč/h × {hoursFmt(p.workedHours + p.leaveHours)} h (výkazy {hoursFmt(p.workedHours)} h
              {p.leaveHours ? ` + dovolená/nemoc ${hoursFmt(p.leaveHours)} h` : ''}) = {kcNum(m.fixed)} Kč. Den bez podaného výkazu se neplatí.
            </p>
          )
        })}
      {data.some((m) => m.fixedMissing) && (
        <p className={'mt-2 text-[12px] font-normal text-warn'}>
          Měsíční plat není zadán: v „Zaměstnanci → Sazby“ je potřeba záznam HPP s „from“ nejdříve od prvního dne role.
        </p>
      )}
    </TableWrapper>
  )
}
