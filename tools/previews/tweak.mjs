// Edits the copied shell so it runs offscreen on demo data. Every edit must match, so a
// changed module or shell version stops the run instead of drawing the wrong thing.
// usage: node tweak.mjs <shell copy> <harness dir> <demo dir>
import { readFileSync, writeFileSync, copyFileSync, readdirSync } from "node:fs";
const [root, src, fx] = process.argv.slice(2);
const edit = (rel, fn) => { const p = `${root}/${rel}`; const a = readFileSync(p, "utf8"); const b = fn(a); if (a === b) throw new Error(`no change: ${rel}`); writeFileSync(p, b); };
const block = (s, start) => { // [start, end) of the braces block beginning at `start`
  let i = s.indexOf("{", start), d = 0;
  for (; i < s.length; i++) { if (s[i] === "{") d++; else if (s[i] === "}" && --d === 0) return i + 1; }
  throw new Error("unbalanced");
};
const dropBlock = (s, re) => { let m; while ((m = re.exec(s))) s = s.slice(0, m.index) + s.slice(block(s, m.index)); return s; };
const float = (name, id = "background", width = "root.panelWidth") => (s) => {
  s = s.replace(/^ *color: "transparent"\n/m, "");
  s = s.replace("PanelWindow {", "FloatingWindow {\n    color: \"transparent\"");
  s = dropBlock(s, /^ *HyprlandFocusGrab \{/m);
  s = dropBlock(s, /^ *margins \{/m);
  s = dropBlock(s, /^ *mask: Region \{/m);
  s = s.replace(/^ *(exclusionMode|exclusiveZone|WlrLayershell\.\w+|screen): .*$/gm, "");
  const cut = s.indexOf("implicitWidth:");
  let head = s.slice(0, cut);
  head = head.replace(/^ *anchors\.(top|bottom|left|right): (.|\n(?= {8,}))*$/gm, "").replace(/visible: false/, "visible: true");
  s = head + s.slice(cut);
  s = s.replace(new RegExp("(\\n *id: " + id + "\\n)"), `$1            Component.onCompleted: SnapReg.put("${name}", ${id})\n`);
  s = s.replace(/anchors\.fill: parent\n *anchors\.margins: Appearance\.sizes\.elevationMargin/, `x: 10; y: 10; width: ${width}; height: implicitHeight`);
  return s;
};
copyFileSync(`${src}/SnapReg.qml`, `${root}/modules/common/SnapReg.qml`);
copyFileSync(`${src}/StyledPopup.qml`, `${root}/modules/ii/bar/StyledPopup.qml`);
copyFileSync(`${src}/shell.qml`, `${root}/shell.qml`);
edit("services/Idle.qml", (s) => { const a = s.indexOf("window: PanelWindow {"); return s.slice(0, a) + "window: null" + s.slice(block(s, a)); });
edit("mod/memory_center/PanelShell.qml", float("panel-memory"));
edit("mod/aula_keys/PanelShell.qml", float("panel-aula"));
edit("mod/screentime/DetailsPanel.qml", float("panel-screentime"));
edit("mod/battery_trend/DetailPanel.qml", float("panel-battery"));
edit("mod/aula_keys/KeyOverlay.qml", float("overlay-aula", "panel"));
edit("mod/discord_notifs/main.qml", float("panel-discord", "background", "cfg.options.panelWidth"));
// These two panels exist only while they are open.
for (const id of ["screentime", "battery_trend"]) edit(`mod/${id}/main.qml`, (s) => s.replace("active: false", "active: true"));
const bat = "({isLaptopBattery: true, state: UPowerDeviceState.Discharging, percentage: 0.64, changeRate: 7.8, timeToEmpty: 14100, timeToFull: 0})";
edit("services/Battery.qml", (s) => s.replaceAll("UPower.displayDevice?.", `${bat}.`).replaceAll("UPower.displayDevice.", `${bat}.`));
edit("mod/battery_trend/BatteryLogic.qml", (s) => s.replace("dev: UPower.displayDevice", `dev: ${bat}`).replaceAll("/sys/class/power_supply/", `${fx}/power/`).replace("target: root.dev", "target: null"));
edit("mod/memory_center/MemInfo.qml", (s) => s.replace('"/proc/meminfo"', `"${fx}/meminfo"`));
edit("mod/network_traffic/TrafficLogic.qml", (s) => s.replace('"/proc/net/dev"', `"${fx}/netdev"`).replace("    id: root\n", '    id: root\n    Component.onCompleted: SnapReg.obj("traffic", root)\n').replace("import Quickshell.Io\n", "import Quickshell.Io\nimport qs.modules.common\n"));
edit("mod/network_traffic/AppTraffic.qml", (s) => s.replace("    id: root\n", '    id: root\n    Component.onCompleted: SnapReg.obj("apps", root)\n').replace(/import Quickshell\n/, "import Quickshell\nimport qs.modules.common\n"));
// One moment of the animation, the same in every palette.
edit("mod/animation_tuner/MotionStage.qml", (s) => s.replace("running: root.seen", "running: false"));
edit("mod/animation_tuner/MotionStage.qml", (s) => s.replace(/property bool (panelOpen|switched|toggled|grown): false/g, "property bool $1: true"));
edit("services/ResourceUsage.qml", (s) => s.replace(/"\/proc\/meminfo"/, `"${fx}/meminfo"`).replace(/"\/proc\/stat"/, `"${fx}/stat"`));
edit("modules/ii/bar/BarContent.qml", (s) => {
  for (const [id, n] of [["leftSectionRowLayout", "bar-left"], ["middleSection", "bar-middle"], ["rightSidebarButton", "bar-tray"]])
    s = s.replace(new RegExp("(\\n *id: " + id + "\\n)"), `$1            Component.onCompleted: SnapReg.put("${n}", ${id})\n`);
  return s.replace("Item { // Bar content region\n    id: root\n", 'Item { // Bar content region\n    id: root\n    Component.onCompleted: SnapReg.put("bar", root)\n');
});
edit("modules/common/widgets/NotificationGroup.qml", (s) => s.replace("        id: background\n", '        id: background\n        Component.onCompleted: if (root.popup) SnapReg.put("popup-reply", background)\n'));
edit("modules/common/widgets/NotificationItem.qml", (s) => s.replace("layer.enabled: true", "layer.enabled: false")); // the same mask shader
edit("mod/iimp/BarSlot.qml", (s) => s.replace("onStatusChanged: if (status === Loader.Error)", 'onLoaded: SnapReg.put("pill-" + modelData, item)\n                            onStatusChanged: if (status === Loader.Error)'));
for (const f of readdirSync(`${root}/modules/common/widgets`)) {
  if (!/Button\.qml$/.test(f)) continue; // software renderer cannot run the mask shader
  const p = `${root}/modules/common/widgets/${f}`, a = readFileSync(p, "utf8");
  if (a.includes("OpacityMask")) writeFileSync(p, a.replace(/layer\.enabled: true/g, "layer.enabled: false"));
}
console.log("tweaked");
