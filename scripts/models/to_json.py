"""Converte os .task em JSON (pesos em base64) para o build com VITE_MODELS=json. Uso: python to_json.py pasta_models pasta_saida"""
import base64, json, os, sys, zipfile
for n in ("hand_landmarker", "face_landmarker"):
    with zipfile.ZipFile(os.path.join(sys.argv[1], n + ".task")) as z:
        data = [{"name": i.filename, "data": base64.b64encode(z.read(i)).decode()} for i in z.infolist()]
    json.dump(data, open(os.path.join(sys.argv[2], n + ".json"), "w"))
