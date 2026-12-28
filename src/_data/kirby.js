import { $fetch } from "ofetch";

const kirbyBase = process.env.KIRBY_API_URL || "http://localhost:8000";
const api = `${kirbyBase}/api/query`;

// Rewrite localhost URLs to KIRBY_API_URL so Netlify build can fetch images
function rewriteUrl(url) {
  if (!url || typeof url !== "string") return url;
  if (url.startsWith("http://localhost:8000")) {
    return url.replace("http://localhost:8000", kirbyBase);
  }
  return url;
}

// Build a media-proxy URL from a filename — bypasses Kirby's broken media hashing
// Uses our custom /media-proxy/{filename} plugin route
function proxyUrl(filename) {
  if (!filename) return filename;
  return `${kirbyBase}/media-proxy/${filename}`;
}

// Rewrite media URLs embedded in HTML (e.g., from KirbyText body content)
// Converts http://localhost:8000/media/{type}/{path}/{hash-version}/{filename}
// to {kirbyBase}/media-proxy/{filename}
function rewriteMediaUrlsInHtml(html) {
  if (!html || typeof html !== "string") return html;
  return html.replace(
    /https?:\/\/[^/]+\/media\/[^"'\s]+\/([^"'\s/]+\.\w+)/g,
    (match, filename) => proxyUrl(filename)
  );
}

// Image credits (file meta `credit`) — rendered as a hover/click badge on
// the bottom-right corner of the image. Body images get the badge injected
// at build time (markup mirrors components/img-credit.njk for hero images).

const escHtml = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const CREDIT_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M9 3.5h6l1.2 1.5H19A2.5 2.5 0 0 1 21.5 7.5v9a2.5 2.5 0 0 1-2.5 2.5H5a2.5 2.5 0 0 1-2.5-2.5v-9A2.5 2.5 0 0 1 5 5h2.8L9 3.5Zm3 4.3a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 0 0 0-9.4Zm0 2.4a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z"/></svg>';

function creditBadgeMarkup(credit) {
  return (
    '<button type="button" class="img-credit" aria-label="Image credit" aria-expanded="false">' +
    CREDIT_ICON +
    `<span class="img-credit__badge">Photo by ${escHtml(credit)}</span>` +
    "</button>"
  );
}

// filename -> credit map for every image attached to a page
async function resolveFileCredits(pageQuery) {
  try {
    const files = await query({
      query: `${pageQuery}.files`,
      select: { filename: true, credit: true },
    });
    const map = {};
    for (const f of Array.isArray(files) ? files : []) {
      if (f.credit && String(f.credit).trim()) map[f.filename] = String(f.credit).trim();
    }
    return map;
  } catch {
    return {};
  }
}

// Wrap each <img> whose media-proxy file has a credit in a positioning
// span, and append the badge button. Leaves imgs without credits alone.
function injectImageCredits(html, credits) {
  if (!html || typeof html !== "string" || !credits) return html;
  let out = html;
  for (const [filename, credit] of Object.entries(credits)) {
    const pattern = filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`<img\\b[^>]*src="[^"]*/media-proxy/${pattern}"[^>]*>`, "gi");
    out = out.replace(re, (imgTag) =>
      imgTag.includes("img-credit") ? imgTag : `<span class="img-credit-wrap">${imgTag}${creditBadgeMarkup(credit)}</span>`
    );
  }
  return out;
}

const auth = process.env.KIRBY_USER && process.env.KIRBY_PASS
  ? { headers: { Authorization: "Basic " + btoa(`${process.env.KIRBY_USER}:${process.env.KIRBY_PASS}`) } }
  : {};

async function query(body) {
  const res = await $fetch(api, { method: "post", body, ...auth });
  return res.result;
}

function cleanFieldValue(fieldValue) {
  if (!fieldValue) return fieldValue;
  let val = fieldValue.trim();
  if (val.startsWith("- ")) val = val.slice(2).trim();
  // Kirby 6 Panel saves may quote list values: - 'file://xyz'
  if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
    val = val.slice(1, -1);
  }
  return val;
}

