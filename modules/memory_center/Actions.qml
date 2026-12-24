import QtQuick
import Quickshell.Io

/*
 * Privileged cleanup runner. pkexec first — the ii shell ships its own
 * polkit agent (modules/ii/polkit), so this raises the shell's auth dialog.
 * If pkexec could not run the script (exit 127), one fallback attempt goes
 * through `sudo -A` (askpass). A script that ran and failed is not run again.
 * Failures surface the collected stderr inline; nothing retries silently.
 *
 * Each script first prints the value it is about to change. After a successful
 * run the meminfo sample is re-read and the honest delta reported: for swap,
 * how much left swap; for caches, how much MemFree grew.
 */
Item {
    id: root
    visible: false
    width: 0
    height: 0

    required property var mem

    // "idle" | "running" | "done" | "error" (`state` is taken by Item).
    property string phase: "idle"
    property string lastAction: "" // "swap" | "cache"
    property string errorText: ""
    property real freedKb: 0

    property string script: ""
    property real beforeVal: 0
    property bool triedSudo: false
    property string pkexecStderr: ""
    property string sudoStderr: ""

    // pkexec puts the command line into its password prompt, but only the first 38
    // and the last 37 characters of a long one. With "/usr/bin/sh -c " in front, 23
    // characters of a script's first line are left. So both ends of each script
    // say what it does, without a line break at either end.

    // Runs as root. `swapon -a` only knows fstab, so zram and swap turned on by
    // hand would stay off: every device in /proc/swaps is turned back on by name.
    // - The signals are ignored so that nothing stops the script half way.
    // - Highest priority first: older kernels number negative priorities in the
    //   order the devices are turned on.
    // - /proc/swaps writes a space as \040. printf %b needs \0040 for that, or it
    //   also takes a digit that follows.
    // - zram-generator resets a zram device as soon as it is no longer swap. Only
    //   its systemd unit can set it up again.
    // - /proc/swaps does not show the discard option, fstab does.
    readonly property string swapScript: `# Turn each swap device off, then on again
trap '' HUP INT TERM PIPE
set -f
awk '/^SwapTotal:/ { t = $2 } /^SwapFree:/ { print t - $2 }' /proc/meminfo || exit 1
path() { printf %b "$(printf %s "$1" | sed 's/[\\]/&0/g')"; }
is_on() { cut -d ' ' -f 1 /proc/swaps | grep -qxF -- "$1"; }
turn_on() {
    dev=$(path "$1"); prio=$2
    case $dev in
    /dev/zram*)
        systemctl start -- "$(systemd-escape -p --suffix=swap "$dev")" 2>/dev/null
        is_on "$1" && return ;;
    esac
    set --
    [ "$prio" -lt 0 ] || set -- -p "$prio"
    discard=$(findmnt -sfno OPTIONS -S "$dev" | grep -o 'discard[^,]*')
    [ -z "$discard" ] || set -- "$@" -o "$discard"
    swapon "$@" -- "$dev"
}
failed=0
swaps=$(tail -n +2 /proc/swaps | sort -k 5,5nr)
set -- $swaps
while [ $# -ge 5 ]; do
    swapoff -- "$(path "$1")" || failed=1
    shift 5
done
set -- $swaps
while [ $# -ge 5 ]; do
    is_on "$1" || turn_on "$1" "$5" || failed=1
    shift 5
done
exit $failed
# off, then on again with its priority`

    readonly property string cacheScript: `# Drop all clean caches, print MemFree first
awk '/^MemFree:/ { print $2 }' /proc/meminfo || exit 1
sync;echo 3 >/proc/sys/vm/drop_caches`

    function trimSwap() {
        run("swap", swapScript)
    }

    function dropCaches() {
        run("cache", cacheScript)
    }

    function run(action, cmd) {
        if (phase === "running")
            return
        lastAction = action
        script = cmd
        errorText = ""
        pkexecStderr = ""
        sudoStderr = ""
        triedSudo = false
        freedKb = 0
        phase = "running"
        pkexecProc.running = true
    }

    Process {
        id: pkexecProc
        command: ["pkexec", "sh", "-c", root.script]
        stdout: StdioCollector {
            onStreamFinished: root.beforeVal = parseInt(text)
        }
        stderr: StdioCollector {
            onStreamFinished: root.pkexecStderr = text.trim()
        }
        onExited: (exitCode, exitStatus) => {
            if (exitCode === 0) {
                settleTimer.start()
                return
            }
            if (exitCode === 126) {
                // Auth dialog dismissed — the user said no; don't nag via sudo.
                root.phase = "idle"
                return
            }
            if (exitCode === 127 && !root.triedSudo) {
                root.triedSudo = true
                sudoProc.running = true
                return
            }
            failTimer.fallback = `pkexec exited ${exitCode}`
            failTimer.start()
        }
    }

    Process {
        id: sudoProc
        command: ["sudo", "-A", "sh", "-c", root.script]
        stdout: StdioCollector {
            onStreamFinished: root.beforeVal = parseInt(text)
        }
        stderr: StdioCollector {
            onStreamFinished: root.sudoStderr = text.trim()
        }
        onExited: (exitCode, exitStatus) => {
            if (exitCode === 0) {
                settleTimer.start()
                return
            }
            failTimer.fallback = `sudo exited ${exitCode}`
            failTimer.start()
        }
    }

    // Compose the error slightly late: onExited can beat the StdioCollector,
    // and the stderr text is the useful part of the message.
    Timer {
        id: failTimer
        property string fallback: ""
        interval: 200
        onTriggered: {
            root.errorText = [root.pkexecStderr, root.sudoStderr].filter(s => s !== "").join("\n") || failTimer.fallback
            root.phase = "error"
        }
    }

    // Give the kernel a beat to settle before measuring the delta.
    Timer {
        id: settleTimer
        interval: 800
        onTriggered: {
            root.mem.resample()
            const after = root.lastAction === "swap" ? root.mem.swapUsedKb : root.mem.memFree
            root.freedKb = root.lastAction === "swap"
                ? Math.max(0, root.beforeVal - after)
                : Math.max(0, after - root.beforeVal)
            root.phase = "done"
        }
    }
}
