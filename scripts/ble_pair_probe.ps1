# ble_pair_probe.ps1 — WinRT cihaz listesi + PIN'li eşleştirme ÖLÇÜM SONDASI.
#
# Ne yapar:
#   1) Classic Bluetooth ve BLE seçicileriyle `DeviceInformation.FindAllAsync`
#      koşar — EŞLEŞMİŞ ve EŞLEŞMEMİŞ cihazları adlarıyla listeler
#      (`BluetoothDevice.GetDeviceSelector()` / `BluetoothLEDevice.GetDeviceSelector`).
#   2) `-Pair -Name "ELIC V2" -Pin 1234` verilirse `DeviceInformation.Pairing.Custom`
#      yolunu koşar: `PairingRequested` olayında `AcceptWithPin(PIN)` çağırır ve
#      eşleştirme sonucunu (DevicePairingResult.Status) basar.
#
# Varsayılan SALT LİSTE: hiçbir sistem durumu değişmez. `-Pair` açıkça istenirse
# eşleştirme denenir. Sonuç JSON satırı `SONUC_JSON=` önekiyle basılır (Node/Rust
# bu satırı okur; ikinci bir biçim yazma).
#
# Kaynak: Microsoft "Device Enumeration and Pairing" örneği (DeviceInformation,
# DeviceInformationCustomPairing, PairingRequestedEventArgs.AcceptWithPin).

param(
    [switch]$Pair,
    [string]$Name = "",
    [string]$Pin = "1234"
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime

function Add-WinRtType($signature) {
    try {
        Invoke-Expression $signature | Out-Null
        return $true
    } catch {
        Write-Output ("TYPE_HATA: " + $signature + " :: " + $_.Exception.Message)
        return $false
    }
}

Add-WinRtType '[Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime]' | Out-Null
Add-WinRtType '[Windows.Devices.Enumeration.DeviceInformationCollection, Windows.Devices.Enumeration, ContentType = WindowsRuntime]' | Out-Null
Add-WinRtType '[Windows.Devices.Enumeration.DevicePairingKinds, Windows.Devices.Enumeration, ContentType = WindowsRuntime]' | Out-Null
Add-WinRtType '[Windows.Devices.Enumeration.DevicePairingResult, Windows.Devices.Enumeration, ContentType = WindowsRuntime]' | Out-Null
Add-WinRtType '[Windows.Devices.Enumeration.DevicePairingResultStatus, Windows.Devices.Enumeration, ContentType = WindowsRuntime]' | Out-Null
Add-WinRtType '[Windows.Devices.Enumeration.DevicePairingRequestedEventArgs, Windows.Devices.Enumeration, ContentType = WindowsRuntime]' | Out-Null
Add-WinRtType '[Windows.Devices.Bluetooth.BluetoothDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]' | Out-Null
Add-WinRtType '[Windows.Devices.Bluetooth.BluetoothLEDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]' | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

if ($null -eq $asTaskGeneric) {
    Write-Output "SONDA_HATA: AsTask yardımcısı bulunamadı (System.Runtime.WindowsRuntime eksik)"
    exit 3
}

function Await($op, $type) {
    $asTask = $asTaskGeneric.MakeGenericMethod($type)
    $task = $asTask.Invoke($null, @($op))
    $task.Wait(-1) | Out-Null
    $task.Result
}

$script:rows = New-Object System.Collections.ArrayList

function Read-List($label, $selector) {
    if (-not $selector) {
        Write-Output ("LISTE_HATA " + $label + " :: seçici boş")
        return
    }
    Write-Output ("SECICI " + $label + " :: " + $selector)
    try {
        $infos = Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($selector)) ([Windows.Devices.Enumeration.DeviceInformationCollection])
    } catch {
        Write-Output ("LISTE_HATA " + $label + " :: " + $_.Exception.Message)
        return
    }
    Write-Output ("LISTE " + $label + " = " + $infos.Count)
    foreach ($d in $infos) {
        $isPaired = $null
        $canPair = $null
        $pairErr = ""
        try {
            $isPaired = $d.Pairing.IsPaired
            $canPair = $d.Pairing.CanPair
        } catch {
            $pairErr = $_.Exception.Message
        }
        $row = [ordered]@{
            label     = $label
            name      = [string]$d.Name
            id        = [string]$d.Id
            kind      = [string]$d.Kind
            paired    = $isPaired
            canPair   = $canPair
            pairError = $pairErr
        }
        [void]$script:rows.Add($row)
        $tail = if ($pairErr) { " | pairing-hata " + $pairErr } else { "" }
        Write-Output ("  CIHAZ [" + $label + "] " + $row.name + " | id " + $row.id + " | eslesmis " + $isPaired + " | eslesebilir " + $canPair + " | kind " + $row.kind + $tail)
    }
}

