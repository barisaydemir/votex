/**
 * liveListNav.test.js — CANLI 3D analiz listesinin klavye kuralı (DOM'suz).
 *
 * Ölçülen iddialar:
 *  - Ok/Home/End imleci taşır, sınırda SARMAZ (son satırda ArrowDown yerinde).
 *  - Enter/Boşluk seçim tuşudur; harf/başka tuş hiçbir şey yapmaz.
 *  - Roving tabindex: listede tek satır Tab durağıdır (imleç yokken ilk satır).
 *  - İmleç satır sayısından büyükse kırpılır (yeni analizde taşma olmaz).
 */
import { describe, it, expect } from "vitest";
import {
  LIST_PAGE_ROWS,
  clampListCursor,
  listActivationKey,
  listNavigateKey,
  listTabIndex,
} from "../liveListNav.js";

describe("listNavigateKey", () => {
  it("ok tuşları imleci bir satır kaydırır, sınırda durur", () => {
    expect(listNavigateKey("ArrowDown", 0, 3)).toBe(1);
    expect(listNavigateKey("ArrowUp", 2, 3)).toBe(1);
    expect(listNavigateKey("ArrowDown", 2, 3)).toBe(2); // sarma yok
    expect(listNavigateKey("ArrowUp", 0, 3)).toBe(0);
    expect(listNavigateKey("ArrowRight", 0, 3)).toBe(1);
    expect(listNavigateKey("ArrowLeft", 2, 3)).toBe(1);
  });

  it("Home/End başa ve sona gider", () => {
    expect(listNavigateKey("Home", 2, 9)).toBe(0);
    expect(listNavigateKey("End", 1, 9)).toBe(8);
  });

  it("PageDown/PageUp on satır atlar", () => {
    expect(LIST_PAGE_ROWS).toBe(10);
    expect(listNavigateKey("PageDown", 0, 25)).toBe(10);
    expect(listNavigateKey("PageDown", 7, 25)).toBe(17);
    expect(listNavigateKey("PageUp", 17, 25)).toBe(7);
    expect(listNavigateKey("PageUp", 4, 25)).toBe(0);
  });

  it("PageDown listeyi aşmaz, PageUp başa yapışır (kısa liste dahil)", () => {
    expect(listNavigateKey("PageDown", 20, 25)).toBe(24); // son satır
    expect(listNavigateKey("PageDown", 1, 3)).toBe(2);
    expect(listNavigateKey("PageDown", 2, 3)).toBe(2);
    expect(listNavigateKey("PageUp", 1, 3)).toBe(0);
  });

  it("boş liste ve gezinmeyen tuş null döner", () => {
    expect(listNavigateKey("ArrowDown", 0, 0)).toBeNull();
    expect(listNavigateKey("ArrowDown", 0, Number.NaN)).toBeNull();
    expect(listNavigateKey("Enter", 0, 3)).toBeNull();
    expect(listNavigateKey("a", 0, 3)).toBeNull();
  });

  it("bozuk imleç kırpılarak kullanılır", () => {
    expect(listNavigateKey("ArrowUp", 99, 3)).toBe(1);
    expect(listNavigateKey("ArrowDown", -5, 3)).toBe(1);
    expect(listNavigateKey("ArrowDown", null, 3)).toBe(1);
  });
});

describe("listActivationKey", () => {
  it("Enter ve Boşluk seçer, harf seçmez", () => {
    expect(listActivationKey("Enter")).toBe(true);
    expect(listActivationKey(" ")).toBe(true);
    expect(listActivationKey("Spacebar")).toBe(true);
    expect(listActivationKey("a")).toBe(false);
    expect(listActivationKey("Tab")).toBe(false);
    expect(listActivationKey(undefined)).toBe(false);
  });
});

describe("listTabIndex", () => {
  it("imleç yokken ilk satır tek Tab durağıdır", () => {
    expect(listTabIndex(0, null)).toBe(0);
    expect(listTabIndex(1, null)).toBe(-1);
  });

  it("imleç varken yalnız o satır Tab durağıdır", () => {
    expect(listTabIndex(2, 2)).toBe(0);
    expect(listTabIndex(0, 2)).toBe(-1);
    expect(listTabIndex(5, 2)).toBe(-1);
  });
});

describe("clampListCursor", () => {
  it("satır sayısı küçülünce imleç kırpılır, liste boşsa null", () => {
    expect(clampListCursor(7, 3)).toBe(2);
    expect(clampListCursor(-2, 3)).toBe(0);
    expect(clampListCursor(1, 3)).toBe(1);
    expect(clampListCursor(1, 0)).toBeNull();
  });

  it("imleç yoksa yok kalır (Tab ilk satırdan başlar)", () => {
    expect(clampListCursor(null, 3)).toBeNull();
    expect(clampListCursor(undefined, 3)).toBeNull();
  });
});
