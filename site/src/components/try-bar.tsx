import { useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { CommandText } from '@/components/code'
import { CopyButton } from '@/components/copy-button'
import { Phrases } from '@/components/phrases'
import { Shot } from '@/components/picture'
import { moduleContent, type PreviewName } from '@/content/modules'
import previews from '@/content/previews.json'
import { useI18n } from '@/lib/i18n'
import { installCommand } from '@/lib/install'
import type { RegistryModule, VersionState } from '@/lib/types'

const START = [
  'network_traffic',
  'memory_center',
  'battery_trend',
  'screentime',
  'clock_popup_slim',
]
const CLOCK = 'clock_popup_slim'

/** What the module opens under the bar, if anything. */
function popupOf(id: string): PreviewName | null {
  const name = id === 'aula_keys' ? 'aula_keys-overlay' : `${id}-popup`
  return Object.hasOwn(previews, name) ? (name as PreviewName) : null
}

export function TryBar({
  modules,
  versions,
}: {
  modules: RegistryModule[]
  versions: Record<string, VersionState>
}) {
  const { t, locale } = useI18n()
  const [picked, setPicked] = useState<readonly string[]>(START)

  const choices = modules.filter((module) => moduleContent(module.id)?.pill)
  const placed = picked
    .map((id) => choices.find((module) => module.id === id))
    .filter((module) => module !== undefined)
  const commands = placed.flatMap((module) => {
    const version = versions[module.id]
    const data = version && 'data' in version ? version.data : undefined
    return data ? [installCommand(data.url, module.tierB)] : []
  })
  const popups = placed.flatMap((module) => popupOf(module.id) ?? [])

  function toggle(id: string) {
    setPicked((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    )
  }

  return (
    <section className="section try" id="try">
      <div className="wrap">
        <div className="try__head">
          <div>
            <h2>
              <Phrases text={t.tryTitle} />
            </h2>
            <p className="lead">{t.tryLead}</p>
          </div>
          <div className="chips" role="group" aria-label={t.tryModules}>
            {choices.map((module) => {
              const on = picked.includes(module.id)
              return (
                <button
                  key={module.id}
                  type="button"
                  className="chip"
                  aria-pressed={on}
                  onClick={() => toggle(module.id)}
                >
                  {on ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
                  {module.name[locale]}
                </button>
              )
            })}
          </div>
        </div>
        <div className="desk">
          <div className="desk__bar">
            {placed.length ? null : <span className="desk__empty">{t.tryEmpty}</span>}
            {placed.map((module) => (
              <span key={module.id} className="desk__pill" data-clock={module.id === CLOCK || undefined}>
                <Shot name={moduleContent(module.id)!.pill!} alt={module.name[locale]} />
              </span>
            ))}
          </div>
          <div className="desk__popups">
            {popups.map((name) => (
              <Shot key={name} name={name} />
            ))}
          </div>
          {commands.length ? (
            <div className="desk__commands">
              <pre className="code" role="group" aria-label={t.tryCommands}>
                <code>
                  {commands.map((command) => (
                    <span className="line" key={command}>
                      <CommandText value={command} />
                    </span>
                  ))}
                </code>
              </pre>
              <CopyButton className="btn" value={commands.join('\n')} label={t.tryCopy(commands.length)} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  )
}
