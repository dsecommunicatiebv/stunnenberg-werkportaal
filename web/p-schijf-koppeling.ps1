param([string]$ProjectsRoot)

$ErrorActionPreference = 'Stop'
if (-not $ProjectsRoot) {
    $ProjectsRoot = Read-Host 'Pad naar de Projects-map (Enter voor P:\Projects)'
    if (-not $ProjectsRoot) { $ProjectsRoot = 'P:\Projects' }
}

$base = Get-Item -LiteralPath $ProjectsRoot
if ($base -isnot [IO.DirectoryInfo] -or ($base.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Kies de Projects-map op de netwerkschijf.'
}
$root = $base.FullName
$folders = @('aangeleverd', "foto's", 'ontwerp', 'proeven')

function Get-ProjectDirectory([string[]]$Parts, [bool]$Create) {
    $path = $root
    foreach ($part in $Parts) {
        if (-not $part -or $part -match '[<>:"/\\|?*\x00-\x1f]|[. ]$|^(CON|PRN|AUX|NUL|COM[1-9\u00b9\u00b2\u00b3]|LPT[1-9\u00b9\u00b2\u00b3])(\.|$)') {
            throw 'Ongeldige mapnaam.'
        }
        $path = [IO.Path]::Combine($path, $part)
        try {
            $directory = Get-Item -LiteralPath $path
        } catch [System.Management.Automation.ItemNotFoundException] {
            if (-not $Create) { throw [IO.DirectoryNotFoundException]::new() }
            $null = [IO.Directory]::CreateDirectory($path)
            $directory = Get-Item -LiteralPath $path
        }
        if ($directory -isnot [IO.DirectoryInfo] -or ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Ongeldige projectmap.'
        }
    }
    return $path
}

function Invoke-ProjectTask($Task) {
    $parts = @()
    if ($null -ne $Task.parts) { $parts = @($Task.parts) }
    $fleetRoot = "$([char]0x2022) Wagenparken"
    $fleetManagers = @('Bliq Mobility', 'van Leer Mobility')
    if ($Task.action -eq 'vehicle-folder') {
        if ($parts.Count -ne 4 -or $parts[0] -cne $fleetRoot -or $parts[1] -cnotin $fleetManagers) {
            throw 'Ongeldige voertuigmap.'
        }
        $null = Get-ProjectDirectory -Parts $parts -Create $true
        return @{ ok = $true }
    }
    if ($Task.action -eq 'setup') {
        $bullet = [char]0x2022
        if ($parts.Count -ne 4 -or $parts[3] -notmatch '^[0-9]{6}_.{1,100}$') {
            throw 'Ongeldige ordermap.'
        }
        if ($parts[0] -ceq $fleetRoot) {
            if ($parts[1] -cnotin $fleetManagers) {
                throw 'Onbekende wagenparkbeheerder.'
            }
        } elseif ($parts[0] -notmatch "^$bullet 20[0-9]{2}$" -or $parts[2] -ne ("$bullet " + $parts[3].Substring(0, 3))) {
            throw 'Ongeldige ordergroep.'
        }
        foreach ($folder in $folders) {
            $null = Get-ProjectDirectory -Parts ($parts + $folder) -Create $true
        }
        return @{ ok = $true }
    }
    if ($Task.action -eq 'preview') {
        if ($parts.Count -lt 2) { throw 'Ongeldige bestandslocatie.' }
        $name = $parts[-1]
        if ($name -match '[<>:"/\\|?*\x00-\x1f]|[. ]$|^(CON|PRN|AUX|NUL|COM[1-9\u00b9\u00b2\u00b3]|LPT[1-9\u00b9\u00b2\u00b3])(\.|$)' -or
            $name -notmatch '\.(pdf|jpg|jpeg|png|gif|webp)$') { throw 'Ongeldige bestandsnaam.' }
        $directory = Get-ProjectDirectory -Parts $parts[0..($parts.Count - 2)] -Create $false
        $file = Get-Item -LiteralPath ([IO.Path]::Combine($directory, $name))
        if ($file -isnot [IO.FileInfo] -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw [IO.FileNotFoundException]::new()
        }
        $stream = [IO.File]::OpenRead($file.FullName)
        try {
            if ($stream.Length -gt 12MB) { return @{ ok = $false; code = 'PROJECTS_FILE_TOO_LARGE' } }
            $bytes = New-Object byte[] ([int]$stream.Length)
            $offset = 0
            while ($offset -lt $bytes.Length) {
                $read = $stream.Read($bytes, $offset, $bytes.Length - $offset)
                if ($read -eq 0) { throw 'Het bestand werd gewijzigd tijdens het lezen.' }
                $offset += $read
            }
            if ($stream.ReadByte() -ne -1) { throw 'Het bestand werd gewijzigd tijdens het lezen.' }
            return @{ ok = $true; content = [Convert]::ToBase64String($bytes) }
        } finally {
            $stream.Dispose()
        }
    }
    if ($Task.action -ne 'list') { throw 'Onbekende taak.' }
    $path = Get-ProjectDirectory -Parts $parts -Create $false
    $count = 0
    $entries = New-Object 'System.Collections.Generic.List[object]'
    $truncated = $false
    foreach ($item in Get-ChildItem -LiteralPath $path -Force) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
        if (-not $item.PSIsContainer) { $count++ }
        if ($Task.countOnly) { continue }
        if ($entries.Count -lt 500) {
            $entries.Add(@{ name = $item.Name; directory = [bool]$item.PSIsContainer })
        } else {
            $truncated = $true
        }
    }
    return @{ ok = $true; fileCount = $count; entries = @($entries.ToArray()); truncated = $truncated }
}

