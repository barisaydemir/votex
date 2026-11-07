# ble_inventory.ps1 — BAĞLI BLE cihazlarının servis/karakteristik envanteri (SALT OKUMA).
#
# Ne yapar: Windows WinRT GATT API'siyle "bağlı" durumdaki BLE cihazlarını listeler,
# her cihaz için servis + karakteristik UUID'lerini ve yeteneklerini (read/write/
# notify/indicate) basar. Hiçbir yazma yapmaz, bağlantı kurmaz (yalnız mevcut
# bağlantıyı okur).
#
# Neden: uygulamanın hangi kanala abone olduğu ve ölçümün hangi kanaldan
# geleceği, tahminle değil envanterle belirlenir.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime

# WinRT tipleri PowerShell 5.1'de ACIKCA yuklenir (yoksa "Unable to find type").
[Windows.Devices.Bluetooth.BluetoothLEDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Bluetooth.BluetoothConnectionStatus, Windows.Devices.Bluetooth, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Enumeration.DeviceInformation, Windows.Devices.Enumeration, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Bluetooth.GenericAttributeProfile.GattDeviceServicesResult, Windows.Devices.Bluetooth, ContentType = WindowsRuntime] | Out-Null
[Windows.Devices.Bluetooth.GenericAttributeProfile.GattCharacteristicsResult, Windows.Devices.Bluetooth, ContentType = WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await($op, $type) {
    $asTask = $asTaskGeneric.MakeGenericMethod($type)
    $task = $asTask.Invoke($null, @($op))
    $task.Wait(-1) | Out-Null
    $task.Result
}

$bt = [Windows.Devices.Bluetooth.BluetoothLEDevice]

# 1) ESLESMI VE TANINAN BLE CIHAZLARI: isim + durum.
# Neden: uygulamanin hangi cihaza bagli oldugu, cihazin kendi adiyla gorulur.
$el = Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($bt::GetDeviceSelectorFromPairingState($true))) ([Windows.Devices.Enumeration.DeviceInformationCollection])
Write-Output ("ESLESMIS_CIHAZ=" + $el.Count)
foreach ($d in $el) { Write-Output ("  ESLESMIS: " + $d.Name) }

$all = Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($bt::GetDeviceSelector())) ([Windows.Devices.Enumeration.DeviceInformationCollection])
Write-Output ("BILINEN_CIHAZ=" + $all.Count)
foreach ($d in $all) {
    $pair = "?"
    $conn = "?"
    try { $pair = $d.Pairing.IsPaired } catch { }
    try { $conn = $d.Properties[[Windows.Devices.Bluetooth.BluetoothLEDevice]::DeviceConnectionStatus.GetName()].ToString() } catch { }
    Write-Output ("  CIHAZ: " + $d.Name + "  | eslesmis " + $pair + " | durum " + $conn)
}
Write-Output ""

# 2) BAGLI (GATT) cihazlarin servis/karakteristik envanteri.
$selector = $bt::GetDeviceSelectorFromConnectionStatus([Windows.Devices.Bluetooth.BluetoothConnectionStatus]::Connected)
$infos = Await ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($selector)) ([Windows.Devices.Enumeration.DeviceInformationCollection])

Write-Output ("BAGLI_CIHAZ=" + $infos.Count)
$n = 0
foreach ($info in $infos) {
    $n++
    Write-Output ("--- CIHAZ " + $n + " : " + $info.Name)
    $dev = Await ($bt::FromIdAsync($info.Id)) ([Windows.Devices.Bluetooth.BluetoothLEDevice])
    if ($null -eq $dev) { Write-Output "  (cihaz nesnesi alinamadi)"; continue }
    try {
        $svcRes = Await ($dev.GetGattServicesAsync()) ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattDeviceServicesResult])
        Write-Output ("  servis sonucu: " + $svcRes.Status + " · sayi " + $svcRes.Services.Count)
        foreach ($s in $svcRes.Services) {
            Write-Output ("  SERVIS " + $s.Uuid)
            $chRes = Await ($s.GetCharacteristicsAsync()) ([Windows.Devices.Bluetooth.GenericAttributeProfile.GattCharacteristicsResult])
            Write-Output ("    kanal sonucu: " + $chRes.Status + " · sayi " + $chRes.Characteristics.Count)
            foreach ($c in $chRes.Characteristics) {
                $p = $c.CharacteristicProperties
                Write-Output ("    KANAL " + $c.Uuid + "  [" + $p + "]")
            }
        }
    } catch {
        Write-Output ("  HATA: " + $_.Exception.Message)
    }
}
