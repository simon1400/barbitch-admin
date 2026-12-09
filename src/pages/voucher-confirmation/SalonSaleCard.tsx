// s328: «Prodej v salonu» — zákazník platí voucher na místě (terminál / hotově), administrátorka
// nebo vedení vyplní formulář, server vytvoří zaplacený voucher (číslo, cena z katalogu jako
// na webu) a pošle e-mail s PDF. Opakování se stejným requestId nevytvoří druhý voucher.
// s331: jako na webu — nejdřív forma (e-mail | tištěný), u tištěného doprava: předán hned, vyzvedne
// později, pošta obyčejně / doporučeně (adresa), Zásilkovna (místo ručně). Kupující nepovinný.
import type { PaperDelivery, SalonCatalogItem, SalonPayMethod, SalonSaleResult, VoucherDelivery } from './fetch'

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
import {
  DELIVERY_FEE,
  DELIVERY_SHORT,
  fetchSalonCatalog,
  isPostal,
  openVoucherPrint,
  PAPER_FEE,
  sellSalonVoucher,
  surchargeOf,
} from './fetch'

const NAME_MAX = 40

const itemLabel = (i: SalonCatalogItem) =>
  i.kind === 'castka' ? `Voucher ${kc(i.price)}` : `${i.serviceName} — ${kc(i.price)}`

const newRequestId = () => crypto.randomUUID()

const EMPTY = {
  voucherId: '',
  forName: '',
  fromName: '',
  email: '',
  phone: '',
  // s329/s331: pošta / Zásilkovna — adresát / příjemce, adresa, výdejní místo (ručně, z mapy zasilkovna.cz)
  recipientName: '',
  addressStreet: '',
  addressCity: '',
  addressZip: '',
  pointId: '',
  pointName: '',
  pointAddress: '',
}

// s331: doprava tištěného voucheru (PAPER_VOUCHER_V2_PROMPT.md §5). Doplatek počítá server, tady jen k zobrazení.
const PAPER_OPTIONS: { value: PaperDelivery; hint: string }[] = [
  { value: 'handover', hint: 'Vytisknete a předáte hned teď' },
  { value: 'pickup', hint: 'Vytisknete později, zákaznice si přijde, dostane e-mail' },
  { value: 'post', hint: 'Známka A, bez sledování; když nedorazí, pošleme znovu zdarma' },
  { value: 'post_registered', hint: 'Podat na poště, podací číslo pak do fronty' },
  { value: 'packeta', hint: 'Výdejní místo / Z-BOX, místo opíšete z mapy zasilkovna.cz' },
]

const doneText = (r: SalonSaleResult) => {
  if (r.delivery === 'handover') return '✓ Voucher je vyřízený — vytiskněte ho a předejte zákaznici.'
  if (r.delivery === 'email') {
    return r.mailSent
      ? `✓ E-mail s PDF odeslán na ${r.email}`
      : `Voucher je vytvořený, ale e-mail neodešel: ${r.mailError || 'neznámá chyba'}. Zkuste ho poslat znovu.`
  }
  const next = 'Voucher je v bloku „Tištěné vouchery – k vyřízení“ nahoře.'
  return r.mailSent
    ? `✓ E-mail o zaplacení odeslán na ${r.email}. ${next}`
    : `Voucher je vytvořený, ale e-mail o zaplacení neodešel: ${r.mailError || 'neznámá chyba'}. ${next}`
}

