import fs from 'node:fs';
import path from 'node:path';
import { ExitCode, F7KitError } from '../cli/exit-codes.ts';
import { getCacheDir, getRegistriesDir, getUpstreamDir } from '../core/paths.ts';

export interface UpstreamRepoSpec {
  id: 'framework7' | 'framework7-website' | 'framework7-icons';
  url: string;
  defaultRef: string;
  sparsePaths: string[];
}

export const UPSTREAM_REPOS: UpstreamRepoSpec[] = [
  {
    id: 'framework7',
    url: 'https://github.com/framework7io/framework7.git',
    defaultRef: 'HEAD',
    sparsePaths: [
      'src/core',
      'src/svelte',
      'kitchen-sink/core',
      'kitchen-sink/svelte',
      'scripts/build-config.js',
      'package.json',
      'CHANGELOG.md',
    ],
  },
  {
    id: 'framework7-website',
    url: 'https://github.com/framework7io/framework7-website.git',
    defaultRef: 'HEAD',
    sparsePaths: [
      'src/pug',
      'build/utils',
      'build/build-pages.js',
      'build/build-mcp-data.mjs',
      'build/manifest-icons.json',
      'package.json',
    ],
  },
  {
    id: 'framework7-icons',
    url: 'https://github.com/framework7io/framework7-icons.git',
    defaultRef: 'HEAD',
    sparsePaths: ['src/f7', 'src/sf', 'package.json', 'package/package.json'],
  },
];

