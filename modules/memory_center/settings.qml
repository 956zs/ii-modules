import QtQuick
import QtQuick.Layouts
import qs.mod.memory_center
import qs.services

// Options live in ~/.config/illogical-impulse/modules/memory_center.json.
SettingsKit.Page {
    ConfigLoader {
        id: cfg
    }

    SettingsKit.Group {
        SettingsKit.Toggle {
            label: Translation.tr("Show on the bar")
            checked: cfg.options.showBar
            onToggled: value => cfg.options.showBar = value
        }
        SettingsKit.Toggle {
            visible: cfg.options.showBar
            label: Translation.tr("Percentage on the bar")
            checked: cfg.options.showBarPercent
            onToggled: value => cfg.options.showBarPercent = value
        }
        SettingsKit.SidebarTile {
            label: Translation.tr("Tile in the right sidebar")
            type: "memory_center"
        }
        SettingsKit.Number {
            label: Translation.tr("Warning colour above")
            value: cfg.options.warnPercent
            from: 50
            to: 100
            step: 5
            unit: "%"
            onEdited: value => cfg.options.warnPercent = value
        }
        SettingsKit.Number {
            label: Translation.tr("Programs in the panel")
            value: cfg.options.blockCount
            from: 4
            to: 24
            onEdited: value => cfg.options.blockCount = value
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Advanced")
        foldable: true

        SettingsKit.Number {
            label: Translation.tr("Refresh every")
            value: cfg.options.meminfoInterval
            from: 500
            to: 10000
            step: 500
            factor: 1000
            unit: "s"
            onEdited: value => cfg.options.meminfoInterval = value
        }
        SettingsKit.Number {
            label: Translation.tr("Refresh the open panel every")
            value: cfg.options.procInterval
            from: 1000
            to: 15000
            step: 500
            factor: 1000
            unit: "s"
            onEdited: value => cfg.options.procInterval = value
        }
    }
}
