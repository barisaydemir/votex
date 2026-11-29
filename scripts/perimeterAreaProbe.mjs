import { surveyEdges } from "../ui/live/surveyScan.js";
import { readFileSync } from "node:fs";

// Shoelace area of a closed polygon given ordered {x,y} vertices (m²).
export function shoelaceArea(points) {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

const path = process.argv[2] || "Derin_Tarama_Asistan/memory/survey_session.json";
const s = JSON.parse(readFileSync(path, "utf8"));
const walk = s.corners.map((c) => ({ x: c.x_m, y: c.y_m }));
const survey = { corners: s.corners.map((c) => ({ index: c.index, x: c.x_m, y: c.y_m })) };
const edges = surveyEdges(survey);
const rectangle = edges.en != null && edges.boy != null ? edges.en * edges.boy : null;

console.log(JSON.stringify({
  file: path,
  walkVertices: walk.length,
  perimeterWalkArea_m2: shoelaceArea(walk),
  rectangleArea_m2: rectangle,
  en_m: edges.en,
  boy_m: edges.boy,
}, null, 2));
