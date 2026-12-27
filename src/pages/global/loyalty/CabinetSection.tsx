// Цифровые аккаунты кабинета. Перенесено из LoyaltyPage.tsx (этап 6) дословно.
import { useMemo, useState } from 'react'
import { Pagination } from '../../../components/Pagination'
import { cardPadCls, cardTitleCls, inputCls } from '../../../ui/kit'
import { Cell } from '../../dashboard/components/Cell'
import { TableWrapper } from '../components/TableWrapper'
import type { CabinetAccount } from '../fetch/loyalty'
import { fmtDate, PAGE_SIZE } from './format'

// ── цифровые аккаунты кабинета ──

export function CabinetSection({ accounts }: { accounts: CabinetAccount[] }) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)

  const loggedIn = useMemo(() => accounts.filter((a) => a.cabinetLastLoginAt).length, [accounts])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return accounts
    return accounts.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.email || '').toLowerCase().includes(q) ||
        (a.phone || '').includes(q),
    )
  }, [accounts, query])

  const paged = useMemo(() => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [filtered, page])

  return (
    <div className={cardPadCls}>
      <div className={'flex flex-wrap items-center justify-between gap-2 mb-3'}>
        <h2 className={cardTitleCls}>Digitální klientské účty</h2>
        <div className={'flex flex-wrap items-center gap-2'}>
          <span className={'px-3 py-1.5 rounded-lg bg-surface-tile text-sm'}>
            Registrováno: <b>{accounts.length}</b>
          </span>
          <span className={'px-3 py-1.5 rounded-lg bg-surface-tile text-sm'}>
            Přihlásilo se: <b>{loggedIn}</b>
          </span>
          <input
            className={`${inputCls} w-56`}
            placeholder={'Hledat: jméno / e-mail / telefon'}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }}
          />
        </div>
      </div>

      {accounts.length === 0 ? (
        <p className={'text-sm text-ink-soft'}>
          Zatím si nikdo nezaložil digitální účet (nepotvrdil e-mail v klientském účtu).
        </p>
      ) : (
        <TableWrapper additionalInfo={`Zobrazeno ${filtered.length} z ${accounts.length}`}>
          <table className={'w-full text-left min-w-[620px]'}>
            <thead>
              <tr>
                <Cell title={'Klient'} asHeader />
                <Cell title={'E-mail'} asHeader />
                <Cell title={'Telefon'} asHeader />
                <Cell title={'Registrován'} asHeader />
                <Cell title={'Poslední přihlášení'} asHeader />
                <Cell title={'Reklama'} asHeader />
              </tr>
            </thead>
            <tbody>
              {paged.map((a) => (
                <tr key={a.documentId} className={'hover:bg-surface-hover'}>
                  <Cell title={a.name} className={'text-brand'} />
                  <Cell title={a.email || '—'} className={'text-ink-muted'} />
                  <Cell title={a.phone || '—'} className={'text-ink-muted'} />
                  <Cell title={fmtDate(a.emailVerifiedAt)} />
                  <td className={'px-3 py-[10px] border-b border-line-soft text-[13.5px] font-semibold'}>
                    {a.cabinetLastLoginAt ? (
                      <span className={'text-emerald-700'}>{fmtDate(a.cabinetLastLoginAt)}</span>
                    ) : (
                      <span className={'text-ink-faint'}>ještě se nepřihlásil</span>
                    )}
                  </td>
                  <Cell
                    title={a.marketingConsent ? '✓' : '—'}
                    className={a.marketingConsent ? 'text-emerald-600 font-bold' : 'text-ink-faint'}
                  />
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrapper>
      )}
      <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} unit={'účtů'} />
      <p className={'mt-3 text-xs text-ink-soft'}>
        „Registrován“ = klient potvrdil e-mail a založil si digitální účet. „Poslední přihlášení“ je prázdné, pokud účet existuje, ale klient se zatím nepřihlásil.
      </p>
    </div>
  )
}
