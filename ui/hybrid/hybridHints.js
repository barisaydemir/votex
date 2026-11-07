/**
 * hybridHints.js — Hibrit İpucu Sistemi
 *
 * Çapraz doğrulama sonuçlarını 3D haritaya geri besler.
 * Konsensüs tespitleri (her iki kaynakta da güçlü destek) özel renk ile
 * 3D sahneye eklenir.
 *
 * Renk şeması:
 *   🟣 Mor/Kırmızı  → Image + CSV uyumlu (en yüksek güven)
 *   🟡 Altın/Sarı   → Sadece image'da güçlü sinyal
 *   🔵 Mavi         → Sadece CSV'de güçlü tespit
 *   ⚪ Gri          → Düşük güvenli
 */

import * as THREE from 'three';
import { crossValidate, findConsensusDetections } from './crossValidation.js';
import { MAG_UNIT_LABEL } from '../device/magUnit.js';
import { invalidate } from '../viewer/scene.js';
import { applyLayerVisibility } from '../modules/rail.js';

// ── Sabitler ──

/** İpucu türleri ve renkleri */
export const HINT_TYPES = {
  consensus: { color: 0x9b5cf6, label: 'Konsensüs', priority: 1 },    // Mor
  imageStrong: { color: 0xf59e0b, label: 'Image Güçlü', priority: 2 }, // Altın
  csvStrong: { color: 0x3b82f6, label: 'CSV Güçlü', priority: 3 },    // Mavi
  uncertain: { color: 0x6b7280, label: 'Belirsiz', priority: 4 },     // Gri
};

/**
 * Sahne katmanı: HİBRİT dünyasında kalır ama İPUÇLARI aç/kapa tercihine uyar.
 * Tek kaynak `ui/app/worldLayers.js` → `HINT_LAYERS` (bkz. rail.applyLayerVisibility).
 */
export const HYBRID_HINTS_LAYER = "hybrid-hints";

/** İpucu boyutu (metre) */
export const HINT_SIZES = {
  consensus: 1.2,
  imageStrong: 0.9,
  csvStrong: 0.9,
  uncertain: 0.6,
};

// ── İpucu Üretimi ──

/**
 * Çapraz doğrulama sonuçlarından ipuçları üret.
 *
 * @param {Object} crossValResult - crossValidate çıktısı
 * @param {Object} options
 * @param {number} [options.minConfidence=0.5] - Minimum güven eşiği
 * @param {number} [options.poolSizeM=30] - Havuz boyutu (metre)
 * @returns {Array} İpucu listesi
 */
