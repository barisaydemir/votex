/**
 * segmentRotate.js — bölüt dönüşünün TEK yürütme yolu (küçük, testli).
 *
 * Panel (CANLI 3D) her analizden sonra `tick` çağırır. Burada üç kapı var:
 *   1. uçuşta dönüş varsa ikinci kez BAŞLATILMAZ (mutex sırayla işler; ikincisi
 *      boş bir bölüt açardı),
 *   2. kayıt açık değilse hiç karar verilmez,
 *   3. kararı `segmenter` verir (`live/segmentTrigger` — politika tek yerde).
 *
 * Bölüt dönüşü yalnız DOSYA katmanını döndürür: bu modül ızgaraya, deftere,
 * izlere veya seçime DOKUNMAZ. Aynı cismin yeni bölütte "yeni" sayılmaması
 * bu yüzden buradan değil, çağıranın durumu korumasından gelir — dönüş
 * sırasında hiçbir şey sıfırlanmaz.
 */

/**
 * @param {object} input
 * @param {{evaluate:(i:object)=>{rotate:boolean, reason?:string|null, trigger?:object|null, forced?:boolean}}} input.segmenter
 * @param {(arg:{reason:string, trigger:object|null}) => Promise<{ok?:boolean, text?:string}>} input.rotate
 * @param {() => ({active?:boolean}|null)} [input.record] — açık kayıt durumu
 * @param {() => number} [input.now]
 */
export function createSegmentRotator({ segmenter, rotate, record = () => null, now = () => Date.now() } = {}) {
  if (!segmenter || typeof segmenter.evaluate !== "function") {
    throw new Error("segmentRotator: segmenter gerekli");
  }
  if (typeof rotate !== "function") throw new Error("segmentRotator: rotate gerekli");
  let inFlight = false;

  return {
    /** Dönüş sürüyor mu (test/teşhis). */
    get inFlight() {
      return inFlight;
    },
    /**
     * @param {{detections?:Array}} [input]
     * @returns {Promise<{rotated:boolean, skipped?:string, ok?:boolean, text?:string,
     *   forced?:boolean, reason?:string|null, trigger?:object|null}>}
     */
    async tick({ detections = [] } = {}) {
      if (inFlight) return { rotated: false, skipped: "uçuşta" };
      if (record()?.active !== true) return { rotated: false, skipped: "kayıt açık değil" };
      const outcome = segmenter.evaluate({
        detections: Array.isArray(detections) ? detections : [],
        nowMs: now(),
      });
      if (!outcome?.rotate) {
        return {
          rotated: false,
          skipped: "tetik yok",
          forced: false,
          reason: null,
          trigger: null,
        };
      }
      const reason = outcome.reason || "bölüt dönüşü";
      const trigger = outcome.trigger ?? null;
      inFlight = true;
      try {
        const result = await rotate({ reason, trigger });
        return {
          rotated: true,
          ok: result?.ok !== false,
          text: String(result?.text ?? ""),
          forced: outcome.forced === true,
          reason,
          trigger,
        };
      } catch (e) {
        // HATA kayıt AÇIK kalır (bulgu yüzünden veri kaybı olmaz); panel not yazar.
        return {
          rotated: true,
          ok: false,
          text: e instanceof Error ? e.message : String(e),
          forced: outcome.forced === true,
          reason,
          trigger,
        };
      } finally {
        inFlight = false;
      }
    },
  };
}
