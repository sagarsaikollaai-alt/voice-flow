# Build one model that scores Hindi and Telugu over the whole phrase, commits to the better one, then writes only in it.
# One encoder pass, so choosing the language costs nothing extra.  usage: merge_languages.py hi.onnx te.onnx out.onnx
# Sources: indicconformer-hi.int8.onnx and indicconformer-te.int8.onnx from Docglasses-AI/indic-conformer-600m-sherpa-onnx-int8 on Hugging Face.
import sys, onnx, numpy as np
from onnx import numpy_helper as nh, helper as h
a, b, out = sys.argv[1:4]
get = lambda m: next(t for t in m.graph.initializer if t.name == 'lang_mask_add')
ma, mb = onnx.load(a), onnx.load(b)
assert all(p.raw_data == q.raw_data for p, q in zip(ma.graph.initializer, mb.graph.initializer) if p.name != 'lang_mask_add')
x, y = nh.to_array(get(ma)), nh.to_array(get(mb)); g = ma.graph; tm = get(ma); g.initializer.remove(tm)
g.initializer.extend([nh.from_array(x, 'mask_hi'), nh.from_array(y, 'mask_te')])
op = next(o.version for o in ma.opset_import if o.domain in ('', 'ai.onnx')); nodes = []
for l in ('hi', 'te'):
    nodes.append(h.make_node('Add', ['dec_logprobs', 'mask_' + l], ['lid_' + l]))
    if op >= 18:
        g.initializer.append(nh.from_array(np.array([2], np.int64), 'ax_' + l)); nodes.append(h.make_node('ReduceMax', ['lid_' + l, 'ax_' + l], ['best_' + l], keepdims=0))
    else: nodes.append(h.make_node('ReduceMax', ['lid_' + l], ['best_' + l], axes=[2], keepdims=0))
    nodes.append(h.make_node('ReduceMean', ['best_' + l], ['score_' + l], keepdims=0))
nodes += [h.make_node('Greater', ['score_te', 'score_hi'], ['is_te']), h.make_node('Where', ['is_te', 'lid_te', 'lid_hi'], ['masked_logits'])]
i = next(i for i, n in enumerate(g.node) if 'masked_logits' in n.output); g.node.remove(g.node[i])
for k, n in enumerate(nodes): g.node.insert(i + k, n)
onnx.checker.check_model(ma, full_check=False); onnx.save(ma, out); print('saved, opset', op)
