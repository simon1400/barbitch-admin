// s328: «Prodej v salonu» — zákazník platí voucher na místě (terminál / hotově), administrátorka
// nebo vedení vyplní formulář, server vytvoří zaplacený voucher (číslo, cena z katalogu jako
// na webu) a pošle e-mail s PDF. Opakování se stejným requestId nevytvoří druhý voucher.
import type { SalonCatalogItem, SalonPayMethod, SalonSaleResult } from './fetch'

import { useEffect, useMemo, useState } from 'react'

import { errMsg } from '../../lib/errMsg'
import { kc } from '../../utils/money'
import {
  btnNeutralCls,
  btnPinkCls,
  cardTitleCls,
  chipCls,
  formCardCls,
  hintCls,
  inputCls,
  labelCls,
  selectCls,
} from '../../ui/kit'
import { fetchSalonCatalog, sellSalonVoucher } from './fetch'

const NAME_MAX = 40

const itemLabel = (i: SalonCatalogItem) =>
  i.kind === 'castka' ? `Voucher ${kc(i.price)}` : `${i.serviceName} — ${kc(i.price)}`

const newRequestId = () => crypto.randomUUID()

const EMPTY = { voucherId: '', forName: '', fromName: '', email: '', phone: '' }

export const SalonSaleCard = () => {
  const [catalog, setCatalog] = useState<SalonCatalogItem[] | null>(null)
  const [catalogError, setCatalogError] = useState('')
  const [form, setForm] = useState(EMPTY)
  const [payMethod, setPayMethod] = useState<SalonPayMethod | ''>('')
  const [requestId, setRequestId] = useState(newRequestId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<SalonSaleResult | null>(null)

  useEffect(() => {
    fetchSalonCatalog()
      .then(setCatalog)
      .catch((e) => setCatalogError(errMsg(e, 'Nepodařilo se načíst nabídku voucherů')))
  }, [])

  const amounts = useMemo(() => (catalog ?? []).filter((i) => i.kind === 'castka'), [catalog])
  const services = useMemo(() => (catalog ?? []).filter((i) => i.kind === 'sluzba'), [catalog])
  const selected = catalog?.find((i) => i.id === form.voucherId) ?? null

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  // Po vytvoření voucheru se formulář zamkne: opakování jde se stejným requestId (jen dopošle e-mail).
  const locked = Boolean(result)

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (!result) {
      if (!selected) return setError('Vyberte voucher')
      if (!payMethod) return setError('Vyberte, jak zákazník zaplatil')
      const ok = window.confirm(
        `Zákazník už zaplatil ${kc(selected.price)} ${payMethod === 'card' ? 'kartou' : 'hotově'}?\n\n` +
          `Vytvoří se voucher pro „${form.forName.trim()}“ a odešle se na ${form.email.trim()}.`,
      )
      if (!ok) return
    }
    setBusy(true)
    setError('')
    try {
      const r = await sellSalonVoucher({ requestId, ...form, payMethod: payMethod as SalonPayMethod })
      setResult(r)
    } catch (err) {
      setError(errMsg(err, 'Voucher se nepodařilo vytvořit'))
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setForm(EMPTY)
    setPayMethod('')
    setResult(null)
    setError('')
    setRequestId(newRequestId())
  }

  return (
    <div className={`${formCardCls} max-w-3xl mb-3.5`}>
      <h2 className={cardTitleCls}>Prodej voucheru v salonu</h2>
      <p className={`m-0 mt-1 mb-4 ${hintCls}`}>
        Zákazník platí na místě (terminál nebo hotově). Po zaplacení vyplňte formulář — voucher se
        vytvoří a do e-mailu přijde PDF, stejně jako při nákupu na webu. Platí 6 měsíců.
      </p>

      {catalogError && <p className="m-0 mb-3 text-sm font-semibold text-neg">{catalogError}</p>}

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="salon-voucher" className={labelCls}>
            Voucher
          </label>
          <select
            id="salon-voucher"
            value={form.voucherId}
            onChange={set('voucherId')}
            disabled={locked || !catalog}
            className={`${selectCls} w-full !py-[9px] !text-[15px]`}
          >
            <option value="">{catalog ? '— vyberte —' : 'Načítání…'}</option>
            {amounts.length > 0 && (
              <optgroup label="Na částku">
                {amounts.map((i) => (
                  <option key={i.id} value={i.id}>
                    {itemLabel(i)}
                  </option>
                ))}
              </optgroup>
            )}
            {services.length > 0 && (
              <optgroup label="Na službu">
                {services.map((i) => (
                  <option key={i.id} value={i.id}>
                    {itemLabel(i)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        <div>
          <label htmlFor="salon-for" className={labelCls}>
            Jméno obdarované (tiskne se na voucher)
          </label>
          <input
            id="salon-for"
            value={form.forName}
            onChange={set('forName')}
            disabled={locked}
            maxLength={NAME_MAX}
            required
            minLength={2}
            className={`${inputCls} w-full`}
            placeholder="Jana Dvořáková"
          />
          <p className={`m-0 mt-1 ${hintCls}`}>Bez „Pro“ na začátku — na voucheru už je natištěno „pro:“.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="salon-from" className={labelCls}>
              Jméno kupujícího
            </label>
            <input
              id="salon-from"
              value={form.fromName}
              onChange={set('fromName')}
              disabled={locked}
              maxLength={NAME_MAX}
              required
              minLength={2}
              className={`${inputCls} w-full`}
              placeholder="Petra Nováková"
            />
          </div>
          <div>
            <label htmlFor="salon-phone" className={labelCls}>
              Telefon (nepovinné)
            </label>
            <input
              id="salon-phone"
              type="tel"
              value={form.phone}
              onChange={set('phone')}
              disabled={locked}
              maxLength={30}
              className={`${inputCls} w-full`}
              placeholder="+420 …"
            />
          </div>
        </div>

        <div>
          <label htmlFor="salon-email" className={labelCls}>
            E-mail — kam poslat voucher
          </label>
          <input
            id="salon-email"
            type="email"
            value={form.email}
            onChange={set('email')}
            disabled={locked}
            required
            className={`${inputCls} w-full`}
            placeholder="petra@email.cz"
          />
        </div>

        <div>
          <div className={labelCls}>Zaplaceno</div>
          <div className="flex gap-2 flex-wrap">
            {(
              [
                ['card', '💳 Kartou (terminál)'],
                ['cash', '💵 Hotově'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                disabled={locked}
                onClick={() => setPayMethod(value)}
                className={chipCls(payMethod === value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="m-0 text-sm font-semibold text-neg">{error}</p>}

        {result && (
          <div
            className={`p-4 rounded-lg border text-sm font-semibold ${
              result.mailSent ? 'bg-pos-bg border-pos-line text-green-800' : 'bg-neg-bg border-neg-line text-red-800'
            }`}
          >
            <div>
              Voucher № {result.idVoucher} · {kc(result.price)}
              {result.serviceName ? ` · ${result.serviceName}` : ''} · platí do {result.validUntil}
            </div>
            <div className="mt-1">
              {result.mailSent
                ? `✓ E-mail s PDF odeslán na ${result.email}`
                : `Voucher je vytvořený, ale e-mail neodešel: ${result.mailError || 'neznámá chyba'}. Zkuste ho poslat znovu.`}
            </div>
          </div>
        )}

        <div className="flex gap-3 flex-wrap pt-1">
          {!result && (
            <button type="submit" disabled={busy || !catalog} className={`${btnPinkCls} !px-6 !py-3 !text-[14px]`}>
              {busy ? 'Vytvářím…' : 'Zaplaceno — vytvořit a poslat'}
            </button>
          )}
          {result && !result.mailSent && (
            <button type="button" disabled={busy} onClick={() => submit()} className={`${btnPinkCls} !px-6 !py-3`}>
              {busy ? 'Odesílám…' : 'Poslat e-mail znovu'}
            </button>
          )}
          {result && (
            <button type="button" onClick={reset} className={`${btnNeutralCls} !px-6 !py-3`}>
              Prodat další voucher
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
