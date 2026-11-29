<#
.SYNOPSIS
  Serves the locally deployed website directory on Windows via lightweight .NET HttpListener.
.DESCRIPTION
  Runs a local static web server on http://localhost:8090 pointing to C:\AutoDeploy\www (or a custom path).
  Use alongside Jenkins AutoDeploy when IIS or Nginx is not installed.
#>
param(
  [string]$DeployPath = "C:\AutoDeploy\www",
  [int]$Port = 8090
)

if (-not (Test-Path $DeployPath)) {
  New-Item -ItemType Directory -Path $DeployPath -Force | Out-Null
}

$ResolvedPath = (Resolve-Path $DeployPath).Path
$Listener = New-Object System.Net.HttpListener
$Prefix = "http://localhost:$Port/"
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "Jenkins AutoDeploy Local Windows Host active at $Prefix"
Write-Host "Serving directory: $ResolvedPath"
Write-Host "Press Ctrl+C to stop."

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".ico"  = "image/x-icon"
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $RelPath = $Context.Request.Url.AbsolutePath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = "index.html" }

    $Candidate = [System.IO.Path]::GetFullPath((Join-Path $ResolvedPath $RelPath))
    if (-not $Candidate.StartsWith($ResolvedPath)) {
      $Context.Response.StatusCode = 403
      $Context.Response.Close()
      continue
    }

    if (-not (Test-Path $Candidate -PathType Leaf)) {
      $Candidate = Join-Path $ResolvedPath "index.html"
    }

    if (Test-Path $Candidate -PathType Leaf) {
      $Bytes = [System.IO.File]::ReadAllBytes($Candidate)
      $Ext = [System.IO.Path]::GetExtension($Candidate).ToLower()
      $Context.Response.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $Context.Response.ContentLength64 = $Bytes.Length
      $Context.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    } else {
      $Context.Response.StatusCode = 404
    }
    $Context.Response.Close()
  }

} finally {
  if ($null -ne $Listener) {
    try {
      if ($Listener.IsListening) {
        $Listener.Stop()
      }
    }
    catch [System.ObjectDisposedException] {
      Write-Host "Listener was already stopped."
    }
    catch {
      Write-Warning "Listener cleanup: $($_.Exception.Message)"
    }

    try {
      $Listener.Close()
    }
    catch [System.ObjectDisposedException] {
      # Already disposed; nothing else to clean up.
    }
  }
}

