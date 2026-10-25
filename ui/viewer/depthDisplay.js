/** Display only: never changes geometry, calibration or computation coordinates. */
export function depthDisplayContext(source = {}) {
  if (source?.depthDisplaySource === "scene") return { scale: 1, source: "scene" };
  const sphere = source?.sphere;
  const candidate = source?.depthDisplayScale ?? source?.depth_display_scale
    ?? sphere?.scaleApplied ?? sphere?.scale_applied;
  const scale = Number(candidate);
  const valid = candidate != null && Number.isFinite(scale) && scale > 0;
  return {
    scale: valid ? scale : 1,
    source: valid ? "csv_raw" : "scene",
  };
}

export function depthUnitValue(value, source = {}) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return null;
  return Number(value) / depthDisplayContext(source).scale;
}

export function formatDepthUnit(value, source = {}, digits = 2) {
  const unitValue = depthUnitValue(value, source);
  return unitValue == null ? "—" : `${unitValue.toFixed(digits)} m`;
}

export function depthUnitNote(source = {}) {
  return depthDisplayContext(source).source === "csv_raw"
    ? "Derinlik: ham CSV ölçeğinden metre (0.4.188 fiziksel ölçüm)."
    : "Derinlik: sahne metre; fiziksel ölçüm (0.4.188 ölçeği).";
}