async function resolveFileWithMeta(pageQuery, fieldValue, defaultAlt) {
  if (!fieldValue) return { url: fieldValue, alt: "" };
  const val = cleanFieldValue(fieldValue);
  if (!val) return { url: fieldValue, alt: "" };
  const filename = val.split("/").pop();
  const isUuid = val.startsWith("file://");
  try {
    const files = await query({
      query: `${pageQuery}.files`,
      select: { url: true, filename: true, uuid: true, alt: true, credit: true },
    });
    const match = files.find((f) => {
      if (isUuid) return f.uuid === val;
      return f.filename === filename;
    });
    return {
      url: match ? proxyUrl(match.filename) : "",
      alt: match?.alt || defaultAlt || "",
      credit: match?.credit || "",
    };
  } catch {
    // Never leak the raw field value into markup — it would reach the
    // image transformer and crash the build. Empty means "no image".
    return { url: "", alt: defaultAlt || "" };
  }
}

async function resolveUrl(pageQuery, fieldValue) {
  if (!fieldValue) return fieldValue;
  const val = cleanFieldValue(fieldValue);
  if (!val) return fieldValue;
  const filename = val.split("/").pop();
  const isUuid = val.startsWith("file://");
  try {
    const files = await query({
      query: `${pageQuery}.files`,
      select: { url: true, filename: true, uuid: true },
    });
    const match = files.find((f) => {
      if (isUuid) return f.uuid === val;
      return f.filename === filename;
    });
    return match ? proxyUrl(match.filename) : "";
  } catch {
    return "";
  }
}

function cleanQuotes(val) {
  // Kirby 6 Panel saves may quote values: 'Communication skills'
  if (typeof val !== "string") return val;
  const t = val.trim();
  if (t.length >= 2 && ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"')))) {
    return t.slice(1, -1);
  }
  return t;
}

function parseStructure(str) {
  if (typeof str !== "string") return str;
  const items = [];
  let current = null;
  let pendingKey = null;
  let pendingLines = [];
  let pendingListKey = null;

  for (const line of str.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const indent = line.length - line.trimStart().length;

    if ((trimmed === "-" || trimmed.startsWith("- ")) && indent === 0) {
      if (pendingKey && current) {
        current[pendingKey] = cleanQuotes(pendingLines.join(" ").replace(/\s+/g, " "));
        pendingKey = null; pendingLines = [];
      }
      if (pendingListKey && current) {
        current[pendingListKey] = "";
        pendingListKey = null;
      }
      if (current && Object.keys(current).length) items.push(current);
      current = {};
      continue;
    }

    if (!current) continue;

    // Handle pending list value (e.g. "- file://xxx" under a key with empty value)
    if (pendingListKey) {
      if (trimmed.startsWith("- ")) {
        current[pendingListKey] = cleanQuotes(trimmed.slice(2));
        pendingListKey = null;
        continue;
      }
      // Next line doesn't start with "- " — clear pending and fall through
      current[pendingListKey] = "";
      pendingListKey = null;
    }

    const colonIdx = trimmed.indexOf(":");

    if (colonIdx === -1) {
      if (pendingKey) {
        pendingLines.push(trimmed);
      }
      continue;
    }

    if (pendingKey) {
      current[pendingKey] = cleanQuotes(pendingLines.join(" ").replace(/\s+/g, " "));
      pendingKey = null; pendingLines = [];
    }

    const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
    const value = trimmed.slice(colonIdx + 1).trim();

    if (value === ">" || value === "|") {
      pendingKey = key;
      pendingLines = [];
    } else if (value === "") {
      pendingListKey = key;
    } else {
      current[key] = cleanQuotes(value);
    }
  }

  if (pendingKey && current) {
    current[pendingKey] = cleanQuotes(pendingLines.join(" ").replace(/\s+/g, " "));
  }
  if (pendingListKey && current) {
    current[pendingListKey] = "";
  }
  if (current && Object.keys(current).length) items.push(current);

  return items;
}

