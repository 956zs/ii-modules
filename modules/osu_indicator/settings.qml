import QtQuick
import QtQuick.Layouts
import qs.mod.osu_indicator
import qs.services

// Options live in ~/.config/illogical-impulse/modules/osu_indicator.json.
SettingsKit.Page {
    ConfigLoader {
        id: cfg
    }

    SettingsKit.Group {
        title: Translation.tr("Show it also while osu! is")

        SettingsKit.Toggle {
            label: Translation.tr("In the menus")
            checked: cfg.options.showWhenMenu
            onToggled: value => cfg.options.showWhenMenu = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("In the background")
            checked: cfg.options.showWhenIdle
            onToggled: value => cfg.options.showWhenIdle = value
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Look")

        SettingsKit.Choice {
            label: Translation.tr("Colour")
            chosen: cfg.options.accent
            onPicked: value => cfg.options.accent = value
            choices: [
                { value: "theme", label: Translation.tr("Theme") },
                { value: "osu", label: Translation.tr("osu! pink") },
            ]
        }
        SettingsKit.Toggle {
            label: Translation.tr("Play time and countdown")
            checked: cfg.options.showTimer
            onToggled: value => cfg.options.showTimer = value
        }
        SettingsKit.Toggle {
            label: Translation.tr("Approach circle while playing")
            checked: cfg.options.approachAnimation
            onToggled: value => cfg.options.approachAnimation = value
        }
    }
}