export function generateHints(crossValResult, options = {}) {
  const { minConfidence = 0.5, poolSizeM = 30 } = options;

  if (!crossValResult) return [];

  const hints = [];
  const halfPool = poolSizeM / 2;

  // 1) Konsensüs tespitleri (her iki kaynakta da olan)
  const consensus = findConsensusDetections(crossValResult.matches, minConfidence);
  for (const det of consensus) {
    hints.push({
      type: 'consensus',
      x: det.x,
      y: det.y,
      depth: det.depth || 5,
      magnetic: det.magnetic || 0,
      confidence: det.confidence,
      source: 'cross-validation',
      label: `${HINT_TYPES.consensus.label} · ${(det.confidence * 100).toFixed(0)}%`,
      data: det,
    });
  }

  // 2) Sadece image'da güçlü sinyaller
  for (const det of crossValResult.unmatchedImage) {
    if ((det.confidence || 0) >= minConfidence && Math.abs(det.magnetic || 0) > 200) {
      hints.push({
        type: 'imageStrong',
        x: det.x,
        y: det.y,
        depth: det.depth || 5,
        magnetic: det.magnetic || 0,
        confidence: (det.confidence || 0.5) * 0.8, // Güven düşür
        source: 'image-only',
        label: `${HINT_TYPES.imageStrong.label} · ${(det.magnetic || 0).toFixed(0)} ${MAG_UNIT_LABEL}`,
        data: det,
      });
    }
  }

  // 3) Sadece CSV'de güçlü tespitler
  for (const det of crossValResult.unmatchedCsv) {
    if ((det.confidence || 0) >= minConfidence && Math.abs(det.magnetic || 0) > 200) {
      hints.push({
        type: 'csvStrong',
        x: det.x,
        y: det.y,
        depth: det.depth || 5,
        magnetic: det.magnetic || 0,
        confidence: (det.confidence || 0.5) * 0.85,
        source: 'csv-only',
        label: `${HINT_TYPES.csvStrong.label} · ${(det.magnetic || 0).toFixed(0)} ${MAG_UNIT_LABEL}`,
        data: det,
      });
    }
  }

  // 4) Uyumsuz eşleşmeler (düşük güvenli)
  for (const m of crossValResult.mismatches) {
    if (m.confidence >= minConfidence * 0.5) {
      hints.push({
        type: 'uncertain',
        x: (m.image.x + m.csv.x) / 2,
        y: (m.image.y + m.csv.y) / 2,
        depth: ((m.image.depth || 5) + (m.csv.depth || 5)) / 2,
        magnetic: ((m.image.magnetic || 0) + (m.csv.magnetic || 0)) / 2,
        confidence: m.confidence * 0.5,
        source: 'mismatch',
        label: `Belirsiz · fark: ${m.depthDiff.toFixed(1)} m`,
        data: m,
      });
    }
  }

  // Öncelik sırasına göre sırala (konsensüs üstte)
  hints.sort((a, b) => {
    const pa = HINT_TYPES[a.type]?.priority || 99;
    const pb = HINT_TYPES[b.type]?.priority || 99;
    return pa - pb;
  });

  console.log(`[HybridHints] ${hints.length} ipucu üretildi: ${hints.filter(h => h.type === 'consensus').length} konsensüs, ${hints.filter(h => h.type === 'imageStrong').length} image, ${hints.filter(h => h.type === 'csvStrong').length} csv`);

  return hints;
}

// ── 3D Görselleştirme ──

/**
 * İpuçlarını 3D sahneye ekle.
 * Her ipucu için küre + etiket + derinlik çizgisi çizer.
 *
 * @param {THREE.Scene} scene
 * @param {Array} hints - generateHints çıktısı
 * @param {Object} options
 * @param {number} [options.poolSizeM=30]
 * @param {number} [options.yScale=1] - Y ekseni ölçek
 * @returns {THREE.Group} İpuçları içeren grup
 */
