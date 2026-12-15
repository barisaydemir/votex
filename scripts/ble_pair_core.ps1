# ble_pair_core.ps1 — UYGULAMANIN WinRT cihaz listesi + PIN'li eşleştirme betiği.
#
# Neden var: BLE taraması (`btleplug`) yalnız BLE reklamı yapan cihazları görür;
# PIN'li Classic/SPP cihaz (ELIC V2 · PIN 1234) listede hiç görünmüyordu ve
# btleplug'ta PIN/pairing API'si YOKTUR. Windows WinRT yolu ise ikisini de yapar.
#
# Ölçüm (2026-12-03, bu makine):
#   * `BluetoothDevice.GetDeviceSelector()` + `DeviceInformation.FindAllAsync`
#     eşleşmemiş Classic cihazı listeledi: `ELIC V2` · `AssociationEndpoint` ·
#     `IsPaired=false`.
#   * AEP özelliği BAYAT: `GetDeviceSelectorFromPairingState($true)` aynı
#     eşleşmemiş 4 cihazı döndürdü → gerçek durum `CreateFromIdAsync(id).
#     Pairing.IsPaired`ten okunur (tek kapı).
#   * `Pairing.CanPair` AEP cihazlarda **false** (4/4) → kapı olarak kullanılmaz;
#     eşleştirme `Pairing.Custom.PairAsync(ProvidePin)` + `PairingRequested`
#     olayında `AcceptWithPin(PIN)` ile koşar.
#   * ELIC V2 PIN 1234 ile eşleşti (`IsPaired=true`), PnP'de
#     `BTHENUM\DEV_201605067386` göründü, SPP portları **COM3/COM4** doğdu.
#
# Çıktı TEK satır: `SONUC_JSON=<json>` (Rust `bt_pair::reply_json` okur).
# `-Mode list` salt listedir; `-Mode pair` eşleştirme DENER (sistem durumu değişir).

