import { Command, QmlFile, Terminal } from '@/components/code'
import { Phrases, Prose } from '@/components/phrases'
import { Shot, WallpaperImage } from '@/components/picture'
import { docsUrl, useI18n } from '@/lib/i18n'
import { INSTALL_IIMOD_COMMAND } from '@/lib/install'
import {
  PATCHED_FILE,
  SCAFFOLD_BAR,
  SESSION_INIT,
  SESSION_INSTALL,
  SESSION_REFUSED,
} from '@/lib/terminal'
import { useTheme } from '@/lib/theme'
import type { RegistryModule } from '@/lib/types'

/** Frames are taller than wide on a phone, so the picture is far wider than its box. */
const FRAME_SIZES = '(max-width: 640px) 260vw, (max-width: 1023px) 160vw, 1200px'

export function InstallGuide() {
  const { t } = useI18n()
  const { wallpaper } = useTheme()
  return (
    <section className="section" id="install">
      <div className="wrap split">
        <div className="split__text">
          <h2>
            <Phrases text={t.installTitle} />
          </h2>
          <ol className="steps">
            {t.installSteps.map((step, index) => (
              <li key={step.title}>
                <h3>{step.title}</h3>
                <p>
                  <Prose text={step.body} />
                </p>
                {index === 0 ? (
                  <>
                    <Command value={INSTALL_IIMOD_COMMAND} />
                    <a className="link" href="/install-iimod.sh">
                      {t.readInstaller}
                    </a>
                  </>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
        <div className="split__visual frame">
          <WallpaperImage wallpaper={wallpaper} sizes={FRAME_SIZES} />
          <Terminal session={SESSION_INSTALL} label={t.terminalLabel} />
        </div>
      </div>
    </section>
  )
}

export function PatchGuide({ modules }: { modules: RegistryModule[] }) {
  const { t, locale } = useI18n()
  return (
    <section className="section section--tonal" id="files">
      <div className="wrap split">
        <div className="split__text">
          <h2>
            <Phrases text={t.patchTitle} />
          </h2>
          <p className="lead">
            <Prose text={t.patchLead(modules.filter((module) => module.tierB).length, modules.length)} />
          </p>
          <p className="lead">{t.patchBody}</p>
          <a className="btn" href={`${docsUrl(locale)}reference/capabilities`}>
            {t.readPatchDocs}
          </a>
          <Shot name="battery_trend-popup" className="patch-result" />
        </div>
        <div className="split__visual stack">
          <Terminal session={SESSION_REFUSED} label={t.terminalLabel} />
          <QmlFile source={PATCHED_FILE} name="BatteryIndicator.qml" label={t.patchFileLabel} />
        </div>
      </div>
    </section>
  )
}

export function DevelopGuide() {
  const { t, locale } = useI18n()
  const { wallpaper } = useTheme()
  return (
    <section className="section" id="develop">
      <div className="wrap split">
        <div className="split__text">
          <h2>
            <Phrases text={t.developTitle} />
          </h2>
          <p className="lead">
            <Prose text={t.developLead} />
          </p>
          <div className="actions">
            <a className="btn" href={`${docsUrl(locale)}guide/develop`}>
              {t.readDevelopGuide}
            </a>
            <a className="btn btn--tonal" href={`${docsUrl(locale)}guide/publish`}>
              {t.readPublishGuide}
            </a>
          </div>
        </div>
        <div className="split__visual frame frame--windows">
          <WallpaperImage wallpaper={wallpaper} sizes={FRAME_SIZES} />
          <div className="stack">
            <div className="desk__bar desk__bar--template">
              <Shot name="clock-pill" />
              <Shot name="my_widget-pill" alt={t.developResult} />
              <Shot name="memory_center-pill" />
              <Shot name="battery_trend-pill" />
            </div>
            <QmlFile source={SCAFFOLD_BAR} name="my_widget/bar.qml" label={t.developFileLabel} />
            <Terminal session={SESSION_INIT} label={t.terminalLabel} />
          </div>
        </div>
      </div>
    </section>
  )
}
