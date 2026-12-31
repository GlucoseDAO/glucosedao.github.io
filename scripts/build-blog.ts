/**
 * Build static GlucoseDAO blog pages and RSS 2.0 feed from src/blog/posts.json into site/blog/.
 * Run: bun scripts/build-blog.ts
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const SITE_DIR = join(ROOT, "site");
const BLOG_DIR = join(SITE_DIR, "blog");
const POSTS_JSON = join(ROOT, "src", "blog", "posts.json");
const SITE_URL = "https://glucosedao.github.io";

type Table = { caption?: string; headers: string[]; rows: string[][] };
type CodeBlock = { caption?: string; content: string };
type Figure = { src: string; width: number; height: number; alt: string; caption: string };
type Section = {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: Table;
  code?: CodeBlock;
  figure?: Figure;
  note?: string;
  action?: RepoLink;
};
type RepoLink = { label: string; href: string };
type Post = {
  slug: string;
  date: string;
  published: string;
  topic: string;
  title: string;
  lead: string;
  showToc?: boolean;
  showActions?: boolean;
  image: string;
  ogImage?: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  sections: Section[];
  repos: RepoLink[];
  action: string;
  href: string;
  sourceLabel: string;
  source: string;
};

const rawPosts = JSON.parse(readFileSync(POSTS_JSON, "utf8")) as Post[];
const posts = [...rawPosts].sort((a, b) => b.date.localeCompare(a.date));

// Validate slugs, dates, and image hygiene (no PNGs in blog assets)
const seenSlugs = new Set<string>();
for (const p of posts) {
  if (seenSlugs.has(p.slug) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)) {
    throw new Error(`Invalid or duplicate slug: ${p.slug}`);
  }
  seenSlugs.add(p.slug);
  for (const d of [p.date, p.published]) {
    if (new Date(d).toISOString().slice(0, 10) !== d) {
      throw new Error(`Invalid ISO date ${d} in ${p.slug}`);
    }
  }
  for (const imgPath of [p.image, p.ogImage, ...p.sections.map((s) => s.figure?.src)].filter(Boolean) as string[]) {
    if (imgPath.toLowerCase().endsWith(".png")) {
      throw new Error(`PNG image disallowed in blog assets: ${imgPath}`);
    }
    const diskPath = join(SITE_DIR, imgPath.replace(/^\//, ""));
    if (!existsSync(diskPath)) {
      throw new Error(`Missing blog image on disk: ${diskPath}`);
    }
  }
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const displayDate = (iso: string) => dateFormatter.format(new Date(iso + "T00:00:00Z"));
const shortDate = (iso: string) => shortDateFormatter.format(new Date(iso + "T00:00:00Z"));
const postPath = (slug: string) => `/blog/${slug}/`;

function esc(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function xmlEsc(str: string): string {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderInline(text: string): string {
  const tokenPattern = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  return text
    .split(tokenPattern)
    .map((part) => {
      if (!part) return "";
      if (part.startsWith("`") && part.endsWith("`")) {
        return `<code>${esc(part.slice(1, -1))}</code>`;
      }
      if (part.startsWith("**") && part.endsWith("**")) {
        return `<strong>${renderInline(part.slice(2, -2))}</strong>`;
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return `<em>${renderInline(part.slice(1, -1))}</em>`;
      }
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        const isExt = /^https?:\/\//.test(href);
        const attrs = isExt ? ` target="_blank" rel="noopener noreferrer"` : "";
        return `<a href="${esc(href)}"${attrs}>${renderInline(label)}</a>`;
      }
      return esc(part);
    })
    .join("");
}

function readingMinutes(post: Post): number {
  const chunks = [post.title, post.lead];
  for (const s of post.sections) {
    chunks.push(s.heading);
    if (s.paragraphs) chunks.push(...s.paragraphs);
    if (s.bullets) chunks.push(...s.bullets);
    if (s.note) chunks.push(s.note);
    if (s.table) {
      chunks.push(...s.table.headers);
      for (const r of s.table.rows) chunks.push(...r);
    }
  }
  const words = chunks.join(" ").trim().split(/\s+/).length;
  return Math.max(2, Math.round(words / 220));
}

function thumbFor(post: Post): string {
  const candidate = `/assets/blog/thumbs/${post.slug}.webp`;
  return existsSync(join(SITE_DIR, candidate.replace(/^\//, ""))) ? candidate : post.image;
}

function topicGroup(topic: string): string {
  const t = topic.toLowerCase();
  if (t.includes("year in review")) return "overview";
  if (t.includes("glucowatch")) return "app";
  if (t.includes("ml") || t.includes("simulation") || t.includes("data")) return "ml";
  return "community";
}

function headerHtml(activeBlog = true): string {
  return `<a class="skip" href="#main">Skip to content</a><header><a class="brand" href="/" aria-label="GlucoseDAO home"><img src="/assets/glucose.jpeg" alt="" width="40" height="40">Glucose<span>DAO</span></a><nav aria-label="Main navigation"><a href="/#study">Sugar Sugar</a><a href="/#research">Research</a><a href="/#app">Get the app</a><a href="/blog/"${activeBlog ? ' aria-current="page" style="color:var(--red);font-weight:600"' : ""}>Blog</a><a href="/#team">Team</a><a href="https://github.com/GlucoseDAO/" target="_blank" rel="noopener">GitHub ↗</a><a href="https://www.youtube.com/@GlucoseDao" target="_blank" rel="noopener">Videos ↗</a></nav><a class="nav-cta" href="/#join">Get involved <span>↗</span></a><button class="menu" aria-label="Open navigation" aria-expanded="false">☰</button></header>`;
}

function footerHtml(): string {
  return `<footer class="wrap"><div><a class="brand" href="/"><img src="/assets/glucose.jpeg" alt="" width="36" height="36">Glucose<span>DAO</span></a><p>Open science for glucose prediction.</p></div><div><a href="/blog/">Blog</a><a href="/blog/feed.xml">RSS</a><a href="https://github.com/GlucoseDAO/" target="_blank" rel="noopener">GitHub ↗</a><a href="https://sugar-sugar.study/" target="_blank" rel="noopener">Sugar Sugar ↗</a><a href="https://github.com/GlucoseDAO/glucowatch" target="_blank" rel="noopener">GlucoWatch ↗</a><a href="https://t.me/+yAejJ0xyucExMzg0" target="_blank" rel="noopener">Telegram ↗</a><a href="https://www.youtube.com/@GlucoseDao" target="_blank" rel="noopener">YouTube ↗</a><p>© 2026 GlucoseDAO</p></div></footer>`;
}

function subscribeHtml(): string {
  const feedUrl = `${SITE_URL}/blog/feed.xml`;
  const feedlyUrl = `https://feedly.com/i/subscription/feed/${encodeURIComponent(feedUrl)}`;
  return `<aside class="subscribe" id="subscribe" aria-labelledby="subscribe-title">
  <h2 id="subscribe-title"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="19" r="2.6" fill="currentColor"/><path d="M3 11a10 10 0 0 1 10 10M3 4a17 17 0 0 1 17 17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg> Subscribe</h2>
  <p>Get new GlucoseDAO posts in your inbox or feed reader.</p>
  <details>
    <summary>Subscribe by email</summary>
    <p>Copy this feed address:</p>
    <div class="feed-copy-box">
      <code>${esc(feedUrl)}</code>
      <button type="button" class="copy-btn" data-copy-text="${esc(feedUrl)}">Copy</button>
    </div>
    <p>Paste it into <a href="https://blogtrottr.com/" target="_blank" rel="noopener noreferrer">Blogtrottr</a>, enter your email, and choose a delivery schedule.</p>
    <p class="small">Blogtrottr manages your subscription. Its free plan includes ads.</p>
  </details>
  <a href="${esc(feedlyUrl)}" target="_blank" rel="noopener noreferrer">Follow on Feedly ↗</a>
  <div class="feed-address">
    <a href="/blog/feed.xml">RSS feed</a>
    <div class="feed-copy-box">
      <code>${esc(feedUrl)}</code>
      <button type="button" class="copy-btn" data-copy-text="${esc(feedUrl)}">Copy</button>
    </div>
  </div>
</aside>`;
}

const blogClientScript = `<script>
(function(){
  const menu=document.querySelector('.menu'),nav=document.querySelector('nav');
  if(menu&&nav){
    menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');nav.classList.toggle('open',open)});
    nav.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Open navigation')}));
  }
  document.querySelectorAll('[data-copy-text]').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(btn.getAttribute('data-copy-text')||window.location.href);const old=btn.textContent;btn.textContent='Copied ✓';setTimeout(()=>{btn.textContent=old},1800);}catch(e){}
    });
  });
  const pills=document.querySelectorAll('[data-filter]');
  const cards=document.querySelectorAll('[data-group]');
  const countEl=document.getElementById('archive-count');
  if(pills.length&&cards.length){
    pills.forEach(p=>p.addEventListener('click',()=>{
      const f=p.getAttribute('data-filter');
      pills.forEach(x=>{x.classList.toggle('active',x===p);x.setAttribute('aria-pressed',String(x===p))});
      let shown=0;
      cards.forEach(c=>{const ok=f==='all'||c.getAttribute('data-group')===f;c.hidden=!ok;if(ok)shown++});
      if(countEl)countEl.textContent=f==='all'?(shown+' illustrated technical posts · newest first'):(shown+(shown===1?' post':' posts')+' in category');
    }));
  }
})();
</script>`;

function pageShell(opts: {
  title: string;
  description: string;
  canonicalPath: string;
  ogType: "website" | "article";
  ogImage: string;
  published?: string;
  jsonLd?: string;
  body: string;
}): string {
  const canonical = `${SITE_URL}${opts.canonicalPath}`;
  const fullOgImg = `${SITE_URL}${opts.ogImage}`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f5f4ef">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="alternate" type="application/rss+xml" title="GlucoseDAO Development Blog" href="/blog/feed.xml">
<meta property="og:site_name" content="GlucoseDAO">
<meta property="og:type" content="${opts.ogType}">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(opts.description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(fullOgImg)}">
${opts.published ? `<meta property="article:published_time" content="${esc(opts.published)}">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(opts.title)}">
<meta name="twitter:description" content="${esc(opts.description)}">
<meta name="twitter:image" content="${esc(fullOgImg)}">
<link rel="icon" href="/assets/glucose.jpeg">
<link rel="stylesheet" href="/style.css?v=20261231-feed2">
<link rel="stylesheet" href="/blog.css?v=20261231-feed2">
${opts.jsonLd ? `<script type="application/ld+json">${opts.jsonLd}</script>` : ""}
</head>
<body>
${headerHtml(true)}
<main id="main">${opts.body}</main>
${footerHtml()}
${blogClientScript}
</body></html>`.replace(/^[ \t]+$/gm, "");
}

function renderSection(section: Section): string {
  const parts: string[] = [];
  parts.push(`<section class="post-section" id="${esc(section.id)}">`);
  if (section.heading) parts.push(`<h2>${esc(section.heading)}</h2>`);
  if (section.paragraphs) {
    for (const p of section.paragraphs) {
      parts.push(`<p>${renderInline(p)}</p>`);
    }
  }
  if (section.action) {
    const action = section.action;
    const ext = /^https?:\/\//.test(action.href) ? ' target="_blank" rel="noopener noreferrer"' : "";
    parts.push(`<div class="post-inline-action"><a class="button red" href="${esc(action.href)}"${ext}>${esc(action.label)}</a></div>`);
  }
  if (section.bullets && section.bullets.length > 0) {
    parts.push(`<ul>${section.bullets.map((b) => `<li>${renderInline(b)}</li>`).join("")}</ul>`);
  }
  if (section.table) {
    const t = section.table;
    parts.push(`<div class="post-table-wrap"><table class="post-table">`);
    if (t.caption) parts.push(`<caption>${esc(t.caption)}</caption>`);
    parts.push(`<thead><tr>${t.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>`);
    parts.push(
      `<tbody>${t.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}</tr>`)
        .join("")}</tbody>`,
    );
    parts.push(`</table></div>`);
  }
  if (section.code) {
    parts.push(
      `<figure class="post-code">${
        section.code.caption ? `<figcaption>${esc(section.code.caption)}</figcaption>` : ""
      }<pre><code>${esc(section.code.content)}</code></pre></figure>`,
    );
  }
  if (section.figure) {
    const f = section.figure;
    const isPortrait = f.height > f.width;
    parts.push(
      `<figure class="post-inline-figure${isPortrait ? " portrait-figure" : ""}"><a href="${esc(
        f.src,
      )}" target="_blank" rel="noopener"><img src="${esc(f.src)}" alt="${esc(f.alt)}" width="${f.width}" height="${
        f.height
      }" loading="lazy"></a><figcaption>${esc(f.caption)} <a href="${esc(
        f.src,
      )}" target="_blank" rel="noopener">Full size ↗</a></figcaption></figure>`,
    );
  }
  if (section.note) {
    parts.push(`<div class="post-note"><strong>Note:</strong> ${renderInline(section.note)}</div>`);
  }
  parts.push(`</section>`);
  return parts.join("\n");
}

// Clean & rebuild site/blog/
rmSync(BLOG_DIR, { recursive: true, force: true });
mkdirSync(BLOG_DIR, { recursive: true });

// 1. Build blog index page as a chronological single-column feed + sticky Subscribe & Latest sidebar
const lead = posts[0];
const recentSidebar = `<aside class="recent-sidebar" aria-label="Latest posts">
  <h3>Latest highlights</h3>
  <ul>
    ${posts
      .slice(0, 4)
      .map(
        (p) =>
          `<li><a href="${postPath(p.slug)}"><time datetime="${esc(p.date)}">${esc(displayDate(p.date))}</time>${esc(
            p.title,
          )}</a></li>`,
      )
      .join("\n")}
  </ul>
</aside>`;

const indexBody = `
<section class="journal">
  <div class="post-heading">
    <h1>Development blog</h1>
    <span>GlucoseDAO team · February – December 2026</span>
  </div>
  <div class="feed-layout">
    <div class="feed-sidebar">
      ${subscribeHtml()}
      ${recentSidebar}
    </div>
    <div class="feed-main">
      <div class="feed-bar">
        <p class="feed-summary" id="archive-count">${posts.length} illustrated technical posts · newest first</p>
        <div class="filter-pills" role="group" aria-label="Filter feed by category">
          <button type="button" class="active" aria-pressed="true" data-filter="all">All (${posts.length})</button>
          <button type="button" aria-pressed="false" data-filter="ml">ML, Data &amp; Simulation</button>
          <button type="button" aria-pressed="false" data-filter="app">GlucoWatch Suite</button>
          <button type="button" aria-pressed="false" data-filter="community">Study &amp; Community</button>
        </div>
      </div>
      <ul class="post-list">
        ${posts
          .map((post, index) => {
            const imgSrc = index === 0 ? post.image : thumbFor(post);
            const isRecent = index < 3;
            return `<li data-group="${topicGroup(post.topic)}"${isRecent ? ' class="is-recent"' : ""}>
          <a href="${postPath(post.slug)}">
            <div class="post-thumb">
              <img src="${esc(imgSrc)}" alt="${esc(post.alt)}" width="${post.width}" height="${post.height}" loading="${
                index === 0 ? "eager" : "lazy"
              }">
            </div>
            <div class="post-meta-line">
              ${index === 0 ? '<span class="post-badge-latest">New Year · Latest</span>' : isRecent ? '<span class="post-badge-latest">Recent</span>' : ""}
              <time datetime="${esc(post.date)}">${esc(displayDate(post.date))}</time>
              <span>·</span>
              <span class="post-topic-pill">${esc(post.topic)}</span>
              <span>· ${readingMinutes(post)} min read</span>
            </div>
            <h2>${esc(post.title)}</h2>
            <p>${esc(post.lead)}</p>
            <span class="read-more">Read post →</span>
          </a>
        </li>`;
          })
          .join("\n")}
      </ul>
      <p class="archive-note">Posts are dated across 2026 to trace the chronological arc of GlucoseDAO's models, GlucoWatch Suite releases, and the Sugar-Sugar study. Earlier milestones were written up together in December 2026 so the full technical record stays easy to browse and cite.</p>
    </div>
  </div>
</section>`;

writeFileSync(
  join(BLOG_DIR, "index.html"),
  pageShell({
    title: "Development Blog · GlucoseDAO",
    description:
      "Chronological technical posts on GlucoseDAO forecasting models, physiological what-if training, glucose_synthetic, GlucoWatch Suite releases, and the Sugar-Sugar study.",
    canonicalPath: "/blog/",
    ogType: "website",
    ogImage: lead.ogImage ?? lead.image,
    body: indexBody,
  }),
);

// 2. Build individual post pages
posts.forEach((post, idx) => {
  const dir = join(BLOG_DIR, post.slug);
  mkdirSync(dir, { recursive: true });
  const newer = idx > 0 ? posts[idx - 1] : null;
  const older = idx < posts.length - 1 ? posts[idx + 1] : null;
  const isPortrait = post.height > post.width;
  const canonicalUrl = `${SITE_URL}${postPath(post.slug)}`;
  const ogImg = post.ogImage ?? post.image;
  const actionExt = /^https?:\/\//.test(post.href) ? ' target="_blank" rel="noopener noreferrer"' : "";
  const sourceExt = /^https?:\/\//.test(post.source) ? ' target="_blank" rel="noopener noreferrer"' : "";

  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.lead,
    image: `${SITE_URL}${ogImg}`,
    datePublished: post.published,
    dateCreated: post.date,
    author: { "@type": "Organization", name: "GlucoseDAO", url: SITE_URL },
    publisher: { "@type": "Organization", name: "GlucoseDAO", url: SITE_URL },
    mainEntityOfPage: canonicalUrl,
  });

  const postBody = `
<article class="post-article">
  <div class="post-topbar">
    <a href="/blog/">← All blog posts</a>
    <div class="post-topbar-actions">
      <a href="#subscribe">Subscribe (RSS)</a>
      <button type="button" class="copy-btn" data-copy-text="${esc(canonicalUrl)}">Copy link</button>
    </div>
  </div>
  <div class="post-header">
    <div class="post-meta-line">
      <span class="post-topic-pill">${esc(post.topic)}</span>
      <time datetime="${esc(post.date)}">${esc(displayDate(post.date))}</time>
      <span>· ${readingMinutes(post)} min read</span>
    </div>
    <h1>${esc(post.title)}</h1>
    <p class="post-lead">${esc(post.lead)}</p>
    ${
      post.showToc !== false && post.sections.length > 1
        ? `<nav class="post-toc" aria-label="In this post"><span>In this post</span>${post.sections
            .map((s) => `<a href="#${esc(s.id)}">${esc(s.heading)}</a>`)
            .join("")}</nav>`
        : ""
    }
  </div>

  <figure class="post-hero-figure${isPortrait ? " portrait-figure" : ""}">
    <a href="${esc(post.image)}" target="_blank" rel="noopener">
      <img src="${esc(post.image)}" alt="${esc(post.alt)}" width="${post.width}" height="${post.height}" fetchpriority="high">
    </a>
    <figcaption>
      <span>${esc(post.caption)}</span>
      <a href="${esc(post.image)}" target="_blank" rel="noopener">View full size ↗</a>
    </figcaption>
  </figure>

  <div class="post-body">
    ${post.sections.map(renderSection).join("\n")}

    ${
      post.repos.length > 0
        ? `<div class="post-repos">
      <h3>Repositories, models &amp; links</h3>
      <ul>
        ${post.repos
          .map((r) => {
            const ext = /^https?:\/\//.test(r.href) ? ' target="_blank" rel="noopener noreferrer"' : "";
            return `<li><a href="${esc(r.href)}"${ext}>${esc(r.label)} ↗</a></li>`;
          })
          .join("\n")}
      </ul>
    </div>`
        : ""
    }

    ${
      post.showActions !== false
        ? `<div class="post-actions">
      <a class="button red" href="${esc(post.href)}"${actionExt}>${esc(post.action)} <span>↗</span></a>
      <a class="button outline" href="${esc(post.source)}"${sourceExt}>${esc(post.sourceLabel)} <span>↗</span></a>
    </div>`
        : ""
    }

    <p class="post-colophon">Milestone dated <time datetime="${esc(post.date)}">${esc(
    displayDate(post.date),
  )}</time> · Published <time datetime="${esc(post.published)}">${esc(
    displayDate(post.published),
  )}</time> by the GlucoseDAO team.</p>
  </div>

  ${subscribeHtml()}

  <nav class="post-nav" aria-label="More posts">
    ${
      older
        ? `<a href="${postPath(older.slug)}"><span>← Earlier milestone · ${esc(displayDate(older.date))}</span><strong>${esc(
            older.title,
          )}</strong></a>`
        : `<div></div>`
    }
    ${
      newer
        ? `<a class="nav-next" href="${postPath(newer.slug)}"><span>Next milestone · ${esc(
            displayDate(newer.date),
          )} →</span><strong>${esc(newer.title)}</strong></a>`
        : `<div></div>`
    }
  </nav>
</article>`;

  writeFileSync(
    join(dir, "index.html"),
    pageShell({
      title: `${post.title} · GlucoseDAO`,
      description: post.lead,
      canonicalPath: postPath(post.slug),
      ogType: "article",
      ogImage: ogImg,
      published: post.published,
      jsonLd,
      body: postBody,
    }),
  );
});

// 3. Build RSS 2.0 feed
const rssItems = [...posts]
  .sort((a, b) => b.date.localeCompare(a.date))
  .map((post) => {
    const url = `${SITE_URL}${postPath(post.slug)}`;
    return `  <item>
    <title>${xmlEsc(post.title)}</title>
    <link>${url}</link>
    <guid isPermaLink="true">${url}</guid>
    <pubDate>${new Date(post.date + "T12:00:00Z").toUTCString()}</pubDate>
    <category>${xmlEsc(post.topic)}</category>
    <description>${xmlEsc(post.lead)}</description>
  </item>`;
  })
  .join("\n");

const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>GlucoseDAO Development Blog</title>
  <link>${SITE_URL}/blog/</link>
  <atom:link href="${SITE_URL}/blog/feed.xml" rel="self" type="application/rss+xml"/>
  <description>Open glucose forecasting models, physiological what-if research, GlucoWatch Suite releases, and the Sugar-Sugar human study.</description>
  <language>en</language>
  <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${rssItems}
</channel>
</rss>
`;
writeFileSync(join(BLOG_DIR, "feed.xml"), rssXml);

// 4. Sync hero "Latest from the blog" headlines + full 3-card strip into site/index.html
const INDEX_HTML = join(SITE_DIR, "index.html");
let indexContent = readFileSync(INDEX_HTML, "utf8");

const heroList = posts
  .slice(0, 4)
  .map(
    (p) =>
      `<li><a href="${postPath(p.slug)}"><time datetime="${esc(p.date)}">${esc(shortDate(p.date))}</time><span>${esc(
        p.title,
      )}</span></a></li>`,
  )
  .join("");
const heroUpdates = `<!-- BLOG_HERO_START --><div class="hero-updates" aria-labelledby="hero-latest-title"><div class="hero-updates-head"><a id="hero-latest-title" href="/blog/">Latest from the blog →</a></div><ul>${heroList}</ul></div><!-- BLOG_HERO_END -->`;
const heroMarkerRe = /<!-- BLOG_HERO_START -->[\s\S]*?<!-- BLOG_HERO_END -->/;
if (!heroMarkerRe.test(indexContent)) {
  throw new Error("Missing BLOG_HERO_START / BLOG_HERO_END markers in site/index.html");
}
indexContent = indexContent.replace(heroMarkerRe, heroUpdates);

const latestCards = posts
  .slice(0, 3)
  .map(
    (post) => `<article class="home-blog-card"><a href="${postPath(post.slug)}"><div class="home-blog-thumb"><img src="${esc(
      thumbFor(post),
    )}" alt="${esc(post.alt)}" width="${post.width}" height="${post.height}" loading="lazy"></div><div class="home-blog-body"><div class="post-meta-line"><span class="post-topic-pill">${esc(
      post.topic,
    )}</span><time datetime="${esc(post.date)}">${esc(displayDate(post.date))}</time></div><h3>${esc(
      post.title,
    )}</h3><p>${esc(post.lead)}</p><span class="read-more">Read post →</span></div></a></article>`,
  )
  .join("");

const latestSection = `<!-- BLOG_LATEST_START --><section class="home-blog" id="blog" aria-labelledby="home-blog-title"><div class="wrap"><div class="home-blog-head"><div><p class="eyebrow"><i></i> DEVELOPMENT BLOG</p><h2 id="home-blog-title">Latest progress &amp; releases.</h2><p>Read our 2026 Year in Review and twelve chronological deep dives into our ML benchmarks, physiological what-if models, virtual T1D simulator, and GlucoWatch Suite.</p></div><a class="button outline" href="/blog/">All ${posts.length} posts <span>→</span></a></div><div class="home-blog-grid">${latestCards}</div></div></section><!-- BLOG_LATEST_END -->`;

const markerRe = /<!-- BLOG_LATEST_START -->[\s\S]*?<!-- BLOG_LATEST_END -->/;
if (!markerRe.test(indexContent)) {
  throw new Error("Missing BLOG_LATEST_START / BLOG_LATEST_END markers in site/index.html");
}
writeFileSync(INDEX_HTML, indexContent.replace(markerRe, latestSection));

console.log(`Built ${posts.length} blog posts + index + RSS feed + synced homepage latest strip`);
