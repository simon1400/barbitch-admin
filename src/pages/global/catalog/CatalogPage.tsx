// Редактор собственного каталога услуг (salon-service) — замена Noona-модулей
// управления после cutover. Owner-only (/global/catalog).
// ⚠️ Каталог живой: движок бронирования читает эти записи — правки сразу на сайте.
// Дизайн — 1:1 по standalone-макетам владельца (s163): «Каталог услуг» + «Форма
// услуги». Все размеры/отступы/цвета взяты из inline-стилей макета (Montserrat,
// карточки белые с рамкой line/r12, инпуты на surface-input 9px 12px, заголовки колонок 10.5px,
// тоглы 36×21, sticky-бар с blur). Кастомная шкала шрифтов admin не используется —
// только literal px.

import { errMsg } from '../../../lib/errMsg'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { cardCls, cardTitleCls, colHeadCls, iconBtnCls, labelCls } from '../../../ui/kit'
import { palette } from '../../../ui/palette'
import type {
  CatalogModifier,
  CatalogRestriction,
  CatalogServiceFull,
  CatalogVariant,
  MasterOption,
  ServicePayload,
} from './fetch/bookingCatalog'
import {
  applyMasterAssignment,
  createService,
  fetchCatalogServices,
  fetchMasterOptions,
  updateService,
} from './fetch/bookingCatalog'
import { EMPTY_PAYLOAD, cleanRestrictions, isLimited, limitSummary, modKeyOf } from './parts/model'
import type { EditorState } from './parts/model'
import { LIST_GRID, MODIFIER_GRID, VARIANT_GRID, btnNeutralCls, btnPinkCls, inputCls, kickerCls, rowInputCls } from './parts/styles'
import { AddDashedBtn, AllowRow, CountBadge, MoveArrows, RemoveBtn, SectionCard, SuffixInput, Toggle } from './parts/ui'
import { RefreshButton } from '../../../components/RefreshButton'
import { PencilIcon } from '../../upsell/components/icons'



