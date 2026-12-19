import fs from "node:fs";
import path from "node:path";

const directory = "src/content/insights";
const files = fs.readdirSync(directory).filter((name) => name.endsWith(".md"));
const errors = [];
const featured = [];
const slugs = new Map();

function frontmatterOf(source, filename) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    errors.push(`${filename}: missing or malformed YAML frontmatter.`);
    return null;
  }
  return match[1];
}

for (const filename of files) {
  const filePath = path.join(directory, filename);
  const source = fs.readFileSync(filePath, "utf8");
  const frontmatter = frontmatterOf(source, filename);
  if (!frontmatter) continue;

  const value = (key) => {
    const match = frontmatter.match(new RegExp("^" + key + ":\\s*(.*)$", "m"));
    return match?.[1]?.trim().replace(/^["']|["']$/g, "") ?? "";
  };
  const status = value("status");
  const slug = value("slug");
  const isFeatured = /^featured:\s*true\s*$/m.test(frontmatter);

  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    errors.push(`${filename}: slug must use lowercase letters, numbers and hyphens.`);
  } else {
    if (slugs.has(slug)) errors.push(`${filename}: duplicate slug "${slug}" also used by ${slugs.get(slug)}.`);
    slugs.set(slug, filename);
    if (filename !== `${slug}.md`) errors.push(`${filename}: filename must match slug "${slug}.md".`);
  }

  if (status === "Published" && isFeatured) featured.push(filename);

  const cover = value("cover");
  if (status === "Published" && cover) {
    if (!cover.startsWith("/uploads/") || cover.includes("..")) {
      errors.push(`${filename}: cover must use a safe /uploads/... public path.`);
    } else {
      const assetPath = path.join("public", cover.replace(/^\/+/, ""));
      if (!fs.existsSync(assetPath)) errors.push(`${filename}: cover asset not found at ${assetPath}.`);
    }
  }

  const urls = [...frontmatter.matchAll(/^\s+url:\s*["']?(https:\/\/[^\s"']+)["']?\s*$/gm)];
  if (status === "Published" && urls.length === 0) {
    errors.push(`${filename}: published articles must include at least one HTTPS source URL.`);
  }
}

if (featured.length > 1) {
  errors.push(`Only one published article may be featured. Currently featured: ${featured.join(", ")}.`);
}

if (errors.length) {
  console.error("Editorial preflight failed:\n- " + errors.join("\n- "));
  process.exit(1);
}

console.log(`Editorial preflight passed: ${files.length} article files checked; ${featured.length} featured published article(s).`);
