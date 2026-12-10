// «Odpisy ze mzdy» модуля «Směna» (s333): при закрытии смены администраторка (и руководство)
// списывает с зарплаты любой сотруднице — опоздание, скидка клиентке за свой счёт и т.п. Раньше
// это делалось только в панели Strapi. Запись — ЧЕРНОВИК `payroll`: в «Зарплаты» она попадает,
// когда руководство закроет смену («Uzavření směny» → карточка «Výplaty»). Список — ручные
// списания этого дня (записи календаря — интерные услуги, коррекции — здесь не показываются).
// Удалить: свой черновик (руководство — любой), пока смена не закрыта — решает сервер (`canDelete`).
import { useState } from 'react'

import { badgeMutedCls, btnDangerCls, btnNeutralCls, btnPinkCls, cardPadCls, cardTitleCls, chipCls, hintCls, inputCls, labelCls, mutedCls, selectCls } from '../../../ui/kit'
import { PAYROLL_CHIPS, addSmenaPayroll, deleteSmenaPayroll, fmtKc, parseKc, smenaFieldError, type FieldError, type SmenaDay } from '../fetch/smena'

const fieldErrCls = 'mt-1 text-[12px] font-semibold text-neg'

const POSITION_CS: Record<string, string> = {
  master: 'mistrová',
  administrator: 'administrátorka',
  manager: 'manažerka',
}

