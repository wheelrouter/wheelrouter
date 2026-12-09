import { useCallback, useEffect, useRef } from 'react'

export type ChatSidebarFocusDestination = 'composer' | 'opener' | 'sidebar'

const sidebarFocusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function useChatSidebarFocus(
  sidebarCollapsed: boolean,
  trapFocus: boolean,
  onEscape?: () => void,
) {
  const composerInputRef = useRef<HTMLTextAreaElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const sidebarCloseButtonRef = useRef<HTMLButtonElement>(null)
  const sidebarOpenButtonRef = useRef<HTMLButtonElement>(null)
  const pendingDestinationRef = useRef<ChatSidebarFocusDestination | null>(null)

  const requestFocusAfterSidebarChange = useCallback(
    (destination: ChatSidebarFocusDestination) => {
      pendingDestinationRef.current = destination
    },
    [],
  )

  useEffect(() => {
    const destination = pendingDestinationRef.current
    if (!destination) return

    const sidebarShouldBeCollapsed = destination !== 'sidebar'
    if (sidebarCollapsed !== sidebarShouldBeCollapsed) return

    pendingDestinationRef.current = null
    if (destination === 'sidebar') sidebarCloseButtonRef.current?.focus()
    if (destination === 'opener') sidebarOpenButtonRef.current?.focus()
    if (destination === 'composer') composerInputRef.current?.focus()
  }, [sidebarCollapsed])

  useEffect(() => {
    if (sidebarCollapsed || !trapFocus) return

    function keepTabFocusInSidebar(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        pendingDestinationRef.current = 'opener'
        onEscape?.()
        return
      }
      if (event.key !== 'Tab') return

      const sidebar = sidebarRef.current
      if (!sidebar) return
      const focusable = Array.from(
        sidebar.querySelectorAll<HTMLElement>(sidebarFocusableSelector),
      ).filter((element) => element.getAttribute('aria-hidden') !== 'true')
      const first = focusable.at(0)
      const last = focusable.at(-1)
      if (!first || !last) return

      const activeElement = document.activeElement
      if (event.shiftKey && activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && activeElement === last) {
        event.preventDefault()
        first.focus()
      } else if (!sidebar.contains(activeElement)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }

    document.addEventListener('keydown', keepTabFocusInSidebar)
    return () => document.removeEventListener('keydown', keepTabFocusInSidebar)
  }, [onEscape, sidebarCollapsed, trapFocus])

  return {
    composerInputRef,
    requestFocusAfterSidebarChange,
    sidebarCloseButtonRef,
    sidebarOpenButtonRef,
    sidebarRef,
  }
}
