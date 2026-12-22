import QtQuick
import QtQuick.Layouts
import qs.mod.network_traffic
import qs.services

// Changes go to the owner of the config file, see ConfigRequest.
SettingsKit.Page {
    ConfigLoader {
        id: cfg
    }

    ConfigRequest {
        id: configRequest
    }

    SettingsKit.Group {
        title: Translation.tr("On the bar")

        SettingsKit.Choice {
            label: Translation.tr("Layout")
            chosen: cfg.options.displayMode
            onPicked: value => configRequest.send("displayMode", value)
            choices: [
                { value: "auto", label: Translation.tr("Auto") },
                { value: "stacked", label: Translation.tr("Two lines") },
                { value: "horizontal", label: Translation.tr("One line") },
            ]
        }
        SettingsKit.Number {
            visible: cfg.options.displayMode === "auto"
            label: Translation.tr("Two lines on screens up to")
            value: cfg.options.autoStackMaxWidth
            from: 800
            to: 7680
            step: 160
            unit: "px"
            onEdited: value => configRequest.send("autoStackMaxWidth", value)
        }
        SettingsKit.Toggle {
            visible: cfg.options.displayMode !== "horizontal"
            label: Translation.tr("Arrows in two lines")
            checked: cfg.options.stackedShowIcons
            onToggled: value => configRequest.send("stackedShowIcons", value)
        }
        SettingsKit.Number {
            label: Translation.tr("Arrows pulse above")
            value: cfg.options.breatheThresholdKB
            from: 64
            to: 65536
            step: 256
            unit: "KiB/s"
            onEdited: value => configRequest.send("breatheThresholdKB", value)
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Details")

        SettingsKit.Toggle {
            label: Translation.tr("Usage of each app")
            hint: Translation.tr("Estimated; uses more battery")
            checked: cfg.options.appMonitoring
            onToggled: value => configRequest.send("appMonitoring", value)
        }
        SettingsKit.Words {
            label: Translation.tr("Ping")
            hint: Translation.tr("“auto” is your DNS server")
            text: cfg.options.pingHost
            placeholder: "auto"
            onEdited: value => configRequest.send("pingHost", value.trim() || "auto")
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Advanced")
        foldable: true

        SettingsKit.Number {
            label: Translation.tr("Refresh every")
            value: cfg.options.updateInterval
            from: 500
            to: 10000
            step: 500
            factor: 1000
            unit: "s"
            onEdited: value => configRequest.send("updateInterval", value)
        }
    }
}
