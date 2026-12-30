import { useCallback, useEffect, useRef, useState } from 'react'

export function errorMessage(cause: unknown) {
  if (cause instanceof TypeError) return '网络请求失败，请检查连接并重试。'
  return cause instanceof Error ? cause.message : '操作失败，请重试。'
}

// Refresh in place. Only the last requested filter or time range may publish data.
export function useResource<T>(fetchData: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const generation = useRef(0)
  const reload = useCallback(async () => {
    const current = ++generation.current
    setLoading(true)
    setError('')
    try {
      const result = await fetchData()
      if (generation.current === current) setData(result)
    } catch (cause) {
      if (generation.current === current) setError(errorMessage(cause))
    } finally {
      if (generation.current === current) setLoading(false)
    }
  }, [fetchData])

  useEffect(() => {
    void reload()
    return () => {
      generation.current++
    }
  }, [reload])

  return { data, setData, loading, error, reload }
}
