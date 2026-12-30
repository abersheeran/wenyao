import { useState } from 'react'
import { ConfirmDialog } from '../../ui/confirm-dialog'
import Input from '../../ui/input'

export function DeleteConfirmationDialog({
  title,
  description,
  expectedInput,
  onClose,
  onConfirm,
}: {
  title: string
  description: string
  expectedInput: string
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [input, setInput] = useState('')
  return (
    <ConfirmDialog
      title={title}
      description={description}
      onClose={onClose}
      onConfirm={onConfirm}
      disabled={!expectedInput || input !== expectedInput}
      successMessage="已删除"
    >
      <div className="field">
        <label htmlFor="delete-confirmation">
          请输入完整标识{' '}
          <code className="select-all break-all text-destructive">{expectedInput}</code> 确认删除
        </label>
        <Input
          id="delete-confirmation"
          required
          autoComplete="off"
          spellCheck={false}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <p className="hint">此操作无法撤销。</p>
      </div>
    </ConfirmDialog>
  )
}
