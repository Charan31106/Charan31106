import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "Charan31106";
const TOKEN = process.env.GITHUB_TOKEN || "";
const OUT_DIR = process.env.OUT_DIR || "dist";
const INCLUDE_PRIVATE = process.env.INCLUDE_PRIVATE === "true";

async function graphql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "charan-telemetry-generator",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    throw new Error(`GraphQL HTTP ${res.status}: ${await res.text()}`);
  }
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GraphQL error: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatDateShort(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[m - 1]} ${d}`;
}

function formatDateFull(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[m - 1]} ${d}, ${y}`;
}

function getTodayIST() {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function addDays(isoDate, delta) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function computeRank(commits, prs, issues, stars) {
  const score = commits * 1.0 + prs * 3.0 + issues * 1.5 + stars * 4.0;
  if (score >= 500) return { label: "S", pct: 0.92 };
  if (score >= 250) return { label: "A+", pct: 0.8 };
  if (score >= 120) return { label: "A", pct: 0.65 };
  if (score >= 60) return { label: "B+", pct: 0.45 };
  if (score >= 25) return { label: "B", pct: 0.3 };
  return { label: "C", pct: 0.18 };
}

function computeStreaks(dayMap, todayIso) {
  const dates = Object.keys(dayMap).sort();
  if (!dates.length) {
    return {
      total: 0,
      firstDate: todayIso,
      currentStreak: 0,
      currentStart: todayIso,
      currentEnd: todayIso,
      longestStreak: 0,
      longestStart: todayIso,
      longestEnd: todayIso,
    };
  }

  let total = 0;
  let firstActive = null;
  let longestStreak = 0;
  let longestStart = dates[0];
  let longestEnd = dates[0];

  let runLen = 0;
  let runStart = dates[0];
  let prevDate = null;

  for (const d of dates) {
    const count = dayMap[d] || 0;
    total += count;
    if (count > 0 && !firstActive) {
      firstActive = d;
    }

    if (count > 0) {
      if (prevDate && addDays(prevDate, 1) === d && runLen > 0) {
        runLen += 1;
      } else {
        runLen = 1;
        runStart = d;
      }
      if (runLen > longestStreak) {
        longestStreak = runLen;
        longestStart = runStart;
        longestEnd = d;
      }
    } else {
      runLen = 0;
    }
    prevDate = d;
  }

  // Current streak: check today first; if 0 today, check yesterday (day still in progress)
  let anchor = todayIso;
  if (!(dayMap[todayIso] > 0)) {
    const yest = addDays(todayIso, -1);
    anchor = dayMap[yest] > 0 ? yest : null;
  }

  let currentStreak = 0;
  let currentStart = todayIso;
  let currentEnd = todayIso;
  if (anchor) {
    currentEnd = anchor;
    let cursor = anchor;
    while (dayMap[cursor] > 0) {
      currentStreak += 1;
      currentStart = cursor;
      cursor = addDays(cursor, -1);
    }
  }

  return {
    total,
    firstDate: firstActive || dates[0],
    currentStreak,
    currentStart,
    currentEnd,
    longestStreak,
    longestStart,
    longestEnd,
  };
}

function renderStatsSvg(stats, syncedLabel) {
  const rank = computeRank(stats.commits, stats.prs, stats.issues, stats.stars);
  const r = 34;
  const circ = 2 * Math.PI * r;
  const dash = (circ * rank.pct).toFixed(1);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="175" viewBox="0 0 440 175" role="img" aria-label="GitHub Stats">
  <defs>
    <linearGradient id="bgS" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#06101a"/>
      <stop offset="100%" stop-color="#0b2234"/>
    </linearGradient>
    <pattern id="dotS" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r="0.8" fill="#1e4e68" opacity="0.35"/>
    </pattern>
  </defs>
  <rect x="1" y="1" width="438" height="173" rx="14" fill="url(#bgS)" stroke="#155e75" stroke-width="1.2"/>
  <rect x="1" y="1" width="438" height="173" rx="14" fill="url(#dotS)"/>

  <text x="22" y="28" fill="#22d3ee" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="14" font-weight="700" letter-spacing="0.4">${escapeXml(stats.name)}'s GitHub Stats</text>
  <text x="418" y="26" text-anchor="end" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5">SYNC ${escapeXml(syncedLabel)}</text>

  <g font-family="'Segoe UI', Ubuntu, sans-serif" font-size="12" fill="#94a3b8">
    <text x="22" y="57">★ Total Stars Earned:</text>
    <text x="258" y="57" text-anchor="end" fill="#e2e8f0" font-weight="600">${stats.stars}</text>

    <text x="22" y="81">↻ Total Commits (1y):</text>
    <text x="258" y="81" text-anchor="end" fill="#e2e8f0" font-weight="600">${stats.commits}</text>

    <text x="22" y="105">⎇ Total PRs:</text>
    <text x="258" y="105" text-anchor="end" fill="#e2e8f0" font-weight="600">${stats.prs}</text>

    <text x="22" y="129">☉ Total Issues:</text>
    <text x="258" y="129" text-anchor="end" fill="#e2e8f0" font-weight="600">${stats.issues}</text>

    <text x="22" y="153">◫ ${INCLUDE_PRIVATE ? "Total Repositories:" : "Public Repositories:"}</text>
    <text x="258" y="153" text-anchor="end" fill="#e2e8f0" font-weight="600">${stats.repos}</text>
  </g>

  <g transform="translate(356, 98)">
    <circle cx="0" cy="0" r="${r}" fill="none" stroke="#164e63" stroke-width="6"/>
    <circle cx="0" cy="0" r="${r}" fill="none" stroke="#22d3ee" stroke-width="6" stroke-linecap="round"
      stroke-dasharray="${dash} ${circ.toFixed(1)}" transform="rotate(-90)"/>
    <text x="0" y="7" text-anchor="middle" fill="#e2e8f0" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="20" font-weight="700">${escapeXml(rank.label)}</text>
  </g>
</svg>`;
}

function renderLangsSvg(langs, syncedLabel) {
  const barWidth = 396;
  const barX = 22;
  const barY = 46;
  let cursor = barX;
  const segments = langs
    .map((l, idx) => {
      const w = idx === langs.length - 1 ? Math.max(2, barX + barWidth - cursor) : Math.max(2, (l.pct / 100) * barWidth);
      const seg = `<rect x="${cursor.toFixed(1)}" y="${barY}" width="${w.toFixed(1)}" height="8" fill="${escapeXml(l.color)}"/>`;
      cursor += w;
      return seg;
    })
    .join("");

  const legend = langs
    .map((l, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = col === 0 ? 22 : 230;
      const y = 84 + row * 28;
      return `
      <circle cx="${x + 5}" cy="${y - 4}" r="4.5" fill="${escapeXml(l.color)}"/>
      <text x="${x + 17}" y="${y}" fill="#cbd5e1" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="11.5">${escapeXml(l.name)} <tspan fill="#94a3b8">${l.pct.toFixed(2)}%</tspan></text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="175" viewBox="0 0 440 175" role="img" aria-label="Most Used Languages">
  <defs>
    <linearGradient id="bgL" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#06101a"/>
      <stop offset="100%" stop-color="#0b2234"/>
    </linearGradient>
    <pattern id="dotL" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r="0.8" fill="#1e4e68" opacity="0.35"/>
    </pattern>
    <clipPath id="barClip">
      <rect x="${barX}" y="${barY}" width="${barWidth}" height="8" rx="4"/>
    </clipPath>
  </defs>
  <rect x="1" y="1" width="438" height="173" rx="14" fill="url(#bgL)" stroke="#155e75" stroke-width="1.2"/>
  <rect x="1" y="1" width="438" height="173" rx="14" fill="url(#dotL)"/>

  <text x="22" y="28" fill="#22d3ee" font-family="'Segoe UI', Ubuntu, sans-serif" font-size="14" font-weight="700" letter-spacing="0.4">Most Used Languages</text>
  <text x="418" y="26" text-anchor="end" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9.5">SYNC ${escapeXml(syncedLabel)}</text>

  <g clip-path="url(#barClip)">
    <rect x="${barX}" y="${barY}" width="${barWidth}" height="8" fill="#164e63"/>
    ${segments}
  </g>

  ${legend}
</svg>`;
}

function renderStreakSvg(streak, todayIso, syncedLabel) {
  const totalRange = `${formatDateFull(streak.firstDate)} - Present`;
  const currRange =
    streak.currentStreak > 0
      ? streak.currentStart === streak.currentEnd
        ? formatDateShort(streak.currentEnd)
        : `${formatDateShort(streak.currentStart)} - ${formatDateShort(streak.currentEnd)}`
      : formatDateShort(todayIso);
  const longRange =
    streak.longestStreak > 0
      ? streak.longestStart === streak.longestEnd
        ? formatDateShort(streak.longestEnd)
        : `${formatDateShort(streak.longestStart)} - ${formatDateShort(streak.longestEnd)}`
      : formatDateShort(todayIso);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="165" viewBox="0 0 640 165" role="img" aria-label="GitHub Contribution Streak">
  <defs>
    <linearGradient id="bgK" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#06101a"/>
      <stop offset="100%" stop-color="#0b2234"/>
    </linearGradient>
    <pattern id="dotK" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r="0.8" fill="#1e4e68" opacity="0.35"/>
    </pattern>
  </defs>
  <rect x="1" y="1" width="638" height="163" rx="14" fill="url(#bgK)" stroke="#155e75" stroke-width="1.2"/>
  <rect x="1" y="1" width="638" height="163" rx="14" fill="url(#dotK)"/>

  <line x1="213" y1="26" x2="213" y2="138" stroke="#164e63" stroke-width="1.2"/>
  <line x1="427" y1="26" x2="427" y2="138" stroke="#164e63" stroke-width="1.2"/>

  <!-- Left: Total Contributions -->
  <g transform="translate(106, 0)" text-anchor="middle" font-family="'Segoe UI', Ubuntu, sans-serif">
    <text x="0" y="66" fill="#38bdf8" font-size="28" font-weight="700">${streak.total}</text>
    <text x="0" y="102" fill="#e2e8f0" font-size="13" font-weight="500">Total Contributions</text>
    <text x="0" y="124" fill="#94a3b8" font-size="11">${escapeXml(totalRange)}</text>
  </g>

  <!-- Center: Current Streak -->
  <g transform="translate(320, 0)" text-anchor="middle" font-family="'Segoe UI', Ubuntu, sans-serif">
    <circle cx="0" cy="58" r="32" fill="none" stroke="#22d3ee" stroke-width="3.5"/>
    <circle cx="0" cy="24" r="9" fill="#06101a"/>
    <path d="M0 16 C2 19, 4 21, 4 23.5 A4 4 0 1 1 -4 23.5 C-4 21.5, -2 20, -1 18.5 C-0.5 20, 0.5 20.5, 0 16 Z" fill="#22d3ee"/>
    <text x="0" y="66" fill="#e2e8f0" font-size="26" font-weight="700">${streak.currentStreak}</text>
    <text x="0" y="112" fill="#22d3ee" font-size="13" font-weight="700">Current Streak</text>
    <text x="0" y="132" fill="#94a3b8" font-size="11">${escapeXml(currRange)}</text>
  </g>

  <!-- Right: Longest Streak -->
  <g transform="translate(534, 0)" text-anchor="middle" font-family="'Segoe UI', Ubuntu, sans-serif">
    <text x="0" y="66" fill="#38bdf8" font-size="28" font-weight="700">${streak.longestStreak}</text>
    <text x="0" y="102" fill="#e2e8f0" font-size="13" font-weight="500">Longest Streak</text>
    <text x="0" y="124" fill="#94a3b8" font-size="11">${escapeXml(longRange)}</text>
  </g>

  <text x="622" y="152" text-anchor="end" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9">IST ${escapeXml(syncedLabel)}</text>
</svg>`;
}

async function main() {
  if (!TOKEN) {
    throw new Error("GITHUB_TOKEN is required");
  }

  const baseData = await graphql(
    `query($login: String!) {
      user(login: $login) {
        name
        createdAt
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
          totalCount
          nodes {
            isPrivate
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node {
                  name
                  color
                }
              }
            }
          }
        }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          ${INCLUDE_PRIVATE ? "restrictedContributionsCount" : ""}
        }
      }
    }`,
    { login: USERNAME }
  );

  const user = baseData.user;
  if (!user) throw new Error(`User ${USERNAME} not found`);

  const todayIso = getTodayIST();
  const startYear = Math.min(2025, new Date(user.createdAt).getUTCFullYear());
  const currentYear = new Date().getUTCFullYear();
  const dayMap = {};

  for (let y = startYear; y <= currentYear; y += 1) {
    const from = `${y}-01-01T00:00:00Z`;
    const to = y === currentYear ? new Date().toISOString() : `${y}-12-31T23:59:59Z`;
    const calData = await graphql(
      `query($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          contributionsCollection(from: $from, to: $to) {
            contributionCalendar {
              weeks {
                contributionDays {
                  date
                  contributionCount
                }
              }
            }
          }
        }
      }`,
      { login: USERNAME, from, to }
    );
    const weeks = calData.user.contributionsCollection.contributionCalendar.weeks;
    for (const w of weeks) {
      for (const d of w.contributionDays) {
        dayMap[d.date] = Math.max(dayMap[d.date] || 0, d.contributionCount);
      }
    }
  }

  let stars = 0;
  let countedRepos = 0;
  const langTotals = new Map();
  for (const repo of user.repositories.nodes) {
    if (!INCLUDE_PRIVATE && repo.isPrivate) continue;
    countedRepos += 1;
    stars += repo.stargazerCount;
    for (const edge of repo.languages.edges) {
      const prev = langTotals.get(edge.node.name) || { name: edge.node.name, color: edge.node.color || "#22d3ee", size: 0 };
      prev.size += edge.size;
      langTotals.set(edge.node.name, prev);
    }
  }

  const totalBytes = Array.from(langTotals.values()).reduce((sum, l) => sum + l.size, 0) || 1;
  const topLangs = Array.from(langTotals.values())
    .sort((a, b) => b.size - a.size)
    .slice(0, 6)
    .map((l) => ({ ...l, pct: (l.size / totalBytes) * 100 }));

  const cc = user.contributionsCollection;
  const stats = {
    name: user.name || USERNAME,
    stars,
    commits: cc.totalCommitContributions + (cc.restrictedContributionsCount || 0),
    prs: cc.totalPullRequestContributions,
    issues: cc.totalIssueContributions,
    repos: INCLUDE_PRIVATE ? (user.repositories.totalCount || countedRepos) : (countedRepos || user.repositories.totalCount),
  };

  const streak = computeStreaks(dayMap, todayIso);
  const syncedLabel = formatDateFull(todayIso);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "telemetry-stats.svg"), renderStatsSvg(stats, syncedLabel), "utf8");
  fs.writeFileSync(path.join(OUT_DIR, "telemetry-langs.svg"), renderLangsSvg(topLangs, syncedLabel), "utf8");
  fs.writeFileSync(path.join(OUT_DIR, "telemetry-streak.svg"), renderStreakSvg(streak, todayIso, syncedLabel), "utf8");

  console.log("Generated telemetry SVGs:", { stats, topLangsCount: topLangs.length, streak });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
