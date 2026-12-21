/**
 * Output of real `iimod` 1.5.0 runs against a sandboxed home directory. Run the
 * same commands again when the CLI's wording changes; do not edit by hand.
 */
const RELEASES = 'https://github.com/956zs/ii-modules/releases/download/module'

export const SESSION_INSTALL = `$ iimod install ${RELEASES}/osu_indicator/v1.0.1/osu_indicator-1.0.1.iimod
update origin: https://ii.n1cat.xyz/index.json
✓ installed osu_indicator v1.0.1
$ iimod list
osu_indicator            v1.0.1      Enabled  slots=[Bar]
memory_center            v1.2.1      Enabled  slots=[Bar]  [Tier B]
$ iimod update --dry-run
✓ everything up to date
$ iimod reapply
✓ reapplied all modules
$ iimod uninstall osu_indicator
removing: ["osu_indicator"]
✓ uninstalled`

export const SESSION_REFUSED = `$ iimod install ${RELEASES}/screentime/v1.6.0/screentime-1.6.0.iimod
error: screentime is a Tier B module: it modifies stock files ["modules/ii/sidebarRight/quickToggles/androidStyle/AndroidToggleDelegateChooser.qml", "modules/ii/sidebarRight/quickToggles/AndroidQuickPanel.qml"].
Review manifest patches[] and capabilities, then re-run with --allow-patches`

/** The top of BatteryIndicator.qml after installing battery_trend. */
export const PATCHED_FILE = `import qs.modules.common
import qs.modules.common.widgets
import qs.services
// >>> iimp battery_trend/0 v1.3.0 >>>
import qs.mod.battery_trend as BatteryTrend
// <<< iimp battery_trend/0 <<<
import QtQuick
import QtQuick.Layouts

MouseArea {
    id: root
    property bool borderless: Config.options.bar.borderless
    // >>> iimp battery_trend/1 v1.3.0 >>>
    acceptedButtons: Qt.LeftButton
    onClicked: batteryTrendPopup.openDetails()
    // <<< iimp battery_trend/1 <<<`

/** bar.qml as `iimod init my_widget` writes it, without its comments. */
export const SCAFFOLD_BAR = `import QtQuick
import QtQuick.Layouts
import qs.modules.common
import qs.modules.common.widgets

MouseArea {
    id: root
    implicitWidth: label.implicitWidth + 10 * 2
    implicitHeight: Appearance.sizes.barHeight
    hoverEnabled: !Config.options.bar.tooltips.clickToShow

    StyledText {
        id: label
        anchors.centerIn: parent
        color: Appearance.colors.colOnLayer1
        text: "hello"
    }
}`

export const SESSION_INIT = `$ iimod init my_widget
✓ scaffolded ./my_widget
$ iimod validate my_widget
✓ my_widget v0.1.0 — manifest, layout, and lint OK (Tier A: slot-only)`
