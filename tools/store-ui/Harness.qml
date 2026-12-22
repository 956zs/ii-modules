import QtQuick
import QtTest
import Quickshell
import Quickshell.Io

/*
 * Drives the Settings window for tools/store-ui. Code given to `run` sees:
 *   win, page     the window and the Modules page
 *   store         its StoreModel
 *   find(text)    the last visible item with that text, label or objectName
 *   texts()       every visible text
 *   walk(item, test)  the visible items below `item` that pass
 *   t             a TestCase: mousePress, mouseMove, keyClick, …
 */
Item {
    id: harness

    property var win
    property var loader

    TestCase {
        id: tester
        when: false
        name: "store-ui"
    }

    function visibleTo(item) {
        for (let at = item; at; at = at.parent)
            if (!at.visible || at.opacity === 0)
                return false;
        return item.width > 0 && item.height > 0;
    }

    function walk(item, test) {
        const found = [];
        const visit = at => {
            if (harness.visibleTo(at) && test(at))
                found.push(at);
            for (const child of Array.from(at.children ?? []))
                visit(child);
        };
        visit(item);
        return found;
    }

    function find(what) {
        const found = harness.walk(harness.win.contentItem,
            item => item.objectName === what || item.text === what || item.label === what);
        return found[found.length - 1] ?? null;
    }

    function texts() {
        return harness.walk(harness.win.contentItem, item => typeof item.text === "string" && item.font !== undefined && item.text !== "")
            .map(item => item.text);
    }

    IpcHandler {
        target: "store_ui"

        function ping(): string {
            return "pong";
        }

        function run(code: string): string {
            const page = harness.loader.item;
            const store = Array.from(page?.data ?? []).find(item => item.objectName === "store");
            try {
                const result = (new Function("win", "page", "store", "find", "texts", "walk", "t", code))(
                    harness.win, page, store, harness.find, harness.texts, harness.walk, tester);
                return typeof result === "string" ? result : JSON.stringify(result) ?? "";
            } catch (error) {
                return `${error}\n${error.stack}`;
            }
        }

        function click(what: string): string {
            const item = harness.find(what);
            if (!item)
                return `not found: ${what}`;
            const at = item.mapToItem(harness.win.contentItem, item.width / 2, item.height / 2);
            tester.mouseClick(harness.win.contentItem, at.x, at.y);
            return "ok";
        }

        // Answers the window's colour, which is not part of the picture.
        function shot(path: string): string {
            Array.from(harness.win.contentItem.children).find(item => item.width > 100)
                .grabToImage(result => result.saveToFile(path));
            return String(harness.win.color);
        }
    }
}
