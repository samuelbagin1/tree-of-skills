import { useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export function GraphEditor({ node, revision, onSave, onClose }) {
  const [name, setName] = useState(node.name)
  const [description, setDescription] = useState(node.item.description ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nameId = useId()
  const descriptionId = useId()
  const trigger = useRef(null)

  async function save(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await onSave({ id: node.id, name, description, revision })
      onClose()
    } catch (failure) {
      setError(failure.message)
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent
        className="max-h-[84dvh] overflow-auto sm:max-w-xl"
        onOpenAutoFocus={() => { trigger.current = document.activeElement }}
        onCloseAutoFocus={event => {
          if (trigger.current instanceof HTMLElement && trigger.current.isConnected) {
            event.preventDefault()
            trigger.current.focus({ preventScroll: true })
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Edit {node.kind}</DialogTitle>
          <DialogDescription>Save the name and description in communities.md.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={save}>
          <label htmlFor={nameId} className="grid gap-2 text-sm font-medium">Name
            <Input id={nameId} value={name} onChange={event => setName(event.target.value)} required maxLength={80} />
          </label>
          <label htmlFor={descriptionId} className="grid gap-2 text-sm font-medium">Description
            <Textarea id={descriptionId} value={description} onChange={event => setDescription(event.target.value)} rows={4} maxLength={2000} />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save changes'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
