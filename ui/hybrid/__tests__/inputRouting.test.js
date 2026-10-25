import { describe, it, expect } from 'vitest';
import {
  HYBRID_IMAGE_EXTENSIONS,
  HYBRID_DATA_EXTENSIONS,
  fileExtension,
  hybridFileKind,
  splitHybridInputs,
  hybridLoadNote,
} from '../inputRouting.js';

/**
 * HİBRİT birleşik girdi yönlendirmesi testleri.
 *
 * Kural: dosya HANGİ yükleyiciye gideceğini uzantı belirler — görüntü
 * (png/jpg/jpeg) panel görüntüsüne, veri (csv/dat/tsv/txt) CSV VERİ
 * sekmesinin kendi akışına. Tanınmayan uzantı sessizce yutulmaz.
 */
describe('inputRouting', () => {
  describe('fileExtension', () => {
    it('uzantıyı küçük harf ve noktasız verir', () => {
      expect(fileExtension('ELIC_.CSV')).toBe('csv');
      expect(fileExtension('olcum.dat')).toBe('dat');
      expect(fileExtension('  su sarnıcı.JPG ')).toBe('jpg');
      expect(fileExtension('uzantisiz')).toBe('');
      expect(fileExtension(null)).toBe('');
    });
  });

  describe('hybridFileKind', () => {
    it('görüntü ve veri uzantılarını ayırır', () => {
      expect(hybridFileKind('harita.png')).toBe('image');
      expect(hybridFileKind('harita.jpeg')).toBe('image');
      expect(hybridFileKind('noktalar.csv')).toBe('data');
      expect(hybridFileKind('noktalar.dat')).toBe('data');
      expect(hybridFileKind('noktalar.tsv')).toBe('data');
      expect(hybridFileKind('noktalar.txt')).toBe('data');
    });

    it('.dat kabul eder, exe/zip gibi tanınmayan uzantıları reddeder', () => {
      expect(HYBRID_DATA_EXTENSIONS).toContain('dat');
      expect(HYBRID_IMAGE_EXTENSIONS).toEqual(['png', 'jpg', 'jpeg']);
      expect(hybridFileKind('kurulum.exe')).toBe(null);
      expect(hybridFileKind('arsiv.zip')).toBe(null);
      expect(hybridFileKind('veri.xlsx')).toBe(null);
    });

    it('görüntü uzantıları uygulamanın geri kalanıyla aynıdır (bmp/webp yok)', () => {
      // `pick_image_file` filtresi + `io/files.js` isAllowedImage yalnız jpg/jpeg/png.
      expect(hybridFileKind('harita.bmp')).toBe(null);
      expect(hybridFileKind('harita.webp')).toBe(null);
    });

    it('nesne biçimli girdilerde de çalışır (File.name / fileName)', () => {
      expect(hybridFileKind({ name: 'a.csv' })).toBe('data');
      expect(hybridFileKind({ fileName: 'b.PNG' })).toBe('image');
    });
  });

  describe('splitHybridInputs', () => {
    it('görüntü + veri seçimini ayırır ve nesne kimliğini korur', () => {
      const img = { name: 'harita.jpg' };
      const csv = { name: 'noktalar.csv' };
      const dat = { name: 'noktalar.dat' };
      const bin = { name: 'veri.bin' };
      const { images, data, ignored } = splitHybridInputs([img, csv, dat, bin]);
      expect(images).toEqual([img]);
      expect(data).toEqual([csv, dat]);
      expect(ignored).toEqual([bin]);
    });

    it('aynı seçimde iki dosya türü birlikte döner', () => {
      const { images, data } = splitHybridInputs(['harita.png', 'olcum.dat']);
      expect(images).toEqual(['harita.png']);
      expect(data).toEqual(['olcum.dat']);
    });

    it('boş girdi ve adsız kayıtlar atlanır', () => {
      const { images, data, ignored } = splitHybridInputs([null, undefined, '', {}]);
      expect(images).toHaveLength(0);
      expect(data).toHaveLength(0);
      expect(ignored).toHaveLength(0);
      expect(splitHybridInputs().data).toHaveLength(0);
    });
  });

  describe('hybridLoadNote', () => {
    it('görüntü + veri birlikte yüklendiğinde ikisini de söyler', () => {
      expect(hybridLoadNote({ imageCount: 1, dataCount: 1, pointCount: 400 }))
        .toBe('📂 1 görüntü + 1 veri dosyası (400 nokta) yüklendi');
    });

    it('yalnız görüntüde eksik veriyi, yalnız veride eksik görüntüyü söyler', () => {
      expect(hybridLoadNote({ imageCount: 1 }))
        .toBe('📂 1 görüntü yüklendi — veri dosyası (.csv/.dat) seçilmedi');
      expect(hybridLoadNote({ dataCount: 1 }))
        .toBe('📂 1 veri dosyası yüklendi — analiz için görüntü de gerekli');
    });

    it('panelde zaten duran kaynağı "gerekli" diye bildirmez', () => {
      // Görüntü zaten yüklüyken yalnız veri eklemek "görüntü de gerekli" demez.
      expect(hybridLoadNote({ dataCount: 1, pointCount: 3, imageLoaded: true }))
        .toBe('📂 1 veri dosyası (3 nokta) yüklendi — görüntü zaten yüklü');
      expect(hybridLoadNote({ imageCount: 1, dataLoaded: true }))
        .toBe('📂 1 görüntü yüklendi — veri dosyası zaten yüklü');
    });

    it('ölçülmeyen nokta sayısını uydurmaz', () => {
      expect(hybridLoadNote({ dataCount: 1 })).not.toContain('0 nokta');
      expect(hybridLoadNote({ dataCount: 2, pointCount: 0 })).toBe('📂 2 veri dosyası yüklendi — analiz için görüntü de gerekli');
    });

    it('tanınmayan uzantıları adıyla bildirir', () => {
      const note = hybridLoadNote({ imageCount: 1, ignored: ['veri.bin'] });
      expect(note).toContain('1 dosya atlandı (uzantı tanınmadı: veri.bin)');
      expect(hybridLoadNote({ ignored: ['a.bin', 'b.zip', 'c.rar', 'd.7z'] }))
        .toContain('4 dosya atlandı (uzantı tanınmadı: a.bin, b.zip, c.rar…)');
    });

    it('hiç dosya tanınmadığında dürüst davranır', () => {
      expect(hybridLoadNote({ ignored: ['a.bin'] }))
        .toBe('📂 Tanınan dosya yok — görüntü (PNG/JPG) veya veri (.csv/.dat) seçin · 1 dosya atlandı (uzantı tanınmadı: a.bin)');
      expect(hybridLoadNote()).toBe('📂 Dosya seçilmedi');
    });
  });
});
