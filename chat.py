"""Chat with the base model + a LoRA adapter to test what fine-tuning taught it.

Usage:
    .venv/bin/python chat.py --adapter outputs/f1_v1 --question "Who won the 2008 Monaco Grand Prix?"
    .venv/bin/python chat.py --adapter outputs/f1_v1          # interactive mode
"""
import argparse
import os

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import torch
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig


def load(base_model, adapter, quantization):
    tokenizer = AutoTokenizer.from_pretrained(base_model)
    compute_dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16

    quant_config = None
    if quantization == "4-bit":
        quant_config = BitsAndBytesConfig(
            load_in_4bit=True,
            bnb_4bit_quant_type="nf4",
            bnb_4bit_compute_dtype=compute_dtype,
            bnb_4bit_use_double_quant=True,
        )
    elif quantization == "8-bit":
        quant_config = BitsAndBytesConfig(load_in_8bit=True)

    base = AutoModelForCausalLM.from_pretrained(
        base_model,
        quantization_config=quant_config,
        dtype=None if quant_config is not None else compute_dtype,
        device_map="auto",
    )
    model = PeftModel.from_pretrained(base, adapter) if adapter else base
    model.eval()
    return model, tokenizer


def ask(model, tokenizer, question, max_new_tokens):
    messages = [{"role": "user", "content": question}]
    prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
    with torch.no_grad():
        out = model.generate(**inputs, max_new_tokens=max_new_tokens, do_sample=False)
    response = tokenizer.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)
    return response.strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--adapter", default=None, help="Path to a LoRA adapter folder; omit to test the base model only")
    parser.add_argument("--base-model", default="Qwen/Qwen2.5-1.5B-Instruct")
    parser.add_argument("--quantization", choices=["none", "8-bit", "4-bit"], default="4-bit")
    parser.add_argument("--question", default=None, help="Ask one question and exit; omit for interactive chat")
    parser.add_argument("--max-new-tokens", type=int, default=100)
    args = parser.parse_args()

    print(f"Loading {args.base_model}" + (f" + adapter {args.adapter}" if args.adapter else " (no adapter)") + "...")
    model, tokenizer = load(args.base_model, args.adapter, args.quantization)

    if args.question:
        print(ask(model, tokenizer, args.question, args.max_new_tokens))
        return

    print("Interactive mode. Type a question, or 'quit' to exit.")
    while True:
        q = input("\nYou: ").strip()
        if q.lower() in ("quit", "exit"):
            break
        if not q:
            continue
        print("Model:", ask(model, tokenizer, q, args.max_new_tokens))


if __name__ == "__main__":
    main()
