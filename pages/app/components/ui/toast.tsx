import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { Button } from './button'

const icons = { success: CircleCheck, error: CircleAlert, info: Info }
type Kind = keyof typeof icons
type Notice = { id: number; kind: Kind; message: string }
const ToastContext = createContext<(kind: Kind, message: string) => void>(() => {})
export const useToast = () => useContext(ToastContext)

function Toast({ item, dismiss }: { item: Notice; dismiss: (id: number) => void }) {
  const { kind, id, message } = item
  const Icon = icons[kind]
  useEffect(() => {
    if (kind === 'error') return
    const timer = setTimeout(() => dismiss(id), 3500)
    return () => clearTimeout(timer)
  }, [id, kind, dismiss])

  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className="pointer-events-auto flex items-center gap-2 rounded-lg border border-input bg-popover py-2 pr-2 pl-3 text-sm shadow-lg"
    >
      <Icon
        className={`size-4 shrink-0 ${kind === 'error' ? 'text-destructive' : kind === 'success' ? 'text-success' : 'text-info'}`}
      />
      <span className="flex-1 wrap-anywhere">{message}</span>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label="关闭提示"
        onClick={() => dismiss(id)}
      >
        <X />
      </Button>
    </div>
  )
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const sequence = useRef(0)
  const [items, setItems] = useState<Notice[]>([])
  const notify = useCallback((kind: Kind, message: string) => {
    const item = { id: ++sequence.current, kind, message }
    setItems((prev) => [...prev, item])
  }, [])
  const dismiss = useCallback(
    (id: number) => setItems((prev) => prev.filter((item) => item.id !== id)),
    []
  )
  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-5 z-[80] grid gap-2 sm:left-auto sm:w-88"
      >
        {items.map((item) => (
          <Toast key={item.id} item={item} dismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}
