// Настройки расчёта: пороги светофора, целевой PNO, DPH по датам.
import { useState } from 'react'

import { btnNeutralCls, btnPinkCls, cardCls, cardTitleCls, chipCls, hintCls, inputCls, labelCls } from '../../../../ui/kit'
import { saveAdSettings, type AdSettings } from '../fetch/adEconomics'

type NumKey = 'growPno' | 'holdPno' | 'cutPno' | 'targetFrom' | 'targetTo' | 'minSpend'
const FIELDS: [NumKey, string][] = [
  ['growPno', 'Наращивать до, %'],
  ['holdPno', 'Держать до, %'],
  ['cutPno', 'Резать выше, %'],
  ['targetFrom', 'Цель PNO от, %'],
  ['targetTo', 'Цель PNO до, %'],
  ['minSpend', 'Совет от расхода, Kč'],
]
const numOf = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(/\s/g, '').replace(',', '.')))

export function SettingsCard({ settings, onSaved }: { settings: AdSettings; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [nums, setNums] = useState<Record<NumKey, string>>({} as Record<NumKey, string>)
  const [vat, setVat] = useState<{ from: string; adCoef: string; vatPayer: boolean }[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const start = () => {
    setNums(Object.fromEntries(FIELDS.map(([k]) => [k, String(settings[k])])) as Record<NumKey, string>)
    setVat(settings.vat.map((v) => ({ ...v, adCoef: String(v.adCoef).replace('.', ',') })))
    setErr(null)
    setOpen(true)
  }
  const setRow = (i: number, patch: Partial<(typeof vat)[number]>) => setVat((v) => v.map((r, k) => (k === i ? { ...r, ...patch } : r)))

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await saveAdSettings({
        ...(Object.fromEntries(FIELDS.map(([k]) => [k, numOf(nums[k])])) as Record<NumKey, number>),
        vat: vat.map((v) => ({ ...v, adCoef: numOf(v.adCoef) })),
      })
      await onSaved()
      setOpen(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Не получилось сохранить')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`${cardCls} px-4 md:px-5 pt-[18px] pb-4 mb-3.5`} data-card="settings">
      <div className="flex items-center justify-between gap-3">
        <h2 className={cardTitleCls}>Настройки расчёта</h2>
        {!open && (
          <button type="button" className={btnNeutralCls} onClick={start} data-open-settings>
            Изменить
          </button>
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-4 mt-3">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 items-end">
            {FIELDS.map(([k, text]) => (
              <label key={k} className="block">
                <span className={labelCls}>{text}</span>
                <input className={`${inputCls} w-full`} inputMode="decimal" value={nums[k]} onChange={(e) => setNums((n) => ({ ...n, [k]: e.target.value }))} data-setting={k} />
              </label>
            ))}
          </div>
          <div>
            <div className={labelCls}>DPH по датам</div>
            <div className="flex flex-col gap-2.5">
              {vat.map((v, i) => (
                <div key={i} className="grid grid-cols-[1fr_90px] sm:grid-cols-[170px_90px_auto_auto] gap-2 items-center" data-vat-row>
                  <input type="date" aria-label="Действует с" className={`${inputCls} w-full`} value={v.from} onChange={(e) => setRow(i, { from: e.target.value })} />
                  <input aria-label="Коэффициент рекламы" className={`${inputCls} w-full`} inputMode="decimal" value={v.adCoef} onChange={(e) => setRow(i, { adCoef: e.target.value })} />
                  <button type="button" className={`${chipCls(v.vatPayer)} justify-self-start`} onClick={() => setRow(i, { vatPayer: !v.vatPayer })}>
                    {v.vatPayer ? '✓ салон платит DPH' : 'салон без DPH'}
                  </button>
                  {vat.length > 1 && (
                    <button type="button" className={`${btnNeutralCls} !px-2.5 !py-1 justify-self-start`} onClick={() => setVat((x) => x.filter((_, k) => k !== i))}>
                      Убрать
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" className={`${btnNeutralCls} mt-2.5`} onClick={() => setVat((v) => [...v, { from: '', adCoef: '1', vatPayer: false }])}>
              + Ещё дата
            </button>
            <div className={`${hintCls} mt-2`}>
              Число — во сколько раз реклама обходится дороже суммы из кабинета: 1 — DPH возвращается, 1,21 — вы платите 21 % сверху без возврата
              (identifikovaná osoba, с 1.1.2027).
            </div>
          </div>
          {err && <div className={`${hintCls} text-neg`}>{err}</div>}
          <div className="flex gap-2">
            <button type="button" className={btnPinkCls} disabled={busy} onClick={() => void save()} data-save-settings>
              {busy ? 'Сохраняю…' : 'Сохранить'}
            </button>
            <button type="button" className={btnNeutralCls} onClick={() => setOpen(false)}>
              Отмена
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
