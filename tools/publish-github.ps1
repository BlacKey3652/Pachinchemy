param(
  [string]$Message = '',
  [string]$Tag = '',
  [string]$Owner = 'BlacKey3652',
  [string]$Repo = 'Pachinchemy',
  [string]$Branch = 'main',
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$root = [System.IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$tmpJson = Join-Path $env:TEMP "pachinchemy_gh_payload_$([Guid]::NewGuid().ToString('N')).json"

# Locate Antigravity GitHub plugin gh.cmd (fallback to PATH gh)
$pluginGh = Join-Path $env:USERPROFILE '.gemini\config\plugins\github\skills\github\scripts\gh.cmd'
if (Test-Path $pluginGh) {
  $gh = $pluginGh
} else {
  $cmd = Get-Command gh -ErrorAction SilentlyContinue
  if (-not $cmd) { throw '找不到 gh CLI（請確認已安裝 Antigravity GitHub 插件）' }
  $gh = $cmd.Source
}

function Get-GitBlobSha([byte[]]$bytes) {
  $header = [System.Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
  $combined = New-Object byte[] ($header.Length + $bytes.Length)
  [System.Buffer]::BlockCopy($header, 0, $combined, 0, $header.Length)
  [System.Buffer]::BlockCopy($bytes, 0, $combined, $header.Length, $bytes.Length)
  $sha1 = [System.Security.Cryptography.SHA1]::Create()
  try {
    $hash = $sha1.ComputeHash($combined)
    return ([System.BitConverter]::ToString($hash).Replace('-', '').ToLowerInvariant())
  } finally {
    $sha1.Dispose()
  }
}

function Invoke-GhJson([string]$method, [string]$endpoint, $payloadObj) {
  $jsonText = ($payloadObj | ConvertTo-Json -Depth 10 -Compress)
  [System.IO.File]::WriteAllText($tmpJson, $jsonText, $utf8NoBom)
  $out = & $gh api -X $method $endpoint --input $tmpJson
  if ($LASTEXITCODE -ne 0) {
    throw "gh api $method $endpoint failed: $out"
  }
  return ($out | ConvertFrom-Json)
}

try {
  if (-not $DryRun -and [string]::IsNullOrWhiteSpace($Message)) {
    throw '正式推送請指定 -Message "<commit message>"（或加 -DryRun 預覽差異）'
  }

  # 1. Read remote branch head & tree
  $ref = (& $gh api "repos/$Owner/$Repo/git/ref/heads/$Branch" | ConvertFrom-Json)
  $parentSha = $ref.object.sha
  $remoteTreeRes = (& $gh api "repos/$Owner/$Repo/git/trees/$($parentSha)?recursive=1" | ConvertFrom-Json)
  $remoteMap = @{}
  foreach ($entry in $remoteTreeRes.tree) {
    if ($entry.type -eq 'blob') {
      $remoteMap[$entry.path] = $entry.sha
    }
  }

  # 2. Scan local workspace (strictly excluding reference/, art_source/, .git/, *.bak, *.log, OS junk)
  $localFiles = Get-ChildItem -Path $root -Recurse -File -Force | Where-Object {
    $rel = $_.FullName.Substring($root.Length).TrimStart('\')
    $rel -notmatch '^(reference|art_source|\.git)(\\|$)' -and
    $rel -notmatch '\.bak$' -and
    $rel -notmatch '\.log$' -and
    $_.Name -ne '.DS_Store' -and
    $_.Name -ne 'Thumbs.db' -and
    $_.Name -ne 'desktop.ini'
  }

  $localMap = @{}
  $added = @()
  $modified = @()
  $unchanged = @()

  foreach ($f in $localFiles) {
    $relPath = $f.FullName.Substring($root.Length).TrimStart('\').Replace('\', '/')
    if ($relPath.StartsWith('reference/') -or $relPath -eq 'reference' -or $relPath.StartsWith('art_source/') -or $relPath -eq 'art_source') {
      throw "安全攔截：禁止上傳 $relPath"
    }
    $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
    $sha = Get-GitBlobSha $bytes
    $item = @{ path = $relPath; fullPath = $f.FullName; bytes = $bytes; sha = $sha }
    $localMap[$relPath] = $item

    if (-not $remoteMap.ContainsKey($relPath)) {
      $added += $item
    } elseif ($remoteMap[$relPath] -ne $sha) {
      $modified += $item
    } else {
      $unchanged += $item
    }
  }

  $deleted = @()
  foreach ($rPath in $remoteMap.Keys) {
    if (-not $localMap.ContainsKey($rPath)) {
      $deleted += $rPath
    }
  }

  Write-Host "=== Pachinchemy GitHub 同步差異 ($Owner/$Repo @ $Branch) ===" -ForegroundColor Cyan
  Write-Host "  新增: $($added.Count) | 修改: $($modified.Count) | 刪除: $($deleted.Count) | 未變動: $($unchanged.Count)" -ForegroundColor Yellow
  foreach ($a in $added)    { Write-Host "  + $($a.path)" -ForegroundColor Green }
  foreach ($m in $modified) { Write-Host "  ~ $($m.path)" -ForegroundColor Yellow }
  foreach ($d in $deleted)  { Write-Host "  - $d" -ForegroundColor Red }

  if (($added.Count + $modified.Count + $deleted.Count) -eq 0) {
    Write-Host '無任何檔案異動，不需推送。' -ForegroundColor Gray
    exit 0
  }

  if ($DryRun) {
    Write-Host '[DryRun] 預覽完成，未寫入 GitHub。' -ForegroundColor Cyan
    exit 0
  }

  # 3. Upload only added & modified blobs
  $toUpload = @($added + $modified)
  $treeItems = @()

  foreach ($u in $unchanged) {
    $treeItems += @{
      path = $u.path
      mode = '100644'
      type = 'blob'
      sha  = $u.sha
    }
  }

  foreach ($item in $toUpload) {
    $b64 = [Convert]::ToBase64String($item.bytes)
    $blob = Invoke-GhJson 'POST' "repos/$Owner/$Repo/git/blobs" @{
      content  = $b64
      encoding = 'base64'
    }
    $treeItems += @{
      path = $item.path
      mode = '100644'
      type = 'blob'
      sha  = $blob.sha
    }
  }

  # 4. Create tree, commit, and update branch ref
  $tree = Invoke-GhJson 'POST' "repos/$Owner/$Repo/git/trees" @{
    tree = $treeItems
  }

  $commit = Invoke-GhJson 'POST' "repos/$Owner/$Repo/git/commits" @{
    message = $Message
    tree    = $tree.sha
    parents = @($parentSha)
  }

  $null = Invoke-GhJson 'PATCH' "repos/$Owner/$Repo/git/refs/heads/$Branch" @{
    sha   = $commit.sha
    force = $false
  }

  Write-Host "已推送 Commit: $($commit.sha.Substring(0, 8)) ($Message)" -ForegroundColor Green

  # 5. Optional tag creation
  if (-not [string]::IsNullOrWhiteSpace($Tag)) {
    $null = Invoke-GhJson 'POST' "repos/$Owner/$Repo/git/refs" @{
      ref = "refs/tags/$Tag"
      sha = $commit.sha
    }
    Write-Host "已建立版本標籤: $Tag" -ForegroundColor Green
  }

  Write-Host "Repo:  https://github.com/$Owner/$Repo" -ForegroundColor Cyan
  Write-Host "Pages: https://$($Owner.ToLowerInvariant()).github.io/$Repo/" -ForegroundColor Cyan
}
finally {
  if (Test-Path $tmpJson) {
    Remove-Item $tmpJson -Force -ErrorAction SilentlyContinue
  }
}
