import { useEffect, useRef, type ReactNode } from 'react'

/** Native modality traps focus, supports Escape and restores the trigger focus. */
export function WorkspaceModal({ children, onClose, labelledBy }: { children: ReactNode; onClose: () => void; labelledBy: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className="workspace-native-dialog" aria-labelledby={labelledBy} onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }}>{children}</dialog>
}