Add-Type -AssemblyName System.Net.Http
$handler = [Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect = $false
$http = [Net.Http.HttpClient]::new($handler)
$http.Timeout = [TimeSpan]::FromSeconds(24)
$http.BaseAddress = [Uri]'https://app.stunnenberg.nl/api/internal/project-connector/'

function Set-ConnectorToken {
    $token = $env:PROJECTS_CONNECTOR_TOKEN
    if (-not $token) {
        $inputToken = Read-Host 'Sleutel voor de P:-koppeling' -AsSecureString
        $token = [Net.NetworkCredential]::new('', $inputToken).Password
    }
    if ($token -cnotmatch '^[a-f0-9]{64}$') {
        throw 'De koppelsleutel is ongeldig.'
    }
    $http.DefaultRequestHeaders.Authorization = [Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $token)
}

Set-ConnectorToken
$http.DefaultRequestHeaders.Add('X-Projects-Preview', '1')
$http.DefaultRequestHeaders.Add('X-Projects-Fleet', '1')
Write-Host 'P:-koppeling gestart. Laat dit venster open tijdens de test.'
try {
    while ($true) {
        try {
            $next = $http.GetAsync('next').GetAwaiter().GetResult()
        } catch {
            Write-Host 'Werkportaal onbereikbaar. Opnieuw verbinden...'
            Start-Sleep -Seconds 5
            continue
        }
        try {
            $status = [int]$next.StatusCode
            if ($status -eq 204) { continue }
            if ($status -eq 403) { throw 'Werkportaal weigert de koppelsleutel.' }
            if ($status -ne 200) { Start-Sleep -Seconds 5; continue }
            $job = ConvertFrom-Json -InputObject ($next.Content.ReadAsStringAsync().GetAwaiter().GetResult())
        } finally {
            $next.Dispose()
        }
        try {
            $result = Invoke-ProjectTask $job
        } catch [IO.DirectoryNotFoundException], [IO.FileNotFoundException], [System.Management.Automation.ItemNotFoundException] {
            $result = @{ ok = $false; code = 'ENOENT' }
        } catch {
            $result = @{ ok = $false; code = 'PROJECTS_UNAVAILABLE' }
        }

        $body = ConvertTo-Json -InputObject @{ id = $job.id; result = $result } -Depth 6 -Compress
        $content = [Net.Http.StringContent]::new($body, [Text.Encoding]::UTF8, 'application/json')
        try {
            $report = $http.PostAsync('result', $content).GetAwaiter().GetResult()
            try {
                if ([int]$report.StatusCode -eq 403) { throw 'Werkportaal weigert de koppelsleutel.' }
                if ([int]$report.StatusCode -eq 204 -and $job.action -eq 'setup' -and $result.ok) {
                    Write-Host 'Projectmappen aangemaakt.'
                }
            } finally { $report.Dispose() }
        } catch {
            Write-Host 'Het resultaat kon niet worden doorgegeven. Probeer de opdracht opnieuw in het Werkportaal.'
            Start-Sleep -Seconds 5
        } finally { $content.Dispose() }
    }
} finally {
    $http.Dispose()
}
