import { useState } from 'react'
import { btnNeutralCls, btnPinkCls, hintCls, inputCls, labelCls } from '../../../../../ui/kit'
import { fmtCsDate, todayYmd } from '../../../../../utils/date'
import { canAlsoBeMaster, worksAsMaster } from '../../../../../lib/worksAsMaster'
import {
  POSITION_LABEL,
  bookingsOf,
  cleanName,
  patchStaff,
  positionLabel,
  renameStaff,
  type BookingRef,
  type Position,
  type StaffCard,
  type Tier,
} from '../../fetch/staff'
import { ConflictList } from '../timeoff/ConflictList'
import { EditButton, ErrorLine, Field, OkLine, SectionCard } from './ui'

const POSITIONS = Object.keys(POSITION_LABEL) as Position[]

/** Почему имя из карточки не меняется (null — можно). */
const renameBlocker = (card: StaffCard): string | null => {
  if (card.left) return 'Zaměstnanec ukončil práci — jméno se nemění.'
  if (card.self) return 'Sebe přejmenovat nelze — změnilo by se vaše přihlašovací jméno.'
  if (card.account?.role === 'owner') return 'Účet majitele se z karty nemění.'
  return null
}

// Секция «Основное»: должность, уровень, дата приёма; имя — отдельным действием.
export function BasicSection({ card, onCard }: { card: StaffCard; onCard: (c: StaffCard) => void }) {
  const [edit, setEdit] = useState(false)
  const [position, setPosition] = useState<Position | ''>(card.position ?? '')
  const [alsoMaster, setAlsoMaster] = useState(card.alsoMaster)
  const [tier, setTier] = useState<Tier>(card.tier)
  const [hiredAt, setHiredAt] = useState(card.hiredAt ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bookings, setBookings] = useState<BookingRef[]>([])
  const [ok, setOk] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)

  const positionLocked = card.self || card.account?.role === 'owner'
  // s325: администратор, принимающий клиенток, — совместитель; без группы «Совместитель» в «Оплате»
  // его штрафы/авансы вычтутся и в сводке мастеров, и в сводке администраторов
  const group = card.pay.group
  const dualMissing =
    card.position === 'administrator' &&
    card.alsoMaster &&
    !card.left &&
    !!group &&
    (!group.dualRole || (!!group.dualRoleUntil && group.dualRoleUntil < todayYmd().slice(0, 7)))
  const startEdit = () => {
    setPosition(card.position ?? '')
    setAlsoMaster(card.alsoMaster)
    setTier(card.tier)
    setHiredAt(card.hiredAt ?? '')
    setError(null)
    setBookings([])
    setOk(null)
    setEdit(true)
  }

  const posChanged = !!position && position !== card.position
  // «Принимает клиенток» (s249) — у управляющей и (s325) администратора; при другой должности
  // сервер флаг снимет сам
  const canAlsoNext = canAlsoBeMaster(position || card.position)
  const alsoMasterNext = canAlsoNext && alsoMaster
  const wasMaster = worksAsMaster(card)
  const willMaster = worksAsMaster({ position: position || card.position, alsoMaster: alsoMasterNext })
  const masterChanged = wasMaster !== willMaster
  const data: Record<string, unknown> = {}
  if (posChanged) data.position = position
  if (canAlsoNext && alsoMasterNext !== card.alsoMaster) data.alsoMaster = alsoMasterNext
  if (willMaster && tier !== card.tier) data.tier = tier
  if ((hiredAt || null) !== (card.hiredAt || null)) data.hiredAt = hiredAt || null
  const dirty = Object.keys(data).length > 0

  const save = async () => {
    if (!dirty || saving) return
    setSaving(true)
    setError(null)
    setBookings([])
    try {
      const res = await patchStaff(card.documentId, 'basic', data, card.updatedAt)
      onCard(res)
      setEdit(false)
      setOk(posChanged && res.account ? 'Uloženo. Přihlašovací role se změnila — zaměstnanec se musí znovu přihlásit.' : 'Uloženo.')
    } catch (e) {
      setError((e as Error).message)
      setBookings(bookingsOf(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SectionCard
      title="Základní údaje"
      testId="staff-basic"
      action={!edit && !card.left && <EditButton onClick={startEdit} />}
    >
      {!edit ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Field label="Pozice">{positionLabel(card.position)}</Field>
            {canAlsoBeMaster(card.position) && (
              <Field label="Přijímá klientky">{card.alsoMaster ? 'ano — jako master' : 'ne'}</Field>
            )}
            {wasMaster && <Field label="Úroveň">{card.tier === 'junior' ? 'junior (−20 %)' : 'senior'}</Field>}
            <Field label="Pracuje od">{fmtCsDate(card.hiredAt)}</Field>
            <Field label="Stav">
              {card.left ? `Ukončil(a) práci${card.leftAt ? ` ${fmtCsDate(card.leftAt)}` : ''}` : 'Pracuje'}
            </Field>
          </div>
          {dualMissing && (
            <div className="mt-2 text-[12.5px] font-semibold text-warn" data-testid="staff-dual-missing">
              Administrátorka přijímá klientky — v části „Odměňování“ zaškrtněte „Kombinovaná role (master + administrátorka)“, jinak se pokuty a zálohy odečtou dvakrát.
            </div>
          )}
          <OkLine text={ok} />
          <RenameBlock card={card} onCard={onCard} open={renaming} setOpen={setRenaming} />
          {card.left && <LeftAtBlock card={card} onCard={onCard} />}
        </>
      ) : (
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <label className="block">
              <span className={labelCls}>Pozice</span>
              <select
                name="position"
                className={`${inputCls} w-full`}
                value={position}
                disabled={positionLocked}
                onChange={(e) => setPosition(e.target.value as Position)}
              >
                {!card.position && <option value="">— vyberte —</option>}
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {POSITION_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            {canAlsoNext && (
              <label className="flex items-center gap-2 self-end pb-2.5 text-[13.5px] font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  name="alsoMaster"
                  checked={alsoMaster}
                  onChange={(e) => setAlsoMaster(e.target.checked)}
                  data-testid="staff-also-master"
                />
                Přijímá klientky jako master
              </label>
            )}
            {willMaster && (
              <label className="block">
                <span className={labelCls}>Úroveň</span>
                <select name="tier" className={`${inputCls} w-full`} value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
                  <option value="senior">senior</option>
                  <option value="junior">junior (−20 % na webu)</option>
                </select>
              </label>
            )}
            <label className="block">
              <span className={labelCls}>Pracuje od</span>
              <input
                name="hiredAt"
                type="date"
                className={`${inputCls} w-full`}
                value={hiredAt}
                onChange={(e) => setHiredAt(e.target.value)}
              />
            </label>
          </div>
          {positionLocked && (
            <div className={`mt-2 ${hintCls}`}>
              {card.self ? 'Vlastní pozici změnit nelze — změnila by se s ní i vaše přihlašovací role.' : 'Účet majitele se z karty nemění.'}
            </div>
          )}
          {(posChanged || masterChanged) && (
            <div className="mt-2 text-[12.5px] font-semibold text-warn" data-testid="staff-position-warning">
              {wasMaster && !willMaster
                ? 'Master zmizí z kalendáře i z webu. Budoucí rezervace je nejdřív potřeba přesunout. '
                : ''}
              {!wasMaster && willMaster
                ? 'V kalendáři se objeví sloupec; na webu až po přiřazení služeb v Katalogu. Podíl ze služeb zadejte v části „Odměňování“. '
                : ''}
              {posChanged && card.account ? 'Přihlašovací role se změní spolu s pozicí — zaměstnanec se bude muset znovu přihlásit.' : ''}
            </div>
          )}
          <ConflictList rows={bookings} title={`Budoucí rezervace mastera (${bookings.length}) — přesuňte je k jiným masterům:`} />
          <ErrorLine text={error} />
          <div className="mt-4 flex gap-2">
            <button type="button" className={btnPinkCls} onClick={save} disabled={!dirty || saving}>
              {saving ? 'Ukládám…' : 'Uložit'}
            </button>
            <button type="button" className={btnNeutralCls} onClick={() => setEdit(false)} disabled={saving}>
              Zrušit
            </button>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

// Переименование: имя карточки + логин учётки одним действием на сервере.
function RenameBlock({
  card,
  onCard,
  open,
  setOpen,
}: {
  card: StaffCard
  onCard: (c: StaffCard) => void
  open: boolean
  setOpen: (v: boolean) => void
}) {
  const [name, setName] = useState(card.name)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const blocker = renameBlocker(card)
  const next = cleanName(name)
  const canSave = !saving && next.length >= 2 && next !== card.name

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const res = await renameStaff(card.documentId, next, card.updatedAt)
      onCard(res)
      setOpen(false)
      setOk(res.accountRenamed ? `Přejmenováno. Přihlašovací jméno je nyní „${res.name}“ — zaměstnanec se musí znovu přihlásit.` : 'Přejmenováno.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (card.left) return null
  if (!open) {
    return (
      <div className="mt-4 flex items-center gap-3 flex-wrap">
        <button
          type="button"
          className={`${btnNeutralCls} !px-3 !py-1.5`}
          disabled={!!blocker}
          title={blocker ?? undefined}
          onClick={() => {
            setName(card.name)
            setError(null)
            setOk(null)
            setOpen(true)
          }}
        >
          Přejmenovat
        </button>
        {blocker && <span className={hintCls}>{blocker}</span>}
        <OkLine text={ok} />
      </div>
    )
  }
  return (
    <div className="mt-4 rounded-lg border border-line px-4 py-3" data-testid="staff-rename">
      <label className="block max-w-[420px]">
        <span className={labelCls}>Nové jméno</span>
        <input name="rename" className={`${inputCls} w-full`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className={`mt-2 ${hintCls}`}>
        {card.account ? 'Přihlašovací jméno se změní na nové jméno — zaměstnanec se bude muset znovu přihlásit. ' : ''}
        Minulé měsíce mezd v mezipaměti ukážou staré jméno, dokud neklepnete na „Obnovit“. Popisky ve starých rezervacích se nemění.
      </div>
      <ErrorLine text={error} />
      <div className="mt-3 flex gap-2">
        <button type="button" className={btnPinkCls} onClick={save} disabled={!canSave}>
          {saving ? 'Ukládám…' : 'Přejmenovat'}
        </button>
        <button type="button" className={btnNeutralCls} onClick={() => setOpen(false)} disabled={saving}>
          Zrušit
        </button>
      </div>
    </div>
  )
}

// Дата ухода у уже ушедших (s227): ушедшие до модуля карточки её не имеют, а без неё
// не считается срок стирания личных данных (3 года). Работающим — «Завершить работу».
function LeftAtBlock({ card, onCard }: { card: StaffCard; onCard: (c: StaffCard) => void }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(card.leftAt ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const today = todayYmd()
  const canSave = !saving && !!value && value !== card.leftAt && value <= today && (!card.hiredAt || value >= card.hiredAt)

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const res = await patchStaff(card.documentId, 'basic', { leftAt: value }, card.updatedAt)
      onCard(res)
      setOpen(false)
      setOk('Datum odchodu uloženo.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <div className="mt-4 flex items-center gap-3 flex-wrap" data-testid="staff-leftat">
        {!card.leftAt && (
          <span className="text-[12.5px] font-semibold text-warn">
            Datum odchodu není uvedeno — bez něj se neobjeví připomínka výmazu osobních údajů po 3 letech.
          </span>
        )}
        <button
          type="button"
          className={`${btnNeutralCls} !px-3 !py-1.5`}
          onClick={() => {
            setValue(card.leftAt ?? '')
            setError(null)
            setOk(null)
            setOpen(true)
          }}
        >
          {card.leftAt ? 'Změnit datum odchodu' : 'Uvést datum odchodu'}
        </button>
        <OkLine text={ok} />
      </div>
    )
  }
  return (
    <div className="mt-4 rounded-lg border border-line px-4 py-3" data-testid="staff-leftat">
      <label className="block max-w-[240px]">
        <span className={labelCls}>Datum odchodu</span>
        <input
          name="leftAt"
          type="date"
          className={`${inputCls} w-full`}
          value={value}
          min={card.hiredAt ?? undefined}
          max={today}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <div className={`mt-2 ${hintCls}`}>Nápověda: datum poslední služby nebo směny. Sazby ani účet se tím nemění.</div>
      <ErrorLine text={error} />
      <div className="mt-3 flex gap-2">
        <button type="button" className={btnPinkCls} onClick={save} disabled={!canSave}>
          {saving ? 'Ukládám…' : 'Uložit'}
        </button>
        <button type="button" className={btnNeutralCls} onClick={() => setOpen(false)} disabled={saving}>
          Zrušit
        </button>
      </div>
    </div>
  )
}
