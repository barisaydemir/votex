import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src-tauri/src/commands/image_cmds.rs", import.meta.url), "utf8");
const picker = source.slice(source.indexOf("pub fn pick_image_file("));

describe("Görüntü dosya diyaloğu", () => {
  it("pick_file öncesinde dosya adını açıkça boş başlatır", () => {
    expect(picker).toMatch(/\.set_file_name\(""\)[\s\S]*?\.pick_file\(\)/);
  });
  it("görüntü filtresini ve iptal dönüşünü korur", () => {
    expect(picker).toContain('.add_filter("Görüntü (JPG, PNG)", &["jpg", "jpeg", "png"])');
    expect(picker).toMatch(/let Some\(path\) = path else\s*\{\s*return Ok\(None\);/);
  });
});
