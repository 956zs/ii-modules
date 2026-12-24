.pragma library

// Hand-off between this module's entries. The window slot (main.qml) owns
// the feed and registers itself here; bar entries (one per monitor) read
// live state from it. A `.pragma library` script is instantiated once per
// QML engine, so every entry of this module sees the same variable. Nothing
// outside the module imports this file.

var owner = null;
var bars = [];

function setOwner(object) {
    owner = object;
    for (var i = 0; i < bars.length; i++)
        bars[i].owner = object;
}

function register(object) {
    setOwner(object);
}

function unregister(object) {
    if (owner === object)
        setOwner(null);
}

// Keeps the `owner` property of a bar entry equal to the registered window
// entry until unfollow.
function follow(bar) {
    bars.push(bar);
    bar.owner = owner;
}

function unfollow(bar) {
    bars = bars.filter(function (other) {
        return other !== bar;
    });
}

function current() {
    return owner;
}
