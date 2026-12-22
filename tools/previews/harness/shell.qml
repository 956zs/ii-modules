//@ pragma UseQApplication
//@ pragma Env QS_NO_RELOAD_POPUP=1
//@ pragma Env QT_QUICK_CONTROLS_STYLE=Basic

// Offscreen render harness: demo data only, driven over IPC by grab.sh.
import "modules/common"
import "services"
import qs.modules.ii.bar
import qs.mod.iimp
import qs.mod.clock_popup_slim as ClockCustomizer
import QtQuick
import Quickshell
import Quickshell.Io
import qs.modules.common.widgets

ShellRoot {
    id: root

    FloatingWindow {
        id: barWin
        implicitWidth: 3000
        implicitHeight: 60
        color: "transparent"
        BarContent {
            width: 2900
            height: Appearance.sizes.barHeight
        }
    }

    FloatingWindow {
        implicitWidth: 400
        implicitHeight: 60
        color: "transparent"
        BarGroup {
            Component.onCompleted: SnapReg.put("clock", this)
            ClockCustomizer.ClockBar {}
        }
    }

    FloatingWindow {
        implicitWidth: Appearance.sizes.notificationPopupWidth
        implicitHeight: 400
        color: "transparent"
        NotificationListView {
            id: popups
            anchors.fill: parent
            anchors.margins: Appearance.sizes.elevationMargin
            popup: true
        }
    }

    property var mains: ({})
    property var pageObj: null

    FloatingWindow {
        id: pageWin
        implicitWidth: 720
        implicitHeight: 1600
        color: "transparent"
        Rectangle {
            id: pageFrame
            width: 640
            height: pageHost.childrenRect.height + 40
            radius: Appearance.rounding.normal
            color: Appearance.m3colors.m3surfaceContainerLow
            Item {
                id: pageHost
                x: 20
                y: 20
                width: parent.width - 40
                height: childrenRect.height
            }
        }
    }

    function walk(item, pred, out) {
        if (!item)
            return out;
        if (pred(item))
            out.push(item);
        const kids = item.children ?? [];
        for (let i = 0; i < kids.length; i++)
            walk(kids[i], pred, out);
        if (item.contentItem && item.contentItem !== item && kids.indexOf(item.contentItem) === -1)
            walk(item.contentItem, pred, out);
        return out;
    }

    IpcHandler {
        target: "harness"

        function ping(): string {
            return "pong";
        }
        function main(id: string): string {
            const c = Qt.createComponent(Quickshell.shellPath(`mod/${id}/main.qml`));
            if (c.status !== Component.Ready)
                return c.errorString();
            const o = c.createObject(root, {});
            root.mains[id] = o;
            return o ? "ok" : "null";
        }
        // Opens the notification sent by grab.sh and types into its reply field.
        function reply(text: string): string {
            const group = walk(popups.contentItem, i => i.toggleExpanded !== undefined && i.popup === true, [])[0];
            if (!group)
                return "no-popup";
            if (!group.expanded)
                group.toggleExpanded();
            const reply = walk(group, i => i.startComposing !== undefined, [])[0];
            if (!reply?.available)
                return "no-field";
            reply.startComposing();
            const input = walk(reply, i => i.cursorPosition !== undefined && i.text !== undefined, [])[0];
            input.text = text;
            return "ok";
        }
        function press(id: string): string {
            const pill = SnapReg.frames["pill-" + id];
            const area = walk(pill, i => i.togglePanel !== undefined, [])[0];
            if (!area)
                return "no-area";
            area.togglePanel();
            return "ok";
        }
        function page(id: string): string {
            const c = Qt.createComponent(Quickshell.shellPath(`mod/${id}/settings.qml`));
            if (c.status !== Component.Ready)
                return c.errorString();
            const o = c.createObject(pageHost, {});
            o.width = Qt.binding(() => pageHost.width);
            SnapReg.put("page-" + id, pageFrame);
            root.pageObj = o;
            return "ok";
        }
        // Canvas charts keep their old colours until asked to paint again.
        function repaint(): string {
            let n = 0;
            for (const k in SnapReg.frames)
                walk(SnapReg.frames[k], i => typeof i.requestPaint === "function", []).forEach(c => { c.requestPaint(); n++; });
            return String(n);
        }
        function tune(): string {
            walk(root.pageObj, i => i.modelData?.value === "bouncy", [])[0].clicked();
            return "ok";
        }
        function theme(): string {
            MaterialThemeLoader.reapplyTheme();
            return "ok";
        }
        function traffic(json: string): string {
            const d = JSON.parse(json);
            const t = SnapReg.objects.traffic, a = SnapReg.objects.apps;
            t.downHistory = d.down;
            t.upHistory = d.up;
            t.downSpeed = d.down[d.down.length - 1];
            t.upSpeed = d.up[d.up.length - 1];
            t.todayRx = d.todayRx;
            t.todayTx = d.todayTx;
            a.source = "nethogs";
            a.acct = d.acct;
            a.acctRevision++;
            const area = walk(SnapReg.frames["pill-network_traffic"], i => i.appsExpanded !== undefined, [])[0];
            area.appsExpanded = true;
            SnapReg.objects.TrafficPopup.resolvedDns = "192.0.2.1";
            SnapReg.objects.TrafficPopup.pingMs = 9;
            return "ok";
        }
        function list(): string {
            return Object.keys(SnapReg.frames).map(k => `${k} ${Math.round(SnapReg.frames[k].width)}x${Math.round(SnapReg.frames[k].height)} ${SnapReg.frames[k].visible}`).join("\n");
        }
        function snap(name: string, path: string, scale: real): string {
            const f = SnapReg.frames[name];
            if (!f)
                return "no-frame";
            return f.grabToImage(r => r.saveToFile(path), Qt.size(f.width * scale, f.height * scale)) ? "ok" : "failed";
        }
    }

    Component.onCompleted: MaterialThemeLoader.reapplyTheme()
}