export default async function () {
  const [settings, pages, rawWorkItems, rawBlogPosts] = await Promise.all([
    query({
      query: "site",
      select: {
        title: true,
        siteDescription: true,
        seoSiteName: true,
        logo: true,
        nav: true,
        seoDefaultImage: true,
        footerText: true,
        googleAnalyticsId: true,
        newsletterHeading: true,
        newsletterText: true,
        newsletterImage: true,
      },
    }),
    query({
      query: "site.children",
      select: {
        title: true, slug: true, uri: true, status: true,
        text: true, heading: true,
        splashHeading: true, heroHeading: true, heroText: true, heroImage: true,
        marqueeText: true,
        heroCtaText: true, heroCtaLink: true,
        showcaseHeading: true, showcaseItems: true,
        showcaseCtaText: true, showcaseCtaLink: true,
        aboutHeading: true, aboutText: true, aboutImage: true,
        aboutCtaText: true, aboutCtaLink: true,
        aboutPodcastCtaText: true, aboutPodcastCtaLink: true,
        seoTitle: true, seoDescription: true,
        seoOgTitle: true, seoOgDescription: true, seoOgImage: true,
        seoRobots: true,
        aboutIntroHeading: true, aboutIntroText: true, aboutIntroImage: true,
        aboutBodyHeading: true, aboutBodyText: true, aboutBodyImage: true,
        aboutCredentialsHeading: true, aboutCredentialsItems: true,
        aboutSupervisionHeading: true, aboutSupervisionItems: true,
        aboutSpecialiseHeading: true, aboutSpecialiseItems: true,
        aboutPodcastHeading: true, aboutPodcastText: true, aboutPodcastImage: true,
        aboutPodcastCtaText: true, aboutPodcastCtaLink: true,
        contactHeading: true, contactText: true,
        thanksHeading: true, thanksCtaText: true,
        servicesIntroHeading: true, servicesIntroText: true, servicesIntroImage: true,
        servicesIntroCtaText: true, servicesIntroCtaLink: true,
        servicesWritingHeading: true, servicesWritingText: true,
        servicesWritingRates: true, servicesWritingRatesNote: true,
        servicesExpertHeading: true, servicesExpertText: true,
        servicesExpertCta: true, servicesExpertPodcastImage: true,
        servicesPodcastHeading: true, servicesPodcastText: true,
        servicesPodcastCtaText: true, servicesPodcastCtaLink: true,
      },
    }),
    query({
      query: "page(\"work\").children.sortBy(\"publishedDate\", \"desc\")",
      select: {
        title: true, slug: true, uri: true, uuid: true, status: true,
        workType: true, workLink: true, workLinkLabel: true,
        workImage: true, workHeroImage: true, publication: true,
        publishedDate: true, text: true,
        body: "page.body.kirbytext", modified: true,
        seoTitle: true, seoDescription: true,
        seoOgTitle: true, seoOgDescription: true, seoOgImage: true,
        seoRobots: true,
      },
    }),
    query({
      query: "page(\"blog\").children.sortBy(\"publishedDate\", \"desc\")",
      select: {
        title: true, slug: true, uri: true, uuid: true, status: true,
        excerpt: true, featuredImage: true,
        publishedDate: true, tags: true, modified: true,
        body: "page.body.kirbytext",
        seoTitle: true, seoDescription: true,
        seoOgTitle: true, seoOgDescription: true, seoOgImage: true,
        seoRobots: true,
      },
    }),
  ]);

  // Resolve site logo with alt text
  const logo = await resolveFileWithMeta("site", settings.logo, "Em in Toyland");
  const seoDefaultImage = await resolveFileWithMeta("site", settings.seoDefaultImage, "Em in Toyland");
  const newsletterImage = await resolveFileWithMeta("site", settings.newsletterImage, settings.newsletterHeading || "Newsletter");

  // Resolve blog post images and pre-process tags
  const blogPosts = await Promise.all(
    rawBlogPosts.map(async (item) => {
      const [featuredImage, seoOgImage] = await Promise.all([
        resolveFileWithMeta(`page("blog/${item.slug}")`, item.featuredImage, item.title),
        resolveFileWithMeta(`page("blog/${item.slug}")`, item.seoOgImage, item.title),
      ]);
      const tagList = (item.tags || "").split(",").map(t => t.trim()).filter(Boolean);
      const tagSlugs = tagList.map(t => t.toLowerCase().replace(/\s+/g, "-"));
      const pageQuery = `page("blog/${item.slug}")`;
      const credits = item.body && item.body.includes("<img") ? await resolveFileCredits(pageQuery) : {};
      return {
        ...item,
        featuredImage: featuredImage.url, featuredImageAlt: featuredImage.alt,
        featuredImageCredit: featuredImage.credit,
        seoOgImage: seoOgImage.url,
        body: injectImageCredits(rewriteMediaUrlsInHtml(item.body), credits),
        tagsSlug: tagSlugs.join(" "),
        tagArray: tagList,
      };
    })
  );

  // Resolve work item images with alt text
  const workItems = await Promise.all(
    rawWorkItems.map(async (item) => {
      const [workImage, workHeroImage, seoOgImage] = await Promise.all([
        resolveFileWithMeta(`page("work/${item.slug}")`, item.workImage, item.title),
        resolveFileWithMeta(`page("work/${item.slug}")`, item.workHeroImage, item.title),
        resolveFileWithMeta(`page("work/${item.slug}")`, item.seoOgImage, item.title),
      ]);
      const fallbackImage = workImage.url || workHeroImage.url;
      // body is fetched as rendered KirbyText — rewrite media URLs and
      // inject credit badges, same as blog post bodies
      const pageQuery = `page("work/${item.slug}")`;
      const credits = item.body && item.body.includes("<img") ? await resolveFileCredits(pageQuery) : {};
      return {
        ...item,
        workImage: fallbackImage, workImageAlt: workImage.alt || workHeroImage.alt,
        workHeroImage: workHeroImage.url,
        workHeroImageCredit: workHeroImage.credit || workImage.credit || "",
        seoOgImage: seoOgImage.url,
        body: injectImageCredits(rewriteMediaUrlsInHtml(item.body), credits),
      };
    })
  );

  // Publications collection: title, website, logo. Optional — returns []
  // if the collection doesn't exist yet.
  let publications = [];
  const rawPublications = await query({
    query: 'page("publications").children.listed',
    select: { title: true, website: true, logo: true, uuid: true, uri: true, slug: true },
  }).catch(() => null);
  if (Array.isArray(rawPublications)) {
    publications = await Promise.all(
      rawPublications.map(async (p) => {
        const logo = await resolveFileWithMeta(`page("publications/${p.slug}")`, p.logo, p.title);
        return { ...p, logo: logo.url, logoAlt: logo.alt };
      })
    );
    // Resolve each work item's publication page ref (page://uuid) against
    // this list — publications and work items stay independent
    const pubByUuid = Object.fromEntries(
      publications.map((p) => [cleanFieldValue(p.uuid || ""), p])
    );
    for (const item of workItems) {
      const ref = cleanFieldValue(item.publication || "");
      item.publication = pubByUuid[ref] || null;
    }
  } else {
    // No publications collection — never leave raw page refs on work
    // items (they'd render as broken "Featured in" links)
    for (const item of workItems) {
      item.publication = null;
    }
  }

  // Resolve page images with alt text
  const resolvedPages = await Promise.all(
    pages.map(async (p) => {
      const updates = {};
      if (p.heroImage) {
        const heroImage = await resolveFileWithMeta(`page("${p.uri}")`, p.heroImage, p.title);
        updates.heroImage = heroImage.url;
        updates.heroImageAlt = heroImage.alt;
      }
      if (p.aboutImage) {
        const aboutImage = await resolveFileWithMeta(`page("${p.uri}")`, p.aboutImage, p.aboutHeading || p.title);
        updates.aboutImage = aboutImage.url;
        updates.aboutImageAlt = aboutImage.alt;
      }
      if (p.aboutIntroImage) {
        const img = await resolveFileWithMeta(`page("${p.uri}")`, p.aboutIntroImage, p.aboutIntroHeading || p.title);
        updates.aboutIntroImage = img.url;
      }
      if (p.aboutBodyImage) {
        const img = await resolveFileWithMeta(`page("${p.uri}")`, p.aboutBodyImage, p.aboutBodyHeading || p.title);
        updates.aboutBodyImage = img.url;
      }
      if (p.servicesIntroImage) {
        const img = await resolveFileWithMeta(`page("${p.uri}")`, p.servicesIntroImage, p.servicesIntroHeading || p.title);
        updates.servicesIntroImage = img.url;
      }
      if (p.servicesExpertPodcastImage) {
        const img = await resolveFileWithMeta(`page("${p.uri}")`, p.servicesExpertPodcastImage, p.servicesExpertPodcastImage || p.title);
        updates.servicesExpertPodcastImage = img.url;
      }
      if (p.aboutPodcastImage) {
        const img = await resolveFileWithMeta(`page("${p.uri}")`, p.aboutPodcastImage, p.aboutPodcastHeading || p.title);
        updates.aboutPodcastImage = img.url;
        updates.aboutPodcastImageAlt = img.alt;
      }
      if (p.aboutCredentialsItems) {
        const items = typeof p.aboutCredentialsItems === "string"
          ? parseStructure(p.aboutCredentialsItems)
          : p.aboutCredentialsItems;
        if (Array.isArray(items)) {
          updates.aboutCredentialsItems = await Promise.all(items.map(async (item) => ({
            ...item,
            logo: item.logo ? await resolveFileWithMeta('page("about")', item.logo, item.heading || "Credential logo") : null,
          })));
        }
      }
      if (p.aboutSupervisionItems) {
        const items = typeof p.aboutSupervisionItems === "string"
          ? parseStructure(p.aboutSupervisionItems)
          : p.aboutSupervisionItems;
        if (Array.isArray(items)) {
          updates.aboutSupervisionItems = items;
        }
      }
      if (p.aboutSpecialiseItems) {
        const items = typeof p.aboutSpecialiseItems === "string"
          ? parseStructure(p.aboutSpecialiseItems)
          : p.aboutSpecialiseItems;
        updates.aboutSpecialiseItems = Array.isArray(items) ? items.map(i => i.item).filter(Boolean) : [];
      }
      if (p.servicesWritingRates) {
        const items = typeof p.servicesWritingRates === "string"
          ? parseStructure(p.servicesWritingRates)
          : p.servicesWritingRates;
        if (Array.isArray(items)) {
          updates.servicesWritingRates = items;
        }
      }
      if (p.seoOgImage) {
        const ogImage = await resolveFileWithMeta(`page("${p.uri}")`, p.seoOgImage, p.title);
        updates.seoOgImage = ogImage.url;
      }
      if (p.showcaseItems) {
        const raw = typeof p.showcaseItems === "string" ? p.showcaseItems : "";
        const uuids = raw.split("\n")
          .map(line => line.trim())
          .filter(line => line.startsWith("-"))
          .map(line => line.slice(2).trim());
        if (uuids.length) {
          updates.showcaseCards = uuids
            .map(id => workItems.find(w => w.uuid && id.includes(w.uuid)))
            .filter(Boolean)
            .map(item => ({ ...item, link: `/${item.uri}/` }));
        }
      }
      return Object.keys(updates).length ? { ...p, ...updates } : p;
    })
  );

  // Resolve site-level images (decorative) with alt text
  const siteFiles = await query({
    query: "site.files",
    select: { url: true, alt: true, filename: true },
  });

  function siteFile(name, defaultAlt) {
    const found = siteFiles.find((f) => f.filename === name);
    return {
      url: found ? proxyUrl(found.filename) : `/images/${name}`,
      alt: found?.alt || defaultAlt || "",
    };
  }

  // Prev/next navigation between sibling items — the feed order is
  // publishedDate desc, so prev = newer, next = older
  const linkSiblings = (items) => {
    items.forEach((item, i) => {
      const prev = items[i - 1];
      const next = items[i + 1];
      if (prev) item.prev = { title: prev.title, slug: prev.slug };
      if (next) item.next = { title: next.title, slug: next.slug };
    });
  };
  linkSiblings(workItems);
  linkSiblings(blogPosts);

  const siteImages = {
    logo: logo.url,
    logoAlt: logo.alt,
    logoMobile: siteFile("eit-logo-mbl.png", "Em in Toyland"),
    logoPink: siteFile("eit-logo-pink.png", ""),
    logoFooter: siteFile("eit-logo-shadow.png", "Em in Toyland"),
    toysLeft: siteFile("eit-toys-left.png", ""),
    toysRight: siteFile("eit-toys-right.png", ""),
    // Decorative heart (lives on the home page; media-proxy resolves it
    // by filename across all pages)
    heart: proxyUrl("eit-heart-layerz.png"),
  };

  // Normalize modified timestamps to date strings for comparison
  const dateFormat = (ts) => {
    if (!ts) return null;
    const d = new Date(ts * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  for (const item of workItems) {
    if (item.modified) item.modifiedDate = dateFormat(item.modified);
  }
  for (const item of blogPosts) {
    if (item.modified) item.modifiedDate = dateFormat(item.modified);
  }

  const all = [
    // The publications parent is Panel data (a collection of logo records for
    // work items), not a real frontend page — keep it out of the build and sitemap
    ...resolvedPages.filter(p => p.uri !== "publications").map(p => ({ ...p, parentSlug: null })),
    ...workItems.map(w => ({ ...w, parentSlug: "work" })),
    ...blogPosts.map(b => ({ ...b, parentSlug: "blog" })),
  ];

  const blogTags = [...new Set(
    blogPosts.flatMap(p => (p.tags || "").split(",").map(t => t.trim().toLowerCase()).filter(Boolean))
  )];

  // Footer link renders only when the privacy policy page is published
  // (listed). Drafts drop out of site.children entirely; unlisted pages
  // still exist but shouldn't get the link.
  const privacyPolicy = all.find(p => p.uri === "privacy-policy");

  return { all, publications, blogTags, privacyPolicyPublished: privacyPolicy?.status === "listed", settings: { ...settings, logo: logo.url, logoAlt: logo.alt, seoDefaultImage: seoDefaultImage.url, newsletterImage: newsletterImage.url, newsletterImageAlt: newsletterImage.alt, siteImages, nav: parseStructure(settings.nav) } };
}
