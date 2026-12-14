const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const REPO_OWNER = 'enicael';
const REPO_NAME = 'mandy-viva';
const RELEASES_LATEST_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const RAW_PKG_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main/desktop/package.json`;

function parseSemver(ver) {
  return String(ver || '0.0.0')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map(n => parseInt(n, 10) || 0);
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

async function checkForUpdate(currentVersion, fetchImpl = fetch) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Mandy-Viva-Desktop'
  };

  const res = await fetchImpl(RELEASES_LATEST_URL, {
    headers,
    signal: AbortSignal.timeout(15000)
  });

  if (res.ok) {
    const release = await res.json();
    const latestVersion = String(release.tag_name || '').replace(/^v/i, '');
    const exeAsset = Array.isArray(release.assets)
      ? release.assets.find(a => /\.exe$/i.test(a.name))
      : null;

    return {
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      currentVersion,
      latestVersion,
      downloadUrl: exeAsset ? exeAsset.browser_download_url : null,
      assetName: exeAsset ? exeAsset.name : null,
      releaseUrl: release.html_url || `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`,
      releaseNotes: release.body || ''
    };
  }

  // Fallback se ainda não houver Release publicada: checa package.json na main
  const pkgRes = await fetchImpl(RAW_PKG_URL, {
    headers: { 'User-Agent': 'Mandy-Viva-Desktop' },
    signal: AbortSignal.timeout(15000)
  });
  if (!pkgRes.ok) {
    throw new Error('Falha ao consultar GitHub (HTTP ' + res.status + ')');
  }
  const pkg = await pkgRes.json();
  const latestVersion = String(pkg.version || currentVersion);
  return {
    hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
    currentVersion,
    latestVersion,
    downloadUrl: null,
    assetName: null,
    releaseUrl: `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`,
    releaseNotes: 'Versão detectada na branch main (sem binário .exe anexado em Releases ainda).'
  };
}

async function downloadUpdateFile(downloadUrl, assetName, onProgress, fetchImpl = fetch) {
  const res = await fetchImpl(downloadUrl, {
    headers: { 'User-Agent': 'Mandy-Viva-Desktop' },
    signal: AbortSignal.timeout(180000)
  });
  if (!res.ok) {
    throw new Error('Falha ao baixar atualização (HTTP ' + res.status + ')');
  }

  const total = Number(res.headers.get('content-length') || 0);
  const destPath = path.join(os.tmpdir(), (assetName || 'Mandy-Viva-update.exe').replace(/[^a-zA-Z0-9._ -]/g, '_'));

  const chunks = [];
  let received = 0;
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      received += value.length;
      if (onProgress && total > 0) {
        onProgress(Math.min(100, Math.round((received / total) * 100)));
      }
    }
  } else {
    const buf = Buffer.from(await res.arrayBuffer());
    chunks.push(buf);
    if (onProgress) onProgress(100);
  }

  fs.writeFileSync(destPath, Buffer.concat(chunks));
  return destPath;
}

function schedulePortableReplaceAndRelaunch({ downloadedExePath, targetExePath, currentPid }) {
  const scriptPath = path.join(os.tmpdir(), `mandy-update-${Date.now()}.ps1`);
  const escapePs = s => String(s).replace(/'/g, "''");
  const psScript = [
    `$pidToWait = ${Number(currentPid)}`,
    `$src = '${escapePs(downloadedExePath)}'`,
    `$dst = '${escapePs(targetExePath)}'`,
    'try { Wait-Process -Id $pidToWait -Timeout 30 -ErrorAction SilentlyContinue } catch {}',
    'Start-Sleep -Milliseconds 600',
    'for ($i = 0; $i -lt 10; $i++) {',
    '  try {',
    '    Copy-Item -LiteralPath $src -Destination $dst -Force',
    '    break',
    '  } catch {',
    '    Start-Sleep -Milliseconds 500',
    '  }',
    '}',
    'Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue',
    'Start-Process -FilePath $dst',
    `Remove-Item -LiteralPath '${escapePs(scriptPath)}' -Force -ErrorAction SilentlyContinue`
  ].join('\r\n');

  fs.writeFileSync(scriptPath, psScript, 'utf8');
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath], {
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
}

module.exports = {
  compareSemver,
  checkForUpdate,
  downloadUpdateFile,
  schedulePortableReplaceAndRelaunch
};
