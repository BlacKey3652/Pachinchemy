param(
  [int]$Port = 8766,
  [switch]$NoBrowser,
  [string]$OpenPath = ''
)

$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$rootWithSep = $root.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$mimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.ico'  = 'image/x-icon'
  '.md'   = 'text/markdown; charset=utf-8'
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  Pachinchemy 遊戲原型伺服器已啟動" -ForegroundColor Yellow
Write-Host "  網址: $prefix" -ForegroundColor Green
Write-Host "  測試: ${prefix}tests/sim.test.html" -ForegroundColor Green
Write-Host "  根目錄: $root" -ForegroundColor Gray
Write-Host "  按 Ctrl+C 關閉伺服器" -ForegroundColor Gray
Write-Host "==========================================" -ForegroundColor Cyan

if (-not $NoBrowser) {
  $openUrl = if ([string]::IsNullOrWhiteSpace($OpenPath)) { $prefix } else { $prefix + $OpenPath.TrimStart('/') }
  Start-Process $openUrl
}

function Send-Bytes($ctx, [int]$status, [string]$contentType, [byte[]]$bytes) {
  $ctx.Response.StatusCode = $status
  $ctx.Response.ContentType = $contentType
  $ctx.Response.Headers.Add('Cache-Control', 'no-store')
  $ctx.Response.ContentLength64 = $bytes.Length
  if ($bytes.Length -gt 0) {
    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  }
  $ctx.Response.OutputStream.Close()
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    try {
      $rawPath = [System.Uri]::UnescapeDataString($req.Url.AbsolutePath)
      if ($rawPath -eq '/') {
        $relPath = 'index.html'
      } else {
        $relPath = $rawPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
      }

      if ($relPath.Contains('..') -or [System.IO.Path]::IsPathRooted($relPath)) {
        Send-Bytes $ctx 403 'text/plain; charset=utf-8' ($utf8NoBom.GetBytes('Forbidden'))
        continue
      }

      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relPath))
      if (-not $fullPath.StartsWith($rootWithSep, [System.StringComparison]::OrdinalIgnoreCase)) {
        Send-Bytes $ctx 403 'text/plain; charset=utf-8' ($utf8NoBom.GetBytes('Forbidden'))
        continue
      }

      if ((Test-Path $fullPath -PathType Container)) {
        $fullPath = Join-Path $fullPath 'index.html'
      }

      if (-not (Test-Path $fullPath -PathType Leaf)) {
        Send-Bytes $ctx 404 'text/plain; charset=utf-8' ($utf8NoBom.GetBytes('Not Found'))
        continue
      }

      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
      $bytes = [System.IO.File]::ReadAllBytes($fullPath)
      Send-Bytes $ctx 200 $contentType $bytes
    }
    catch {
      $msg = "Server Error: $($_.Exception.Message)"
      Write-Host $msg -ForegroundColor Red
      try {
        Send-Bytes $ctx 500 'text/plain; charset=utf-8' ($utf8NoBom.GetBytes($msg))
      } catch {}
    }
  }
}
finally {
  $listener.Stop()
  $listener.Close()
}
