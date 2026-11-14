/**
 * buildUpRealGaps.fixture.js — 47 gerçek kayıttaki 10 boşluğun kompakt
 * maskeleri ve tespit kutuları. YALNIZ TEST VERİSİDİR.
 *
 * Kaynak: Votex kayıtları; her satır buildUpProbe ile AYNI üretim
 * zincirinden (points → grid → analyze → buildUp) çıkarıldı. Bu dosya
 * tespit sayacına, listeye veya rapora YAZILMAZ; testte yalnız reddetme
 * nedenlerini sabitlemek için okunur.
 *
 * maskRows: tespit kutusunun yerel düşük-hücre maskesi (# dolu).
 * reason: gerçek kayıttaki üretim kapısı gerekçesi.
 */

export const REAL_GAP_FIXTURES = Object.freeze([
  {
    "file": "cihaz-ble-20261110-125559-269.bin",
    "gap": 1,
    "gate": "low",
    "reason": "düşük hücre 4/12 < 6",
    "detection": {
      "type": "void",
      "x": 14.25,
      "z": 3.999999999999999,
      "y": -3.620881927298565,
      "widthM": 2,
      "lengthM": 4,
      "area": 4,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 238.75528021627832,
    "box": {
      "cx": 14.25,
      "cz": 3.999999999999999,
      "widthM": 2,
      "lengthM": 4,
      "x0": 13.25,
      "x1": 15.25,
      "z0": 1.9999999999999991,
      "z1": 5.999999999999999
    },
    "boxCells": 12,
    "lowCells": 4,
    "componentCells": 3,
    "maskRows": "... / .#. / .#. / .#. / ..."
  },
  {
    "file": "cihaz-ble-20261110-125559-269.bin",
    "gap": 2,
    "gate": "low",
    "reason": "düşük hücre 4/15 < 6",
    "detection": {
      "type": "void",
      "x": 13.999999999999996,
      "z": 8.499999999999996,
      "y": -3.621706876862831,
      "widthM": 2,
      "lengthM": 3,
      "area": 4,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 238.75528021627832,
    "box": {
      "cx": 13.999999999999996,
      "cz": 8.499999999999996,
      "widthM": 2,
      "lengthM": 3,
      "x0": 12.999999999999996,
      "x1": 14.999999999999996,
      "z0": 6.9999999999999964,
      "z1": 9.999999999999996
    },
    "boxCells": 15,
    "lowCells": 4,
    "componentCells": 4,
    "maskRows": ".... / .#.. / .##. / ..#. / ...."
  },
  {
    "file": "cihaz-ble-20261110-125559-269.bin",
    "gap": 3,
    "gate": "low",
    "reason": "düşük hücre 3/15 < 6",
    "detection": {
      "type": "void",
      "x": 7.833333333333332,
      "z": 11.5,
      "y": -3.6303934995832448,
      "widthM": 2,
      "lengthM": 3,
      "area": 3,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 238.75528021627832,
    "box": {
      "cx": 7.833333333333332,
      "cz": 11.5,
      "widthM": 2,
      "lengthM": 3,
      "x0": 6.833333333333332,
      "x1": 8.833333333333332,
      "z0": 10,
      "z1": 13
    },
    "boxCells": 15,
    "lowCells": 3,
    "componentCells": 2,
    "maskRows": "... / .#. / .#. / ..."
  },
  {
    "file": "cihaz-ble-20261109-161614-336.bin",
    "gap": 1,
    "gate": "low",
    "reason": "düşük hücre 3/15 < 6",
    "detection": {
      "type": "void",
      "x": -1.1666666666666674,
      "z": -12.5,
      "y": -3.6278479245280515,
      "widthM": 2,
      "lengthM": 3,
      "area": 3,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 187.77519148295636,
    "box": {
      "cx": -1.1666666666666674,
      "cz": -12.5,
      "widthM": 2,
      "lengthM": 3,
      "x0": -2.1666666666666674,
      "x1": -0.1666666666666674,
      "z0": -14,
      "z1": -11
    },
    "boxCells": 15,
    "lowCells": 3,
    "componentCells": 2,
    "maskRows": "... / .#. / .#. / ..."
  },
  {
    "file": "cihaz-ble-20261109-161614-336.bin",
    "gap": 2,
    "gate": "low",
    "reason": "düşük hücre 4/24 < 6",
    "detection": {
      "type": "void",
      "x": -5.75,
      "z": -2.999999999999999,
      "y": -3.629742818214363,
      "widthM": 3,
      "lengthM": 4,
      "area": 4,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 187.77519148295636,
    "box": {
      "cx": -5.75,
      "cz": -2.999999999999999,
      "widthM": 3,
      "lengthM": 4,
      "x0": -7.25,
      "x1": -4.25,
      "z0": -4.999999999999999,
      "z1": -0.9999999999999991
    },
    "boxCells": 24,
    "lowCells": 4,
    "componentCells": 2,
    "maskRows": "... / .#. / .#. / ..."
  },
  {
    "file": "cihaz-ble-20261109-161614-336.bin",
    "gap": 3,
    "gate": "low",
    "reason": "düşük hücre 3/15 < 6",
    "detection": {
      "type": "void",
      "x": -6.166666666666666,
      "z": 3.500000000000001,
      "y": -3.6351879439790213,
      "widthM": 2,
      "lengthM": 3,
      "area": 3,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 187.77519148295636,
    "box": {
      "cx": -6.166666666666666,
      "cz": 3.500000000000001,
      "widthM": 2,
      "lengthM": 3,
      "x0": -7.166666666666666,
      "x1": -5.166666666666666,
      "z0": 2.000000000000001,
      "z1": 5.000000000000001
    },
    "boxCells": 15,
    "lowCells": 3,
    "componentCells": 2,
    "maskRows": "... / .#. / .#. / ..."
  },
  {
    "file": "cihaz-ble-20261106-142525-104.bin",
    "gap": 1,
    "gate": "low",
    "reason": "düşük hücre 3/9 < 6",
    "detection": {
      "type": "void",
      "x": -2.1666666666666656,
      "z": -7.166666666666666,
      "y": -3.627276111885288,
      "widthM": 2,
      "lengthM": 2,
      "area": 3,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 241.9909569082222,
    "box": {
      "cx": -2.1666666666666656,
      "cz": -7.166666666666666,
      "widthM": 2,
      "lengthM": 2,
      "x0": -3.1666666666666656,
      "x1": -1.1666666666666656,
      "z0": -8.166666666666666,
      "z1": -6.166666666666666
    },
    "boxCells": 9,
    "lowCells": 3,
    "componentCells": 3,
    "maskRows": ".... / .##. / .#.. / ...."
  },
  {
    "file": "cihaz-ble-20261106-142525-104.bin",
    "gap": 2,
    "gate": "low",
    "reason": "düşük hücre 3/15 < 6",
    "detection": {
      "type": "void",
      "x": -8.5,
      "z": -5.5,
      "y": -3.6276486099867418,
      "widthM": 1,
      "lengthM": 3,
      "area": 3,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 241.9909569082222,
    "box": {
      "cx": -8.5,
      "cz": -5.5,
      "widthM": 1,
      "lengthM": 3,
      "x0": -9,
      "x1": -8,
      "z0": -7,
      "z1": -4
    },
    "boxCells": 15,
    "lowCells": 3,
    "componentCells": 3,
    "maskRows": "... / .#. / .#. / .#. / ..."
  },
  {
    "file": "cihaz-ble-20261104-143206-999.bin",
    "gap": 1,
    "gate": "low",
    "reason": "düşük hücre 3/15 < 6",
    "detection": {
      "type": "void",
      "x": -12.5,
      "z": 6.5,
      "y": -3.63554275987956,
      "widthM": 1,
      "lengthM": 3,
      "area": 3,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 241.90802871000557,
    "box": {
      "cx": -12.5,
      "cz": 6.5,
      "widthM": 1,
      "lengthM": 3,
      "x0": -13,
      "x1": -12,
      "z0": 5,
      "z1": 8
    },
    "boxCells": 15,
    "lowCells": 3,
    "componentCells": 3,
    "maskRows": "... / .#. / .#. / .#. / ..."
  },
  {
    "file": "cihaz-ble-20261104-132631-315.bin",
    "gap": 1,
    "gate": "hull",
    "reason": "dışbükey zarf 5 köşe",
    "detection": {
      "type": "void",
      "x": 2.75,
      "z": -11.3125,
      "y": -27.82390089470566,
      "widthM": 5,
      "lengthM": 7,
      "area": 16,
      "depthKnown": true
    },
    "frame": {
      "widthM": 30,
      "lengthM": 30
    },
    "gridRes": 30,
    "threshold": 49.28771138907507,
    "box": {
      "cx": 2.75,
      "cz": -11.3125,
      "widthM": 5,
      "lengthM": 7,
      "x0": 0.25,
      "x1": 5.25,
      "z0": -14.8125,
      "z1": -7.8125
    },
    "boxCells": 48,
    "lowCells": 18,
    "componentCells": 16,
    "maskRows": "....... / .....#. / .....#. / ..#.##. / ..####. / .####.. / ..##... / ..#.... / ......."
  }
]);
