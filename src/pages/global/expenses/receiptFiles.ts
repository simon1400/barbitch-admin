// Чеки затрат (s237): подготовка выбранных файлов и открытие чека — без React,
// общее у формы затраты и блока «Ждут одобрения».
import { shrinkPhoto } from '../../../lib/shrinkPhoto'
import {
  MAX_COST_FILES,
  MAX_COST_FILE_BYTES,
  RECEIPT_TYPES,
  downloadCostFile,
  downloadRequestFile,
  type CostFile,
  type CostRow,
} from '../fetch/expenses'

/**
 * Выбранные файлы → готовые к загрузке: фото ужимаются, неподходящие отсеиваются
 * с причиной. `room` — сколько ещё можно приложить.
 */
export async function prepareReceipts(list: File[], room: number): Promise<{ files: File[]; errors: string[] }> {
  const files: File[] = []
  const errors: string[] = []
  for (const raw of list) {
    if (files.length >= room) {
      errors.push(`K nákladu nejvýše ${MAX_COST_FILES} účtenek.`)
      break
    }
    const f = await shrinkPhoto(raw)
    if (!RECEIPT_TYPES.includes(f.type)) {
      errors.push(
        /hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name)
          ? `„${f.name}“: HEIC není podporován — vyberte foto jako JPEG.`
          : `„${f.name}“: účtenka musí být foto (JPG, PNG, WEBP) nebo PDF.`,
      )
      continue
    }
    if (f.size > MAX_COST_FILE_BYTES) {
      errors.push(`„${f.name}“: více než 10 MB.`)
      continue
    }
    files.push(f)
  }
  return { files, errors: [...new Set(errors)] }
}

/** Чек в новой вкладке: окно — синхронно по клику, иначе браузер заблокирует его после await. */
export async function openReceipt(row: Pick<CostRow, 'documentId'>, f: CostFile): Promise<void> {
  return openWith(() => downloadCostFile(row, f.id), f)
}

/** s252: чек ждущего запроса на новую затрату со склада. */
export async function openRequestReceipt(requestId: string, f: CostFile): Promise<void> {
  return openWith(() => downloadRequestFile(requestId, f.id), f)
}

async function openWith(load: () => Promise<string>, f: CostFile): Promise<void> {
  const win = window.open('', '_blank')
  try {
    const url = await load()
    if (win) win.location.href = url
    else {
      const a = document.createElement('a')
      a.href = url
      a.download = f.fileName || 'doklad'
      a.click()
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    win?.close()
    throw e
  }
}
