import QtQuick
import QtQuick.Layouts
import qs.mod.adaptive_bar
import qs.services

// Options live in ~/.config/illogical-impulse/modules/adaptive_bar.json.
SettingsKit.Page {
    ConfigLoader {
        id: cfg
    }

    SettingsKit.Group {
        SettingsKit.Slide {
            label: Translation.tr("Widest group beside the workspaces")
            hint: Translation.tr("Less leaves more room for the right end")
            value: cfg.options.centerSideMaxWidth
            from: 190
            to: 360
            step: 10
            unit: "px"
            onEdited: value => cfg.options.centerSideMaxWidth = value
        }
    }
}
