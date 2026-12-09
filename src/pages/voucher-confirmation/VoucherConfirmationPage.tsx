import { useState, useEffect } from 'react'
import { errMsg } from '../../lib/errMsg'
import { formCardCls, hintCls, kickerCls, pageShellCls } from '../../ui/kit'
import { Axios } from '../../lib/api'
import { sendVoucherConfirmation } from '../../lib/campaignApi'
import { CardPaymentsCard } from './CardPaymentsCard'
import { PaperQueueCard } from './PaperQueueCard'
import { SalonSaleCard } from './SalonSaleCard'
import { useAppContext } from '../../context/useAppContext'

interface FormData {
  email: string
  buyerName: string
  recipientName: string
  voucherId: string
  validUntil: string
  /** s274: z vybraného voucheru — e-mail pak píše pravidla voucheru na službu */
  serviceName?: string
  /** s328: částka vybraného voucheru — podle ní se vybere šablona PDF */
  sum?: number
  /** s329: tištěný voucher — PDF e-mailem se neposílá nikdy */
  paper?: boolean
}

/** s328: šablony PDF na částku (client public/vouchers/<sum>.pdf). Voucher na službu má vlastní. */
const PDF_AMOUNTS = [500, 1000, 1500, 2000]

const canAttachPdf = (f: FormData): boolean =>
  !f.paper && Number(f.sum) > 0 && (Boolean(f.serviceName) || PDF_AMOUNTS.includes(Number(f.sum)))

/** s329: tištěný voucher (vyzvednutí / pošta / AlzaBox / předán hned) */
const isPaper = (v: { deliveryMethod?: string | null }) =>
  Boolean(v.deliveryMethod) && v.deliveryMethod !== 'email'

interface Voucher {
  id: number
  name: string
  for: string
  sum: number
  email: string
  phone: string
  dateOrder: string
  datePay: string | null
  dateRealized: string | null
  commentAdmin: string
  comentUser: string
  idVoucher: string
  /** Voucher na službu (web od s274) — jinak na částku. */
  serviceName?: string | null
  /** s275: `paid` = zaplaceno kartou (e-mail s PDF odešel sám), `refunded` = peníze vráceny. */
  paymentStatus?: 'manual' | 'pending' | 'paid' | 'cancelled' | 'refunded' | null
  /** s329/s331: email | pickup | post | post_registered | alzabox | handover */
  deliveryMethod?: string | null
}