# 1) Classic Bluetooth: TÜM bilinen (eşleşmiş + eşleşmemiş) + eşleşme durumuna göre.
Read-List "classic-hepsi" ([Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelector())
Read-List "classic-eslesmis" ([Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelectorFromPairingState($true))
Read-List "classic-eslesmemis" ([Windows.Devices.Bluetooth.BluetoothDevice]::GetDeviceSelectorFromPairingState($false))

# 2) BLE: aynı üç görünüm.
Read-List "ble-hepsi" ([Windows.Devices.Bluetooth.BluetoothLEDevice]::GetDeviceSelector())
Read-List "ble-eslesmis" ([Windows.Devices.Bluetooth.BluetoothLEDevice]::GetDeviceSelectorFromPairingState($true))
Read-List "ble-eslesmemis" ([Windows.Devices.Bluetooth.BluetoothLEDevice]::GetDeviceSelectorFromPairingState($false))

$result = [ordered]@{
    paired    = $false
    attempted = $false
    name      = $Name
    pin       = $Pin
    status    = ""
    events    = @()
    error     = ""
    devices   = @($script:rows)
}

if ($Pair) {
    if (-not $Name) {
        $result.error = "-Name gerekli (eşleştirilecek cihaz adı)"
    } else {
        $hit = $script:rows | Where-Object { $_.name -eq $Name } | Select-Object -First 1
        if ($null -eq $hit) {
            $result.error = ("cihaz listede yok: " + $Name + " (" + $script:rows.Count + " cihaz göründü)")
        } else {
            $result.attempted = $true
            $events = New-Object System.Collections.ArrayList
            $pinKinds = New-Object System.Collections.ArrayList
            $script:pinKinds = $pinKinds
            try {
                $info = Await ([Windows.Devices.Enumeration.DeviceInformation]::CreateFromIdAsync($hit.id)) ([Windows.Devices.Enumeration.DeviceInformation])
                if ($null -eq $info) {
                    throw "DeviceInformation.CreateFromIdAsync boş döndü"
                }
                $pairing = $info.Pairing
                if ($pairing.IsPaired) {
                    $result.paired = $true
                    $result.status = "AlreadyPaired"
                } else {
                    $custom = $pairing.Custom
                    $handler = {
                        param($sender, $args)
                        $kind = [string]$args.PairingKind
                        [void]$script:pinKinds.Add($kind)
                        try {
                            # PIN istenen tür: sağlanan PIN'i geri ver (AcceptWithPin).
                            if ($kind -like "*ProvidePin*") {
                                $args.AcceptWithPin($Pin)
                            } else {
                                $args.Accept()
                            }
                        } catch {
                            [void]$script:pinKinds.Add("kabul-hata: " + $_.Exception.Message)
                        }
                    }
                    $token = $custom.add_PairingRequested($handler)
                    try {
                        $pairResult = Await ($custom.PairAsync([Windows.Devices.Enumeration.DevicePairingKinds]::ProvidePin)) ([Windows.Devices.Enumeration.DevicePairingResult])
                        $result.status = [string]$pairResult.Status
                    } finally {
                        try { $custom.remove_PairingRequested($token) } catch { }
                    }
                }
            } catch {
                $result.error = $_.Exception.Message
            }
            $result.events = @($pinKinds)
            # Eşleştirme sonrası durumu YENİDEN OKU (iddia değil ölçüm).
            try {
                $after = Await ([Windows.Devices.Enumeration.DeviceInformation]::CreateFromIdAsync($hit.id)) ([Windows.Devices.Enumeration.DeviceInformation])
                $result.paired = [bool]$after.Pairing.IsPaired
            } catch {
                if (-not $result.error) { $result.error = "sonra-okuma: " + $_.Exception.Message }
            }
        }
    }
}

# JSON'u ELLE yaz: ConvertTo-Json bu makinede parametre bağlamada düştü
# ("Cannot convert value System.String to SwitchParameter") — biçim ikinci
# bir araca bırakılmaz, tek yerde yazılır.
function Escape-Json($text) {
    if ($null -eq $text) { return "" }
    $s = [string]$text
    $s = $s.Replace('\', '\\').Replace('"', '\"')
    $s = $s.Replace("`r", '\r').Replace("`n", '\n').Replace("`t", '\t')
    return $s
}

$deviceJson = @()
foreach ($row in $script:rows) {
    $pairedText = if ($null -eq $row.paired) { "null" } else { ([string]$row.paired).ToLowerInvariant() }
    $canPairText = if ($null -eq $row.canPair) { "null" } else { ([string]$row.canPair).ToLowerInvariant() }
    $deviceJson += '{' +
        '"label":"' + (Escape-Json $row.label) + '",' +
        '"name":"' + (Escape-Json $row.name) + '",' +
        '"id":"' + (Escape-Json $row.id) + '",' +
        '"kind":"' + (Escape-Json $row.kind) + '",' +
        '"paired":' + $pairedText + ',' +
        '"canPair":' + $canPairText + ',' +
        '"pairError":"' + (Escape-Json $row.pairError) + '"' +
        '}'
}

$eventJson = @()
foreach ($e in @($result.events)) {
    $eventJson += '"' + (Escape-Json $e) + '"'
}

# NOT: değişken adı `$json` OLMAZ — `param`daki `[switch]$Json` ile aynı
# değişkendir (PowerShell büyük/küçük harf duyarsız) ve atama "Cannot convert
# value System.String to SwitchParameter" verir (ölçüldü 2026-12-03).
$payload = '{' +
    '"paired":' + (([string]$result.paired).ToLowerInvariant()) + ',' +
    '"attempted":' + (([string]$result.attempted).ToLowerInvariant()) + ',' +
    '"name":"' + (Escape-Json $result.name) + '",' +
    '"pin":"' + (Escape-Json $result.pin) + '",' +
    '"status":"' + (Escape-Json $result.status) + '",' +
    '"events":[' + ($eventJson -join ',') + '],' +
    '"error":"' + (Escape-Json $result.error) + '",' +
    '"devices":[' + ($deviceJson -join ',') + ']' +
    '}'
Write-Output ("PAIR_ATTEMPTED=" + $result.attempted)
Write-Output ("PAIR_ESLESMIS=" + $result.paired)
Write-Output ("PAIR_DURUM=" + $result.status)
Write-Output ("PAIR_OLAY=" + (@($result.events) -join "; "))
Write-Output ("PAIR_HATA=" + $result.error)
Write-Output ("SONUC_JSON=" + $payload)
if ($result.paired) { exit 0 } elseif ($result.error -or ($Pair -and -not $result.attempted)) { exit 1 } else { exit 0 }
