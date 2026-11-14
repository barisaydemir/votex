fn main() {
    // ARAYÜZ GÖMÜLÜR: `dist` değişince Tauri varlıkları yeniden gömülmeli, yoksa
    // paket BAYAT arayüzle çıkar (0.4.554'te ölçüldü: tablet.html'e eklenen düğme
    // derlemede görünmedi çünkü cargo `dist`i izlemiyordu; paket boyutu/hash aynı
    // kaldı). Bu satırlar olmadan lite/main ikilisi sessizce eski sayfayı taşır.
    println!("cargo:rerun-if-changed=../dist");
    println!("cargo:rerun-if-changed=../dist-artemis");
    tauri_build::build()
}
