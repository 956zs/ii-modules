import QtQuick
import QtQuick.Layouts
import qs.mod.clock_popup_slim
import qs.services

// Options live in ~/.config/illogical-impulse/modules/clock_popup_slim.json.
// They are for the horizontal bar; the vertical one keeps its own clock.
SettingsKit.Page {
    id: page

    readonly property var timeFormats: ["HH:mm", "HH:mm:ss", "h:mm AP"]
    readonly property var dateFormats: ["ddd, dd/MM", "ddd, MM/dd", "yyyy-MM-dd"]
    readonly property date now: new Date()
    property bool ownTime: false
    property bool ownDate: false

    // Each format is shown as what it makes of the present moment.
    function examples(formats) {
        return formats.map(format => ({ value: format, label: Qt.locale().toString(page.now, format) }))
            .concat([{ value: "", label: Translation.tr("Custom") }]);
    }

    ConfigLoader {
        id: cfg
    }

    SettingsKit.Group {
        title: Translation.tr("Time")

        SettingsKit.Choice {
            id: time
            readonly property bool own: page.ownTime || !page.timeFormats.includes(cfg.options.timeFormat)
            label: Translation.tr("Format")
            chosen: own ? "" : cfg.options.timeFormat
            choices: page.examples(page.timeFormats)
            onPicked: value => {
                page.ownTime = value === "";
                if (value !== "")
                    cfg.options.timeFormat = value;
            }
        }
        SettingsKit.Words {
            visible: time.own
            label: Translation.tr("Own format")
            hint: Translation.tr("HH hour, mm minute, ss second, AP for 12 hours")
            text: cfg.options.timeFormat
            placeholder: "HH:mm"
            onEdited: value => cfg.options.timeFormat = value
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Date")

        SettingsKit.Toggle {
            label: Translation.tr("Show on the bar")
            checked: cfg.options.showDate
            onToggled: value => cfg.options.showDate = value
        }
        SettingsKit.Choice {
            id: date
            readonly property bool own: page.ownDate || !page.dateFormats.includes(cfg.options.dateFormat)
            visible: cfg.options.showDate
            label: Translation.tr("Format")
            chosen: own ? "" : cfg.options.dateFormat
            choices: page.examples(page.dateFormats)
            onPicked: value => {
                page.ownDate = value === "";
                if (value !== "")
                    cfg.options.dateFormat = value;
            }
        }
        SettingsKit.Words {
            visible: cfg.options.showDate && date.own
            label: Translation.tr("Own format")
            hint: Translation.tr("ddd weekday, d day, M month, MMM its name, yyyy year")
            text: cfg.options.dateFormat
            placeholder: "ddd, dd/MM"
            onEdited: value => cfg.options.dateFormat = value
        }
        SettingsKit.Words {
            visible: cfg.options.showDate
            label: Translation.tr("Between time and date")
            text: cfg.options.separator
            onEdited: value => cfg.options.separator = value
        }
    }

    SettingsKit.Group {
        SettingsKit.Toggle {
            label: Translation.tr("Short popup")
            hint: Translation.tr("Without uptime and To Do")
            checked: cfg.options.slimPopup
            onToggled: value => cfg.options.slimPopup = value
        }
    }

    SettingsKit.Group {
        title: Translation.tr("Size and spacing")
        foldable: true

        SettingsKit.Number {
            label: Translation.tr("Size of the time")
            value: cfg.options.timeSizeOffset
            from: -4
            to: 8
            unit: "px"
            onEdited: value => cfg.options.timeSizeOffset = value
        }
        SettingsKit.Number {
            visible: cfg.options.showDate
            label: Translation.tr("Size of the date")
            value: cfg.options.dateSizeOffset
            from: -4
            to: 8
            unit: "px"
            onEdited: value => cfg.options.dateSizeOffset = value
        }
        SettingsKit.Number {
            visible: cfg.options.showDate
            label: Translation.tr("Space between the parts")
            value: cfg.options.contentSpacing
            from: 0
            to: 24
            unit: "px"
            onEdited: value => cfg.options.contentSpacing = value
        }
        SettingsKit.Number {
            label: Translation.tr("Space on both sides")
            value: cfg.options.horizontalPadding
            from: 0
            to: 32
            unit: "px"
            onEdited: value => cfg.options.horizontalPadding = value
        }
    }
}
