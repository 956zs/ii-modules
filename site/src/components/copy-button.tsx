import { useEffect, useRef, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { useI18n } from '@/lib/i18n'

type CopyState = 'idle' | 'copied' | 'failed'

/** Without a `label` it is an icon button; with one the label shows the result. */
export function CopyButton({
  value,
  label,
  className = 'icon-btn',
}: {
  value: string
  label?: string
  className?: string
}) {
  const { t } = useI18n()
  const [state, setState] = useState<CopyState>('idle')
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    let next: CopyState = 'copied'
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      next = 'failed'
    }
    setState(next)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState('idle'), next === 'copied' ? 1600 : 4000)
  }

  const Icon = state === 'copied' ? Check : state === 'failed' ? X : Copy
  const result = state === 'copied' ? t.copied : state === 'failed' ? t.copyFailed : ''
  return (
    <button type="button" className={className} onClick={copy} aria-label={label ? undefined : t.copyCommand}>
      <Icon aria-hidden="true" />
      {label ? <span>{result || label}</span> : null}
      <span className="sr-only" role="status">
        {result}
      </span>
    </button>
  )
}
