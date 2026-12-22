#!/usr/bin/env node
// Every module's SettingsKit.qml is an exact copy of lib/SettingsKit.qml.
//   check-settingskit.mjs          fail when a copy differs
//   check-settingskit.mjs --write  bring every copy up to date
import { copyFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const master = join(repo, "lib", "SettingsKit.qml");
const wanted = readFileSync(master, "utf8");
const write = process.argv.includes("--write");
let copies = 0;
let different = 0;

for (const id of readdirSync(join(repo, "modules")).sort()) {
  const settings = join(repo, "modules", id, "settings.qml");
  const copy = join(repo, "modules", id, "SettingsKit.qml");
  const used = existsSync(settings) && /\bSettingsKit\./.test(readFileSync(settings, "utf8"));
  if (used && !existsSync(copy) && !write) {
    console.error(`MISSING  modules/${id}/SettingsKit.qml`);
    different++;
    continue;
  }
  if (!used && !existsSync(copy)) continue;
  copies++;
  if (existsSync(copy) && readFileSync(copy, "utf8") === wanted) continue;
  if (write) {
    copyFileSync(master, copy);
    console.log(`updated  modules/${id}/SettingsKit.qml`);
  } else {
    console.error(`DIFFERS  modules/${id}/SettingsKit.qml`);
    different++;
  }
}
console.log(`${copies} SettingsKit copies, ${different} different`);
if (different > 0) {
  console.error("Change lib/SettingsKit.qml, then run: node tools/lib-sync/check-settingskit.mjs --write");
  process.exit(1);
}
