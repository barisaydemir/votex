/**
 * structureEvents.js — HİBRİT panelinin yapı etiket/tur olay adları.
 *
 * Neden ayrı dosya: bu iki ad `ui/main.js` içinde DİNLEYİCİ kurmak için gerekiyor.
 * Adlar `hybrid/unifiedPanel.js` içinde tanımlıyken o modül (ve dolayısıyla
 * `ui/csvPanel.js` → LEGACY zinciri, ≈200 kB) main'in STATİK grafiğine giriyor,
 * tabletin CANLI 3D sayfasında da iniyordu (2026-11-12 ölçümü). Adlar buraya
 * taşındı: main yalnız iki dizeyi alır, panel istek üzerine yüklenir.
 *
 * `hybrid/unifiedPanel.js` bu adları buradan okuyup yeniden dışa açar; dış
 * sözleşme (aynı adlar, aynı değerler) değişmedi.
 */

export const STRUCTURE_LABEL_EVENT = "votex:structure-labels-changed";
export const STRUCTURE_TOUR_EVENT = "votex:structure-tour-start";
