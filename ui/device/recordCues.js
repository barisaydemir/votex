/**
 * KAYIT KÜNYESİ — çözüm izlerinin TEK üreticisi.
 *
 * Neden var: kayıt iki yoldan açılabiliyordu — canlı panel düğmesi
 * (`livePanel.recordCues`, eşleme/birim/metraj/anahtar dolu) ve cihaza
 * bağlanınca otomatik başlatma (`deviceLink.autoStartRecordingOnConnect`,
 * BOŞ künye). Otomatik yol sahadaki normal yol olduğu için kayıtlar
 * eşlemesiz/metrajsız doğuyor, oynatma çözümü ortamdan tahmin ediyordu
 * (ölçüldü: 06.12.2026 BLE kayıtlarının hepsinde `cues.*` null).
 *
 * Bu modül ikisini de aynı alanlarla doldurur. Panel/otomasyon kendi
 * kopyasını yazmaz; `recordingDeviceMapping` (eşleme) ve `normaliseFrame`
 * (metraj) mevcut tek kaynaklardır.
 */

import { readUiMemory } from "../app/uiMemory.js";
import { normaliseFrame } from "../hybrid/frameScale.js";
import { recordingDeviceMapping } from "./deviceProfile.js";

/**
 * Kayda yazılacak METRAJ/ÇERÇEVE — yalnız operatörün kayıtlı tercihi varsa.
 *
 * Canlı panelin `livePreferenceFrame()`i ile AYNI kural: hibrit panelin
 * kaydettiği çerçeve yoksa `null` (uydurma metraj yazılmaz).
 *
 * @returns {{widthM:number, lengthM:number, square:boolean}|null}
 */
export function preferenceFrame() {
  const saved = readUiMemory()?.hybridFrame;
  return saved ? normaliseFrame(saved) : null;
}

/**
 * Kayıt künyesinin çözüm izleri.
 *
 * @param {{transport?:string, port?:string,
 *   savedRoles?:Object, savedProfiles?:Object}} [input]
 * @returns {{fieldRoles:Object|null, unit:string|null,
 *   mappingKey:string|null, frame:Object|null}}
 */
export function resolveRecordCues({
  transport = "",
  port = "",
  deviceName = "",
  savedRoles = {},
  savedProfiles = {},
} = {}) {
  // CİHAZ KİMLİĞİ: seri yolda port, BLE'de cihaz ADI (`ble:PROTON`). Yalnız
  // port geçirilirse BLE kaydı anahtarsız doğuyordu — profili bulunamıyordu
  // (ölçüldü: bugünkü BLE kayıtlarında `mappingKey: null`).
  const identity = String(transport).trim().toLowerCase() === "serial"
    ? port
    : (deviceName || port);
  // Sütunlar kayıt anında henüz yok: eşleme "sütun kapısı" olmadan seçilir
  // (paneldeki eski davranış aynen korunur).
  const mapping = recordingDeviceMapping({
    transport,
    port: identity,
    columns: [],
    savedRoles,
    savedProfiles,
  });
  const roles = mapping?.roles && typeof mapping.roles === "object" ? mapping.roles : {};
  return {
    fieldRoles: Object.keys(roles).length ? roles : null,
    unit: mapping?.unit || null,
    mappingKey: mapping?.key || null,
    frame: preferenceFrame(),
  };
}
