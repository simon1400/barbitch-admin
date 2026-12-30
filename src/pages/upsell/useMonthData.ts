// Данные вкладки за месяц: загрузка при открытии и смене месяца. Ответ устаревшего
// запроса (месяц успели переключить) отбрасывается, данные прошлого месяца не показываются.
import { useCallback, useEffect, useRef, useState } from 'react'

import { errMsg } from '../../lib/errMsg'

export function useMonthData<T>(fetcher: (month: string) => Promise<T>, month: string, failText: string) {
  const [state, setState] = useState<{ month: string; data: T } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  const reload = useCallback(async () => {
    const id = ++seq.current
    setLoading(true)
    setError(null)
    try {
      const data = await fetcher(month)
      if (id === seq.current) setState({ month, data })
    } catch (e) {
      if (id !== seq.current) return
      setState(null)
      setError(errMsg(e, failText))
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }, [fetcher, month, failText])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data: state?.month === month ? state.data : null, loading, error, reload }
}
