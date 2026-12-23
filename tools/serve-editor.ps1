param(
  [int]$Port = 8765
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$cardsPath = Join-Path $root 'data\cards.json'
$backupPath = Join-Path $root 'data\cards.json.bak'
$htmlPath = Join-Path $PSScriptRoot 'card-editor.html'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path $htmlPath)) {
  throw "找不到編輯器頁面: $htmlPath"
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  Pachinchemy 卡牌編輯器已啟動" -ForegroundColor Yellow
Write-Host "  網址: $prefix" -ForegroundColor Green
Write-Host "  資料: $cardsPath" -ForegroundColor Gray
Write-Host "  按 Ctrl+C 關閉伺服器" -ForegroundColor Gray
Write-Host "==========================================" -ForegroundColor Cyan

Start-Process $prefix

function Send-Response($ctx, [int]$status, [string]$contentType, [string]$body) {
  $bytes = $utf8NoBom.GetBytes($body)
  $ctx.Response.StatusCode = $status
  $ctx.Response.ContentType = "$contentType; charset=utf-8"
  $ctx.Response.Headers.Add('Cache-Control', 'no-store')
  $ctx.Response.ContentLength64 = $bytes.Length
  $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  $ctx.Response.OutputStream.Close()
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request
    $path = $req.Url.AbsolutePath

    try {
      if ($req.HttpMethod -eq 'GET' -and ($path -eq '/' -or $path -eq '/card-editor.html')) {
        $html = [System.IO.File]::ReadAllText($htmlPath, $utf8NoBom)
        Send-Response $ctx 200 'text/html' $html
      }
      elseif ($req.HttpMethod -eq 'GET' -and $path -eq '/api/cards') {
        $json = [System.IO.File]::ReadAllText($cardsPath, $utf8NoBom)
        Send-Response $ctx 200 'application/json' $json
      }
      elseif ($req.HttpMethod -eq 'POST' -and $path -eq '/api/cards') {
        $reader = New-Object System.IO.StreamReader($req.InputStream, $utf8NoBom)
        $body = $reader.ReadToEnd()
        $reader.Close()
        # 驗證合法 JSON 後先備份再寫回
        $null = $body | ConvertFrom-Json
        if (Test-Path $cardsPath) {
          Copy-Item -Path $cardsPath -Destination $backupPath -Force
        }
        [System.IO.File]::WriteAllText($cardsPath, $body, $utf8NoBom)
        $ts = Get-Date -Format 'HH:mm:ss'
        Write-Host "[$ts] 已儲存 data/cards.json ($($body.Length) chars)" -ForegroundColor Green
        Send-Response $ctx 200 'application/json' '{"ok":true}'
      }
      else {
        Send-Response $ctx 404 'text/plain' 'Not Found'
      }
    }
    catch {
      Write-Host "請求錯誤 ($path): $($_.Exception.Message)" -ForegroundColor Red
      $errMsg = $_.Exception.Message -replace '"', '\"'
      Send-Response $ctx 500 'application/json' "{`"ok`":false,`"error`":`"$errMsg`"}"
    }
  }
}
finally {
  $listener.Stop()
  $listener.Close()
}
