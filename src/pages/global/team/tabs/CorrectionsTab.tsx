import { useCallback, useEffect, useMemo, useState } from 'react'
import { useMonthYear } from '../../../../hooks/useMonthYear'
import { fetchInternalRecipients, type InternalRecipient } from '../../../../lib/personals'
import { fmtCsDate, todayYmd } from '../../../../utils/date'
import { kc } from '../../../../utils/money'
import {
  badgeMutedCls,
  badgeWarnCls,
  btnDangerCls,
  mutedCls,
  selectCls,
  tileOnPageCls,
  tileLabelCls,
  tileValueCls,
  toolbarCardCls,
} from '../../../../ui/kit'
import { Cell } from '../../../dashboard/components/Cell'
import { Select } from '../../../dashboard/components/Select'
import { StatSection } from '../../components/StatSection'
import { TableWrapper } from '../../components/TableWrapper'
import {
  CORRECTION_KINDS,
  KIND_ORDER,
  SOURCE_LABELS,
  TAX_TYPE_LABELS,
  defaultDateFor,
  defaultPeriodFor,
  deleteCorrection,
  effectiveMonth,
  fetchCorrections,
  monthKey,
  periodLabel,
  sumLabel,
  totalsByKind,
  type CorrectionRow,
} from '../fetch/corrections'
import { CorrectionForm } from './corrections/CorrectionForm'
import { Toast, type ToastMessage } from '../../../../components/Toast'

