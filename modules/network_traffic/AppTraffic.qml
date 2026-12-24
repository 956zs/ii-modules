import QtQuick
import Quickshell
import Quickshell.Io
import "AppTrafficLogic.js" as AppTrafficLogic

/*
 * Per-app traffic sampler and accountant (instance, not a singleton).
 *
 * Runs for the whole life of the bar widget (not just while the popup is
 * open): per-app history only exists if someone is watching, so the sampler
 * accumulates boot/today/month totals per app and persists them through the
 * ConfigLoader adapter. A userspace sampler can only account for time it was
 * actually running — the seconds between system boot and shell start are lost,
 * for nethogs and ss alike.
 *
 * Preferred source: `pktz --log` (eBPF, process cumulative bytes for TCP
 * and UDP). If pktz is absent, lacks BPF privileges, or exits, fall back to
 * `nethogs -t -C -v 2`, then to polling `ss -tinp` as the
 * final unprivileged kernel-TCP-only source.
 */
Item {
    id: root
    visible: false
    width: 0
    height: 0

    property bool active: false
    property int updateInterval: 2000
    // ConfigLoader adapter + its ready flag, for persisted accounting.
    property var store: null
    property bool storeReady: false
    property bool writer: true

    // "starting" | "pktz" | "nethogs" | "ss" | "none"
    property string source: "starting"
    readonly property bool tcpOnly: source === "ss"
    // Live rates, [{name, down, up}] bytes/s sorted by down+up descending.
    property list<var> apps: []
    // Bumped whenever accounting changes so bindings can recompute ranking().
    property int acctRevision: 0

    readonly property int nethogsSeconds: Math.max(1, Math.round(updateInterval / 1000))

    // name -> {dk, drx, dtx, mk, mrx, mtx, brx, btx}  (bytes; d=day m=month b=boot)
    property var acct: ({})
    property bool acctLoaded: false
    property string bootId: ""
    property int monitoringGeneration: 0
    property int psQuerySerial: 0
    property bool psStopping: false
    property bool pktzStopping: false
    property bool pktzFallbackPending: false
    readonly property var pktzCandidates: AppTrafficLogic.pktzCandidates(Quickshell.env("HOME") ?? "")
    property int pktzCandidateIndex: 0
    property bool nethogsStopping: false
    property bool fallbackPending: false
    property bool ssStopping: false

    // Sentinel for pruned long-tail apps; translated at display time.
    readonly property string otherKey: "__other"
    readonly property string unattributedProcessKey: "__unattributed_process"
    readonly property int maxTrackedApps: 30

    onActiveChanged: {
        monitoringGeneration++
        psQuerySerial++
        psStopping = psProc.running
        psProc.running = false
        psProc.pending = []
        psQueue = []
        if (active) {
            source = "starting"
            pktzBatch = []
            pktzTimestamp = ""
            pktzSawRecord = false
            pktzCandidateIndex = 0
            nethogsBatch = []
            nethogsSawSnapshot = false
            lastCum = {}
            connCum = {}
            commByPid = {}
            pendingDelta = {}
            psQueue = []
            lastBatchTime = 0
            ssTimer.stop()
            ssStopping = ssStopping || ssProc.running
            ssProc.running = false
            if (!ssStopping && !nethogsStopping && !pktzStopping)
                startPktz()
        } else {
            startupTimeout.stop()
            pktzStartFailure.stop()
            pktzFallbackPending = false
            fallbackPending = false
            finalizePendingAccounting()
            pktzStopping = pktzStopping || pktz.running
            pktz.running = false
            nethogsStopping = nethogsStopping || nethogs.running
            nethogs.running = false
            ssTimer.stop()
            ssStopping = ssStopping || ssProc.running
            ssProc.running = false
            apps = []
            ssPrevious = null
            lastCum = {}
            connCum = {}
            commByPid = {}
            pendingDelta = {}
            psQueue = []
            flushAcct()
        }
    }

    // --- persisted accounting --------------------------------------------

    FileView {
        id: bootIdFile
        path: "/proc/sys/kernel/random/boot_id"
        onLoaded: {
            root.bootId = text().trim()
            root.tryInitAcct()
        }
    }

    onStoreReadyChanged: tryInitAcct()
    onWriterChanged: {
        source = writer ? "starting" : "stored"
        if (writer && acctLoaded && storeReady) loadAccounting()
        tryInitAcct()
    }

    Connections {
        target: root.store
        ignoreUnknownSignals: true
        function onAppAcctStateChanged() {
            if (!root.writer && root.acctLoaded && root.storeReady) root.loadAccounting()
        }
    }

    function loadAccounting() {
        acct = AppTrafficLogic.restoreAccounting(store?.appAcctState ?? "", bootId, new Date())
        acctRevision++
    }

    function tryInitAcct() {
        if (acctLoaded || !store || !storeReady || bootId === "") return
        loadAccounting()
        acctLoaded = true
        if (writer) flushAcct() // persist the boot reset / repairs promptly
    }

    function dayKey(now) {
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
    }

    function monthKey(now) {
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
    }

    function accumulate(name, drx, dtx) {
        if (!acctLoaded || (drx <= 0 && dtx <= 0)) return
        const now = new Date()
        const dk = dayKey(now)
        const mk = monthKey(now)
        const a = acct[name] ?? { dk, drx: 0, dtx: 0, mk, mrx: 0, mtx: 0, brx: 0, btx: 0 }
        if (a.dk !== dk) { a.dk = dk; a.drx = 0; a.dtx = 0 }
        if (a.mk !== mk) { a.mk = mk; a.mrx = 0; a.mtx = 0 }
        a.drx += drx; a.dtx += dtx
        a.mrx += drx; a.mtx += dtx
        a.brx += drx; a.btx += dtx
        // A month contains its days — self-heal any impossible stored state.
        a.mrx = Math.max(a.mrx, a.drx)
        a.mtx = Math.max(a.mtx, a.dtx)
        acct[name] = a
    }

    // Ranking for a period: [{name, rx, tx}] sorted by rx+tx descending.
    // Callers reference acctRevision in the binding for reactivity.
    function ranking(period) {
        return AppTrafficLogic.ranking(acct, period, new Date())
    }

    function finalizePendingAccounting() {
        const finalized = AppTrafficLogic.finalizePending(
            root.pendingDelta, root.commByPid, root.unattributedProcessKey)
        root.pendingDelta = finalized.pendingDelta
        for (const app of finalized.accounting)
            root.accumulate(app.name, app.rx, app.tx)
        if (finalized.accounting.length > 0)
            root.acctRevision++
    }

    function flushAcct() {
        if (!writer || !store || !acctLoaded) return
        acct = AppTrafficLogic.pruneAccounting(acct, otherKey, maxTrackedApps, new Date())
        const out = []
        for (const n in acct) {
            const a = acct[n]
            out.push({ n, dk: a.dk, drx: a.drx, dtx: a.dtx,
                       mk: a.mk, mrx: a.mrx, mtx: a.mtx, brx: a.brx, btx: a.btx })
        }
        // One blob, one assignment, one consistent write.
        store.appAcctState = JSON.stringify({ v: AppTrafficLogic.appAccountingSchema(), bootId, apps: out })
    }

    // Each JsonAdapter assignment is a config-file write; flush sparsely.
    Timer {
        interval: 60000
        running: root.writer && root.active && root.acctLoaded
        repeat: true
        onTriggered: root.flushAcct()
    }

    Component.onDestruction: {
        finalizePendingAccounting()
        flushAcct()
    }

    // --- name prettifying --------------------------------------------------

    property var commByPid: ({})
    property var psQueue: []
    // entryId -> {pid, rx, tx}: deltas held back until the name resolves, so
    // Electron apps reporting /proc/self/exe aren't misfiled under "exe".
    property var pendingDelta: ({})

    Process {
        id: psProc
        property list<string> pending: []
        property list<string> pendingEntryIds: []
        property int generation: -1
        property int querySerial: -1
        command: AppTrafficLogic.psNamesCommand(pending)
        stdout: StdioCollector {
            onStreamFinished: {
                if (psProc.generation !== root.monitoringGeneration
                        || psProc.querySerial !== root.psQuerySerial) return
                const map = Object.assign({}, root.commByPid)
                const names = AppTrafficLogic.parsePsNames(text)
                for (const pid in names) {
                    if (psProc.pending.includes(pid)) map[pid] = names[pid]
                }
                const drained = AppTrafficLogic.drainResolvedPending(
                    root.pendingDelta, map, psProc.pending, root.unattributedProcessKey)
                root.commByPid = map
                root.pendingDelta = drained.pendingDelta
                for (const app of drained.accounting) root.accumulate(app.name, app.rx, app.tx)
                if (drained.accounting.length > 0) root.acctRevision++
            }
        }
        onExited: {
            root.psStopping = false
            if (psProc.generation === root.monitoringGeneration)
                root.resolveComms(root.psQueue)
        }
    }

    function resolveComms(pids) {
        const unknown = [...new Set(pids.map(pid => String(pid)))]
            .filter(pid => !(pid in root.commByPid))
        root.psQueue = unknown
        if (unknown.length === 0 || psProc.running || root.psStopping) return
        psProc.pending = unknown
        psProc.pendingEntryIds = Object.keys(root.pendingDelta)
            .filter(entryId => unknown.includes(String(root.pendingDelta[entryId].pid)))
        psProc.generation = root.monitoringGeneration
        psProc.querySerial = ++root.psQuerySerial
        root.psQueue = []
        psProc.running = true
    }

    // --- pktz (preferred) --------------------------------------------------

    property var pktzBatch: []
    property string pktzTimestamp: ""
    property bool pktzSawRecord: false

    function startPktz() {
        if (!root.active || root.pktzStopping || root.nethogsStopping || root.ssStopping)
            return
        // Parked nethogs deltas cannot survive a backend switch: pktz baselines
        // use a different key shape, so settle them now instead of dropping.
        finalizePendingAccounting()
        root.source = "starting"
        root.pktzBatch = []
        root.pktzTimestamp = ""
        root.pktzSawRecord = false
        root.lastCum = {}
        root.connCum = {}
        root.lastBatchTime = 0
        pktz.running = true
    }

    function acceptPktzRecord(record) {
        if (!root.active || root.pktzStopping
                || (root.source !== "starting" && root.source !== "pktz"))
            return
        if (root.pktzTimestamp !== "" && record.ts !== root.pktzTimestamp)
            root.commitPktzBatch(root.pktzTimestamp)
        root.pktzTimestamp = record.ts
        root.pktzBatch.push(record)
        if (!root.pktzSawRecord) {
            root.pktzSawRecord = true
            root.source = "pktz"
        }
    }

    function commitPktzBatch(timestamp) {
        if (root.pktzBatch.length === 0)
            return
        const batch = root.pktzBatch
        root.pktzBatch = []
        const time = AppTrafficLogic.pktzTimestampMs(timestamp)
        const elapsed = time >= 0 && root.lastBatchTime > 0
            ? Math.max(0, (time - root.lastBatchTime) / 1000) : 0
        if (time >= 0) root.lastBatchTime = time
        const result = AppTrafficLogic.commitPktzBatch(batch, root.lastCum, root.connCum, elapsed,
            root.commByPid, root.pendingDelta, root.unattributedProcessKey)
        root.lastCum = result.lastCum
        root.connCum = result.connCum
        root.commByPid = result.commByPid
        root.pendingDelta = result.pendingDelta
        for (const app of result.accounting) root.accumulate(app.name, app.rx, app.tx)
        if (result.unresolvedPids.length > 0) root.resolveComms(result.unresolvedPids)
        root.apps = result.rates
        root.acctRevision++
    }

    function startNethogsFallback() {
        if (!root.active) return
        if (pktz.running || root.pktzStopping) {
            root.pktzFallbackPending = true
            root.pktzStopping = true
            pktz.running = false
            return
        }
        root.pktzFallbackPending = false
        root.startNethogs()
    }

    Timer {
        id: pktzStartFailure
        interval: 0
        onTriggered: {
            if (!root.active || pktz.running || root.pktzStopping
                    || root.source !== "starting") return
            if (root.pktzCandidateIndex + 1 < root.pktzCandidates.length) {
                root.pktzCandidateIndex++
                root.startPktz()
            } else {
                root.startNethogsFallback()
            }
        }
    }

    Process {
        id: pktz
        command: AppTrafficLogic.pktzCommand(root.pktzCandidates[root.pktzCandidateIndex])
        onRunningChanged: {
            if (!running && root.active && !root.pktzStopping)
                pktzStartFailure.restart()
        }
        stdout: SplitParser {
            onRead: data => {
                if (root.pktzStopping) return
                const record = AppTrafficLogic.parsePktzLine(data)
                if (record) root.acceptPktzRecord(record)
            }
        }
        onExited: (exitCode, exitStatus) => {
            pktzStartFailure.stop()
            const requestedStop = root.pktzStopping
            root.pktzStopping = false
            root.pktzBatch = []
            root.pktzTimestamp = ""
            if (!root.active) return
            if (requestedStop && root.source === "starting" && !root.nethogsStopping && !root.ssStopping) {
                root.startPktz()
                return
            }
            if (root.pktzFallbackPending) root.pktzFallbackPending = false
            root.startNethogsFallback()
        }
    }

    // --- nethogs (fallback) ------------------------------------------------

    property var nethogsBatch: []
    property bool nethogsSawSnapshot: false
    // Last cumulative reading per collector identity, for deltas: nethogs
    // "cmdline/pid" -> {rx, tx}; pktz pid -> {rx, tx, comm}. In-memory only;
    // a collector restart restarts its counters at zero, so this resets too.
    property var lastCum: ({})
    // pktz only: connId -> {rx, tx} cumulative per-connection baselines, for
    // carving excluded-endpoint (loopback/overlay) bytes out of process deltas.
    property var connCum: ({})
    property real lastBatchTime: 0

    // nethogs only grows (see nethogsOutgrown) and knows only the interfaces
    // and addresses it started with, so a fresh one takes over from time to time.
    property int nethogsLines: 0
    property int nethogsSnapshots: 0
    property real nethogsStartedAt: 0
    property bool nethogsRenewing: false
    property string addressTables: ""
    property var knownAddresses: []

    // Without preload, text() reads right here instead of waking a worker thread
    // and waiting for it.
    FileView { id: ipv4File; path: "/proc/net/fib_trie"; preload: false; blockAllReads: true; printErrors: false }
    FileView { id: ipv6File; path: "/proc/net/if_inet6"; preload: false; blockAllReads: true; printErrors: false }
    FileView {
        id: nethogsStatus
        path: nethogs.processId ? `/proc/${nethogs.processId}/status` : ""
        preload: false
        blockAllReads: true
        printErrors: false
    }

    // True when an address is new since the last call. A lost one is only
    // forgotten: the running nethogs still covers the rest.
    function addressAppeared() {
        ipv4File.reload()
        ipv6File.reload()
        const ipv4 = ipv4File.text()
        const ipv6 = ipv6File.text()
        if (ipv4 + ipv6 === root.addressTables) return false
        root.addressTables = ipv4 + ipv6
        const now = AppTrafficLogic.localAddresses(ipv4, ipv6)
        const appeared = now.some(address => !root.knownAddresses.includes(address))
        root.knownAddresses = now
        return appeared
    }

    function nethogsOutgrown(lines) {
        return AppTrafficLogic.nethogsOutgrown(Date.now() - root.nethogsStartedAt, lines, () => {
            nethogsStatus.reload()
            return nethogsStatus.text()
        })
    }

    // The rows of a snapshot follow its header at once: count them, then swap.
    Timer {
        id: nethogsRenewal
        interval: 150
        onTriggered: {
            if (!root.active || root.source !== "nethogs" || !nethogs.running
                    || root.nethogsStopping) return
            root.commitNethogsRows()
            root.finalizePendingAccounting()
            root.nethogsRenewing = true
            root.nethogsStopping = true
            nethogs.running = false
        }
    }

    // If nethogs produced nothing usable in time (missing caps, pcap refused),
    // fall back. Its "cannot open netlink/pcap" chatter goes to stderr, so
    // silence on stdout is the reliable signal.
    Timer {
        id: startupTimeout
        interval: root.updateInterval * 2 + 4000
        onTriggered: {
            if (!root.active) return;
            if (!root.nethogsSawSnapshot)
                root.startSsFallback()
        }
    }

    function startNethogs() {
        if (!root.active || root.pktzStopping || pktz.running
                || nethogs.running || root.nethogsStopping || root.ssStopping)
            return
        root.source = "starting"
        root.lastBatchTime = 0
        root.runNethogs()
    }

    function runNethogs() {
        root.nethogsBatch = []
        root.nethogsLines = 0
        root.nethogsSnapshots = 0
        root.nethogsSawSnapshot = false
        root.lastCum = {}
        root.nethogsStartedAt = Date.now()
        root.addressAppeared()
        nethogs.running = true
        startupTimeout.restart()
    }

    Process {
        id: nethogs
        // -C captures TCP and UDP; without it QUIC-heavy apps are absent from
        // per-app totals. -v 2 emits cumulative bytes, so deltas survive UI
        // pauses. nethogs block-buffers stdout when piped; stdbuf keeps it
        // line-based.
        command: AppTrafficLogic.nethogsCommand(root.nethogsSeconds)
        stdout: SplitParser {
            onRead: data => {
                if (!root.active || root.nethogsStopping || root.source === "ss") return;
                root.nethogsLines++
                const parsed = AppTrafficLogic.parseNethogsLine(data)
                if (!parsed) return
                if (parsed.refresh) {
                    root.commitNethogsBatch()
                    return
                }
                root.nethogsBatch.push(parsed)
            }
        }
        onExited: (exitCode, exitStatus) => {
            const requestedStop = root.nethogsStopping
            root.nethogsStopping = false
            const renewing = root.nethogsRenewing
            root.nethogsRenewing = false
            startupTimeout.stop()
            if (!root.active)
                return
            if (renewing && root.source === "nethogs") {
                root.runNethogs()
            } else if (root.fallbackPending) {
                root.fallbackPending = false
                root.startSsFallback()
            } else if (requestedStop && root.source === "starting" && !root.ssStopping) {
                root.startPktz()
            } else {
                root.startSsFallback()
            }
        }
    }

    function commitNethogsBatch() {
        if (!root.active || root.source === "ss")
            return
        const lines = root.nethogsLines
        root.nethogsLines = 0
        root.commitNethogsRows()
        // Every read costs a wakeup, and a new network brings its addresses over
        // a few seconds: a look at every third snapshot is soon enough.
        if (++root.nethogsSnapshots % 3 === 0
                && (root.addressAppeared() || root.nethogsOutgrown(lines)))
            nethogsRenewal.restart()
    }

    function commitNethogsRows() {
        const batch = root.nethogsBatch
        root.nethogsBatch = []
        if (!root.nethogsSawSnapshot) {
            root.nethogsSawSnapshot = true
            root.source = "nethogs"
            startupTimeout.stop()
        }

        const now = Date.now()
        const elapsed = root.lastBatchTime > 0 ? (now - root.lastBatchTime) / 1000 : 0
        root.lastBatchTime = now

        const result = AppTrafficLogic.commitNethogsBatch(
            batch, root.lastCum, elapsed, root.commByPid, root.pendingDelta)
        root.lastCum = result.lastCum
        root.commByPid = result.commByPid
        root.pendingDelta = result.pendingDelta
        const queryStillActive = psProc.pendingEntryIds.every(
            entryId => result.activeEntryIds.includes(entryId))
        if (psProc.running && !queryStillActive) {
            root.psQuerySerial++
            root.psStopping = true
            psProc.running = false
        }
        for (const app of result.accounting) root.accumulate(app.name, app.rx, app.tx)
        if (result.unresolvedPids.length > 0) root.resolveComms(result.unresolvedPids)
        root.apps = result.rates
        root.acctRevision++
    }

    // --- ss fallback (TCP only) --------------------------------------------

    // {time, sockets}: previous ss poll, per-socket cumulative bytes.
    property var ssPrevious: null

    function startSsFallback() {
        if (!root.active) return
        startupTimeout.stop()
        // Same as startPktz: settle parked nethogs deltas before the sampler
        // that cannot resolve them takes over.
        finalizePendingAccounting()
        root.source = "ss"
        if (nethogs.running || root.nethogsStopping) {
            root.fallbackPending = true
            root.nethogsStopping = true
            nethogs.running = false
            return
        }
        if (root.ssStopping)
            return
        root.fallbackPending = false
        root.ssPrevious = null
        ssTimer.start()
        ssProc.running = true
    }

    Timer {
        id: ssTimer
        interval: root.updateInterval
        repeat: true
        onTriggered: {
            if (ssProc.running) return
            // nethogs may have failed only because no network was up.
            if (root.addressAppeared()) {
                ssTimer.stop()
                root.startNethogs()
            } else {
                ssProc.running = true
            }
        }
    }

    Process {
        id: ssProc
        command: ["ss", "-tinpH"]
        stdout: StdioCollector {
            onStreamFinished: {
                if (root.active && root.source === "ss")
                    root.commitSsSample(text)
            }
        }
        onExited: (exitCode, exitStatus) => {
            root.ssStopping = false
            if (!root.active)
                return
            if (root.source === "starting") {
                root.startPktz()
                return
            }
            if (exitCode !== 0) {
                ssTimer.stop()
                root.source = "none"
                root.apps = []
            }
        }
    }

    function commitSsSample(text) {
        // Per-socket cumulative bytes; see AppTrafficLogic.commitSsSample for
        // what a polling source can and cannot observe. Excluded-endpoint
        // sockets are filtered in parseSsSockets.
        const now = Date.now()
        const sockets = AppTrafficLogic.parseSsSockets(text)
        const prev = root.ssPrevious
        root.ssPrevious = { time: now, sockets }
        if (!prev || now <= prev.time) return
        const result = AppTrafficLogic.commitSsSample(prev.sockets, sockets, (now - prev.time) / 1000)
        for (const app of result.accounting) root.accumulate(app.name, app.rx, app.tx)
        root.apps = result.rates
        root.acctRevision++
    }
}
