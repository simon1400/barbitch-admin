import { useState } from 'react'
import { badgeNegCls, badgePosCls, btnDangerCls, btnNeutralCls, btnPinkCls, hintCls } from '../../../../../ui/kit'
import { ROLE_LABEL, staffAccountAction, type AccountAction, type StaffCard } from '../../fetch/staff'
import { ErrorLine, Field, OkLine, SectionCard } from './ui'

const CONFIRM: Partial<Record<AccountAction, (name: string) => string>> = {
  disable: (n) => `Vypnout přihlášení pro „${n}“? Aktuální relace zaměstnance přestane ihned fungovat.`,
  reset_password: (n) => `Resetovat heslo „${n}“? Staré heslo přestane platit; nové se zobrazí jen jednou.`,
}

const DONE: Record<AccountAction, string> = {
  create: 'Účet vytvořen.',
  disable: 'Přihlášení vypnuto — relace zaměstnance ukončena.',
  enable: 'Přihlášení zapnuto.',
  reset_password: 'Heslo resetováno.',
}

// Учётка админки: логин = имя карточки, роль следует за должностью (отдельного
// переключателя нет). Пароль генерирует сервер и отдаёт ОДИН раз — его показывает страница.
export function AccountSection({
  card,
  onCard,
  onPassword,
}: {
  card: StaffCard
  onCard: (c: StaffCard) => void
  onPassword: (username: string, password: string) => void
}) {
  const [busy, setBusy] = useState<AccountAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const a = card.account
  const owner = a?.role === 'owner'

  const run = async (action: AccountAction) => {
    const ask = CONFIRM[action]
    if (ask && !window.confirm(ask(card.name))) return
    setBusy(action)
    setError(null)
    setOk(null)
    try {
      const res = await staffAccountAction(card.documentId, action)
      onCard(res)
      if (res.password) onPassword(res.account?.username ?? card.name, res.password)
      setOk(res.unchanged ? 'Beze změny.' : DONE[action])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const btn = (action: AccountAction, label: string, cls = btnNeutralCls, disabled = false, title?: string) => (
    <button type="button" className={cls} disabled={!!busy || disabled} title={title} onClick={() => run(action)}>
      {busy === action ? '…' : label}
    </button>
  )

  return (
    <SectionCard title="Účet v administraci" testId="staff-account">
      {!a ? (
        <>
          <div className="text-[13px] font-semibold text-ink-soft">Účet neexistuje — zaměstnanec se do administrace nemůže přihlásit.</div>
          {!card.left && (
            <div className="mt-3 flex items-center gap-3 flex-wrap">
              {btn('create', 'Vytvořit účet', btnPinkCls, !card.position)}
              <span className={hintCls}>Přihlašovací jméno = jméno „{card.name}“, role — podle pozice, heslo se zobrazí jen jednou.</span>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Field label="Přihlašovací jméno">{a.username}</Field>
            <Field label="Role">{ROLE_LABEL[a.role] ?? a.role}</Field>
            <Field label="Přihlášení">
              {a.isActive ? <span className={badgePosCls}>zapnuto</span> : <span className={badgeNegCls}>vypnuto</span>}
            </Field>
          </div>
          {a.linked === false && (
            <div className={`mt-3 ${hintCls}`}>
              Účet byl nalezen podle shody přihlašovacího jména se jménem — vazba na kartu není uložena.
            </div>
          )}
          {owner ? (
            <div className={`mt-3 ${hintCls}`}>Účet majitele se z karty nemění.</div>
          ) : (
            <div className="mt-4 flex items-center gap-2 flex-wrap">
              {a.isActive
                ? btn('disable', 'Vypnout přihlášení', btnDangerCls, card.self, card.self ? 'Vlastní účet vypnout nelze' : undefined)
                : !card.left && btn('enable', 'Zapnout přihlášení')}
              {!card.left && btn('reset_password', 'Resetovat heslo')}
              {card.self && <span className={hintCls}>Vlastní účet vypnout nelze.</span>}
            </div>
          )}
        </>
      )}
      <OkLine text={ok} />
      <ErrorLine text={error} />
    </SectionCard>
  )
}
