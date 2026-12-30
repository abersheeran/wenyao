import { useState, type ComponentProps } from 'react'
import { Copy, Eye, EyeOff } from 'lucide-react'
import { cn } from '~/lib/utils'
import { Button } from './button'
import Input from './input'
import { useToast } from './toast'

export function CopyButton({
  value,
  label = '复制密钥',
  showLabel = false,
}: {
  value: string
  label?: string
  showLabel?: boolean
}) {
  const toast = useToast()
  return (
    <Button
      type="button"
      variant={showLabel ? 'outline' : 'ghost'}
      size={showLabel ? 'sm' : 'icon-sm'}
      aria-label={label}
      title={label}
      disabled={!value}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          toast('success', '已复制到剪贴板')
        } catch {
          toast('error', '复制失败，请检查剪贴板权限。')
        }
      }}
    >
      <Copy />
      {showLabel && label}
    </Button>
  )
}

export const maskKey = (key: string) =>
  key.length > 10 ? `${key.slice(0, 6)}••••${key.slice(-4)}` : '••••••••'

function VisibilityButton({ visible, toggle }: { visible: boolean; toggle: () => void }) {
  const label = visible ? '隐藏密钥' : '显示密钥'
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={visible}
    >
      {visible ? <EyeOff /> : <Eye />}
    </Button>
  )
}

export function SecretInput({ className, ...props }: ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative min-w-0 flex-1">
      <Input
        {...props}
        autoComplete="off"
        spellCheck={false}
        type={visible ? 'text' : 'password'}
        className={cn('pr-10', className)}
      />
      <div className="absolute top-1/2 right-1 -translate-y-1/2">
        <VisibilityButton visible={visible} toggle={() => setVisible(!visible)} />
      </div>
    </div>
  )
}

export function MaskedKey({ value }: { value: string }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="flex min-w-0 items-center gap-1">
      <code className="min-w-0 text-xs break-all">{visible ? value : maskKey(value)}</code>
      <VisibilityButton visible={visible} toggle={() => setVisible(!visible)} />
      <CopyButton value={value} />
    </div>
  )
}
