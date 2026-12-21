import { createContext, useContext } from 'react'
import { moduleHref } from '@/lib/module-route'

export const OpenModuleContext = createContext<(id: string) => void>(() => undefined)

/** Props for a link that opens a module's details without scrolling the page. */
export function useModuleLink() {
  const open = useContext(OpenModuleContext)
  return (id: string) => ({
    href: moduleHref(id),
    onClick: (event: React.MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
      event.preventDefault()
      open(id)
    },
  })
}
