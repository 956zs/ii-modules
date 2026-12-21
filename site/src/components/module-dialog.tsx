import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { Command } from '@/components/code'
import { Shot, WallpaperImage } from '@/components/picture'
import { moduleContent } from '@/content/modules'
import { useI18n } from '@/lib/i18n'
import { installCommand } from '@/lib/install'
import { useTheme } from '@/lib/theme'
import type { RegistryModule, VersionState } from '@/lib/types'

function requiredPrograms(module: RegistryModule): string[] {
  const { system } = module.requires
  if (!Array.isArray(system)) return []
  return system
    .map((entry: unknown) => (entry as { bin?: unknown } | null)?.bin)
    .filter((bin): bin is string => typeof bin === 'string')
}

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

function Install({ module, version }: { module: RegistryModule; version?: VersionState }) {
  const { t } = useI18n()
  if (!version || version.status === 'loading') return <div className="command command--loading" />
  if (version.status === 'error') return <p className="detail__note">{t.versionUnavailable}</p>
  if (!version.data) return <p className="detail__note">{t.notReleased}</p>
  return (
    <>
      <Command value={installCommand(version.data.url, module.tierB)} />
      {version.status === 'waiting' ? (
        <p className="detail__note">{t.newerSource(module.sourceVersion, version.data.version)}</p>
      ) : null}
    </>
  )
}

export function ModuleDialog({
  module,
  version,
  onClose,
}: {
  module: RegistryModule
  version?: VersionState
  onClose: () => void
}) {
  const { t, locale } = useI18n()
  const { wallpaper } = useTheme()
  const dialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const element = dialog.current
    const root = document.documentElement
    // Hiding the page's scrollbar must not shift the page.
    root.style.setProperty('--scrollbar', `${window.innerWidth - root.clientWidth}px`)
    element?.showModal()
    closeButton.current?.focus({ preventScroll: true })
    return () => element?.close()
  }, [])

  const content = moduleContent(module.id)
  const name = module.name[locale]
  const programs = requiredPrograms(module)
  const released =
    version && 'data' in version && version.data ? version.data.version : module.sourceVersion
  // The clock widget is its own picture: the bar already shows it.
  const shots = content?.shots.filter((shot) => shot !== content.pill) ?? []
  const hasStage = Boolean(content?.shots.length)

  return (
    <dialog
      ref={dialog}
      className={`detail${hasStage ? '' : ' detail--plain'}`}
      aria-labelledby="detail-name"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="detail__panel">
        {hasStage ? (
          <div className="detail__stage">
            <WallpaperImage wallpaper={wallpaper} sizes="800px" />
            {content?.pill ? (
              <div className="minibar">
                <Shot name={content.pill} />
              </div>
            ) : null}
            {shots.length ? (
              <div className="detail__shots" data-single={shots.length === 1 || undefined}>
                {shots.map((shot) => (
                  <Shot key={shot} name={shot} alt={t.previewAlt(name)} />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="detail__body">
          <h2 id="detail-name">{name}</h2>
          <p className="detail__about">{content?.about[locale] ?? module.description[locale]}</p>
          <Install module={module} version={version} />
          <dl className="facts">
            <div>
              <dt>{t.factVersion}</dt>
              <dd>{released}</dd>
            </div>
            {content ? (
              <div>
                <dt>{t.factWhere}</dt>
                <dd>{content.where[locale]}</dd>
              </div>
            ) : null}
            <div>
              <dt>{t.factFiles}</dt>
              <dd>
                {module.patchedFiles.length ? (
                  <ul className="files">
                    {module.patchedFiles.map((file) => (
                      <li key={file} title={file}>
                        {fileName(file)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  t.factFilesNone
                )}
              </dd>
            </div>
            {programs.length ? (
              <div>
                <dt>{t.factNeeds}</dt>
                <dd>
                  <code>{programs.join(', ')}</code>
                </dd>
              </div>
            ) : null}
            {module.capabilities.length ? (
              <div>
                <dt>{t.factUses}</dt>
                <dd>{module.capabilities.map((entry) => t.capabilityInfo[entry] ?? entry).join(', ')}</dd>
              </div>
            ) : null}
            <div>
              <dt>{t.factLicense}</dt>
              <dd>{module.license}</dd>
            </div>
          </dl>
          <div className="links">
            <a className="link" href={module.docs[locale]}>
              {t.readModuleDocs}
            </a>
            <a className="link" href={module.repo} target="_blank" rel="noreferrer">
              {t.readModuleSource}
            </a>
          </div>
        </div>
        <button
          ref={closeButton}
          type="button"
          className="icon-btn detail__close"
          onClick={onClose}
          aria-label={t.close}
        >
          <X aria-hidden="true" />
        </button>
      </div>
    </dialog>
  )
}
