param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
trap {
    if ($NoBrowser) { throw $_ }
    (New-Object -ComObject WScript.Shell).Popup("Random Album could not start. Check that Chrome or Edge is installed and port 8765 is available.", 0, "Random Album", 48) | Out-Null
    exit 1
}
$url = 'http://127.0.0.1:8765/'
function Open-AlbumWindow {
    if ($NoBrowser) { return }
    $browsers = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    )
    $browser = $browsers | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (!$browser) { throw 'Chrome or Edge is required.' }
    Start-Process -FilePath $browser -ArgumentList "--app=$url", '--window-size=480,740'
}
$server = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,8765)
$server.ExclusiveAddressUse = $true
try { $server.Start() } catch {
    $check = Invoke-WebRequest ($url + 'ping') -UseBasicParsing -TimeoutSec 2 -MaximumRedirection 0
    if ($check.Headers['X-Album-App'] -ne '1') { throw 'Port 8765 is in use.' }
    Open-AlbumWindow
    exit 0
}
$files = @{'/'='index.html'; '/callback'='index.html'; '/app.js'='app.js'; '/favicon.ico'='Record.ico'}
try {
    Open-AlbumWindow
    $idle = [Diagnostics.Stopwatch]::StartNew()
    # Sleep until a connection arrives or the five-minute idle timeout expires.
    while ($true) {
        $remaining = 300000 - $idle.ElapsedMilliseconds
        if ($remaining -le 0) { break }
        $accept = $server.AcceptTcpClientAsync()
        if (!$accept.Wait([int]$remaining)) { break }
        $client = $accept.Result
        try {
            $client.ReceiveTimeout = 1500
            $stream = $client.GetStream()
            $reader = [IO.StreamReader]::new($stream)
            $line = $reader.ReadLine()
            if ($line -notmatch '^GET ([^? ]+)(?:\?[^ ]*)? HTTP/') { continue }
            $path = $Matches[1]
            $valid = $false
            while ($header = $reader.ReadLine()) {
                if ($header -eq 'Host: 127.0.0.1:8765') { $valid = $true }
            }
            if (!$valid) { continue }
            $status = '404 Not Found'
            $body = [byte[]]@()
            $type = 'text/html'
            if ($path -eq '/ping') {
                $idle.Restart()
                $status = '204 No Content'
            } elseif ($files.ContainsKey($path)) {
                $idle.Restart()
                $status = '200 OK'
                $body = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot $files[$path]))
                if ($path -eq '/app.js') { $type = 'text/javascript' }
                if ($path -eq '/favicon.ico') { $type = 'image/x-icon' }
            }
            $headers = @("HTTP/1.1 $status","Content-Type: $type; charset=utf-8","Content-Length: $($body.Length)",'X-Album-App: 1','Cache-Control: no-store','Referrer-Policy: no-referrer','X-Frame-Options: DENY','Connection: close','','') -join "`r`n"
            $bytes = [Text.Encoding]::ASCII.GetBytes($headers)
            $stream.Write($bytes,0,$bytes.Length)
            $stream.Write($body,0,$body.Length)
        } catch [IO.IOException] { continue } finally { $client.Dispose() }
    }
} finally { $server.Stop() }
