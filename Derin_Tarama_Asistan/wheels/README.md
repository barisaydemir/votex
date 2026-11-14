# DTA çevrimdışı wheel deposu

Setup derlemesi bu klasördeki wheel'lerle, **internete çıkmadan** kurulum yapar
(`pip install --no-index --find-links wheels`). İçerik sabittir: aynı klasör +
aynı `requirements.txt` → aynı paket.

## Doldurma / yenileme (ağ gerekir, TEK sefer)

```bash
python -m pip download -r Derin_Tarama_Asistan/requirements.txt \
  -d Derin_Tarama_Asistan/wheels --only-binary=:all:
```

`requirements.txt` içindeki sürümler tam sabittir; bir paket yükseltilecekse
önce `requirements.txt` güncellenir, sonra bu komut koşulur ve klasördeki eski
wheel silinir. Klasör eksikse `build_single_setup.py` **durur** (sessizce
internete düşmez).

Wheel dosyaları repoya girmez (`.gitignore`); bu README izlenir.
