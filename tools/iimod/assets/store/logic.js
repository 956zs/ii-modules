.pragma library
// IIMP store — installed and owned by iimod. DO NOT EDIT (recomposed on reapply).
// Everything the page decides without Qt; tests/modules-config-ui.test.mjs runs it in Node.

function normalizedText(value) {
    return typeof value === "string" ? value.toLocaleLowerCase() : "";
}

function matches(query, texts) {
    const wanted = normalizedText(query).trim();
    return wanted === "" || (Array.isArray(texts) ? texts : []).some(text => normalizedText(text).includes(wanted));
}

// The entry for a language, a sibling of it, or English.
function localized(dict, language, fallback) {
    if (!dict || typeof dict !== "object")
        return fallback ?? "";
    if (typeof dict[language] === "string")
        return dict[language];
    const family = String(language ?? "").split("_")[0];
    const sibling = Object.keys(dict).find(key => key.split("_")[0] === family);
    return dict[sibling] ?? dict.en_US ?? fallback ?? "";
}

function isFlippable(module) {
    return module?.state === "enabled" || module?.state === "disabled";
}

function onBar(module) {
    return Array.isArray(module?.slots) && module.slots.includes("bar");
}

// Newer in the sense of semver, for the plain x.y.z[-pre] versions modules use.
function isNewer(offered, installed) {
    const split = version => {
        const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(version ?? ""));
        return match ? { numbers: match.slice(1, 4).map(Number), pre: match[4] ?? "" } : null;
    };
    const a = split(offered), b = split(installed);
    if (!a || !b)
        return false;
    for (let i = 0; i < 3; i++)
        if (a.numbers[i] !== b.numbers[i])
            return a.numbers[i] > b.numbers[i];
    if (a.pre === b.pre || a.pre === "" || b.pre === "")
        return a.pre === "" && b.pre !== "";
    const left = a.pre.split("."), right = b.pre.split(".");
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
        if (left[i] === right[i])
            continue;
        if (left[i] === undefined || right[i] === undefined)
            return right[i] === undefined;
        const x = /^\d+$/.test(left[i]), y = /^\d+$/.test(right[i]);
        return x && y ? Number(left[i]) > Number(right[i]) : x !== y ? y : left[i] > right[i];
    }
    return false;
}

// flatMap, flat, at and replaceAll do not exist in QML's JavaScript.
function joined(lists) {
    return [].concat.apply([], lists);
}

// Stock files an install would change that its owner has not agreed to yet.
function newPatches(entry, installed) {
    const agreed = new Set(joined((Array.isArray(installed) ? installed : []).map(module => module.patches ?? [])));
    const known = (Array.isArray(installed) ? installed : []).find(module => module.id === entry?.id);
    // An index written by an older iimod has no file list: ask again.
    const mine = new Set(known?.patches ?? []);
    const own = (entry?.patches ?? []).filter(file => !mine.has(file));
    const along = joined((entry?.along ?? []).map(other => other.patches ?? [])).filter(file => !agreed.has(file));
    return Array.from(new Set(own.concat(along))).sort();
}

// Installed modules that stop working without `id`, directly or through others.
function dependents(modules, id) {
    const found = [];
    const visit = target => {
        for (const module of Array.isArray(modules) ? modules : []) {
            if (module.id !== id && !found.includes(module.id) && (module.needs ?? []).includes(target)) {
                found.push(module.id);
                visit(module.id);
            }
        }
    };
    visit(id);
    return found;
}

// Page map for the horizontal bar, JSON-encoded like barPlacementsJson.
// Page 0 is the main page and is stored by omission; junk input yields
// an empty map rather than throwing inside a binding.
function parsePageMap(json) {
    try {
        const parsed = JSON.parse(typeof json === "string" && json.length > 0 ? json : "{}");
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
        return {};
    }
}

function pageOf(json, id) {
    const page = Number(parsePageMap(json)[id]);
    return Number.isInteger(page) && page > 0 ? page : 0;
}

function setPageEntry(json, id, page) {
    const pages = parsePageMap(json);
    const next = Number(page);
    if (typeof id !== "string" || id.length === 0)
        return JSON.stringify(pages);
    if (Number.isInteger(next) && next > 0)
        pages[id] = next;
    else
        delete pages[id];
    return JSON.stringify(pages);
}

// Pages in use, ascending: the bar never shows an empty one.
function pagesInUse(json, ids) {
    return Array.from(new Set((ids ?? []).map(id => pageOf(json, id)))).sort((a, b) => a - b);
}

// Bar order: JSON-encoded array of module ids. Listed ids render first in
// this order (first id is rightmost in the horizontal bar, topmost in the
// vertical bar); enabled ids not listed follow in their enabled order.
function parseOrderList(json) {
    try {
        const parsed = JSON.parse(typeof json === "string" && json.length > 0 ? json : "[]");
        return Array.isArray(parsed) ? Array.from(new Set(parsed.filter(id => typeof id === "string"))) : [];
    } catch (error) {
        return [];
    }
}

function orderedBarIds(json, enabled) {
    const ids = Array.isArray(enabled) ? Array.from(new Set(enabled.filter(id => typeof id === "string"))) : [];
    const stored = parseOrderList(json);
    return stored.filter(id => ids.includes(id)).concat(ids.filter(id => !stored.includes(id)));
}

// A new order for the ids of one page; the other pages keep their places.
// Listed ids that are not enabled keep a trailing slot so a later enable
// does not shadow an enabled module's position.
function reorderPage(json, enabled, pageIds) {
    const stored = parseOrderList(json);
    const current = orderedBarIds(json, enabled);
    const moved = (pageIds ?? []).filter(id => current.includes(id));
    let next = 0;
    const order = current.map(id => moved.includes(id) ? moved[next++] : id);
    return JSON.stringify(order.concat(stored.filter(id => !order.includes(id))));
}

// `id` moved by `delta` places within `ids`.
function shifted(ids, id, delta) {
    const list = Array.from(ids ?? []);
    const from = list.indexOf(id);
    if (from === -1)
        return list;
    list.splice(from, 1);
    list.splice(Math.max(0, Math.min(from + delta, list.length)), 0, id);
    return list;
}

// Where a dragged chip belongs: the number of the others whose middle it has
// passed. `others` are the middles of the other chips, first id first.
function dropIndex(middle, others, rightToLeft) {
    return (others ?? []).filter(other => rightToLeft ? other > middle : other < middle).length;
}
