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

## Çalıştırma

`main.py` her zaman proje venv'i ile çalıştırılmalı:

```bash
.venv_jarvis\Scripts\python.exe main.py
```

Düz `python main.py` kullanmayın: PATH'teki `python` Python 3.14 (`C:\Python314`) ve
pyaudio içermiyor. `main.py` bu durumda açıklayıcı bir mesajla çıkar (exit 1); venv yolunu
gösterir.