export const SalonSaleCard = () => {
  const [catalog, setCatalog] = useState<SalonCatalogItem[] | null>(null)
  const [catalogError, setCatalogError] = useState('')
  const [form, setForm] = useState(EMPTY)
  const [payMethod, setPayMethod] = useState<SalonPayMethod | ''>('')
  const [paper, setPaper] = useState(false)
  const [paperDelivery, setPaperDelivery] = useState<PaperDelivery>('handover')
  const delivery: VoucherDelivery = paper ? paperDelivery : 'email'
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
  const surcharge = surchargeOf(delivery)
  const total = selected ? selected.price + surcharge : null
  const emailOptional = delivery === 'handover'

  // Po vytvoření voucheru se formulář zamkne: opakování jde se stejným requestId (jen dopošle e-mail).
  const locked = Boolean(result)

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (!result) {
      if (!selected) return setError('Vyberte voucher')
      if (!payMethod) return setError('Vyberte, jak zákazník zaplatil')
      const where =
        delivery === 'email'
          ? `a odešle se na ${form.email.trim()}`
          : delivery === 'handover'
            ? 'a hned se otevře k tisku'
            : 'a přidá se do „Tištěné vouchery – k vyřízení“'
      const ok = window.confirm(
        `Zákazník už zaplatil ${kc(selected.price + surcharge)} ${payMethod === 'card' ? 'kartou' : 'hotově'}?` +
          (surcharge ? ` (voucher ${kc(selected.price)} + ${kc(surcharge)} doplatek)` : '') +
          `\n\nVytvoří se voucher pro „${form.forName.trim()}“ ${where}.`,
      )
      if (!ok) return
    }
    // „předán hned“: okno k tisku otevřít už při kliknutí, jinak ho prohlížeč po čekání zablokuje
    const printWin = !result && delivery === 'handover' ? window.open('', '_blank') : null
    setBusy(true)
    setError('')
    try {
      const r = await sellSalonVoucher({
        requestId,
        voucherId: form.voucherId,
        forName: form.forName,
        fromName: form.fromName,
        email: form.email,
        phone: form.phone,
        payMethod: payMethod as SalonPayMethod,
        form: paper ? 'paper' : 'email',
        ...(paper ? { delivery: paperDelivery } : {}),
        ...(paper && isPostal(paperDelivery)
          ? {
              recipientName: form.recipientName,
              addressStreet: form.addressStreet,
              addressCity: form.addressCity,
              addressZip: form.addressZip,
            }
          : {}),
        ...(paper && paperDelivery === 'packeta'
          ? {
              recipientName: form.recipientName,
              pickupPoint: { id: form.pointId.trim(), name: form.pointName, street: form.pointAddress },
            }
          : {}),
      })
      setResult(r)
      if (printWin) await openVoucherPrint(r.documentId, printWin).catch((e) => setError(errMsg(e, 'PDF k tisku se nepodařilo otevřít')))
    } catch (err) {
      printWin?.close()
      setError(errMsg(err, 'Voucher se nepodařilo vytvořit'))
    } finally {
      setBusy(false)
    }
  }

  const printAgain = () => {
    if (!result) return
    const win = window.open('', '_blank')
    openVoucherPrint(result.documentId, win).catch((e) => setError(errMsg(e, 'PDF k tisku se nepodařilo otevřít')))
  }

  const reset = () => {
    setForm(EMPTY)
    setPayMethod('')
    setPaper(false)
    setPaperDelivery('handover')
    setResult(null)
    setError('')
    setRequestId(newRequestId())
  }

  return (
    <div className={`${formCardCls} max-w-3xl mb-3.5`}>
      <h2 className={cardTitleCls}>Prodej voucheru v salonu</h2>
      <p className={`m-0 mt-1 mb-4 ${hintCls}`}>
        Zákazník platí na místě (terminál nebo hotově). Po zaplacení vyplňte formulář — voucher se
        vytvoří a podle formy přijde PDF e-mailem, nebo ho vytisknete na růžový papír. Platí 6 měsíců.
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
          <div className={labelCls}>Forma voucheru</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                [false, 'E-mailem (PDF)', 'PDF přijde e-mailem hned', 0],
                [true, 'Tištěný', 'Na růžovém papíře, v obálce', PAPER_FEE],
              ] as const
            ).map(([isPaper, title, hint, fee]) => (
              <button
                key={title}
                type="button"
                disabled={locked}
                onClick={() => setPaper(isPaper)}
                aria-pressed={paper === isPaper}
                className={`${chipCls(paper === isPaper)} !text-left !py-2 !h-auto`}
              >
                <span className="block font-bold">
                  {title}
                  {fee ? ` +${kc(fee)}` : ''}
                </span>
                <span className="block text-[12px] font-medium opacity-80">{hint}</span>
              </button>
            ))}
          </div>
        </div>

        {paper && (
          <div>
            <div className={labelCls}>Doprava</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PAPER_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  disabled={locked}
                  onClick={() => setPaperDelivery(o.value)}
                  aria-pressed={paperDelivery === o.value}
                  className={`${chipCls(paperDelivery === o.value)} !text-left !py-2 !h-auto`}
                >
                  <span className="block font-bold">
                    {DELIVERY_SHORT[o.value]} {DELIVERY_FEE[o.value] ? `+${kc(DELIVERY_FEE[o.value])}` : '· zdarma'}
                  </span>
                  <span className="block text-[12px] font-medium opacity-80">{o.hint}</span>
                </button>
              ))}
            </div>
          </div>
        )}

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
              Jméno kupujícího (nepovinné)
            </label>
            <input
              id="salon-from"
              value={form.fromName}
              onChange={set('fromName')}
              disabled={locked}
              maxLength={NAME_MAX}
              className={`${inputCls} w-full`}
              placeholder="Petra Nováková"
            />
          </div>
          <div>
            <label htmlFor="salon-phone" className={labelCls}>
              {delivery === 'packeta' ? 'Telefon (pro Zásilkovnu)' : 'Telefon (nepovinné)'}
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
            {delivery === 'email'
              ? 'E-mail — kam poslat voucher'
              : emailOptional
                ? 'E-mail (nepovinné)'
                : 'E-mail — kam napsat, až bude voucher připravený / odeslaný'}
          </label>
          <input
            id="salon-email"
            type="email"
            value={form.email}
            onChange={set('email')}
            disabled={locked}
            required={!emailOptional}
            className={`${inputCls} w-full`}
            placeholder="petra@email.cz"
          />
        </div>

        {isPostal(delivery) && (
          <div className="p-3 rounded-lg bg-surface-tile space-y-3">
            <p className={`m-0 ${hintCls}`}>
              {delivery === 'post'
                ? 'Obyčejné psaní — bez sledování. Kdyby nedorazilo, pošleme voucher znovu zdarma.'
                : 'Doporučené psaní — podací číslo z pošty pak vepíšete do bloku „Tištěné vouchery“, zákaznice ho dostane e-mailem.'}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="salon-addressee" className={labelCls}>
                  Jméno a příjmení adresáta
                </label>
                <input
                  id="salon-addressee"
                  value={form.recipientName}
                  onChange={set('recipientName')}
                  disabled={locked}
                  maxLength={80}
                  className={`${inputCls} w-full`}
                  placeholder="Anna Nováková"
                />
              </div>
              <div>
                <label htmlFor="salon-street" className={labelCls}>
                  Ulice a číslo popisné
                </label>
                <input
                  id="salon-street"
                  value={form.addressStreet}
                  onChange={set('addressStreet')}
                  disabled={locked}
                  maxLength={120}
                  autoComplete="off"
                  className={`${inputCls} w-full`}
                  placeholder="Křenová 16"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="salon-city" className={labelCls}>
                  Město
                </label>
                <input
                  id="salon-city"
                  value={form.addressCity}
                  onChange={set('addressCity')}
                  disabled={locked}
                  maxLength={60}
                  className={`${inputCls} w-full`}
                  placeholder="Brno"
                />
              </div>
              <div>
                <label htmlFor="salon-zip" className={labelCls}>
                  PSČ
                </label>
                <input
                  id="salon-zip"
                  value={form.addressZip}
                  onChange={set('addressZip')}
                  disabled={locked}
                  inputMode="numeric"
                  maxLength={6}
                  className={`${inputCls} w-full`}
                  placeholder="602 00"
                />
              </div>
            </div>
          </div>
        )}

        {delivery === 'packeta' && (
          <div className="p-3 rounded-lg bg-surface-tile space-y-3">
            <p className={`m-0 ${hintCls}`}>
              Výdejní místo najděte na mapě zasilkovna.cz/pobocky a opište jeho číslo (ID) a název. Zásilku pak
              založíte v kabinetu Zásilkovny z bloku „Tištěné vouchery“.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="salon-recipient" className={labelCls}>
                  Příjemce zásilky (jméno a příjmení)
                </label>
                <input
                  id="salon-recipient"
                  value={form.recipientName}
                  onChange={set('recipientName')}
                  disabled={locked}
                  maxLength={80}
                  className={`${inputCls} w-full`}
                  placeholder="Petra Nováková"
                />
              </div>
              <div>
                <label htmlFor="salon-point-id" className={labelCls}>
                  Číslo (ID) výdejního místa
                </label>
                <input
                  id="salon-point-id"
                  value={form.pointId}
                  onChange={set('pointId')}
                  disabled={locked}
                  inputMode="numeric"
                  maxLength={12}
                  className={`${inputCls} w-full`}
                  placeholder="např. 1234"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="salon-point-name" className={labelCls}>
                  Název místa
                </label>
                <input
                  id="salon-point-name"
                  value={form.pointName}
                  onChange={set('pointName')}
                  disabled={locked}
                  maxLength={120}
                  className={`${inputCls} w-full`}
                  placeholder="Z-BOX Brno, Křenová"
                />
              </div>
              <div>
                <label htmlFor="salon-point-address" className={labelCls}>
                  Adresa místa
                </label>
                <input
                  id="salon-point-address"
                  value={form.pointAddress}
                  onChange={set('pointAddress')}
                  disabled={locked}
                  maxLength={120}
                  className={`${inputCls} w-full`}
                  placeholder="Křenová 1, 602 00 Brno"
                />
              </div>
            </div>
            <p className={`m-0 ${hintCls}`}>Telefon výše je pro Zásilkovnu povinný.</p>
          </div>
        )}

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

        {total !== null && (
          <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
            <span className="text-[14px] font-bold text-ink-body">
              K zaplacení
              {surcharge ? (
                <span className={`block ${hintCls}`}>
                  voucher {kc(selected!.price)} + tisk a obálka {kc(PAPER_FEE)}
                  {paper && DELIVERY_FEE[paperDelivery] ? ` + doprava ${kc(DELIVERY_FEE[paperDelivery])}` : ''}
                </span>
              ) : null}
            </span>
            <span className="text-[28px] font-extrabold text-brand-dark whitespace-nowrap">{kc(total)}</span>
          </div>
        )}

        {error && <p className="m-0 text-sm font-semibold text-neg">{error}</p>}

        {result && (
          <div
            className={`p-4 rounded-lg border text-sm font-semibold ${
              result.mailSent ? 'bg-pos-bg border-pos-line text-green-800' : 'bg-neg-bg border-neg-line text-red-800'
            }`}
          >
            <div>
              Voucher № {result.idVoucher} · {kc(result.price)}
              {result.surcharge ? ` + ${kc(result.surcharge)}` : ''}
              {result.serviceName ? ` · ${result.serviceName}` : ''} · platí do {result.validUntil}
            </div>
            <div className="mt-1">{doneText(result)}</div>
          </div>
        )}

        <div className="flex gap-3 flex-wrap pt-1">
          {!result && (
            <button type="submit" disabled={busy || !catalog} className={`${btnPinkCls} !px-6 !py-3 !text-[14px]`}>
              {busy ? 'Vytvářím…' : delivery === 'email' ? 'Zaplaceno — vytvořit a poslat' : 'Zaplaceno — vytvořit voucher'}
            </button>
          )}
          {result && result.delivery === 'handover' && (
            <button type="button" onClick={printAgain} className={`${btnPinkCls} !px-6 !py-3`}>
              🖨 Vytisknout voucher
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
