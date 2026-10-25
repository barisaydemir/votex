import { t, tPhrase } from "./index.js";

export function metalCueTitle(m, { short = false } = {}) {
  const cue = m.cueKind ?? m.cue_kind ?? "field";
  const morphology = metalMorphology(m);
  const host = m.hostKind ?? m.host_kind ?? "";
  const inside = !!(m.insideChamber ?? m.inside_chamber);
  const hosted =
    host === "shaft" ||
    host === "tomb" ||
    host === "tunnel" ||
    host === "room" ||
    inside;
  let cueName;
  if (morphology) {
    cueName = t(`metal.${morphology}`);
  } else if (cue === "metal") {
    cueName = t("metal.unverified");
  } else if (cue === "oxidation") {
    cueName = short ? t("metal.oxShort") : t("metal.ox");
  } else if (cue === "surface_exit") {
    cueName = hosted ? t("metal.inside") : t("metal.exit");
  } else {
    cueName = t("metal.field");
  }
  const hostBit =
    host === "shaft"
      ? t("metal.hostShaft")
      : host === "tomb"
        ? t("metal.hostTomb")
        : host === "tunnel"
          ? t("metal.hostTunnel")
          : host === "room"
            ? t("metal.hostRoom")
            : inside
              ? t("metal.hostStruct")
              : "";
  return `${cueName}${hostBit}`;
}

export function chamberKindLabel(kind) {
  if (kind === "shaft") return t("sc.shaft");
  if (kind === "tomb") return t("sc.tomb");
  return t("sc.room");
}

export function waterLabelOf(wtr) {
  return tPhrase(wtr?.geometry?.label || wtr?.geometry?.method || t("sc.possibleWater"));
}

/** Explicit analysis evidence only; legacy guesses cannot recover missing shape data. */
export function metalMorphology(m) {
  const reason = (m?.evidence?.reasons || []).find((r) => /^morphology:(compact|diffuse|core_halo)$/.test(r));
  return reason ? reason.slice("morphology:".length) : "";
}

export function isStrongMetalAnomaly(m) {
  const strength = Number(m?.fieldStrength ?? m?.field_strength ?? m?.intensity ?? 0);
  return strength >= 0.55 && (m?.cueKind ?? m?.cue_kind) === "metal";
}

/** Compatibility only: no image-derived guess verifies precious metal composition. */
export function isValuableMetal() {
  return false;
}
