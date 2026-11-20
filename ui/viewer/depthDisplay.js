/**
 * Display only: never changes geometry, calibration or computation coordinates.
 *
 * BİRİM SÖZCÜĞÜ de buradan gelir: `source.depthUnit === "frame"` ise derinlik
 * çerçeve birimidir (adım ızgarası — metre ölçümü yok) ve "m" YAZILMAZ.
 */
export function depthDisplayContext(source = {}) {
  const unitWord = source?.depthUnit === "frame" ? "birim" : "m";
  if (source?.depthDisplaySource === "scene") return { scale: 1, source: "scene", unitWord };
  const sphere = source?.sphere;
  const candidate = source?.depthDisplayScale ?? source?.depth_display_scale
    ?? sphere?.scaleApplied ?? sphere?.scale_applied;
  const scale = Number(candidate);
  const valid = candidate != null && Number.isFinite(scale) && scale > 0;
  return {
    scale: valid ? scale : 1,
    source: valid ? "csv_raw" : "scene",
    unitWord,
  };
}

export function depthUnitValue(value, source = {}) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return null;
  return Number(value) / depthDisplayContext(source).scale;
}

export function formatDepthUnit(value, source = {}, digits = 2) {
  const unitValue = depthUnitValue(value, source);
  const { unitWord } = depthDisplayContext(source);
  return unitValue == null ? "—" : `${unitValue.toFixed(digits)} ${unitWord}`;
}

export function depthUnitNote(source = {}) {
  return depthDisplayContext(source).source === "csv_raw"
    ? "Derinlik: ham CSV ölçeğinden metre (0.4.188 fiziksel ölçüm)."
    : "Derinlik: sahne metre; fiziksel ölçüm (0.4.188 ölçeği).";
}
