"""Monta hand_landmarker.task e face_landmarker.task a partir do pacote oficial `mediapipe` (PyPI, 0.10.21).

Uso:  pip download mediapipe==0.10.21 --no-deps --only-binary=:all: --python-version 3.11
      unzip mediapipe-0.10.21-*.whl -d wheel && pip install "flatbuffers>=24"
      python build_models.py wheel ../../public/models

Os pesos nao sao alterados. No modelo facial, as seis saidas do modelo com atencao
(malha, labios, olhos, iris) sao unidas em um unico tensor 478x3 por CONCATENATION + GATHER,
seguindo o mapa oficial tensors_to_face_landmarks_with_attention.pbtxt, porque a versao atual do
MediaPipe Tasks espera uma unica saida de landmarks.
"""
import copy, importlib.util, os, re, struct, sys, zipfile
import flatbuffers
import numpy as np

wheel, out = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
M = os.path.join(wheel, 'mediapipe', 'modules')
spec = importlib.util.spec_from_file_location('schema', os.path.join(wheel, 'mediapipe/tasks/metadata/schema_py_generated.py'))
S = importlib.util.module_from_spec(spec); spec.loader.exec_module(S)
read = lambda p: open(os.path.join(M, p), 'rb').read()


def merged_face_model() -> bytes:
    m = S.ModelT.InitFromPackedBuf(read('face_landmark/face_landmark_with_attention.tflite'), 0)
    g = m.subgraphs[0]
    txt = re.sub(r'#.*', '', open(os.path.join(here, 'tensors_to_face_landmarks_with_attention.pbtxt')).read())
    maps = [[int(v) for v in re.findall(r'\d+', b)] for b in re.findall(r'indexes_mapping:\s*\[(.*?)\]', txt, re.S)]
    assert [len(x) for x in maps] == [468, 80, 71, 71, 5, 5], [len(x) for x in maps]
    outs = list(g.outputs)
    names = [g.tensors[i].name.decode() for i in outs]
    assert names[:6] == ['output_mesh_identity', 'output_lips', 'output_left_eye', 'output_right_eye', 'output_left_iris', 'output_right_iris']
    sizes = [1404, 160, 142, 142, 10, 10]
    base = np.cumsum([0] + sizes)
    idx = np.zeros((478, 3), np.int32)
    for k, mp in enumerate(maps):
        for j, lm in enumerate(mp):
            stride = 3 if k == 0 else 2
            idx[lm, 0] = base[k] + j * stride
            idx[lm, 1] = base[k] + j * stride + 1
            if k == 0: idx[lm, 2] = base[0] + j * 3 + 2
    # Profundidade da iris: a do canto do olho correspondente (o oficial usa a media do contorno).
    for lm in range(468, 473): idx[lm, 2] = 33 * 3 + 2
    for lm in range(473, 478): idx[lm, 2] = 263 * 3 + 2

    def opcode(code):
        o = S.OperatorCodeT(); o.builtinCode = code; o.deprecatedBuiltinCode = code; o.version = 1
        m.operatorCodes.append(o); return len(m.operatorCodes) - 1

    def tensor(name, shape, typ, data=None):
        b = S.BufferT(); b.data = None if data is None else np.frombuffer(data, np.uint8)
        m.buffers.append(b)
        t = S.TensorT(); t.name = name; t.shape = np.array(shape, np.int32); t.type = typ; t.buffer = len(m.buffers) - 1
        g.tensors.append(t); return len(g.tensors) - 1

    F, I = S.TensorType.FLOAT32, S.TensorType.INT32
    cat = tensor(b'all_landmark_parts', [1, 1, 1, int(base[-1])], F)
    ind = tensor(b'landmark_indices', [1434], I, idx.reshape(-1).astype('<i4').tobytes())
    res = tensor(b'landmarks_478', [1, 1, 1, 1434], F)
    op = S.OperatorT(); op.opcodeIndex = opcode(S.BuiltinOperator.CONCATENATION); op.inputs = outs[:6]; op.outputs = [cat]
    op.builtinOptionsType = S.BuiltinOptions.ConcatenationOptions; op.builtinOptions = S.ConcatenationOptionsT(); op.builtinOptions.axis = 3
    g.operators.append(op)
    op = S.OperatorT(); op.opcodeIndex = opcode(S.BuiltinOperator.GATHER); op.inputs = [cat, ind]; op.outputs = [res]
    op.builtinOptionsType = S.BuiltinOptions.GatherOptions; op.builtinOptions = S.GatherOptionsT(); op.builtinOptions.axis = 3
    g.operators.append(op)
    g.outputs = [res, outs[6]]
    m.signatureDefs = None
    # Metadados: mantem o primeiro tensor de saida (landmarks) e o ultimo (presenca do rosto).
    b = flatbuffers.Builder(4 << 20); b.Finish(m.Pack(b), file_identifier=b'TFL3')
    return bytes(b.Output())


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
bundle('face_landmarker.task', [('face_detector.tflite', read('face_detection/face_detection_short_range.tflite')),
                                ('face_landmarks_detector.tflite', merged_face_model())])
