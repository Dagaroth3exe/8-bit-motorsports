import json, sys, re
sys.path.insert(0, ".")
from chat import load
import torch
adapter, data = sys.argv[1], sys.argv[2]
model, tok = load("Qwen/Qwen2.5-1.5B-Instruct", adapter, "4-bit")
tok.padding_side = "left"
pairs = []
for l in open(data):
    t = json.loads(l)["text"]
    q = t.split("<|im_start|>user\n")[1].split("<|im_end|>")[0]
    a = t.split("<|im_start|>assistant\n")[1].split("<|im_end|>")[0]
    pairs.append((q, a))
ok = 0; bad = []
for i in range(0, len(pairs), 32):
    chunk = pairs[i:i+32]
    prompts = [tok.apply_chat_template([{"role":"user","content":q}], tokenize=False, add_generation_prompt=True) for q,_ in chunk]
    enc = tok(prompts, return_tensors="pt", padding=True).to(model.device)
    with torch.no_grad():
        out = model.generate(**enc, max_new_tokens=60, do_sample=False)
    for (q,a), o in zip(chunk, out):
        r = tok.decode(o[enc["input_ids"].shape[1]:], skip_special_tokens=True).strip()
        if r == a: ok += 1
        else: bad.append((q, a, r))
print(f"exact match: {ok}/{len(pairs)}")
for q,a,r in bad[:12]: print(f"Q: {q}\n  want: {a}\n  got:  {r}")
for q,a,r in bad:
    if "Tendulkar's highest" in q: print("TENDULKAR:", r)
