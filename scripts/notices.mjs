// Copy dependency notices into the desktop bundle without vendoring dependency trees.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const target = execFileSync("rustc", ["-vV"], { encoding: "utf8" }).match(/^host: (.+)$/m)[1];
const manifests = ["src-tauri/Cargo.toml", "native/resource-monitor/Cargo.toml"];
const dependencies = new Map();
for (const manifest of manifests) {
  const { packages } = JSON.parse(
    execFileSync(
      "cargo",
      [
        "metadata",
        "--locked",
        "--manifest-path",
        manifest,
        "--format-version",
        "1",
        "--filter-platform",
        target,
      ],
      { maxBuffer: 32 * 1024 * 1024 },
    ),
  );

  for (const pkg of packages) if (pkg.source) dependencies.set(pkg.id, pkg);
}
const notices = new Map();
const entries = [];
function include(name, dir, license, source) {
  const references = [];
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    if (!file.isFile() || !/^(licen[sc]e|notice|copying|copyright|unlicense)/i.test(file.name))
      continue;
    const text = readFileSync(join(dir, file.name), "utf8").trim();
    if (!notices.has(text)) notices.set(text, notices.size + 1);
    references.push("[" + notices.get(text) + "]");
  }
  entries.push(
    [name, license, source, references.join(" ") || "See accompanying licenses and source"].join(
      "  ",
    ),
  );
}
for (const pkg of dependencies.values()) {
  include(
    pkg.name + " " + pkg.version,
    dirname(pkg.manifest_path),
    pkg.license,
    "https://crates.io/crates/" + pkg.name + "/" + pkg.version,
  );
}
mkdirSync("src-tauri/resources", { recursive: true });
const text = [
  "Vertex Code third-party notices",
  ...entries,
  ...Array.from(notices, ([body, n]) => "\n[" + n + "]\n" + body),
];
writeFileSync("src-tauri/resources/THIRD_PARTY_NOTICES.txt", text.join("\n") + "\n");
