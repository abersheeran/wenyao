import { useEffect, useRef, useState, type ReactNode } from 'react'
import { TriangleAlert } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from './dialog'
import { Button } from './button'
import { Spinner } from './spinner'
import { useToast } from './toast'
import { errorMessage } from '~/lib/use-resource'

type DialogProps = {
  title: string
  description: ReactNode
  children?: ReactNode
  confirmLabel?: string
  successMessage: string
  disabled?: boolean
  onClose: () => void
  onConfirm: (form: FormData) => Promise<void>
  destructive?: boolean
}

function restoreFocus(target: HTMLElement | null) {
  const active = document.activeElement
  if (
    target?.isConnected &&
    !target.hasAttribute('disabled') &&
    (active === document.body || !active?.isConnected)
  ) {
    target.focus()
  }
}

// Mount for one edit only. Unmounting also clears errors, drafts and revealed secrets.
export function FormDialog({
  title,
  description,
  children,
  confirmLabel = '保存',
  successMessage,
  disabled,
  onClose,
  onConfirm,
  destructive,
}: DialogProps) {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const content = useRef<HTMLDivElement>(null)
  // These dialogs mount without a DialogTrigger. Capture the opener before Radix moves focus.
  const openerRef = useRef(
    typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
  )
  useEffect(() => {
    const target = openerRef.current
    return () => queueMicrotask(() => restoreFocus(target))
  }, [])

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent
        ref={content}
        showCloseButton={!pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          restoreFocus(openerRef.current)
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {destructive && <TriangleAlert className="size-5 text-destructive" />}
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="min-w-0 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault()
            if (disabled || pending) return
            const data = new FormData(event.currentTarget)
            setError('')
            setPending(true)
            try {
              await onConfirm(data)
              onClose()
              toast('success', successMessage)
            } catch (cause) {
              setError(errorMessage(cause))
              content.current?.scrollTo({ top: 0 })
            } finally {
              setPending(false)
            }
          }}
        >
          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/25 bg-destructive/5 p-3 text-sm wrap-anywhere text-destructive"
            >
              {error}
            </p>
          )}
          {children && (
            <fieldset disabled={pending} className="min-w-0 space-y-4">
              {children}
            </fieldset>
          )}
          <DialogFooter className="border-t pt-4">
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={pending || disabled}
              variant={destructive ? 'destructive' : 'default'}
            >
              {pending && <Spinner />}
              {pending ? '提交中…' : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ConfirmDialog(props: Omit<DialogProps, 'destructive'>) {
  return <FormDialog confirmLabel="确认删除" {...props} destructive />
}
