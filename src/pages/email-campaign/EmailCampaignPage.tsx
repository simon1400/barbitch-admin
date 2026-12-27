import { useState, useEffect } from 'react'
import { errMsg } from '../../lib/errMsg'
import { sendCampaign, skippedSummary } from '../../lib/campaignApi'
import { formCardCls, hintCls, kickerCls, pageShellCls, tabPillCls } from '../../ui/kit'
import { CampaignResults } from './CampaignResults'
import { ScheduledCampaigns } from './ScheduledCampaigns'
import { Unsubscribes } from './Unsubscribes'

// Example emails list for bulk
const exampleBulkEmails = `example1@email.com
example2@email.com
example3@email.com`

interface EmailRecipient {
  email: string
  variables?: Record<string, string>
}

type CampaignMode = 'personalized' | 'bulk'

// s335: + «Odhlášení» (отписки переехали сюда из аналитики напоминаний)
type PageTab = 'campaigns' | 'results' | 'unsubscribes'
const TAB_PARAM: Record<string, PageTab> = { vysledky: 'results', odhlaseni: 'unsubscribes' }

interface TemplateConfig {
  name: string
  title: string
  subject: string
  variables: string[]
  exampleJson: string
}

const NO_VARS_EXAMPLE = JSON.stringify([{ email: 'example1@email.com' }, { email: 'example2@email.com' }], null, 2)

const templates: Record<string, TemplateConfig> = {
  // s323: декабрьские письма — без переменных, обычно уходят сами (блок выше)
  'xmas-termine': {
    name: 'Vánoce: poslední termíny',
    title: 'Stihni to do Vánoc: poslední volné termíny',
    subject: 'Stihni to do Vánoc: poslední volné termíny',
    variables: [],
    exampleJson: NO_VARS_EXAMPLE,
  },
  'xmas-voucher': {
    name: 'Vánoce: voucher',
    title: 'Dárek, který si vybere sama: voucher do Bar.Bitch',
    subject: 'Dárek, který si vybere sama: voucher do Bar.Bitch',
    variables: [],
    exampleJson: NO_VARS_EXAMPLE,
  },
  silvestr: {
    name: 'Silvestr',
    title: 'Silvestr se blíží. Máš nehty?',
    subject: 'Silvestr se blíží. Máš nehty?',
    variables: [],
    exampleJson: NO_VARS_EXAMPLE,
  },
  'pf-2027': {
    name: 'PF 2027: poděkování',
    title: 'Díky za rok 2026! Volné termíny máme ještě letos',
    subject: 'Díky za rok 2026! Volné termíny máme ještě letos',
    variables: [],
    exampleJson: NO_VARS_EXAMPLE,
  },
}

