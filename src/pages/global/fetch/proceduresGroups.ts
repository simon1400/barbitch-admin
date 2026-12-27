import { normalizeTitle } from '../components/shiftClose/helpers'

// Группировка «Statistika procedur» (s362): категория каталога → базовая услуга →
// варианты/доплаты. Категории НЕ зашиты в код — берутся из каталога услуг
// (salon-service.category), новая категория появится сама.

export interface CatalogRef {
  documentId: string
  title: string
  category: string
}

/** Одна запись об оказанной услуге (уже с посчитанной выручкой). */
export interface ProcedureRecord {
  title: string
  /** Ссылка на услугу каталога из снапшота брони; у старых записей нет. */
  serviceDocId?: string | null
  revenue: number
}

export interface ProcedureStats {
  name: string
  count: number
  totalRevenue: number
}

export interface ProcedureService extends ProcedureStats {
  key: string
  variants: ProcedureStats[]
}

export interface ProcedureCategory extends ProcedureStats {
  key: string
  services: ProcedureService[]
}

export const OTHER_CATEGORY = 'Ostatní'

const fold = (s: string) =>
  normalizeTitle(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')

/** «Nehty 💅💅💅» → «Nehty». */
const cleanCategory = (s: string) =>
  s
    .replace(/\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u{FE0F}|\u{200D}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

// Старые названия (до календаря), которых в каталоге дословно нет. `like` — начало
// названия услуги каталога; `own` — услуга показывается отдельно под своим именем,
// от каталога берётся только категория. Порядок важен, сравнение без диакритики.
const LEGACY: { re: RegExp; like: string; own?: string }[] = [
  { re: /^[01],5d/, like: '2d', own: '0,5D / 1,5D' },
  { re: /^prodlouzeni ras.*2d/, like: '2d' },
  { re: /^prodlouzeni ras.*3d/, like: '3d' },
  { re: /^doplneni/, like: 'doplneni ras' },
  { re: /^sundani ras/, like: 'sundani ras' },
  { re: /^sundani/, like: 'sundani nehtu' },
  { re: /^korejsky lash/, like: 'lash lifting' },
  { re: /^laminace/, like: 'laminace' },
  { re: /^gel lak/, like: 'gel lak' },
  { re: /^prodlouzeni/, like: 'prodlouzeni nehtu' },
  { re: /^panska hygienicka/, like: 'hygienicka' },
  { re: /^(nano|spa pece)/, like: 'gel lak', own: '' },
  { re: /^depilace/, like: 'uprava tvaru', own: '' },
]

const findService = (
  record: ProcedureRecord,
  catalog: (CatalogRef & { folded: string })[],
): { key: string; name: string; category: string } => {
  const asIs = (s: CatalogRef) => ({ key: s.documentId, name: s.title, category: s.category })

  const linked = record.serviceDocId && catalog.find((s) => s.documentId === record.serviceDocId)
  if (linked) return asIs(linked)

  const title = fold(record.title)
  // Самое длинное название каталога, с которого начинается название записи.
  const best = catalog
    .filter((s) => s.folded && title.startsWith(s.folded))
    .sort((a, b) => b.folded.length - a.folded.length)[0]
  if (best) {
    // «Korekce do 5 dnů» есть и у ногтей, и у ресниц: без ссылки на каталог не
    // угадываем, а честно оставляем в «Ostatní».
    const ambiguous = catalog.some((s) => s.folded === best.folded && s.category !== best.category)
    return ambiguous ? { key: `t:${best.folded}`, name: best.title, category: '' } : asIs(best)
  }

  const rule = LEGACY.find((r) => r.re.test(title))
  const like = rule && catalog.find((s) => s.folded.startsWith(rule.like))
  if (rule && like) {
    if (rule.own === undefined) return asIs(like)
    const name = rule.own || record.title
    return { key: `t:${fold(name)}`, name, category: like.category }
  }

  return { key: `t:${title}`, name: record.title, category: '' }
}

/** Категории — в порядке каталога (он приходит отсортированным), «Ostatní» последней. */
export const groupProcedures = (
  records: ProcedureRecord[],
  services: CatalogRef[],
): ProcedureCategory[] => {
  const catalog = services.map((s) => ({ ...s, folded: fold(s.title) }))
  const categories = new Map<
    string,
    ProcedureCategory & { byKey: Map<string, ProcedureService & { byTitle: Map<string, ProcedureStats> }> }
  >()
  const add = (row: ProcedureStats, revenue: number) => {
    row.count += 1
    row.totalRevenue += revenue
  }

  for (const record of records) {
    const found = findService(record, catalog)
    const categoryKey = found.category

    let category = categories.get(categoryKey)
    if (!category) {
      category = {
        key: categoryKey,
        name: cleanCategory(categoryKey) || OTHER_CATEGORY,
        count: 0,
        totalRevenue: 0,
        services: [],
        byKey: new Map(),
      }
      categories.set(categoryKey, category)
    }

    let service = category.byKey.get(found.key)
    if (!service) {
      service = { key: found.key, name: found.name, count: 0, totalRevenue: 0, variants: [], byTitle: new Map() }
      category.byKey.set(found.key, service)
    }

    // Регистр, пробелы вокруг «+» и префикс «Юниор» — не разные варианты.
    const titleKey = normalizeTitle(record.title)
    let variant = service.byTitle.get(titleKey)
    if (!variant) {
      variant = { name: record.title, count: 0, totalRevenue: 0 }
      service.byTitle.set(titleKey, variant)
    }

    add(category, record.revenue)
    add(service, record.revenue)
    add(variant, record.revenue)
  }

  const order = [...new Set(services.map((s) => s.category))]
  const rank = (key: string) => {
    const i = key ? order.indexOf(key) : -1
    return i < 0 ? order.length : i
  }

  return [...categories.values()]
    .sort((a, b) => rank(a.key) - rank(b.key))
    .map(({ byKey, ...category }) => ({
      ...category,
      services: [...byKey.values()].map(({ byTitle, ...service }) => ({
        ...service,
        variants: [...byTitle.values()],
      })),
    }))
}