async function runCmd(cmd: string[], cwd?: string): Promise<{ code: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn(cmd, {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
}

export async function checkRemoteShas(
  refs?: string | { f7Ref?: string; websiteRef?: string; iconsRef?: string },
): Promise<Record<string, string>> {
  const refObj = typeof refs === 'string' ? { f7Ref: refs } : refs ?? {};
  const entries = await Promise.all(
    UPSTREAM_REPOS.map(async (repo) => {
      const targetRef =
        repo.id === 'framework7' && refObj.f7Ref
          ? refObj.f7Ref
          : repo.id === 'framework7-website' && refObj.websiteRef
            ? refObj.websiteRef
            : repo.id === 'framework7-icons' && refObj.iconsRef
              ? refObj.iconsRef
              : repo.defaultRef;
      const res = await runCmd(['git', 'ls-remote', repo.url, targetRef]);
      if (res.code !== 0) {
        throw new F7KitError(
          ExitCode.UPSTREAM_OR_NETWORK_ERROR,
          'UPSTREAM_LS_REMOTE_FAILED',
          `Failed to query remote ref '${targetRef}' for ${repo.url}: ${res.stderr.trim()}`,
        );
      }
      const firstLine = res.stdout.trim().split('\n')[0] ?? '';
      const sha = firstLine.split(/\s+/)[0] || '';
      if (!sha) {
        // Fallback: try refs/tags/<ref> or HEAD
        const fallback = await runCmd(['git', 'ls-remote', repo.url, `refs/tags/${targetRef}`]);
        const fbSha = (fallback.stdout.trim().split('\n')[0] ?? '').split(/\s+/)[0] || '';
        if (!fbSha) {
          throw new F7KitError(
            ExitCode.UPSTREAM_OR_NETWORK_ERROR,
            'UPSTREAM_REF_NOT_FOUND',
            `Could not resolve ref '${targetRef}' on ${repo.url}`,
          );
        }
        return [repo.id, fbSha] as const;
      }
      return [repo.id, sha] as const;
    }),
  );

  return Object.fromEntries(entries);
}

export async function syncSparseRepo(
  repo: UpstreamRepoSpec,
  refOverride?: string,
  verbose = false,
): Promise<{ path: string; sha: string }> {
  const upstreamDir = getUpstreamDir();
  fs.mkdirSync(upstreamDir, { recursive: true });
  const repoDir = path.join(upstreamDir, repo.id);
  const targetRef = refOverride || repo.defaultRef;

  if (!fs.existsSync(path.join(repoDir, '.git'))) {
    if (verbose) process.stderr.write(`Cloning sparse ${repo.id} (${targetRef})...\n`);
    const cloneArgs = [
      'git',
      'clone',
      '--depth=1',
      '--filter=blob:none',
      '--sparse',
      ...(targetRef !== 'HEAD' ? ['--branch', targetRef] : []),
      repo.url,
      repoDir,
    ];
    const res = await runCmd(cloneArgs);
    if (res.code !== 0) {
      throw new F7KitError(
        ExitCode.UPSTREAM_OR_NETWORK_ERROR,
        'UPSTREAM_CLONE_FAILED',
        `Failed to clone ${repo.url}: ${res.stderr.trim()}`,
      );
    }
    const sparseRes = await runCmd(['git', 'sparse-checkout', 'set', '--no-cone', ...repo.sparsePaths], repoDir);
    if (sparseRes.code !== 0) {
      throw new F7KitError(
        ExitCode.UPSTREAM_OR_NETWORK_ERROR,
        'SPARSE_CHECKOUT_FAILED',
        `Failed sparse-checkout for ${repo.id}: ${sparseRes.stderr.trim()}`,
      );
    }
  } else {
    if (verbose) process.stderr.write(`Updating sparse ${repo.id} (${targetRef})...\n`);
    const sparseRes = await runCmd(['git', 'sparse-checkout', 'set', '--no-cone', ...repo.sparsePaths], repoDir);
    if (sparseRes.code !== 0) {
      throw new F7KitError(
        ExitCode.UPSTREAM_OR_NETWORK_ERROR,
        'SPARSE_CHECKOUT_FAILED',
        `Failed sparse-checkout update for ${repo.id}: ${sparseRes.stderr.trim()}`,
      );
    }
    const fetchRes = await runCmd(['git', 'fetch', '--depth=1', 'origin', targetRef], repoDir);
    if (fetchRes.code !== 0) {
      throw new F7KitError(
        ExitCode.UPSTREAM_OR_NETWORK_ERROR,
        'UPSTREAM_FETCH_FAILED',
        `Failed to fetch ${repo.id} (${targetRef}): ${fetchRes.stderr.trim()}`,
      );
    }
    const resetRes = await runCmd(['git', 'reset', '--hard', 'FETCH_HEAD'], repoDir);
    if (resetRes.code !== 0) {
      throw new F7KitError(
        ExitCode.UPSTREAM_OR_NETWORK_ERROR,
        'UPSTREAM_RESET_FAILED',
        `Failed to reset ${repo.id} to FETCH_HEAD: ${resetRes.stderr.trim()}`,
      );
    }
  }

  const shaRes = await runCmd(['git', 'rev-parse', 'HEAD'], repoDir);
  const sha = shaRes.stdout.trim();
  return { path: repoDir, sha };
}

export async function downloadReleaseRegistry(ver?: string): Promise<{ version: string; registryDir: string }> {
  const repoSlug = process.env.F7KIT_RELEASE_REPO || 'ihkaru/f7kit';
  const tag = ver && ver !== 'latest' ? (ver.startsWith('registry-') ? ver : `registry-${ver}`) : 'latest';
  const apiUrl =
    tag === 'latest'
      ? `https://api.github.com/repos/${repoSlug}/releases`
      : `https://api.github.com/repos/${repoSlug}/releases/tags/${tag}`;

  const resp = await fetch(apiUrl, { headers: { Accept: 'application/vnd.github+json' } });
  if (!resp.ok) {
    throw new F7KitError(
      ExitCode.UPSTREAM_OR_NETWORK_ERROR,
      'RELEASE_FETCH_FAILED',
      `Failed to query GitHub Releases at ${apiUrl} (HTTP ${resp.status}).`,
      undefined,
      ['Run `f7kit sync --from-source --fw core` to compile directly from upstream Framework7 repos.'],
    );
  }

  const payload = (await resp.json()) as unknown;
  const release = Array.isArray(payload)
    ? payload.find((r: Record<string, unknown>) => String(r.tag_name || '').startsWith('registry-'))
    : (payload as Record<string, unknown>);

  if (!release || !Array.isArray((release as Record<string, unknown>).assets)) {
    throw new F7KitError(
      ExitCode.UPSTREAM_OR_NETWORK_ERROR,
      'RELEASE_ASSET_NOT_FOUND',
      `No pre-built registry release found on ${repoSlug}.`,
      undefined,
      ['Run `f7kit sync --from-source --fw core` to compile directly from upstream Framework7 repos.'],
    );
  }

  const assets = (release as { assets: { name: string; browser_download_url: string }[] }).assets;
  const tarballAsset = assets.find((a) => a.name.endsWith('.tar.gz') && a.name.startsWith('registry-'));
  if (!tarballAsset) {
    throw new F7KitError(
      ExitCode.UPSTREAM_OR_NETWORK_ERROR,
      'RELEASE_TARBALL_MISSING',
      `Release ${(release as { tag_name?: string }).tag_name ?? ''} has no registry-*.tar.gz asset.`,
      undefined,
      ['Run `f7kit sync --from-source --fw core` to compile directly from upstream Framework7 repos.'],
    );
  }

  const versionMatch = tarballAsset.name.match(/^registry-(.+)\.tar\.gz$/);
  const version = versionMatch ? versionMatch[1] : String((release as { tag_name?: string }).tag_name || 'v9.4.0').replace(/^registry-/, '');

  const dlResp = await fetch(tarballAsset.browser_download_url);
  if (!dlResp.ok) {
    throw new F7KitError(
      ExitCode.UPSTREAM_OR_NETWORK_ERROR,
      'RELEASE_DOWNLOAD_FAILED',
      `Failed downloading ${tarballAsset.browser_download_url} (HTTP ${dlResp.status}).`,
    );
  }

  const cacheDir = getCacheDir();
  fs.mkdirSync(cacheDir, { recursive: true });
  const tmpTar = path.join(cacheDir, `${tarballAsset.name}.tmp`);
  await Bun.write(tmpTar, await dlResp.arrayBuffer());

  const registriesDir = getRegistriesDir();
  fs.mkdirSync(registriesDir, { recursive: true });
  const targetDir = path.join(registriesDir, version);
  const tmpExtract = path.join(registriesDir, `.tmp-${version}-${Date.now()}`);
  fs.mkdirSync(tmpExtract, { recursive: true });

  const tarRes = await runCmd(['tar', '-xzf', tmpTar, '-C', tmpExtract]);
  fs.rmSync(tmpTar, { force: true });
  if (tarRes.code !== 0) {
    fs.rmSync(tmpExtract, { recursive: true, force: true });
    throw new F7KitError(
      ExitCode.RUNTIME_ERROR,
      'RELEASE_EXTRACT_FAILED',
      `Failed extracting registry archive: ${tarRes.stderr.trim()}`,
    );
  }

  // Handle whether tarball contains top-level <version>/ or files directly
  const innerDir = fs.existsSync(path.join(tmpExtract, version, 'index.db'))
    ? path.join(tmpExtract, version)
    : tmpExtract;

  if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
  fs.renameSync(innerDir, targetDir);
  if (innerDir !== tmpExtract) fs.rmSync(tmpExtract, { recursive: true, force: true });

  fs.writeFileSync(path.join(registriesDir, 'current.txt'), version + '\n', 'utf8');
  return { version, registryDir: targetDir };
}