export function addHintsToScene(scene, hints, options = {}) {
  const { poolSizeM = 30, yScale = 1 } = options;
  const halfPool = poolSizeM / 2;

  const group = new THREE.Group();
  group.name = 'hybridHints';
  // Yalnız HİBRİT dünyasında çizilir; ayrıca İPUÇLARI tercihi kapalıysa gizlenir.
  group.userData.votexLayer = HYBRID_HINTS_LAYER;

  for (const hint of hints) {
    const hintType = HINT_TYPES[hint.type] || HINT_TYPES.uncertain;
    const size = HINT_SIZES[hint.type] || 0.6;

    // Havuz-relative koordinatlar
    const worldX = hint.x;
    const worldZ = hint.y; // Y → Z (3D koordinat sistemi)
    const worldY = -(hint.depth || 5) * yScale; // Derinlik → negatif Y

    // 1) Küre (ana marker)
    const sphereGeo = new THREE.SphereGeometry(size, 8, 8);
    const sphereMat = new THREE.MeshStandardMaterial({
      color: hintType.color,
      emissive: hintType.color,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.5 + 0.5 * (hint.confidence || 0.5),
      roughness: 0.3,
      metalness: 0.2,
    });
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    sphere.position.set(worldX, worldY, worldZ);
    // `hintMarker`: "bu ipucunun TOPU" — odak/uçuş bu nesneye yapılır.
    sphere.userData = { hint, hintMarker: true };
    group.add(sphere);

    // 2) Dış halka (parlak kenar)
    const ringGeo = new THREE.RingGeometry(size * 1.2, size * 1.5, 16);
    const ringMat = new THREE.MeshBasicMaterial({
      color: hintType.color,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(sphere.position);
    ring.lookAt(0, worldY, 0); // Kameraya bakacak
    // Halka ve çizgi de AYNI ipucuna bağlıdır: tek ipucu kaldırılınca
    // üçü birlikte gider (referans eşleşmesi, konum tahmini yok).
    ring.userData = { hint };
    group.add(ring);

    // 3) Yüzeyden derinliğe çizgi (kılavuz)
    if (hint.depth > 1) {
      const lineGeo = new THREE.BufferGeometry();
      const lineVerts = new Float32Array([
        worldX, 0, worldZ,        // Yüzey
        worldX, worldY, worldZ,   // Derinlik
      ]);
      lineGeo.setAttribute('position', new THREE.BufferAttribute(lineVerts, 3));
      const lineMat = new THREE.LineDashedMaterial({
        color: hintType.color,
        transparent: true,
        opacity: 0.25,
        dashSize: 0.5,
        gapSize: 0.3,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.computeLineDistances();
      line.userData = { hint };
      group.add(line);
    }
  }

  scene.add(group);
  // Yeni grup varsayılan olarak görünür gelir; dünya + İPUÇLARI tercihi TEK
  // kaynaktan uygulanır (aksi hâlde ipuçları kapalıyken de çizilirdi).
  applyLayerVisibility();
  invalidate();
  console.log(`[HybridHints] ${hints.length} ipucu 3D sahneye eklendi`);

  return group;
}

/**
 * Mevcut ipuçlarını sahneden temizle.
 */
export function removeHintsFromScene(scene) {
  if (!scene) return false;
  const existing = scene.getObjectByName('hybridHints');
  if (existing) {
    existing.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
    scene.remove(existing);
    invalidate();
    console.log('[HybridHints] Eski ipuçları temizlendi');
    return true;
  }
  return false;
}

// ── İpucu Listesi (HİBRİT paneli — tıklanır, tek tek kaldırılır) ──

/** Panelde gösterilen en fazla ipucu satırı (kalanı "+N ipucu daha" diye söylenir). */
export const HINT_LIST_LIMIT = 12;

/** İpucu tipinin görünen adı (tek kaynak: HINT_TYPES). */
export function hintTypeLabel(type) {
  return (HINT_TYPES[type] || HINT_TYPES.uncertain).label;
}

function hintColorHex(type) {
  const ht = HINT_TYPES[type] || HINT_TYPES.uncertain;
  return `#${ht.color.toString(16).padStart(6, '0')}`;
}

/** Satırın gösterdiği ölçüler — ölçü yoksa "—" (uydurma sayı yok). */
export function hintRowFields(hint = {}) {
  const depth = Number(hint?.depth);
  const conf = Number(hint?.confidence);
  return {
    type: hintTypeLabel(hint?.type),
    color: hintColorHex(hint?.type),
    confidenceText: Number.isFinite(conf) ? `%${(conf * 100).toFixed(0)}` : '—',
    depthText: Number.isFinite(depth) ? `${depth.toFixed(1)} m` : 'derinlik belirsiz',
  };
}

/**
 * Tek ipucu satırı: tip · güven · derinlik + ✕ (bu ipucunu sahneden kaldır).
 *
 * Satır TIKLANABİLİR (`data-hint-focus`) — panel 3B'de o topa uçar.
 *
 * @param {Object} hint
 * @param {number} index — paneldeki satır indeksi (sahne nesnesi bu indeksle değil,
 *   REFERANSLA bulunur — bkz. sceneObjectForHint)
 * @param {{dismissed?: boolean}} [options]
 */
export function formatHintRow(hint, index, { dismissed = false } = {}) {
  const f = hintRowFields(hint);
  return `
    <div class="hint-row-wrap${dismissed ? ' is-dismissed' : ''}" data-hint-row="${index}">
      <button type="button" class="hint-row" data-hint-focus="${index}" title="${dismissed ? 'Kaldırıldı' : "3B'de bu ipucuna uç"}"${dismissed ? ' disabled' : ''}>
        <span class="hint-dot" style="background:${f.color}"></span>
        <span class="hint-label">${f.type}</span>
        <span class="hint-conf">${f.confidenceText}</span>
        <span class="hint-depth">${f.depthText}</span>
      </button>
      <button type="button" class="hint-dismiss" data-hint-dismiss="${index}" title="${dismissed ? 'Kaldırıldı' : 'Bu ipucunu sahneden kaldır'}" aria-label="İpucu ${index + 1} kaldır"${dismissed ? ' disabled' : ''}>✕</button>
    </div>`;
}

/**
 * İpucu listesi (düz, indeksli satırlar) + dürüst sayı satırı.
 *
 * @param {Array} hints
 * @param {{limit?:number, dismissed?:(index:number, hint:Object)=>boolean}} [options]
 *   `dismissed` yalnız GÖRÜNÜMÜ işaretler; sahneden kaldırma `removeHintFromScene` işidir.
 */
export function formatHintRows(hints = [], options = {}) {
  const { limit = HINT_LIST_LIMIT, dismissed = null } = options;
  const list = Array.isArray(hints) ? hints : [];
  if (!list.length) {
    return '<div class="hints-empty">Bu analizde çapraz doğrulama ipucu üretilmedi (image + CSV tespitleri çaprazlanmadı).</div>';
  }
  const isOut = typeof dismissed === 'function' ? dismissed : () => false;
  const shown = list.slice(0, Math.max(1, limit));
  const dismissedCount = list.filter((h, i) => isOut(i, h)).length;
  const rows = shown.map((h, i) => formatHintRow(h, i, { dismissed: isOut(i, h) }));
  const hidden = list.length - shown.length;
  return `
    <div class="hints-list">
      <div class="hints-count">${list.length} ipucu${dismissedCount > 0 ? ` · ${dismissedCount} kaldırıldı` : ''}</div>
      ${rows.join('')}
      ${hidden > 0 ? `<div class="hints-more">+${hidden} ipucu daha (ilk ${shown.length} gösterilir)</div>` : ''}
    </div>`;
}

/**
 * Sahnede bu ipucuna karşılık gelen TOP nesnesini bul.
 *
 * Eşleşme REFERANS iledir: `unifiedAnalysis` ipuçlarını çerçeveye taşırken
 * kopya üretir ve kopya `source` alanıyla kaynağını taşır. Sıraya/tahmine göre
 * eşleştirme yapılmaz — yanlış topa uçulmaz.
 *
 * @param {THREE.Scene} scene
 * @param {Object} hint — panelin gösterdiği ipucu nesnesi
 * @returns {THREE.Object3D|null}
 */
export function sceneObjectForHint(scene, hint) {
  const group = scene?.getObjectByName?.('hybridHints');
  if (!group || !hint) return null;
  let found = null;
  group.children.forEach((obj) => {
    if (found || !obj.userData?.hintMarker) return;
    const h = obj.userData.hint;
    if (h === hint || h?.source === hint) found = obj;
  });
  return found;
}

/**
 * Tek ipucunu sahneden kaldır (top + halka + derinlik çizgisi).
 *
 * Kaldırma OTURUMLUKTUR: yeni analiz ipuçlarını yeniden üretir. Sahneye
 * dokunmayan bir istek için sessizce "olmadı" denir (uydurma başarı yok).
 *
 * @returns {number} kaldırılan nesne sayısı (0 = bu ipucu sahnede yok)
 */
export function removeHintFromScene(scene, hint) {
  const group = scene?.getObjectByName?.('hybridHints');
  if (!group || !hint) return 0;
  const doomed = group.children.filter((obj) => {
    const h = obj.userData?.hint;
    return h === hint || h?.source === hint;
  });
  for (const obj of doomed) {
    group.remove(obj);
    obj.geometry?.dispose?.();
    const materials = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of materials) { mat.map?.dispose?.(); mat.dispose?.(); }
  }
  if (doomed.length > 0) invalidate();
  return doomed.length;
}

// ── İpucu Listesi (2D Panel) ──

/**
 * İpuçlarını HTML listesi olarak formatla.
 *
 * @param {Array} hints
 * @returns {string} HTML
 */
export function formatHintsList(hints) {
  if (!hints || hints.length === 0) {
    return '<div class="hints-empty">Henüz ipucu yok — çapraz doğrulama gerekli</div>';
  }

  const groups = {};
  for (const h of hints) {
    if (!groups[h.type]) groups[h.type] = [];
    groups[h.type].push(h);
  }

  const rows = [];
  for (const [type, items] of Object.entries(groups)) {
    const ht = HINT_TYPES[type] || HINT_TYPES.uncertain;
    const color = `#${ht.color.toString(16).padStart(6, '0')}`;

    rows.push(`<div class="hints-group">`);
    rows.push(`<div class="hints-group-title" style="color:${color}">${ht.label} (${items.length})</div>`);

    for (const h of items.slice(0, 10)) {
      rows.push(`
        <div class="hint-row" data-hint-x="${h.x}" data-hint-y="${h.y}" data-hint-depth="${h.depth}">
          <span class="hint-dot" style="background:${color}"></span>
          <span class="hint-label">${h.label}</span>
          <span class="hint-depth">${h.depth.toFixed(1)} m</span>
          <span class="hint-conf">${(h.confidence * 100).toFixed(0)}%</span>
        </div>
      `);
    }

    if (items.length > 10) {
      rows.push(`<div class="hints-more">+${items.length - 10} daha</div>`);
    }

    rows.push(`</div>`);
  }

  return `<div class="hints-list">${rows.join('')}</div>`;
}

// ── Rapor Entegrasyonu ──

/**
 * Çapraz doğrulama + ipucu durumunu tek raporda birleştir.
 *
 * @param {Object} crossValResult
 * @param {Array} hints
 * @returns {string} HTML
 */
export function generateCombinedReport(crossValResult, hints) {
  if (!crossValResult || !hints) return '';

  const consensusCount = hints.filter(h => h.type === 'consensus').length;
  const imageCount = hints.filter(h => h.type === 'imageStrong').length;
  const csvCount = hints.filter(h => h.type === 'csvStrong').length;
  const uncertainCount = hints.filter(h => h.type === 'uncertain').length;

  return `
    <div class="cv-combined-report">
      <div class="cvcr-header">
        <span class="cvcr-title">🔗 Hibrit Geri Besleme</span>
      </div>
      <div class="cvcr-stats">
        <div class="cvcr-stat">
          <span class="cvcr-dot" style="background:#9b5cf6"></span>
          <span class="cvcr-label">Konsensüs</span>
          <span class="cvcr-value">${consensusCount}</span>
        </div>
        <div class="cvcr-stat">
          <span class="cvcr-dot" style="background:#f59e0b"></span>
          <span class="cvcr-label">Image</span>
          <span class="cvcr-value">${imageCount}</span>
        </div>
        <div class="cvcr-stat">
          <span class="cvcr-dot" style="background:#3b82f6"></span>
          <span class="cvcr-label">CSV</span>
          <span class="cvcr-value">${csvCount}</span>
        </div>
        <div class="cvcr-stat">
          <span class="cvcr-dot" style="background:#6b7280"></span>
          <span class="cvcr-label">Belirsiz</span>
          <span class="cvcr-value">${uncertainCount}</span>
        </div>
      </div>
      <div class="cvcr-bar">
        <div class="cvcr-bar-fill consensus" style="width:${(consensusCount / Math.max(1, hints.length) * 100).toFixed(0)}%"></div>
        <div class="cvcr-bar-fill image" style="width:${(imageCount / Math.max(1, hints.length) * 100).toFixed(0)}%"></div>
        <div class="cvcr-bar-fill csv" style="width:${(csvCount / Math.max(1, hints.length) * 100).toFixed(0)}%"></div>
        <div class="cvcr-bar-fill uncertain" style="width:${(uncertainCount / Math.max(1, hints.length) * 100).toFixed(0)}%"></div>
      </div>
      <div class="cvcr-summary">
        ${consensusCount > 0 ? `✅ ${consensusCount} ipucu 3D haritaya eklendi` : ''}
        ${uncertainCount > 0 ? `⚠️ ${uncertainCount} belirsiz tespit — manuel kontrol gerekli` : ''}
      </div>
    </div>
  `;
}