export function OdpisyCard({ day, onSaved }: { day: SmenaDay; onSaved: (d: SmenaDay) => void }) {
  const rows = day.payrolls ?? []
  const staff = day.payrollStaff ?? []
  const anyClosed = !!day.cash?.closed
  const canAdd = day.editable && !anyClosed
  const [open, setOpen] = useState(false)
  const [personal, setPersonal] = useState('')
  const [sum, setSum] = useState('')
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<FieldError | null>(null)

  const sumNum = parseKc(sum)
  const max = day.payrollMax ?? 50000
  const sumOk = sumNum != null && sumNum > 0 && sumNum <= max
  const canSave = !busy && !!personal && sumOk && comment.trim() !== ''
  const total = rows.reduce((s, r) => s + r.sum, 0)

  const reset = () => {
    setSum('')
    setComment('')
    setErr(null)
  }

  const save = async () => {
    if (!canSave || sumNum == null) return
    setBusy('save')
    setErr(null)
    try {
      const res = await addSmenaPayroll(day.date, { personal, sum: sumNum, comment: comment.trim() })
      // сотрудница остаётся выбранной — удобно записать ещё одно
      reset()
      setOpen(false)
      onSaved(res)
    } catch (e) {
      setErr(smenaFieldError(e))
    } finally {
      setBusy(null)
    }
  }

  const remove = async (id: string, label: string) => {
    if (!window.confirm(`Smazat odpis ${label}?`)) return
    setBusy(id)
    setErr(null)
    try {
      onSaved(await deleteSmenaPayroll(day.date, id))
    } catch (e) {
      setErr(smenaFieldError(e))
    } finally {
      setBusy(null)
    }
  }

  const addChip = (c: string) => {
    if (comment.includes(c)) return
    const t = comment.trim()
    setComment(t ? `${t.replace(/[,.]$/, '')}, ${c}` : c)
  }

  const errFor = (field: string) =>
    err && err.field === field ? (
      <div className={fieldErrCls} data-field-error={field}>
        {err.text}
      </div>
    ) : null
  const generalErr = !!err && !['personal', 'sum', 'comment'].includes(err.field ?? '')

  return (
    <section className={`${cardPadCls} mb-3.5`} data-card="odpisy" data-testid="smena-odpisy">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-1">
        <h2 className={cardTitleCls}>Odpisy ze mzdy</h2>
        {rows.length > 0 && <span className={badgeMutedCls}>celkem −{fmtKc(total)}</span>}
      </div>
      <div className={`${hintCls} mb-3`}>
        Srážka zaměstnankyni (pozdní příchod, sleva klientce na její účet…). Do mezd přejde, až vedení uzavře směnu.
      </div>

      {day.payrollError && <div className={fieldErrCls}>Odpisy se nepodařilo načíst — zkuste obnovit stránku.</div>}

      {rows.length > 0 && (
        <div className="flex flex-col gap-2 mb-3" data-testid="odpisy-list">
          {rows.map((r) => (
            <div key={r.documentId} className="flex items-start justify-between gap-3 text-[13.5px]" data-payroll={r.documentId}>
              <div className="min-w-0">
                <div>
                  <b className="text-ink">{r.name || '—'}</b> <span className="font-bold text-neg whitespace-nowrap">−{fmtKc(r.sum)}</span>
                </div>
                <div className="text-ink-body break-words">{r.comment}</div>
                <div className={mutedCls}>
                  {r.by ? `zapsal/a ${r.by}` : 'zapsáno v administraci'}
                  {r.closed ? ' · ve mzdách' : ''}
                </div>
              </div>
              {r.canDelete && day.editable && (
                <button
                  type="button"
                  className={`${btnDangerCls} !px-2.5 !py-1 shrink-0`}
                  disabled={busy === r.documentId}
                  onClick={() => void remove(r.documentId, `${r.name} −${fmtKc(r.sum)}`)}
                  data-delete-payroll={r.documentId}
                >
                  {busy === r.documentId ? '…' : 'Smazat'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {!canAdd ? (
        <div className={hintCls} data-testid="odpisy-readonly">
          {anyClosed ? 'Směna je uzavřená — další odpis zapíše vedení.' : rows.length === 0 ? 'Za tento den žádné odpisy.' : 'Starší den opraví vedení.'}
        </div>
      ) : !open ? (
        <button type="button" className={btnNeutralCls} onClick={() => setOpen(true)} data-add-payroll>
          + Přidat odpis
        </button>
      ) : (
        <div className="flex flex-col gap-3" data-testid="odpisy-form">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-3">
            <label className="block">
              <span className={labelCls}>Komu</span>
              <select className={`${selectCls} w-full`} value={personal} onChange={(e) => setPersonal(e.target.value)} data-field="personal">
                <option value="">— vyberte —</option>
                {staff.map((p) => (
                  <option key={p.documentId} value={p.documentId}>
                    {p.name}
                    {p.position && POSITION_CS[p.position] ? ` · ${POSITION_CS[p.position]}` : ''}
                  </option>
                ))}
              </select>
              {errFor('personal')}
            </label>
            <label className="block">
              <span className={labelCls}>Částka, Kč</span>
              <input className={`${inputCls} w-full`} inputMode="numeric" placeholder="0" value={sum} onChange={(e) => setSum(e.target.value)} data-field="sum" />
              {sum !== '' && !sumOk && <div className={fieldErrCls}>{sumNum != null && sumNum > max ? `Nejvýš ${fmtKc(max)}` : 'Celé koruny větší než 0'}</div>}
              {errFor('sum')}
            </label>
          </div>
          <label className="block">
            <span className={labelCls}>Za co</span>
            <div className="flex gap-1.5 flex-wrap mb-2">
              {PAYROLL_CHIPS.map((c) => (
                <button key={c} type="button" className={chipCls(comment.includes(c))} onClick={() => addChip(c)}>
                  {c}
                </button>
              ))}
            </div>
            <input className={`${inputCls} w-full`} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} data-field="comment" />
            {errFor('comment')}
          </label>
          {generalErr && <div className={fieldErrCls}>{err?.text}</div>}
          <div className="flex gap-2">
            <button type="button" className={btnPinkCls} disabled={!canSave} onClick={() => void save()} data-save="payroll">
              {busy === 'save' ? 'Ukládám…' : 'Zapsat odpis'}
            </button>
            <button
              type="button"
              className={btnNeutralCls}
              onClick={() => {
                setOpen(false)
                reset()
              }}
            >
              Zrušit
            </button>
          </div>
        </div>
      )}
      {!open && generalErr && <div className={fieldErrCls}>{err?.text}</div>}
    </section>
  )
}
