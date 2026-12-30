"""Monta hand_landmarker.task a partir do pacote oficial `mediapipe` (PyPI, 0.10.21).

Uso:  pip download mediapipe==0.10.21 --no-deps --only-binary=:all: --python-version 3.11
      unzip mediapipe-0.10.21-*.whl -d wheel
      python build_models.py wheel ../../public/models

Os pesos nao sao alterados.
"""
import os, struct, sys, zipfile

wheel, out = sys.argv[1], sys.argv[2]
M = os.path.join(wheel, 'mediapipe', 'modules')
read = lambda p: open(os.path.join(M, p), 'rb').read()



def bundle(name, files):
    """Zip sem compressao, com dados alinhados em 16 bytes (evita copias no TFLite)."""
    path = os.path.join(out, name)
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_STORED) as z:
        for n, data in files:
            zi = zipfile.ZipInfo(n, (1980, 1, 1, 0, 0, 0))
            pad = -(z.fp.tell() + 30 + len(n) + 4) % 16
            zi.extra = struct.pack('<HH', 0xD935, pad) + b'\0' * pad
            z.writestr(zi, data)
    print(name, os.path.getsize(path))


os.makedirs(out, exist_ok=True)
bundle('hand_landmarker.task', [('hand_detector.tflite', read('palm_detection/palm_detection_full.tflite')),
                                ('hand_landmarks_detector.tflite', read('hand_landmark/hand_landmark_full.tflite'))])
