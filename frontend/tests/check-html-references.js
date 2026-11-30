const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const htmlFiles = fs.readdirSync(root).filter((file) => file.endsWith(".html"));

let failures = 0;
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), "utf8");
  const refs = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  for (const ref of refs) {
    if (!ref.startsWith("js/") && !ref.startsWith("css/")) { continue; }
    if (!fs.existsSync(path.join(root, ref))) {
      console.error(`${file}: missing ${ref}`);
      failures += 1;
    }
  }
}

if (failures) {
  process.exit(1);
}
console.log(`Checked ${htmlFiles.length} HTML files; all local JS/CSS references exist.`);