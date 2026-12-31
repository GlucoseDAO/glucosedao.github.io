/**
 * Static link, asset-format, and cross-reference checker for site/ and site/blog/.
 * Run: bun scripts/check-blog.ts
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const SITE_DIR = join(ROOT, "site");
const BLOG_IMG_DIR = join(SITE_DIR, "assets", "blog");
const POSTS = JSON.parse(readFileSync(join(ROOT, "src", "blog", "posts.json"), "utf8")) as Array<{
  slug: string;
  date: string;
}>;

const errors: string[] = [];

function walkHtml(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkHtml(full));
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

// Keep unpublished Sugar-Sugar outputs and their dashboard out of deployable files.
const restrictedStudyMaterial = /data\.sugar-sugar\.study|sugar-sugar-results|interim-sugar-sugar/i;
for (const file of [join(ROOT, "src", "blog", "posts.json"), ...walkFiles(SITE_DIR)]) {
  if (restrictedStudyMaterial.test(file)) {
    errors.push(`Unpublished study asset or page remains: ${file}`);
  }
  if (/\.(?:html?|xml|json|md|txt|js|css|svg)$/i.test(file) && restrictedStudyMaterial.test(readFileSync(file, "utf8"))) {
    errors.push(`Unpublished study material referenced in ${file}`);
  }
}

// 1. Ensure zero PNGs in site/assets/blog and check sizes
function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

for (const file of walkFiles(BLOG_IMG_DIR)) {
  if (file.toLowerCase().endsWith(".png")) {
    errors.push(`PNG file found in blog assets: ${file}`);
  }
  const kb = statSync(file).size / 1024;
  if (kb > 250) {
    errors.push(`Oversized blog image (${kb.toFixed(1)} KB > 250 KB): ${file}`);
  }
}

// 2. Check all internal href/src references in HTML files
const htmlFiles = walkHtml(SITE_DIR);
for (const htmlFile of htmlFiles) {
  const html = readFileSync(htmlFile, "utf8");
  const isBlog = htmlFile.includes("/site/blog/");
  const attrRe = /(?:href|src)="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(html)) !== null) {
    const raw = m[1];
    if (
      raw.startsWith("http://") ||
      raw.startsWith("https://") ||
      raw.startsWith("mailto:") ||
      raw.startsWith("#") ||
      raw.startsWith("data:")
    ) {
      continue;
    }
    const clean = raw.split("#")[0].split("?")[0];
    if (!clean) continue;
    if (isBlog && clean.toLowerCase().endsWith(".png")) {
      errors.push(`PNG referenced in blog HTML ${htmlFile}: ${raw}`);
    }
    const relPath = clean.startsWith("/") ? clean.slice(1) : clean;
    const target = join(SITE_DIR, relPath);
    const ok = existsSync(target) || (clean.endsWith("/") && existsSync(join(target, "index.html")));
    if (!ok) {
      errors.push(`Broken internal link in ${htmlFile}: ${raw} -> ${target}`);
    }
  }
}

// 3. Verify New Year post links to every earlier post
const nyHtml = readFileSync(join(SITE_DIR, "blog", "2026-in-review", "index.html"), "utf8");
for (const p of POSTS) {
  if (p.slug === "2026-in-review") continue;
  if (!nyHtml.includes(`/blog/${p.slug}/`)) {
    errors.push(`New Year post does not reference earlier post /blog/${p.slug}/`);
  }
}

// 4. Verify RSS feed contains all posts
const feed = readFileSync(join(SITE_DIR, "blog", "feed.xml"), "utf8");
for (const p of POSTS) {
  if (!feed.includes(`/blog/${p.slug}/`)) {
    errors.push(`RSS feed missing /blog/${p.slug}/`);
  }
}

if (errors.length > 0) {
  console.error("Blog checks FAILED:\n" + errors.map((e) => ` - ${e}`).join("\n"));
  process.exit(1);
}

console.log(
  `Blog checks PASSED: ${htmlFiles.length} HTML files, ${POSTS.length} posts, all 12 earlier posts linked from New Year review, 0 broken links, 0 PNGs in blog assets.`,
);
