import QtQuick
import QtQuick.Layouts
import qs.mod.battery_trend
import qs.services

// Options live in ~/.config/illogical-impulse/modules/battery_trend.json. This
// loader never writes the history; the bar entry owns that.
SettingsKit.Page {
    ConfigLoader {
        id: cfg
    }

    SettingsKit.Group {
        SettingsKit.Toggle {
            label: Translation.tr("Graph on the bar")
            checked: cfg.options.showBar
            onToggled: value => cfg.options.showBar = value
        }
        SettingsKit.Toggle {
            visible: cfg.options.showBar
            label: Translation.tr("Percentage on the bar")
            checked: cfg.options.showPercent
            onToggled: value => cfg.options.showPercent = value
        }
        SettingsKit.SidebarTile {
            label: Translation.tr("Tile in the right sidebar")
            type: "battery_trend"
        }
    }

    SettingsKit.Group {
        title: Translation.tr("History")

        SettingsKit.Toggle {
            label: Translation.tr("Every hour, for 30 days")
            checked: cfg.options.keepHourly
            onToggled: value => cfg.options.keepHourly = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("Every day, for a year")
            checked: cfg.options.keepDaily
            onToggled: value => cfg.options.keepDaily = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("Each charge and discharge")
            checked: cfg.options.keepSessions
            onToggled: value => cfg.options.keepSessions = value
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Advanced")
        foldable: true

        SettingsKit.Number {
            label: Translation.tr("Record every")
            value: cfg.options.samplingIntervalSec
            from: 15
            to: 600
            step: 15
            unit: "s"
            onEdited: value => cfg.options.samplingIntervalSec = value
        }
        SettingsKit.Words {
            label: Translation.tr("Battery")
            hint: Translation.tr("“auto” finds it, or a name such as BAT0")
            text: cfg.options.batteryName
            placeholder: "auto"
            onEdited: value => cfg.options.batteryName = value.trim() || "auto"
        }
    }
}