// «Корректировки» (s215, Фаза C плана «Управляющая»): штрафы, доп. заработок,
// списания, авансы, выплаты и налоги — из админки, а не из Strapi CM. Руководство.
export default function CorrectionsTab() {
  const { month, setMonth, year, setYear } = useMonthYear()
  const [rows, setRows] = useState<CorrectionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [staff, setStaff] = useState<InternalRecipient[]>([])
  const [who, setWho] = useState('')
  // всплывающее подтверждение (s285): по нажатию «Добавить» раньше только
  // очищалась сумма — владельцу было не видно, что запись легла
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const closeToast = useCallback(() => setToast(null), [])
  const showToast = (text: string, tone: ToastMessage['tone'] = 'ok') => setToast({ id: Date.now(), text, tone })
  const [deleting, setDeleting] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await fetchCorrections(month, year))
    } catch (e) {
      setError((e as Error).message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [month, year])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    fetchInternalRecipients()
      .then(setStaff)
      .catch(() => setStaff([]))
  }, [])

  // фильтр: активные сотрудники + те, кто есть в записях месяца (в т.ч. уже ушедшие)
  const people = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of staff) m.set(p.docId, p.name)
    for (const r of rows) if (r.personal) m.set(r.personal.documentId, r.personal.name)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'cs'))
  }, [staff, rows])

  const visible = who ? rows.filter((r) => r.personal?.documentId === who) : rows
  const totals = totalsByKind(visible)
  const key = monthKey(month, year)

  const describe = (row: CorrectionRow) =>
    `${CORRECTION_KINDS[row.kind]?.label ?? row.kind} · ${row.personal?.name ?? '—'} · ${kc(row.sum)}`

  // запись видна в месяце, за который считается: у выплаты — «за какой», у штрафа — месяца даты
  const onCreated = (row: CorrectionRow) => {
    if (effectiveMonth(row) === key) {
      showToast(`Přidáno: ${describe(row)}${row.period ? ` · ${periodLabel(row.period)}` : ''}`)
      load()
    } else {
      showToast(
        row.period
          ? `Přidáno ${periodLabel(row.period)} (vyplaceno ${fmtCsDate(row.date)}): ${describe(row)} — je to jiný měsíc, zde záznam není vidět.`
          : `Přidáno k ${fmtCsDate(row.date)}: ${describe(row)} — je to jiný měsíc, zde záznam není vidět.`,
        'info',
      )
    }
  }

  const remove = async (row: CorrectionRow) => {
    const meta = CORRECTION_KINDS[row.kind]
    const q = `Smazat „${meta.label}“ ${row.personal?.name ?? ''} ${kc(row.sum)} ze dne ${fmtCsDate(row.date)}?`
    if (!window.confirm(q)) return
    setDeleting(row.documentId)
    setError(null)
    try {
      await deleteCorrection(row)
      setRows((prev) => prev.filter((r) => r.documentId !== row.documentId))
      showToast(`Smazáno: ${describe(row)}`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setDeleting(null)
    }
  }

  return (
    <>
      <div className={toolbarCardCls}>
        <Select month={month} setMonth={setMonth} year={year} setYear={setYear} />
        <select
          name="who"
          aria-label="Zaměstnanec"
          className={selectCls}
          value={who}
          onChange={(e) => setWho(e.target.value)}
        >
          <option value="">Všichni zaměstnanci</option>
          {people.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <CorrectionForm
        key={key}
        staff={staff}
        defaultDate={defaultDateFor(month, year, todayYmd())}
        defaultPeriod={defaultPeriodFor(month, year, todayYmd())}
        today={todayYmd()}
        onCreated={onCreated}
      />

      <Toast message={toast} onClose={closeToast} />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mb-3.5">
        {KIND_ORDER.map((k) => (
          <div key={k} className={tileOnPageCls}>
            <div className={tileLabelCls}>{CORRECTION_KINDS[k].label}</div>
            <div className={tileValueCls} data-total={k}>
              {sumLabel({ kind: k, sum: totals[k] })}
            </div>
          </div>
        ))}
      </div>

      <StatSection title="Záznamy měsíce" id="corrections" count={visible.length} defaultOpen>
        {error && (
          <div role="alert" className="mb-3 text-[12px] font-semibold text-neg">
            {error}
          </div>
        )}
        {loading ? (
          <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">Načítání…</div>
        ) : visible.length === 0 ? (
          <div className="py-12 text-center text-[13px] font-semibold text-ink-faint">
            Za vybraný měsíc nejsou žádné záznamy.
          </div>
        ) : (
          <TableWrapper>
            <table className="w-full text-left min-w-[640px]">
              <thead>
                <tr>
                  <Cell title="Datum" asHeader />
                  <Cell title="Zaměstnanec" asHeader />
                  <Cell title="Typ" asHeader />
                  <Cell title="Částka" asHeader className="text-right" />
                  <Cell title="Komentář" asHeader />
                  <Cell title="" asHeader />
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={`${r.kind}:${r.documentId}`} data-row={r.documentId}>
                    <Cell title={fmtCsDate(r.date)} className="whitespace-nowrap" />
                    <Cell title={r.personal?.name ?? '—'} className="text-[14px] font-bold text-ink" />
                    <td className="px-3 py-[10px] border-b border-line-soft">
                      <span className="text-[13px] font-semibold text-ink-body">
                        {CORRECTION_KINDS[r.kind]?.label ?? r.kind}
                        {r.taxType ? ` · ${TAX_TYPE_LABELS[r.taxType] ?? r.taxType}` : ''}
                      </span>
                      {r.period && (
                        <span className={`${badgeMutedCls} ml-1.5 whitespace-nowrap`} data-period={r.period}>
                          {periodLabel(r.period)}
                        </span>
                      )}
                      {r.draft && <span className={`${badgeWarnCls} ml-1.5`}>koncept</span>}
                    </td>
                    <Cell
                      title={sumLabel(r)}
                      className={`text-right whitespace-nowrap ${
                        CORRECTION_KINDS[r.kind]?.effect === '−' ? 'text-neg' : ''
                      }`}
                    />
                    <Cell title={r.text || '—'} className="text-[13px]" />
                    <td className="px-3 py-[10px] border-b border-line-soft text-right">
                      {r.readOnly ? (
                        <span className={`${badgeMutedCls} whitespace-nowrap`} title="Záznam spravuje kalendář">
                          {SOURCE_LABELS[r.source ?? ''] ?? r.source}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className={`${btnDangerCls} !px-2.5 !py-1`}
                          disabled={deleting === r.documentId}
                          onClick={() => remove(r)}
                        >
                          {deleting === r.documentId ? '…' : 'Smazat'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrapper>
        )}
        <p className={`${mutedCls} mt-3 mb-0`}>
          Záloha, výplata a daň se zobrazují v měsíci, „za který“ jsou (datum = kdy bylo skutečně vyplaceno). Koncept — nepublikovaný záznam (například odpis, který publikuje uzavření směny): ve „Mzdách“ zatím není a do součtů nahoře se nepočítá.
        </p>
      </StatSection>
    </>
  )
}
