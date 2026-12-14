import { useCallback, useEffect, useRef, useState } from 'react'
import { badgeMutedCls, badgeNegCls, badgeWarnCls, hintCls, kickerCls, pageShellCls } from '../../ui/kit'
import { fmtCsDate, daysText } from '../../utils/date'
import { worksAsMaster } from '../../lib/worksAsMaster'
import {
  DOC_KIND_LABEL,
  PRIVATE_KEYS,
  PRIVATE_LABEL,
  contractText,
  positionLabel,
  rateText,
} from '../global/team/fetch/staff'
import { ErrorLine, Field, SectionCard, StaffAvatar } from '../global/team/tabs/staff/ui'
import { fetchMyCard, type MyCard, type MyDocument } from './fetch/myCard'
import { RefreshButton } from '../../components/RefreshButton'

// «Мои данные» `/me` (фаза 2 карточки сотрудника): мастер, администратор и управляющая видят
// СВОЮ карточку — только чтение. Правок и просьб об исправлении здесь нет (решение
// владельца): если что-то неверно — сказать руководству устно. Сканы не скачиваются.
export default function MyCardPage() {
  const [card, setCard] = useState<MyCard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    setLoading(true)
    setError(null)
    try {
      const res = await fetchMyCard()
      if (my === seq.current) setCard(res)
    } catch (e) {
      if (my === seq.current) setError((e as Error).message)
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className={pageShellCls} data-testid="my-card">
      <div className="flex items-end justify-between gap-3 flex-wrap mb-4">
        <div>
          <div className={kickerCls}>Jen k nahlédnutí</div>
          <h1 className="text-[24px] leading-[1.2] font-extrabold text-ink">Moje údaje</h1>
        </div>
        <RefreshButton onClick={() => void load()} loading={loading} />
      </div>
      <div className={`mb-3.5 ${hintCls}`} data-testid="my-card-note">
        Pokud je něco špatně — řekněte to vedení salonu, opraví to.
      </div>

      {!card ? (
        <div className="py-12 text-center text-[13px] font-semibold">
          {loading ? (
            <span className="text-ink-faint">Načítání…</span>
          ) : (
            <span role="alert" className="text-neg">
              {error}
            </span>
          )}
        </div>
      ) : (
        <>
          <ErrorLine text={error} />
          <SectionCard
            title={
              <span className="flex items-center gap-3">
                <StaffAvatar name={card.name} photo={card.photo} size={56} />
                <span>
                  <span className="block text-[20px] leading-[1.2] font-extrabold text-ink">{card.name}</span>
                  <span className="block mt-0.5 text-[13px] font-semibold text-ink-soft">
                    {positionLabel(card.position)}
                    {worksAsMaster(card) && card.tier === 'junior' ? ' · junior' : ''}
                    {card.hiredAt ? ` · pracujete od ${fmtCsDate(card.hiredAt)}` : ''}
                  </span>
                </span>
              </span>
            }
            testId="my-card-header"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <Field label="Smlouva">{contractText(card.contracts.current)}</Field>
              {card.contracts.current?.type === 'hpp' && card.contracts.current.probationUntil && (
                <Field label="Zkušební doba">do {fmtCsDate(card.contracts.current.probationUntil)}</Field>
              )}
              {card.contracts.current?.type === 'ico' && <Field label="IČO">{card.contracts.current.ico || '—'}</Field>}
              {worksAsMaster(card) && (
                <Field label="Podíl ze služeb">{card.pay.ratePercent == null ? '—' : `${card.pay.ratePercent} %`}</Field>
              )}
              {card.position !== 'master' && (
                <Field label="Sazba">{card.pay.currentRate ? rateText({ ...card.pay.currentRate, to: null }) : '—'}</Field>
              )}
            </div>
          </SectionCard>

          <SectionCard title="Osobní údaje" testId="my-card-private">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {PRIVATE_KEYS.map((k) => (
                <Field key={k} label={PRIVATE_LABEL[k]}>
                  {card.private[k] ? card.private[k] : <span className="text-ink-faint">není uvedeno</span>}
                </Field>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Dokumenty" testId="my-card-documents">
            {card.documents.length === 0 ? (
              <div className="text-[13px] font-semibold text-ink-faint">V kartě nejsou žádné dokumenty.</div>
            ) : (
              <ul className="m-0 p-0 list-none">
                {card.documents.map((d, i) => (
                  <li key={`${d.kind}-${d.title}-${i}`} className={`flex items-center gap-2 flex-wrap py-2 ${i ? 'border-t border-line-soft' : ''}`}>
                    <span className="text-[13.5px] font-bold text-ink">{d.title || DOC_KIND_LABEL[d.kind]}</span>
                    {d.title && d.title !== DOC_KIND_LABEL[d.kind] && <span className={hintCls}>{DOC_KIND_LABEL[d.kind] ?? d.kind}</span>}
                    <span className="flex-1" />
                    <DocValidity doc={d} />
                  </li>
                ))}
              </ul>
            )}
            <div className={`mt-2 ${hintCls}`}>Skeny jsou uložené u vedení; odsud je stáhnout nelze.</div>
          </SectionCard>

          <SectionCard title="Historie smluv" testId="my-card-contracts">
            {card.contracts.list.length === 0 ? (
              <div className="text-[13px] font-semibold text-ink-faint">Žádné smlouvy nejsou zapsány.</div>
            ) : (
              <ul className="m-0 p-0 list-none">
                {[...card.contracts.list].reverse().map((c, i) => (
                  <li key={`${c.type}-${c.from}`} className={`py-2 ${i ? 'border-t border-line-soft' : ''}`}>
                    <span className="text-[13.5px] font-bold text-ink">{contractText(c)}</span>
                    {c.type === 'hpp' && c.probationUntil && (
                      <span className={`ml-2 ${hintCls}`}>zkušební doba do {fmtCsDate(c.probationUntil)}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </>
      )}
    </div>
  )
}

function DocValidity({ doc }: { doc: MyDocument }) {
  if (doc.state === 'none' || !doc.validUntil) return <span className={badgeMutedCls}>bez termínu</span>
  if (doc.state === 'expired') return <span className={badgeNegCls}>vypršel {fmtCsDate(doc.validUntil)}</span>
  if (doc.state === 'soon') return <span className={badgeWarnCls}>do {fmtCsDate(doc.validUntil)} · zbývá {daysText(doc.daysLeft ?? 0)}</span>
  return <span className={badgeMutedCls}>do {fmtCsDate(doc.validUntil)}</span>
}
