import QtQuick
import QtQuick.Layouts
import qs.mod.screentime
import qs.services

// Options live in ~/.config/illogical-impulse/modules/screentime.json.
SettingsKit.Page {
    ConfigLoader {
        id: cfg
    }

    SettingsKit.Group {
        SettingsKit.Words {
            label: Translation.tr("Apps that do not count")
            text: cfg.options.excludedApps
            placeholder: "mpv, org.mozilla.firefox"
            onEdited: value => cfg.options.excludedApps = value.trim()
        }
        SettingsKit.Toggle {
            label: Translation.tr("Keep 30 days")
            hint: Translation.tr("Turning this off deletes everything but today")
            checked: cfg.options.keepHistory
            onToggled: value => cfg.options.keepHistory = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("Working time of AI agents")
            checked: cfg.options.aiTracking
            onToggled: value => cfg.options.aiTracking = value
        }
        SettingsKit.SidebarTile {
            label: Translation.tr("Tile in the right sidebar")
            type: "screentime"
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Advanced")
        foldable: true

        SettingsKit.Number {
            label: Translation.tr("Away after a gap of")
            hint: Translation.tr("Such as sleep")
            value: cfg.options.idleGapSec
            from: 30
            to: 600
            step: 15
            unit: "s"
            onEdited: value => cfg.options.idleGapSec = value
        }
        SettingsKit.Words {
            visible: cfg.options.aiTracking
            label: Translation.tr("AI agent programs")
            hint: Translation.tr("Regular expression")
            text: cfg.options.aiProcessRegex
            placeholder: "^(claude|codex)$"
            onEdited: value => cfg.options.aiProcessRegex = value.trim()
        }
        SettingsKit.Number {
            visible: cfg.options.aiTracking
            label: Translation.tr("AI agents are working above")
            hint: Translation.tr("Of one CPU core")
            value: cfg.options.aiActiveCpuPct
            from: 1
            to: 50
            unit: "%"
            onEdited: value => cfg.options.aiActiveCpuPct = value
        }
    }
}