param(
    [ValidateSet('list', 'pair')]
    [string]$Mode = 'list',
    [string]$Id = '',
    [string]$Pin = '1234',
    [int]$Limit = 24
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$script:typeErrors = New-Object System.Collections.ArrayList

function Add-WinRtType($signature) {
    try {
        Invoke-Expression $signature | Out-Null
    } catch {
        [void]$script:typeErrors.Add($signature + " :: " + $_.Exception.Message)
    }
}

Add-WinRtType '[Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime]'
Add-WinRtType '[Windows.Devices.Enumeration.DeviceInformationCollection, Windows.Devices.Enumeration, ContentType = WindowsRuntime]'
Add-WinRtType '[Windows.Devices.Enumeration.DevicePairingKinds, Windows.Devices.Enumeration, ContentType = WindowsRuntime]'
Add-WinRtType '[Windows.Devices.Enumeration.DevicePairingResult, Windows.Devices.Enumeration, ContentType = WindowsRuntime]'
Add-WinRtType '[Windows.Devices.Bluetooth.BluetoothDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]'
Add-WinRtType '[Windows.Devices.Bluetooth.BluetoothLEDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]'

function Escape-Json($text) {
    if ($null -eq $text) { return "" }
    $s = [string]$text
    $s = $s.Replace('\', '\\').Replace('"', '\"')
    $s = $s.Replace("`r", '\r').Replace("`n", '\n').Replace("`t", '\t')
    return $s
}

function Bool-Json($value) {
    if ($null -eq $value) { return "null" }
    return ([string]$value).ToLowerInvariant()
}

function Stop-WithJson($payload) {
    Write-Output ("SONUC_JSON=" + $payload)
    exit 0
}

if ($script:typeErrors.Count -gt 0) {
    $err = ($script:typeErrors -join " ; ")
    Stop-WithJson ('{"devices":[],"error":"' + (Escape-Json ("WinRT türleri yüklenemedi: " + $err)) + '","ms":0}')
}

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

if ($null -eq $asTaskGeneric) {
    Stop-WithJson '{"devices":[],"error":"AsTask yardımcısı yok — System.Runtime.WindowsRuntime eksik","ms":0}'
}

function Await($op, $type) {
    $asTask = $asTaskGeneric.MakeGenericMethod($type)
    $task = $asTask.Invoke($null, @($op))
    $task.Wait(-1) | Out-Null
    $task.Result
}

# Eşleşme durumu TEK kapıdan: `CreateFromIdAsync(id).Pairing.IsPaired`
# (AEP `FindAllAsync` özelliği bayat — ölçüldü: eşleşmiş cihaz `false` göründü).
function Resolve-Paired($deviceKey) {
    try {
        $info = Await ([Windows.Devices.Enumeration.DeviceInformation]::CreateFromIdAsync($deviceKey)) ([Windows.Devices.Enumeration.DeviceInformation])
        if ($null -eq $info) { return $null }
        return [bool]$info.Pairing.IsPaired
    } catch {
        return $null
    }
}

function Get-DeviceList {
    $rows = New-Object System.Collections.ArrayList
    $seen = New-Object 'System.Collections.Generic.HashSet[string]'
    $selectors = @(
        [Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelector(),
        [Windows.Devices.Bluetooth.BluetoothLEDevice]::GetDeviceSelector()
    )
    foreach ($selector in $selectors) {
        if (-not $selector) { continue }
        try {
            $infos = Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($selector)) ([Windows.Devices.Enumeration.DeviceInformationCollection])
        } catch {
            continue
        }
        foreach ($device in $infos) {
            $deviceKey = [string]$device.Id
            if (-not $deviceKey) { continue }
            if (-not $seen.Add($deviceKey)) { continue }
            [void]$rows.Add([ordered]@{
                id     = $deviceKey
                name   = [string]$device.Name
                kind   = [string]$device.Kind
                paired = (Resolve-Paired $deviceKey)
            })
            if ($rows.Count -ge $Limit) { break }
        }
        if ($rows.Count -ge $Limit) { break }
    }
    return ,$rows
}

function Render-Devices($rows) {
    $items = @()
    foreach ($row in $rows) {
        $items += '{' +
            '"id":"' + (Escape-Json $row.id) + '",' +
            '"name":"' + (Escape-Json $row.name) + '",' +
            '"kind":"' + (Escape-Json $row.kind) + '",' +
            '"paired":' + (Bool-Json $row.paired) +
            '}'
    }
    return ('[' + ($items -join ',') + ']')
}

if ($Mode -eq 'list') {
    $rows = Get-DeviceList
    Stop-WithJson ('{"devices":' + (Render-Devices $rows) + ',"error":"","ms":0}')
}

# ── -Mode pair ──
$wanted = $Id.Trim()
if (-not $wanted) {
    Stop-WithJson '{"paired":false,"attempted":false,"id":"","name":"","status":"","detail":"","events":[],"error":"Cihaz kimliği boş — listeden seçin","ms":0}'
}

$name = ""
$status = ""
$events = New-Object System.Collections.ArrayList
$errorText = ""
$pairedBefore = $false
$pairedAfter = $false
$attempted = $false

try {
    $info = Await ([Windows.Devices.Enumeration.DeviceInformation]::CreateFromIdAsync($wanted)) ([Windows.Devices.Enumeration.DeviceInformation])
    if ($null -eq $info) {
        $errorText = "Cihaz nesnesi alınamadı (CreateFromIdAsync boş)"
    } else {
        $name = [string]$info.Name
        $pairing = $info.Pairing
        $pairedBefore = [bool]$pairing.IsPaired
        if ($pairedBefore) {
            $status = "AlreadyPaired"
            $pairedAfter = $true
        } else {
            $attempted = $true
            $custom = $pairing.Custom
            $pinValue = $Pin
            $handler = {
                param($sender, $args)
                $kind = [string]$args.PairingKind
                [void]$script:pairEvents.Add($kind)
                try {
                    # PIN istenen tek tür `ProvidePin`; PIN'i geri ver.
                    if ($kind -like '*ProvidePin*') {
                        $args.AcceptWithPin($pinValue)
                    } else {
                        $args.Accept()
                    }
                } catch {
                    [void]$script:pairEvents.Add("accept-error: " + $_.Exception.Message)
                }
            }
            $script:pairEvents = $events
            $token = $custom.add_PairingRequested($handler)
            try {
                $pairResult = Await ($custom.PairAsync([Windows.Devices.Enumeration.DevicePairingKinds]::ProvidePin)) ([Windows.Devices.Enumeration.DevicePairingResult])
                $status = [string]$pairResult.Status
            } finally {
                try { $custom.remove_PairingRequested($token) } catch { }
            }
            # Sonuç İDDİA değil ÖLÇÜM: durumu yeniden oku.
            $pairedAfter = [bool](Resolve-Paired $wanted)
        }
    }
} catch {
    $errorText = $_.Exception.Message
}

$eventJson = @()
foreach ($event in $events) {
    $eventJson += '"' + (Escape-Json $event) + '"'
}

Stop-WithJson ('{' +
    '"paired":' + (Bool-Json $pairedAfter) + ',' +
    '"pairedBefore":' + (Bool-Json $pairedBefore) + ',' +
    '"attempted":' + (Bool-Json $attempted) + ',' +
    '"id":"' + (Escape-Json $wanted) + '",' +
    '"name":"' + (Escape-Json $name) + '",' +
    '"status":"' + (Escape-Json $status) + '",' +
    '"events":[' + ($eventJson -join ',') + '],' +
    '"error":"' + (Escape-Json $errorText) + '",' +
    '"ms":0' +
    '}')