const EmailCampaignPage = () => {
  // s326: вкладки «Kampaně» (план + ручная отправка) / «Výsledky» (таблицы броней по рассылкам)
  const [tab, setTab] = useState<PageTab>(
    () => TAB_PARAM[new URLSearchParams(window.location.search).get('tab') || ''] || 'campaigns',
  )
  const [mode, setMode] = useState<CampaignMode>('personalized')
  // шаблон выбирают явно: предвыбранное старое письмо легко отправить случайно (s362)
  const [template, setTemplate] = useState('')
  const [subject, setSubject] = useState('')
  const [recipientsJson, setRecipientsJson] = useState('')
  const [bulkEmails, setBulkEmails] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string; details?: string } | null>(null)

  // Update subject when template changes
  useEffect(() => {
    setSubject(templates[template]?.subject ?? '')
  }, [template])

  const currentTemplate: TemplateConfig | undefined = templates[template]

  const handleSendEmails = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setMessage(null)

    try {
      let recipients: EmailRecipient[] = []

      if (mode === 'personalized') {
        // Parse JSON for personalized emails
        try {
          recipients = JSON.parse(recipientsJson)
          if (!Array.isArray(recipients)) {
            throw new Error('JSON must be an array')
          }
        } catch (error) {
          console.error(error)
          setMessage({ type: 'error', text: 'Neplatný JSON formát' })
          setLoading(false)
          return
        }
      } else {
        // Parse email list for bulk emails
        const emails = bulkEmails.split('\n').map(e => e.trim()).filter(e => e)
        if (emails.length === 0) {
          setMessage({ type: 'error', text: 'Zadejte alespoň jeden email' })
          setLoading(false)
          return
        }
        recipients = emails.map(email => ({ email }))
      }

      // Отправка через Strapi: там проверяются права владельца и отсеиваются
      // отписавшиеся (NEZASÍLAT), заблокированные и битые адреса (s175).
      const data = await sendCampaign(template, subject, recipients, 'manual')

      const skipTotal =
        data.skipped.optOut +
        data.skipped.blacklisted +
        data.skipped.noConsent +
        data.skipped.invalid +
        data.skipped.duplicate
      const parts: string[] = []
      if (data.failed > 0) parts.push(`Selhalo: ${data.failed}`)
      if (skipTotal > 0) parts.push(`Vynecháno ${skipTotal} — ${skippedSummary(data.skipped)}`)

      setMessage({
        type: 'success',
        text: `Úspěšně odesláno ${data.successful} z ${data.total} emailů`,
        details: parts.length ? parts.join(' · ') : undefined,
      })
      // Clear form
      if (mode === 'personalized') {
        setRecipientsJson('')
      } else {
        setBulkEmails('')
      }
    } catch (error) {
      console.error('Error sending emails:', error)
      setMessage({
        type: 'error',
        text: errMsg(error, 'Chyba při odesílání emailů'),
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={pageShellCls}>
        <div>
          <div className={kickerCls}>Barbitch Admin</div>
          <h1 className="m-0 mb-1.5 text-[24px] leading-[1.2] font-extrabold text-ink">
            Email kampaň
          </h1>
          <p className={`m-0 mb-[18px] ${hintCls}`}>
            Odeslat marketingové emaily zákazníkům s personalizací nebo hromadně
          </p>

          <div className="flex gap-1.5 flex-wrap mb-4" role="tablist" data-testid="email-campaign-tabs">
            <button type="button" role="tab" aria-selected={tab === 'campaigns'} className={tabPillCls(tab === 'campaigns')} onClick={() => setTab('campaigns')} data-tab="campaigns">
              Kampaně
            </button>
            <button type="button" role="tab" aria-selected={tab === 'results'} className={tabPillCls(tab === 'results')} onClick={() => setTab('results')} data-tab="results">
              Výsledky
            </button>
            <button type="button" role="tab" aria-selected={tab === 'unsubscribes'} className={tabPillCls(tab === 'unsubscribes')} onClick={() => setTab('unsubscribes')} data-tab="unsubscribes">
              Odhlášení
            </button>
          </div>

          {tab === 'results' && <CampaignResults />}
          {tab === 'unsubscribes' && <Unsubscribes />}

          <div className={tab === 'campaigns' ? '' : 'hidden'}>
          <ScheduledCampaigns onShowResults={() => setTab('results')} />

          <div className={`${formCardCls} max-w-4xl`}>
            <form onSubmit={handleSendEmails} className="space-y-6">
              {/* Mode Selection */}
              <div>
                <label className="block text-sm font-semibold text-ink-body mb-3">
                  Režim odeslání
                </label>
                <div className="flex gap-4">
                  <label className="flex items-center cursor-pointer">
                    <input
                      type="radio"
                      name="mode"
                      value="personalized"
                      checked={mode === 'personalized'}
                      onChange={(e) => setMode(e.target.value as CampaignMode)}
                      className="w-4 h-4 text-pink-600 focus:ring-pink-500"
                    />
                    <span className="ml-2 text-ink-body">Personalizované emaily (s proměnnými)</span>
                  </label>
                  <label className="flex items-center cursor-pointer">
                    <input
                      type="radio"
                      name="mode"
                      value="bulk"
                      checked={mode === 'bulk'}
                      onChange={(e) => setMode(e.target.value as CampaignMode)}
                      className="w-4 h-4 text-pink-600 focus:ring-pink-500"
                    />
                    <span className="ml-2 text-ink-body">Hromadné (bez personalizace)</span>
                  </label>
                </div>
              </div>

              <div className="border-t border-line pt-6"></div>

              {/* Template Selection */}
              <div>
                <label htmlFor="template" className="block text-sm font-semibold text-ink-body mb-2">
                  Email šablona <span className="text-neg">*</span>
                </label>
                <select
                  id="template"
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                  required
                  className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                >
                  <option value="" disabled>Vyberte šablonu…</option>
                  {Object.entries(templates).map(([key, config]) => (
                    <option key={key} value={key}>{config.name}</option>
                  ))}
                </select>
                <p className="text-sm text-ink-soft mt-1">
                  Vyberte email šablonu pro kampaň
                </p>
              </div>

              {/* Subject */}
              <div>
                <label htmlFor="subject" className="block text-sm font-semibold text-ink-body mb-2">
                  Předmět emailu <span className="text-neg">*</span>
                </label>
                <input
                  type="text"
                  id="subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                  className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all"
                  placeholder="Předmět se vyplní po výběru šablony"
                />
                <p className="text-sm text-ink-soft mt-1">
                  Automaticky vyplněno ze šablony, můžete upravit
                </p>
              </div>

              {/* Recipients - Personalized Mode */}
              {mode === 'personalized' && (
                <div>
                  <label htmlFor="recipientsJson" className="block text-sm font-semibold text-ink-body mb-2">
                    Příjemci (JSON) <span className="text-neg">*</span>
                  </label>
                  <textarea
                    id="recipientsJson"
                    value={recipientsJson}
                    onChange={(e) => setRecipientsJson(e.target.value)}
                    required
                    rows={12}
                    className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all font-mono text-sm"
                    placeholder={currentTemplate?.exampleJson ?? NO_VARS_EXAMPLE}
                  />
                  <details className="mt-2">
                    <summary className="text-sm text-ink-muted cursor-pointer hover:text-ink">
                      Zobrazit příklad JSON formátu
                    </summary>
                    <pre className="mt-2 p-3 bg-line-soft rounded text-xs overflow-x-auto">
{currentTemplate?.exampleJson ?? NO_VARS_EXAMPLE}
                    </pre>
                  </details>
                  {currentTemplate && (
                    <p className="text-sm text-ink-soft mt-2">
                      {currentTemplate.variables.length > 0 ? (
                        <>
                          Pro šablonu „{currentTemplate.name}“ používejte proměnné: <strong>{currentTemplate.variables.join(', ')}</strong>
                        </>
                      ) : (
                        <>Šablona „{currentTemplate.name}“ nemá proměnné, stačí e-maily.</>
                      )}
                    </p>
                  )}
                </div>
              )}

              {/* Recipients - Bulk Mode */}
              {mode === 'bulk' && (
                <div>
                  <label htmlFor="bulkEmails" className="block text-sm font-semibold text-ink-body mb-2">
                    Email adresy (jeden na řádek) <span className="text-neg">*</span>
                  </label>
                  <textarea
                    id="bulkEmails"
                    value={bulkEmails}
                    onChange={(e) => setBulkEmails(e.target.value)}
                    required
                    rows={10}
                    className="w-full px-4 py-3 border border-line-btn rounded-lg text-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pink-500 focus:border-transparent transition-all font-mono text-sm"
                    placeholder={exampleBulkEmails}
                  />
                  <p className="text-sm text-ink-soft mt-1">
                    Zadejte email adresy, každá na nový řádek
                  </p>
                </div>
              )}

              {/* Message */}
              {message && (
                <div
                  className={`p-4 rounded-lg border ${
                    message.type === 'success'
                      ? 'bg-pos-bg border-pos-line text-green-800'
                      : 'bg-neg-bg border-neg-line text-red-800'
                  }`}
                >
                  <div className="flex flex-col">
                    <span className="font-medium">{message.text}</span>
                    {message.details && (
                      <span className="text-sm mt-1">{message.details}</span>
                    )}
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
                  {loading ? 'Odesílání...' : 'Odeslat kampaň'}
                </button>

                <a
                  href="/global"
                  className="px-8 py-3 bg-gray-200 text-ink-body font-semibold rounded-lg hover:bg-gray-300 transition-colors shadow-md"
                >
                  Zrušit
                </a>
              </div>
            </form>
          </div>
          </div>
        </div>
    </div>
  )
}

export default EmailCampaignPage