const CatalogPage = () => {
  const [services, setServices] = useState<CatalogServiceFull[]>([])
  const [masters, setMasters] = useState<MasterOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  // documentId мастера, чья панель ограничений сейчас раскрыта (одна за раз)
  const [limitsFor, setLimitsFor] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [svc, ms] = await Promise.all([fetchCatalogServices(), fetchMasterOptions()])
      setServices(svc)
      setMasters(ms)
    } catch (e: unknown) {
      setError(`Nepodařilo se načíst katalog: ${errMsg(e, 'chyba')}`)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const categories = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const s of services) {
      const c = s.category || 'Bez kategorie'
      if (!seen.has(c)) {
        seen.add(c)
        out.push(c)
      }
    }
    return out
  }, [services])

  const mastersOfService = (s: CatalogServiceFull) =>
    masters.filter((m) => m.serviceDocIds.includes(s.documentId) || s.personalDocIds.includes(m.documentId))

  const openEditor = (s: CatalogServiceFull | null) => {
    setNotice('')
    setLimitsFor(null)
    if (!s) {
      setEditor({
        documentId: null,
        payload: { ...EMPTY_PAYLOAD, variants: [], modifiers: [], restrictions: [] },
        masterIds: new Set(),
      })
      return
    }
    setEditor({
      documentId: s.documentId,
      payload: {
        title: s.title,
        category: s.category,
        categoryOrder: s.categoryOrder,
        order: s.order,
        price: s.price,
        durationMin: s.durationMin,
        description: s.description,
        active: s.active,
        onlineBookable: s.onlineBookable,
        variants: s.variants.map((v) => ({ ...v })),
        modifiers: s.modifiers.map((m) => ({ ...m })),
        restrictions: s.restrictions.map((r) => ({
          personalDocId: r.personalDocId,
          allowedVariants: r.allowedVariants ? [...r.allowedVariants] : null,
          allowedModifiers: r.allowedModifiers ? [...r.allowedModifiers] : null,
        })),
      },
      masterIds: new Set(mastersOfService(s).map((m) => m.documentId)),
    })
  }

  const patchPayload = (patch: Partial<ServicePayload>) =>
    setEditor((prev) => (prev ? { ...prev, payload: { ...prev.payload, ...patch } } : prev))

  const patchVariant = (idx: number, patch: Partial<CatalogVariant>) =>
    setEditor((prev) => {
      if (!prev) return prev
      const variants = prev.payload.variants.map((v, i) => (i === idx ? { ...v, ...patch } : v))
      return { ...prev, payload: { ...prev.payload, variants } }
    })

  const patchModifier = (idx: number, patch: Partial<CatalogModifier>) =>
    setEditor((prev) => {
      if (!prev) return prev
      const modifiers = prev.payload.modifiers.map((m, i) => (i === idx ? { ...m, ...patch } : m))
      return { ...prev, payload: { ...prev.payload, modifiers } }
    })

  const removeAt = (kind: 'variants' | 'modifiers', idx: number) =>
    setEditor((prev) => {
      if (!prev) return prev
      const list = prev.payload[kind].filter((_, i) => i !== idx)
      return { ...prev, payload: { ...prev.payload, [kind]: list } }
    })

  const moveAt = (kind: 'variants' | 'modifiers', idx: number, dir: -1 | 1) =>
    setEditor((prev) => {
      if (!prev) return prev
      const list = [...prev.payload[kind]] as (CatalogVariant | CatalogModifier)[]
      const j = idx + dir
      if (j < 0 || j >= list.length) return prev
      ;[list[idx], list[j]] = [list[j], list[idx]]
      return { ...prev, payload: { ...prev.payload, [kind]: list } }
    })

  const toggleMaster = (docId: string) =>
    setEditor((prev) => {
      if (!prev) return prev
      const masterIds = new Set(prev.masterIds)
      if (masterIds.has(docId)) masterIds.delete(docId)
      else masterIds.add(docId)
      return { ...prev, masterIds }
    })

  // Ограничение мастера: null-поля = «разрешено всё»; запись целиком исчезает,
  // когда оба поля снова null.
  const patchRestriction = (
    docId: string,
    patch: Partial<Omit<CatalogRestriction, "personalDocId">>,
  ) =>
    setEditor((prev) => {
      if (!prev) return prev
      const cur = prev.payload.restrictions.find((r) => r.personalDocId === docId)
      const next: CatalogRestriction = {
        personalDocId: docId,
        allowedVariants: cur?.allowedVariants ?? null,
        allowedModifiers: cur?.allowedModifiers ?? null,
        ...patch,
      }
      const rest = prev.payload.restrictions.filter((r) => r.personalDocId !== docId)
      const restrictions =
        next.allowedVariants === null && next.allowedModifiers === null ? rest : [...rest, next]
      return { ...prev, payload: { ...prev.payload, restrictions } }
    })

  // Снятие галочки при «разрешено всё» материализует полный список минус этот пункт;
  // когда снова отмечено всё — возвращаемся к null (в БД ничего не пишем).
  const toggleAllowed = (
    docId: string,
    kind: "allowedVariants" | "allowedModifiers",
    value: string,
    allValues: string[],
  ) => {
    const cur =
      editor?.payload.restrictions.find((r) => r.personalDocId === docId)?.[kind] ?? null
    const list = cur ?? allValues
    const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value]
    patchRestriction(docId, { [kind]: next.length === allValues.length ? null : next })
  }
  const validate = (p: ServicePayload): string | null => {
    if (!p.title.trim()) return 'Název je povinný'
    if (!(p.durationMin > 0)) return 'Délka musí být > 0'
    if (p.price < 0) return 'Cena nesmí být záporná'
    if (p.variants.some((v) => !v.label.trim())) return 'Varianta má prázdný název'
    if (p.modifiers.some((m) => !m.label.trim())) return 'Doplněk má prázdný název'
    const labels = p.variants.map((v) => v.label.trim())
    if (new Set(labels).size !== labels.length) return 'Názvy variant musí být jedinečné'
    return null
  }

  const handleSave = async () => {
    if (!editor || saving) return
    const problem = validate(editor.payload)
    if (problem) {
      setNotice(`⚠ ${problem}`)
      return
    }
    setSaving(true)
    setNotice('')
    try {
      const payload: ServicePayload = {
        ...editor.payload,
        restrictions: cleanRestrictions(editor.payload, editor.masterIds),
      }
      let docId = editor.documentId
      if (docId) {
        await updateService(docId, payload)
      } else {
        docId = await createService(payload)
      }
      const changed = docId ? await applyMasterAssignment(docId, editor.masterIds, masters) : 0
      setNotice(`✓ Uloženo${changed ? ` (masteři aktualizováni: ${changed})` : ''}`)
      setEditor(null)
      await load()
    } catch (e: unknown) {
      setNotice(`⚠ Chyba ukládání: ${errMsg(e, 'unknown')}`)
    } finally {
      setSaving(false)
    }
  }

  // ── редактор (форма услуги) ──

  const renderEditor = (ed: EditorState) => {
    const p = ed.payload
    return (
      <>
        {/* Шапка: назад + хлебная крошка + название + тоглы */}
        <div className={`${cardCls} px-6 py-[18px] mb-4 flex items-center justify-between gap-4 flex-wrap`}>
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              title="Na seznam"
              className="flex-none w-[38px] h-[38px] rounded-[9px] border border-line-btn bg-white text-ink-muted text-[17px] cursor-pointer transition-colors hover:border-line-btn-hover hover:text-ink"
              onClick={() => setEditor(null)}
            >
              ←
            </button>
            <div className="min-w-0">
              <div className={kickerCls}>
                Katalog služeb{p.category ? ` · ${p.category}` : ''}
              </div>
              <h1 className="m-0 text-[22px] leading-[1.2] font-extrabold text-ink truncate">
                {p.title || 'Nová služba'}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <Toggle checked={p.active} label="Aktivní" onChange={(v) => patchPayload({ active: v })} />
            <Toggle
              checked={p.onlineBookable}
              label="Online rezervace"
              onChange={(v) => patchPayload({ onlineBookable: v })}
            />
          </div>
        </div>

        {/* Основное */}
        <SectionCard title="Základní údaje" hint="Název, cena a délka — to, co klient vidí při rezervaci.">
          <div className="grid gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr] gap-3">
              <div>
                <label className={labelCls}>Název</label>
                <input
                  className={inputCls}
                  value={p.title}
                  onChange={(e) => patchPayload({ title: e.target.value })}
                />
              </div>
              <div>
                <label className={labelCls}>Kategorie</label>
                <input
                  className={inputCls}
                  list="catalog-categories"
                  value={p.category}
                  onChange={(e) => patchPayload({ category: e.target.value })}
                />
                <datalist id="catalog-categories">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className={labelCls}>Cena</label>
                <SuffixInput value={p.price} suffix="Kč" suffixPad={38} onChange={(n) => patchPayload({ price: n })} />
              </div>
              <div>
                <label className={labelCls}>Čas</label>
                <SuffixInput
                  value={p.durationMin}
                  suffix="min"
                  suffixPad={42}
                  onChange={(n) => patchPayload({ durationMin: n })}
                />
              </div>
              <div>
                <label className={labelCls}>Pořadí</label>
                <SuffixInput value={p.order} onChange={(n) => patchPayload({ order: n })} />
              </div>
              <div>
                <label className={labelCls}>Pořadí kategorie</label>
                <SuffixInput value={p.categoryOrder} onChange={(n) => patchPayload({ categoryOrder: n })} />
              </div>
            </div>
            <div>
              <label className={labelCls}>
                Popis{' '}
                <span className="normal-case tracking-normal font-semibold text-ink-placeholder">
                  · info štítek na webu
                </span>
              </label>
              <textarea
                className={`${inputCls} h-16 resize-none text-[14px] leading-[1.5]`}
                value={p.description}
                onChange={(e) => patchPayload({ description: e.target.value })}
              />
            </div>
          </div>
        </SectionCard>

        {/* Варианты */}
        <SectionCard
          title="Varianty"
          badge={p.variants.length}
          hint="Výběr v kroku /extras — klient vybírá jednu variantu."
        >
          <div className="overflow-x-auto">
            <div className="min-w-[478px]">
              <div
                className="grid gap-2 pb-[7px] border-b border-line"
                style={{ gridTemplateColumns: VARIANT_GRID }}
              >
                <span />
                <span className={colHeadCls}>Název</span>
                <span className={colHeadCls}>+ Kč</span>
                <span className={colHeadCls}>+ min</span>
                <span className={colHeadCls}>Popis (info)</span>
                <span />
              </div>
              {p.variants.map((v, idx) => (
                <div
                  key={idx}
                  className={`grid gap-2 items-center py-[7px] ${idx > 0 ? 'border-t border-line-soft' : ''}`}
                  style={{ gridTemplateColumns: VARIANT_GRID }}
                >
                  <MoveArrows onUp={() => moveAt('variants', idx, -1)} onDown={() => moveAt('variants', idx, 1)} />
                  <input
                    className={rowInputCls}
                    placeholder="Název varianty"
                    value={v.label}
                    onChange={(e) => patchVariant(idx, { label: e.target.value })}
                  />
                  <input
                    type="number"
                    className={rowInputCls}
                    value={v.priceDiff}
                    onChange={(e) => patchVariant(idx, { priceDiff: Number(e.target.value) })}
                  />
                  <input
                    type="number"
                    className={rowInputCls}
                    value={v.durationDiff}
                    onChange={(e) => patchVariant(idx, { durationDiff: Number(e.target.value) })}
                  />
                  <input
                    className={rowInputCls}
                    placeholder="—"
                    value={v.description}
                    onChange={(e) => patchVariant(idx, { description: e.target.value })}
                  />
                  <RemoveBtn onClick={() => removeAt('variants', idx)} />
                </div>
              ))}
            </div>
          </div>
          <AddDashedBtn
            label="Přidat variantu"
            onClick={() =>
              patchPayload({
                variants: [...p.variants, { label: '', priceDiff: 0, durationDiff: 0, description: '' }],
              })
            }
          />
        </SectionCard>

        {/* Дополнения */}
        <SectionCard
          title="Doplňky"
          badge={p.modifiers.length}
          hint="Zaškrtávací pole: klient může vybrat libovolné. Stejná „skupina“ — navzájem se vylučují."
        >
          <div className="overflow-x-auto">
            <div className="min-w-[518px]">
              <div
                className="grid gap-2 pb-[7px] border-b border-line"
                style={{ gridTemplateColumns: MODIFIER_GRID }}
              >
                <span />
                <span className={colHeadCls}>Název</span>
                <span className={colHeadCls}>+ Kč</span>
                <span className={colHeadCls}>+ min</span>
                <span className={colHeadCls}>Skupina</span>
                <span className={colHeadCls}>Popis (info)</span>
                <span />
              </div>
              {p.modifiers.map((m, idx) => (
                <div
                  key={idx}
                  className={`grid gap-2 items-center py-[7px] ${idx > 0 ? 'border-t border-line-soft' : ''}`}
                  style={{ gridTemplateColumns: MODIFIER_GRID }}
                >
                  <MoveArrows onUp={() => moveAt('modifiers', idx, -1)} onDown={() => moveAt('modifiers', idx, 1)} />
                  <input
                    className={rowInputCls}
                    placeholder="Název doplňku"
                    value={m.label}
                    onChange={(e) => patchModifier(idx, { label: e.target.value })}
                  />
                  <input
                    type="number"
                    className={rowInputCls}
                    value={m.priceDiff}
                    onChange={(e) => patchModifier(idx, { priceDiff: Number(e.target.value) })}
                  />
                  <input
                    type="number"
                    className={rowInputCls}
                    value={m.durationDiff}
                    onChange={(e) => patchModifier(idx, { durationDiff: Number(e.target.value) })}
                  />
                  <input
                    className={rowInputCls}
                    placeholder="—"
                    value={m.group}
                    onChange={(e) => patchModifier(idx, { group: e.target.value })}
                  />
                  <input
                    className={rowInputCls}
                    placeholder="—"
                    value={m.description}
                    onChange={(e) => patchModifier(idx, { description: e.target.value })}
                  />
                  <RemoveBtn onClick={() => removeAt('modifiers', idx)} />
                </div>
              ))}
            </div>
          </div>
          <AddDashedBtn
            label="Přidat doplněk"
            onClick={() =>
              patchPayload({
                modifiers: [
                  ...p.modifiers,
                  { key: '', label: '', priceDiff: 0, durationDiff: 0, group: '', description: '' },
                ],
              })
            }
          />
        </SectionCard>

        {/* Мастера */}
        <SectionCard
          title="Masteři"
          badge={ed.masterIds.size}
          hint="Kdo službu provádí. Junior master automaticky dává −20 % z konečné ceny. Ozubené kolo na štítku — které varianty a doplňky master dělá."
        >
          <div className="flex flex-wrap gap-2.5 content-start">
            {masters.map((m) => {
              const on = ed.masterIds.has(m.documentId)
              const rule = ed.payload.restrictions.find((r) => r.personalDocId === m.documentId)
              const limited = on && isLimited(rule)
              const tunable = p.variants.length > 0 || p.modifiers.length > 0
              return (
                <span
                  key={m.documentId}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full cursor-pointer select-none text-[13.5px] font-bold border transition-all duration-150"
                  style={
                    on
                      ? {
                          background: palette["brand-tint"],
                          borderColor: palette["brand-line"],
                          color: palette["brand-dark"],
                        }
                      : {
                          background: "#fff",
                          borderColor: palette["line-chip"],
                          color: palette["ink-soft"],
                        }
                  }
                  onClick={() => toggleMaster(m.documentId)}
                >
                  <span
                    className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] flex-none transition-all duration-150"
                    style={
                      on
                        ? { background: palette.brand, color: "#fff" }
                        : { background: palette["surface-track"], color: palette["surface-track"] }
                    }
                  >
                    ✓
                  </span>
                  {m.name}
                  {m.tier === "junior" && (
                    <span className="text-[9.5px] font-bold tracking-[0.05em] uppercase bg-white border border-brand-line text-brand-dark rounded px-[5px] py-px">
                      junior
                    </span>
                  )}
                  {limited && (
                    <span className="text-[10px] font-bold text-ink-soft bg-white border border-line-chip rounded-full px-[7px] py-px whitespace-nowrap">
                      {limitSummary(rule, p.variants.length, p.modifiers.length)}
                    </span>
                  )}
                  {on && tunable && (
                    <button
                      type="button"
                      title="Co tento master dělá: varianty a doplňky"
                      className="inline-flex items-center justify-center w-[18px] h-[18px] flex-none rounded-full border-0 bg-transparent p-0 text-[13px] leading-none text-brand-dark cursor-pointer transition-opacity hover:opacity-70"
                      onClick={(e) => {
                        e.stopPropagation()
                        setLimitsFor((cur) => (cur === m.documentId ? null : m.documentId))
                      }}
                    >
                      ⚙
                    </button>
                  )}
                </span>
              )
            })}
          </div>

          {/* Панель: что именно делает выбранный мастер */}
          {(() => {
            const docId = limitsFor
            if (!docId || !ed.masterIds.has(docId)) return null
            const master = masters.find((m) => m.documentId === docId)
            if (!master) return null
            const labels = p.variants.map((v) => v.label.trim()).filter(Boolean)
            const keys = p.modifiers.map(modKeyOf).filter(Boolean)
            if (!labels.length && !keys.length) return null
            const rule = ed.payload.restrictions.find((r) => r.personalDocId === docId)
            const allowedV = rule?.allowedVariants ?? null
            const allowedM = rule?.allowedModifiers ?? null
            return (
              <div className="mt-3.5 rounded-xl border border-line bg-surface-input px-4 py-3.5">
                <div className="flex items-center justify-between gap-3 flex-wrap mb-2.5">
                  <div className="text-[13.5px] font-extrabold text-ink">
                    Co dělá {master.name}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="rounded-md border border-line-btn bg-white px-2.5 py-1 text-[12px] font-bold text-ink-body transition-colors hover:border-line-btn-hover"
                      onClick={() =>
                        patchRestriction(docId, { allowedVariants: null, allowedModifiers: null })
                      }
                    >
                      Povolit vše
                    </button>
                    <button
                      type="button"
                      title="Sbalit"
                      className="w-[26px] h-[26px] rounded-md border border-line-btn bg-white text-[13px] text-ink-muted transition-colors hover:border-line-btn-hover"
                      onClick={() => setLimitsFor(null)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <p className="text-[11.5px] leading-snug text-ink-hint mb-3">
                  Nezaškrtnuto = master tuto položku nedělá: na webu zmizí z výběru specialistek, jakmile klient takovou variantu nebo doplněk označí. Základní služba je povolena vždy.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {labels.length > 0 && (
                    <div>
                      <div className={`${colHeadCls} mb-1.5`}>
                        Varianty ({(allowedV ?? labels).length}/{labels.length})
                      </div>
                      <div className="grid gap-0.5">
                        {labels.map((label) => (
                          <AllowRow
                            key={label}
                            checked={allowedV === null || allowedV.includes(label)}
                            label={label}
                            onToggle={() => toggleAllowed(docId, "allowedVariants", label, labels)}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        className="mt-1 px-1.5 text-[11.5px] font-bold text-brand bg-transparent border-0 cursor-pointer hover:opacity-70"
                        onClick={() => patchRestriction(docId, { allowedVariants: [] })}
                      >
                        Jen základní
                      </button>
                    </div>
                  )}
                  {keys.length > 0 && (
                    <div>
                      <div className={`${colHeadCls} mb-1.5`}>
                        Doplňky ({(allowedM ?? keys).length}/{keys.length})
                      </div>
                      <div className="grid gap-0.5">
                        {p.modifiers.map((m, i) => {
                          const key = modKeyOf(m)
                          if (!key) return null
                          return (
                            <AllowRow
                              key={`${key}-${i}`}
                              checked={allowedM === null || allowedM.includes(key)}
                              label={m.label || key}
                              onToggle={() => toggleAllowed(docId, "allowedModifiers", key, keys)}
                            />
                          )
                        })}
                      </div>
                      <button
                        type="button"
                        className="mt-1 px-1.5 text-[11.5px] font-bold text-brand bg-transparent border-0 cursor-pointer hover:opacity-70"
                        onClick={() => patchRestriction(docId, { allowedModifiers: [] })}
                      >
                        Bez doplňků
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })()}
        </SectionCard>

        {/* Sticky-бар сохранения */}
        <div className="fixed left-0 right-0 bottom-0 z-30 bg-[rgba(255,255,255,0.94)] backdrop-blur-[8px] border-t border-line-header">
          <div className="max-w-[1024px] mx-auto px-2 md:px-5 py-[13px] box-border flex items-center justify-between gap-4">
            <span
              className={`text-[12.5px] font-medium truncate ${notice.startsWith('⚠') ? 'text-brand-alert font-semibold' : 'text-ink-hint'}`}
            >
              {notice || 'Změny jsou na webu vidět hned po uložení.'}
            </span>
            <div className="flex gap-2.5 flex-none">
              <button type="button" className={btnNeutralCls} onClick={() => setEditor(null)}>
                ← na seznam
              </button>
              <button
                type="button"
                className={`${btnPinkCls} px-7 py-[9px]`}
                disabled={saving}
                onClick={handleSave}
              >
                {saving ? 'Ukládám…' : 'Uložit'}
              </button>
            </div>
          </div>
        </div>
      </>
    )
  }

  // ── список каталога ──

  const renderList = () => (
    <>
      {/* Шапка списка */}
      <div className={`${cardCls} px-6 py-[18px] mb-4 flex items-center justify-between gap-4 flex-wrap`}>
        <div>
          <div className={kickerCls}>Rezervace · online</div>
          <h1 className="m-0 flex items-center gap-2.5 text-[22px] leading-[1.2] font-extrabold text-ink">
            Katalog služeb {services.length > 0 && <CountBadge n={services.length} big />}
          </h1>
        </div>
        <div className="flex gap-2.5">
          <RefreshButton onClick={() => void load()} loading={loading} />
          <button type="button" className={`${btnPinkCls} px-[22px] py-[9px]`} onClick={() => openEditor(null)}>
            ＋ Služba
          </button>
        </div>
      </div>

      {notice && <p className="text-[12.5px] font-medium text-ink-hint mb-3">{notice}</p>}

      {categories.map((cat) => {
        const items = services.filter((s) => (s.category || 'Bez kategorie') === cat)
        return (
          <div key={cat} className={`${cardCls} pt-[18px] px-6 pb-2.5 mb-3.5`}>
            <div className="flex items-center gap-2.5 pb-3">
              <h2 className={cardTitleCls}>{cat}</h2>
              <CountBadge n={items.length} />
            </div>
            <div className="overflow-x-auto">
              <div className="min-w-[686px]">
                <div
                  className="grid gap-3 items-center pb-[7px] border-b border-line"
                  style={{ gridTemplateColumns: LIST_GRID }}
                >
                  <span className={colHeadCls}>Služba</span>
                  <span className={colHeadCls}>Cena</span>
                  <span className={colHeadCls}>Čas</span>
                  <span className={colHeadCls}>Možnosti</span>
                  <span className={colHeadCls}>Masteři</span>
                  <span />
                </div>
                {items.map((s, i) => {
                  const ms = mastersOfService(s)
                  return (
                    <div
                      key={s.documentId}
                      className={`grid gap-3 items-center py-[11px] px-2 -mx-2 rounded-lg transition-colors hover:bg-surface-hover ${i > 0 ? 'border-t border-line-soft' : ''}`}
                      style={{ gridTemplateColumns: LIST_GRID }}
                    >
                      <span className="text-[14px] font-bold text-ink">
                        {s.title}
                        {!s.active && (
                          <span className="ml-2 align-middle text-[10px] font-bold text-red-600 bg-red-50 border border-red-200 rounded px-1.5 py-px whitespace-nowrap">
                            vypnutá
                          </span>
                        )}
                        {s.active && !s.onlineBookable && (
                          <span className="ml-2 align-middle text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200 rounded px-1.5 py-px whitespace-nowrap">
                            bez online rezervace
                          </span>
                        )}
                      </span>
                      <span className="text-[14px] font-bold text-ink whitespace-nowrap">{s.price} Kč</span>
                      <span className="text-[13px] font-semibold text-ink-soft whitespace-nowrap">
                        {s.durationMin} min
                      </span>
                      <span className="flex gap-[5px] flex-wrap">
                        {s.variants.length > 0 && (
                          <span className="text-[11px] font-bold text-ink-muted bg-surface-input rounded-full px-[9px] py-[3px] whitespace-nowrap">
                            var. {s.variants.length}
                          </span>
                        )}
                        {s.modifiers.length > 0 && (
                          <span className="text-[11px] font-bold text-ink-muted bg-surface-input rounded-full px-[9px] py-[3px] whitespace-nowrap">
                            dopl. {s.modifiers.length}
                          </span>
                        )}
                      </span>
                      <span className="text-[12.5px] font-semibold text-ink-soft leading-[1.45]">
                        {ms.length ? (
                          ms.map((m) => m.name.split(' ')[0]).join(', ')
                        ) : (
                          <span className="text-red-500">bez masterů</span>
                        )}
                      </span>
                      <span className="text-right">
                        <button
                          type="button"
                          className={`${iconBtnCls} hover:!border-brand hover:!text-brand`}
                          onClick={() => openEditor(s)}
                          aria-label={`Upravit: ${s.title}`}
                          title="Upravit"
                        >
                          <PencilIcon />
                        </button>
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )
      })}
    </>
  )

  return (
    <div
      className={`max-w-[1024px] mx-auto box-border px-0 md:px-5 pt-6 text-ink ${editor ? 'pb-[120px]' : 'pb-[60px]'}`}
    >
      {error && <p className="text-[12.5px] font-semibold text-red-600 mb-3">{error}</p>}
      {loading ? (
        <div className="text-[13px] font-medium text-ink-hint">Načítání…</div>
      ) : editor ? (
        renderEditor(editor)
      ) : (
        renderList()
      )}
    </div>
  )
}

export default CatalogPage
