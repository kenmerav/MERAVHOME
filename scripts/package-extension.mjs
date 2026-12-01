import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createHash } from "node:crypto";
import { zipSync, unzipSync, strFromU8 } from "fflate";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, "chrome-extension/send-to-merav-studio");
const output = path.join(root, "output/extensions");
const manifest = JSON.parse(await readFile(path.join(source, "manifest.json"), "utf8"));
if (manifest.manifest_version !== 3 || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
  throw new Error("Expected a Manifest V3 extension with a three-part version.");
}

const runtimeFiles = [
  "manifest.json",
  "background.js",
  "contentScript.js",
  "popup.html",
  "popup.js",
  "options.html",
  "options.js",
  "quantity.js",
  "selection-review.js",
  "README.md",
];
const iconFiles = (await readdir(path.join(source, "icons")))
  .filter((name) => /^icon-\d+\.(png|svg)$/.test(name))
  .map((name) => `icons/${name}`);
const files = [...runtimeFiles, ...iconFiles].sort();
const archiveRoot = "send-to-merav-studio/";
const entries = {};
for (const relative of files) {
  entries[`${archiveRoot}${relative}`] = [
    new Uint8Array(await readFile(path.join(source, relative))),
    { mtime: new Date(2020, 0, 1), level: 9 },
  ];
}
const bytes = zipSync(entries);
const verified = unzipSync(bytes);
const packagedManifest = JSON.parse(strFromU8(verified[`${archiveRoot}manifest.json`]));
if (packagedManifest.version !== manifest.version || Object.keys(verified).length !== files.length) {
  throw new Error("Packaged extension did not match the source files.");
}
await mkdir(output, { recursive: true });
const name = `send-to-merav-studio-${manifest.version}.zip`;
const target = path.join(output, name);
await writeFile(target, bytes);
const checksum = createHash("sha256").update(bytes).digest("hex");
await writeFile(`${target}.sha256`, `${checksum}  ${name}\n`);
console.log(`Packaged MERAV extension ${manifest.version}: ${target}`);
console.log(`Verified ${files.length} files, ${bytes.length} bytes; SHA-256 ${checksum}`);