const VoucherConfirmationPage = () => {
  // s328: administrátorka tu jen prodává v salonu; ruční potvrzení a platby kartou — vedení
  const { userRole } = useAppContext()
  const isManagement = userRole === 'owner' || userRole === 'manager'
  const [vouchers, setVouchers] = useState<Voucher[]>([])
  const [selectedVoucherId, setSelectedVoucherId] = useState<string>('')
  const [formData, setFormData] = useState<FormData>({
    email: '',
    buyerName: '',
    recipientName: '',
    voucherId: '',
    validUntil: '',
  })

  // s328: voucher prodaný v salonu (terminál) — e-mail rovnou s PDF, jako při platbě na webu
  const [attachPdf, setAttachPdf] = useState(true)
  const [loading, setLoading] = useState(false)
  const [loadingVouchers, setLoadingVouchers] = useState(true)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Fetch vouchers from Strapi
  useEffect(() => {
    if (!isManagement) return
    const fetchVouchers = async () => {
      try {
        const response = await Axios.get<Voucher[]>('/api/vouchers?filters[dateRealized][$null]=true&filters[datePay][$notNull]=true&sort=dateOrder:desc')
        // Axios interceptor returns response.data.data, so response is already the array
        // s275: vouchery s vrácenými penězi už neplatí — nenabízet
        setVouchers(((response || []) as unknown as Voucher[]).filter((v) => v.paymentStatus !== 'refunded'))
      } catch (error) {
        console.error('Error fetching vouchers:', error)
        setMessage({ type: 'error', text: 'Nepodařilo se načíst vouchery' })
      } finally {
        setLoadingVouchers(false)
      }
    }

    fetchVouchers()
  }, [isManagement])

  // Handle voucher selection
  const handleVoucherSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const voucherId = e.target.value
    setSelectedVoucherId(voucherId)

    if (!voucherId) {
      setFormData({
        email: '',
        buyerName: '',
        recipientName: '',
        voucherId: '',
        validUntil: '',
      })
      return
    }

    const voucher = vouchers.find(v => v.id.toString() === voucherId)
    if (voucher) {
      // Calculate valid until date (6 months from order date)
      const orderDate = new Date(voucher.dateOrder)
      const validUntil = new Date(orderDate)
      validUntil.setMonth(validUntil.getMonth() + 6)
      const formattedDate = validUntil.toLocaleDateString('cs-CZ')

      setFormData({
        email: voucher.email || '',
        // s331: web jméno kupujícího nesbírá — v `name` bývá e-mail; ten do oslovení nepatří
        buyerName: voucher.name && !voucher.name.includes('@') ? voucher.name : '',
        recipientName: voucher.for || '',
        voucherId: voucher.idVoucher || '',
        validUntil: formattedDate,
        serviceName: voucher.serviceName || undefined,
        sum: Number(voucher.sum) || undefined,
        paper: isPaper(voucher),
      })
      setAttachPdf(true)
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setMessage(null)

    try {
      const withPdf = attachPdf && canAttachPdf(formData)
      await sendVoucherConfirmation({
        email: formData.email,
        buyerName: formData.buyerName,
        recipientName: formData.recipientName,
        voucherId: formData.voucherId,
        validUntil: formData.validUntil,
        serviceName: formData.serviceName,
        ...(withPdf ? { attachPdfSum: Number(formData.sum) } : {}),
      })
      setMessage({
        type: 'success',
        text: withPdf ? 'Email s PDF voucheru byl úspěšně odeslán!' : 'Email byl úspěšně odeslán!',
      })
      // Reset form
      setSelectedVoucherId('')
      setFormData({
        email: '',
        buyerName: '',
        recipientName: '',
        voucherId: '',
        validUntil: '',
      })
    } catch (error) {
      console.error('Error sending email:', error)
      // сервер объясняет причину (нет прав / битый адрес / секрет не настроен)
      setMessage({
        type: 'error',
        text: errMsg(error, 'Chyba při odesílání emailu'),
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={pageShellCls}>
        <div>
          <div className={kickerCls}>Barbitch Admin</div>
          <h1 className="m-0 mb-[18px] text-[24px] leading-[1.2] font-extrabold text-ink">Vouchery</h1>

          <PaperQueueCard />

          <SalonSaleCard />

          {isManagement && (
          <>
          <CardPaymentsCard />

          <div className={`${formCardCls} max-w-3xl`}>
            <h2 className="m-0 text-[15px] font-extrabold text-ink">Potvrzení voucheru</h2>
            <p className={`m-0 mt-1 mb-4 ${hintCls}`}>
              Odeslat email klientovi s potvrzením, že voucher byl zaplacen a je aktivní
            </p>
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Voucher Select */}
              <div>
                <label htmlFor="voucherSelect" className="block text-sm font-semibold text-ink-body mb-2">
                  Vybrat voucher ze Strapi
                </label>
                {loadingVouchers ? (
                  <div className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink-soft">
                    Načítání voucherů...
                  </div>
                ) : (
                  <select
                    id="voucherSelect"
                    value={selectedVoucherId}
                    onChange={handleVoucherSelect}
                    className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                  >
                    <option value="">-- Vyberte voucher nebo vyplňte ručně --</option>
                    {vouchers.map((voucher) => (
                      <option key={voucher.id} value={voucher.id}>
                        {voucher.paymentStatus === 'paid' ? '💳 ' : ''}{isPaper(voucher) ? '📮 ' : ''}#{voucher.idVoucher} - {voucher.name} → {voucher.for} ({voucher.serviceName ? `${voucher.serviceName}, ` : ''}{voucher.sum} Kč) - {new Date(voucher.dateOrder).toLocaleDateString('cs-CZ')}
                      </option>
                    ))}
                  </select>
                )}
                <p className="text-sm font-normal text-ink-soft mt-1">
                  Zobrazeny pouze vouchery bez dateRealized. 💳 = zaplaceno kartou, e-mail s PDF už odešel sám. 📮 = tištěný voucher (bez PDF, vyřizuje se v bloku nahoře).
                </p>
                {formData.serviceName && (
                  <p className="text-sm font-semibold text-pink-700 mt-1">
                    🎟 Voucher na službu „{formData.serviceName}“ — e-mail uvede pravidla pro voucher na službu.
                  </p>
                )}
              </div>

              <div className="border-t border-line pt-6"></div>
              {/* Email */}
              <div>
                <label htmlFor="email" className="block text-sm font-semibold text-ink-body mb-2">
                  Email příjemce <span className="text-neg">*</span>
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                  placeholder="example@email.com"
                />
              </div>

              {/* Buyer Name */}
              <div>
                <label htmlFor="buyerName" className="block text-sm font-semibold text-ink-body mb-2">
                  Jméno objednatele <span className="text-ink-faint font-normal">(nepovinné — bez něj neutrální pozdrav)</span>
                </label>
                <input
                  type="text"
                  id="buyerName"
                  name="buyerName"
                  value={formData.buyerName}
                  onChange={handleChange}
                  className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                  placeholder="Petra Nováková"
                />
              </div>

              {/* Recipient Name */}
              <div>
                <label htmlFor="recipientName" className="block text-sm font-semibold text-ink-body mb-2">
                  Jméno příjemce voucheru <span className="text-neg">*</span>
                </label>
                <input
                  type="text"
                  id="recipientName"
                  name="recipientName"
                  value={formData.recipientName}
                  onChange={handleChange}
                  required
                  className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                  placeholder="Jana Dvořáková"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Voucher ID */}
                <div>
                  <label htmlFor="voucherId" className="block text-sm font-semibold text-ink-body mb-2">
                    ID voucheru <span className="text-neg">*</span>
                  </label>
                  <input
                    type="text"
                    id="voucherId"
                    name="voucherId"
                    value={formData.voucherId}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                    placeholder="12345"
                  />
                </div>

                {/* Valid Until */}
                <div>
                  <label htmlFor="validUntil" className="block text-sm font-semibold text-ink-body mb-2">
                    Platný do <span className="text-neg">*</span>
                  </label>
                  <input
                    type="text"
                    id="validUntil"
                    name="validUntil"
                    value={formData.validUntil}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                    placeholder="31.12.2025"
                  />
                </div>
              </div>

              <p className="text-sm text-ink-soft">Formát data: DD.MM.YYYY</p>

              {/* s328: PDF voucheru v příloze — pro voucher prodaný v salonu přes terminál */}
              <div>
                <label
                  className={`flex items-center gap-2 text-sm font-semibold ${
                    canAttachPdf(formData) ? 'text-ink-body cursor-pointer' : 'text-ink-soft cursor-not-allowed'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={attachPdf && canAttachPdf(formData)}
                    disabled={!canAttachPdf(formData)}
                    onChange={(e) => setAttachPdf(e.target.checked)}
                    className="h-4 w-4 accent-pink-600"
                  />
                  Přiložit PDF voucheru
                </label>
                <p className="text-sm font-normal text-ink-soft mt-1">
                  {formData.paper
                    ? 'Tištěný voucher — PDF se e-mailem neposílá (zákaznice dostane papírový).'
                    : !selectedVoucherId || !formData.sum
                    ? 'PDF jde přiložit jen k voucheru vybranému ze seznamu.'
                    : canAttachPdf(formData)
                      ? `PDF se vyplní jménem „${formData.recipientName || '…'}“, číslem a platností z formuláře.`
                      : `Pro částku ${formData.sum} Kč není šablona PDF (jen ${PDF_AMOUNTS.join(' / ')} Kč nebo voucher na službu) — odejde e-mail bez PDF.`}
                </p>
              </div>

              {/* Message */}
              {message && (
                <div
                  className={`p-4 rounded-lg border ${
                    message.type === 'success'
                      ? 'bg-pos-bg border-pos-line text-green-800'
                      : 'bg-neg-bg border-neg-line text-red-800'
                  }`}
                >
                  <div className="flex items-center">
                    <span className="font-medium">{message.text}</span>
                  </div>
                </div>
              )}

              {/* Submit Button */}
              <div className="flex gap-4 pt-4">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-8 py-3 bg-brand text-white font-semibold rounded-lg hover:bg-brand-press transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-md hover:shadow-lg"
                >
                  {loading ? 'Odesílání...' : 'Odeslat email'}
                </button>

                <a
                  href="/"
                  className="px-8 py-3 bg-gray-200 text-ink-body font-semibold rounded-lg hover:bg-gray-300 transition-colors shadow-md"
                >
                  Zpět
                </a>
              </div>
            </form>
          </div>
          </>
          )}
        </div>
    </div>
  )
}

export default VoucherConfirmationPage
