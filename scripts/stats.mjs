#!/usr/bin/env node
/**
 * Veloberg GitHub & Release Downloads stats dashboard (CLI).
 *
 * Uses `gh api` when authenticated (unlocks 14-day GitHub Traffic stats),
 * falling back to direct GitHub REST API calls (`GITHUB_TOKEN` or public).
 *
 * Usage:
 *   npm run stats
 *   node scripts/stats.mjs [--json] [--repo owner/name]
 */

import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const repoFlagIndex = args.indexOf('--repo');
const repo =
  (repoFlagIndex !== -1 && args[repoFlagIndex + 1]) ||
  process.env.GITHUB_REPO ||
  'frr0/Veloberg';

const useColor = process.stdout.isTTY && !asJson;
const c = {
  reset: useColor ? '\x1b[0m' : '',
  bold: useColor ? '\x1b[1m' : '',
  dim: useColor ? '\x1b[2m' : '',
  cyan: useColor ? '\x1b[36m' : '',
  green: useColor ? '\x1b[32m' : '',
  yellow: useColor ? '\x1b[33m' : '',
};

function hasGhAuth() {
  try {
    execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const ghAuthenticated = hasGhAuth();
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

async function githubGet(path) {
  if (ghAuthenticated) {
    try {
      const out = execFileSync('gh', ['api', path], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return { ok: true, data: JSON.parse(out) };
    } catch (err) {
      const stderr = err?.stderr?.toString?.() || err.message || '';
      return { ok: false, error: stderr.trim() };
    }
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'veloberg-stats-cli',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`https://api.github.com/${path.replace(/^\//, '')}`, {
      headers,
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    return { ok: true, data: await res.json() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function fmtNum(n) {
  return typeof n === 'number' ? n.toLocaleString('it-IT') : '—';
}

function padRight(str, len) {
  const s = String(str);
  return s.length >= len ? s : s + ' '.repeat(len - s.length);
}

function padLeft(str, len) {
  const s = String(str);
  return s.length >= len ? s : ' '.repeat(len - s.length) + s;
}

async function main() {
  const [repoRes, releasesRes, viewsRes, clonesRes, referrersRes, pathsRes] =
    await Promise.all([
      githubGet(`repos/${repo}`),
      githubGet(`repos/${repo}/releases?per_page=100`),
      githubGet(`repos/${repo}/traffic/views`),
      githubGet(`repos/${repo}/traffic/clones`),
      githubGet(`repos/${repo}/traffic/popular/referrers`),
      githubGet(`repos/${repo}/traffic/popular/paths`),
    ]);

  if (!repoRes.ok) {
    console.error(`Errore nel leggere ${repo}: ${repoRes.error}`);
    process.exit(1);
  }

  const releases = releasesRes.ok ? releasesRes.data : [];
  const totalsByAsset = new Map();
  let totalDownloads = 0;

  const releaseSummaries = releases.map((rel) => {
    const assets = (rel.assets || []).map((a) => {
      totalDownloads += a.download_count;
      totalsByAsset.set(
        a.name,
        (totalsByAsset.get(a.name) || 0) + a.download_count,
      );
      return { name: a.name, downloads: a.download_count };
    });
    const relTotal = assets.reduce((sum, a) => sum + a.downloads, 0);
    return {
      tag: rel.tag_name,
      publishedAt: rel.published_at ? rel.published_at.slice(0, 10) : 'draft',
      total: relTotal,
      assets,
    };
  });

  const payload = {
    repo,
    generatedAt: new Date().toISOString(),
    github: {
      stars: repoRes.data.stargazers_count,
      forks: repoRes.data.forks_count,
      watchers: repoRes.data.subscribers_count,
      openIssues: repoRes.data.open_issues_count,
    },
    downloads: {
      total: totalDownloads,
      byAsset: Object.fromEntries(totalsByAsset),
      releases: releaseSummaries,
    },
    traffic14d: viewsRes.ok
      ? {
          views: {
            total: viewsRes.data.count,
            unique: viewsRes.data.uniques,
            daily: (viewsRes.data.views || []).map((d) => ({
              date: d.timestamp.slice(0, 10),
              total: d.count,
              unique: d.uniques,
            })),
          },
          clones: clonesRes.ok
            ? { total: clonesRes.data.count, unique: clonesRes.data.uniques }
            : null,
          referrers: referrersRes.ok ? referrersRes.data : [],
          popularPaths: pathsRes.ok ? pathsRes.data : [],
        }
      : null,
  };

  if (asJson) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  console.log('');
  console.log(`${c.bold}${c.cyan}Veloberg Stats${c.reset} ${c.dim}(${repo})${c.reset}`);
  console.log(`${c.dim}${'─'.repeat(56)}${c.reset}`);

  // 1. Repo overview
  console.log(
    `${c.bold}GitHub Repo${c.reset}   ` +
      `★ ${c.yellow}${fmtNum(payload.github.stars)}${c.reset} stelle   ` +
      `⑂ ${fmtNum(payload.github.forks)} fork   ` +
      `◎ ${fmtNum(payload.github.watchers)} watcher   ` +
      `! ${fmtNum(payload.github.openIssues)} issue`,
  );

  // 2. Downloads
  console.log('');
  console.log(
    `${c.bold}Download Release${c.reset}  ` +
      `Totale: ${c.green}${c.bold}${fmtNum(totalDownloads)}${c.reset}`,
  );

  if (totalsByAsset.size === 0) {
    console.log(`  ${c.dim}Nessun asset pubblicato nelle release.${c.reset}`);
  } else {
    const sortedAssets = [...totalsByAsset.entries()].sort((a, b) => b[1] - a[1]);
    for (const [name, count] of sortedAssets) {
      console.log(`  ${padRight(name, 28)} ${padLeft(fmtNum(count), 8)}`);
    }
    console.log('');
    console.log(`  ${c.dim}Ultime release:${c.reset}`);
    for (const rel of releaseSummaries.slice(0, 5)) {
      const breakdown = rel.assets
        .map((a) => `${a.name}: ${fmtNum(a.downloads)}`)
        .join(', ');
      console.log(
        `  ${padRight(rel.tag, 10)} ${c.dim}${rel.publishedAt}${c.reset}  ` +
          `${padLeft(fmtNum(rel.total), 6)}  ${c.dim}${breakdown}${c.reset}`,
      );
    }
  }

  // 3. GitHub Traffic (14d)
  console.log('');
  console.log(`${c.bold}Traffico GitHub (ultimi 14 giorni)${c.reset}`);
  if (!payload.traffic14d) {
    console.log(
      `  ${c.yellow}Richiede autenticazione GitHub con accesso push al repo.${c.reset}`,
    );
    console.log(
      `  ${c.dim}Esegui \`gh auth login\` oppure imposta GITHUB_TOKEN per vedere visite e cloni.${c.reset}`,
    );
  } else {
    const { views, clones, referrers, popularPaths } = payload.traffic14d;
    console.log(
      `  Visite: ${c.green}${fmtNum(views.total)}${c.reset} totali (${fmtNum(views.unique)} uniche)` +
        (clones
          ? `   |   Cloni: ${c.green}${fmtNum(clones.total)}${c.reset} totali (${fmtNum(clones.unique)} unici)`
          : ''),
    );

    const recentDays = views.daily.slice(-7);
    if (recentDays.length > 0) {
      console.log(`  ${c.dim}Ultimi giorni (visite / uniche):${c.reset}`);
      for (const d of recentDays) {
        const bar = '█'.repeat(Math.min(20, d.total));
        console.log(
          `    ${d.date}  ${padLeft(fmtNum(d.total), 4)} / ${padLeft(fmtNum(d.unique), 4)}  ${c.cyan}${bar}${c.reset}`,
        );
      }
    }

    if (referrers.length > 0) {
      console.log(`  ${c.dim}Top provenienze (referrer):${c.reset}`);
      for (const r of referrers.slice(0, 5)) {
        console.log(
          `    ${padRight(r.referrer, 24)} ${padLeft(fmtNum(r.count), 5)} visite (${fmtNum(r.uniques)} uniche)`,
        );
      }
    }

    if (popularPaths.length > 0) {
      console.log(`  ${c.dim}Pagine più viste:${c.reset}`);
      for (const p of popularPaths.slice(0, 5)) {
        console.log(
          `    ${padRight(p.path, 36)} ${padLeft(fmtNum(p.count), 5)} (${fmtNum(p.uniques)} uniche)`,
        );
      }
    }
  }

  console.log('');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
