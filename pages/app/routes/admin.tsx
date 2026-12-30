import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { Check, KeyRound, LockKeyhole, LogOut, Menu, Monitor, Moon, Sun } from 'lucide-react'
import { AdminApiError, getAdminApiKey, validateAdminKey } from '~/apis'
import { useTheme, type ThemeMode } from '~/lib/theme'
import { Button } from '~/components/ui/button'
import { SecretInput } from '~/components/ui/secret'
import { ConfirmDialog, FormDialog } from '~/components/ui/confirm-dialog'
import { ToastProvider } from '~/components/ui/toast'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'

export function meta() {
  return [{ title: '文鳐 · Wenyao 控制台' }]
}

const pages = [
  ['/', 'Backends'],
  ['/connections', 'Connections'],
  ['/apikeys', 'API Keys'],
  ['/affinity', 'Affinity'],
  ['/stats', 'Stats'],
  ['/metrics', 'Metrics'],
] as const
const themes = {
  light: { icon: Sun, label: '浅色' },
  dark: { icon: Moon, label: '深色' },
  system: { icon: Monitor, label: '跟随系统' },
}

function ThemeMenu() {
  const [mode, setMode] = useTheme()
  const Icon = themes[mode].icon
  const label = `切换主题，当前为${themes[mode].label}`
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" title={label} aria-label={label}>
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(Object.keys(themes) as ThemeMode[]).map((key) => {
          const { icon: Symbol, label } = themes[key]
          return (
            <DropdownMenuItem key={key} onSelect={() => setMode(key)}>
              <Symbol />
              {label}
              {mode === key && <Check className="ml-auto" />}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Console() {
  const { pathname } = useLocation()
  const [authKey, setAuthKey] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'login' | 'logout' | null>(null)
  const [reason, setReason] = useState('')
  const login = () => setDialog('login')
  const logout = () => setDialog('logout')
  const close = () => setDialog(null)

  useEffect(() => {
    const stored = getAdminApiKey()
    setAuthKey(stored)
    if (!stored) setDialog('login')
    function unauthorized(event: Event) {
      setAuthKey(null)
      if (getAdminApiKey()) {
        localStorage.removeItem('adminApiKey')
        setReason((event as CustomEvent).detail?.message || '请重新输入管理密钥。')
      }
      setDialog('login')
    }
    window.addEventListener('wenyao:unauthorized', unauthorized)
    return () => window.removeEventListener('wenyao:unauthorized', unauthorized)
  }, [])

  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-card/85 backdrop-blur">
        <div className="mx-auto flex h-15 max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-6 lg:h-16 lg:gap-6">
          <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="文鳐 Wenyao">
            <svg
              aria-hidden="true"
              className="size-8 rounded-lg bg-primary p-1 text-primary-foreground"
              viewBox="0 0 32 32"
              fill="currentColor"
            >
              <path d="M2 9 15 4v12l-4 7zM30 9 17 4v12l4 7zM16 18l3 7-3 4-3-4z" />
            </svg>
            <span className="flex items-baseline gap-1.5">
              <span className="font-semibold tracking-wider">文鳐</span>
              <span className="hidden text-xs text-muted-foreground lg:inline">Wenyao</span>
            </span>
          </Link>
          <nav aria-label="主导航" className="hidden flex-1 items-center gap-0.5 md:flex lg:gap-1">
            {pages.map(([path, label]) => (
              <Link
                key={path}
                to={path}
                aria-current={pathname === path ? 'page' : undefined}
                className="rounded-md px-2 py-2 text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:bg-muted/70 hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground lg:px-3 lg:text-sm"
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <ThemeMenu />
            {authKey ? (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden md:inline-flex"
                  aria-label="切换管理密钥"
                  title="切换管理密钥"
                  onClick={login}
                >
                  <KeyRound />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden md:inline-flex"
                  aria-label="退出登录"
                  title="退出登录"
                  onClick={logout}
                >
                  <LogOut />
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={login}>
                输入管理密钥
              </Button>
            )}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="px-2.5 md:hidden" aria-label="打开主导航">
                  {authKey && pages.find(([path]) => path === pathname)?.[1]}
                  <Menu />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {pages.map(([path, label]) => (
                  <DropdownMenuItem asChild key={path}>
                    <Link
                      to={path}
                      aria-current={pathname === path ? 'page' : undefined}
                      className="min-h-10 aria-[current=page]:bg-muted"
                    >
                      {label}
                      {pathname === path && <Check className="ml-auto" />}
                    </Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="min-h-10" onSelect={login}>
                  <KeyRound />
                  {authKey ? '切换管理密钥' : '输入管理密钥'}
                </DropdownMenuItem>
                {authKey && (
                  <DropdownMenuItem className="min-h-10" onSelect={logout}>
                    <LogOut />
                    退出登录
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] px-4 pt-5 pb-12 sm:px-6 sm:pt-7">
        {authKey ? (
          <Outlet key={authKey} />
        ) : (
          <div className="grid min-h-[65dvh] place-items-center">
            <section className="panel flex w-full max-w-md flex-col items-center gap-5 p-8 text-center">
              <div className="rounded-xl bg-muted p-3">
                <LockKeyhole className="size-6" />
              </div>
              <h1 className="text-base font-medium">需要管理 API 密钥才能访问文鳐控制台</h1>
              <Button onClick={login}>
                <KeyRound />
                输入管理密钥
              </Button>
            </section>
          </div>
        )}
      </main>
      {dialog === 'login' && (
        <FormDialog
          title={authKey ? '切换管理密钥' : '输入管理密钥'}
          description="验证通过后，管理 API 密钥将保存在当前浏览器中。"
          confirmLabel="验证并登录"
          successMessage="管理密钥验证成功"
          onClose={close}
          onConfirm={async (form) => {
            setReason('')
            const key = String(form.get('key')).trim()
            if (!key) throw new Error('请输入管理 API 密钥。')
            try {
              await validateAdminKey(key)
            } catch (err) {
              if (err instanceof AdminApiError && err.status === 401) {
                setReason('')
                throw new Error(`管理密钥无效（401），请修改后重试。 ${err.message}`)
              }
              if (err instanceof AdminApiError && err.status === 503)
                throw new Error(`管理服务不可用（503），请检查服务端管理密钥配置。 ${err.message}`)
              throw err
            }
            try {
              localStorage.setItem('adminApiKey', key)
            } catch {
              throw new Error('浏览器无法保存密钥，请允许此站点使用本地存储。')
            }
            setReason('')
            setAuthKey(key)
          }}
        >
          {reason && <p className="text-warning wrap-anywhere">认证失效，请重新登录。{reason}</p>}
          <div className="field">
            <label htmlFor="admin-key">管理 API 密钥</label>
            <SecretInput id="admin-key" required name="key" placeholder="输入管理 API 密钥" />
          </div>
        </FormDialog>
      )}
      {dialog === 'logout' && (
        <ConfirmDialog
          title="退出登录"
          description="将移除当前浏览器保存的管理密钥，重新登录后可继续使用控制台。"
          confirmLabel="退出登录"
          successMessage="已退出登录"
          onClose={close}
          onConfirm={async () => {
            localStorage.removeItem('adminApiKey')
            setAuthKey(null)
            setReason('')
          }}
        />
      )}
    </>
  )
}

export default function Admin() {
  return (
    <ToastProvider>
      <Console />
    </ToastProvider>
  )
}
