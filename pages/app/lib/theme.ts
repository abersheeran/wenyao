import { useEffect, useState } from 'react'

export type ThemeMode = 'system' | 'light' | 'dark'
const storageKey = 'wenyao-theme'
const query = '(prefers-color-scheme: dark)'

// Run before stylesheets, including when storage is unavailable.
export const themeScript = `(()=>{let m;try{m=localStorage.getItem('${storageKey}')}catch{}const d=m==='dark'||(m!=='light'&&matchMedia('${query}').matches),r=document.documentElement;r.classList.toggle('dark',d);r.dataset.theme=d?'dark':'light'})()`

function readMode(): ThemeMode {
  try {
    const mode = localStorage.getItem(storageKey)
    if (mode === 'dark' || mode === 'light') return mode
  } catch {
    /* Private browsing can restrict storage. */
  }
  return 'system'
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(readMode)
  useEffect(() => {
    const media = window.matchMedia(query)
    function apply() {
      const isDark = mode === 'dark' || (mode === 'system' && media.matches)
      document.documentElement.classList.toggle('dark', isDark)
      document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [mode])

  return [
    mode,
    (value: ThemeMode) => {
      setMode(value)
      try {
        localStorage.setItem(storageKey, value)
      } catch {
        /* Keep the session preference. */
      }
    },
  ] as const
}
