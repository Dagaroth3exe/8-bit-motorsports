"""Command-line LoRA/QLoRA fine-tuning runner.

Usage:
    .venv/bin/python train.py --dataset f1_dataset.jsonl --run-name f1_v1
    .venv/bin/python train.py --hf-dataset some/dataset --run-name my_run

    # several files mixed into one run (shuffled together)
    .venv/bin/python train.py --dataset odi_top30.jsonl f1_dataset.jsonl --run-name mixed

    # keep training an existing adapter instead of starting a new one
    .venv/bin/python train.py --from-adapter outputs/odi_top30_v2 --dataset odi_top30.jsonl --run-name odi_top30_v3
"""
import json
import argparse
import os

os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")

import torch
from datasets import concatenate_datasets, load_dataset
from peft import LoraConfig, PeftModel, get_peft_model, prepare_model_for_kbit_training
from transformers import (
    AutoModelForCausalLM,
    AutoTokenizer,
    BitsAndBytesConfig,
    Trainer,
    TrainingArguments,
)


def _load_one(source, text_field, from_hub=False):
    if from_hub:
        ds = load_dataset(source, split="train")
    else:
        ext = os.path.splitext(source)[1].lower()
        if ext == ".csv":
            ds = load_dataset("csv", data_files=source, split="train")
        elif ext in {".json", ".jsonl"}:
            ds = load_dataset("json", data_files=source, split="train")
        else:
            raise ValueError(f"Unsupported dataset file type: {ext} (use .csv, .json or .jsonl)")
    if text_field not in ds.column_names:
        raise ValueError(
            f"{source}: column '{text_field}' not found. Available columns: {ds.column_names}"
        )
    return ds.select_columns([text_field])


def load_training_dataset(paths, hf_dataset_id, text_field):
    """Load one or more files (or a Hub dataset) and merge them into one dataset."""
    if paths:
        parts = [_load_one(p, text_field) for p in paths]
        for p, part in zip(paths, parts):
            print(f"  {p}: {len(part)} examples")
        return concatenate_datasets(parts)
    if hf_dataset_id:
        return _load_one(hf_dataset_id, text_field, from_hub=True)
    raise ValueError("Provide either --dataset or --hf-dataset.")


def build_model_and_tokenizer(base_model, quantization, lora_r, lora_alpha, lora_dropout,
                              target_modules="all-linear", from_adapter=None):
    tokenizer = AutoTokenizer.from_pretrained(base_model)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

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

    model = AutoModelForCausalLM.from_pretrained(
        base_model,
        quantization_config=quant_config,
        dtype=None if quant_config is not None else compute_dtype,
        device_map="auto",
    )

    if quant_config is not None:
        model = prepare_model_for_kbit_training(model)

    if from_adapter:
        # Continue training the existing adapter: its rank/alpha/layers are kept.
        return PeftModel.from_pretrained(model, from_adapter, is_trainable=True), tokenizer

    lora_config = LoraConfig(
        r=int(lora_r),
        lora_alpha=int(lora_alpha),
        lora_dropout=float(lora_dropout),
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=target_modules,
    )
    model = get_peft_model(model, lora_config)
    return model, tokenizer


def find_answer_start(ids, marker):
    """Index just past the last occurrence of marker in ids, or None."""
    n = len(marker)
    for i in range(len(ids) - n, -1, -1):
        if ids[i:i + n] == marker:
            return i + n
    return None


def main():
    parser = argparse.ArgumentParser()
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--dataset", nargs="+",
                        help="One or more .jsonl/.json/.csv files; several are merged and shuffled together")
    source.add_argument("--hf-dataset", help="Hugging Face dataset id (uses the 'train' split)")
    parser.add_argument("--text-field", default="text")
    parser.add_argument("--base-model", default=None,
                        help="Default: Qwen/Qwen2.5-1.5B-Instruct, or the adapter's own base with --from-adapter")
    parser.add_argument("--from-adapter", default=None,
                        help="Existing adapter folder to keep training (LoRA r/alpha/layers come from it)")
    parser.add_argument("--quantization", choices=["none", "8-bit", "4-bit"], default="4-bit")
    parser.add_argument("--max-seq-len", type=int, default=512)
    parser.add_argument("--lora-r", type=int, default=8)
    parser.add_argument("--lora-alpha", type=int, default=16)
    parser.add_argument("--lora-dropout", type=float, default=0.05)
    parser.add_argument("--target-modules", default="all-linear",
                        help="'all-linear' (best for learning facts) or a comma list, e.g. q_proj,v_proj")
    parser.add_argument("--train-on-prompt", action="store_true",
                        help="Also compute loss on system/user tokens (default: assistant reply only)")
    parser.add_argument("--learning-rate", type=float, default=2e-4)
    parser.add_argument("--epochs", type=float, default=2)
    parser.add_argument("--batch-size", type=int, default=1)
    parser.add_argument("--grad-accum", type=int, default=8)
    parser.add_argument("--run-name", default="run")
    args = parser.parse_args()

    if args.from_adapter:
        with open(os.path.join(args.from_adapter, "adapter_config.json")) as f:
            adapter_base = json.load(f)["base_model_name_or_path"]
        if args.base_model and args.base_model != adapter_base:
            parser.error(f"--from-adapter was trained on {adapter_base}, not {args.base_model}")
        args.base_model = adapter_base
        out_dir_check = os.path.abspath(os.path.join("outputs", args.run_name))
        if out_dir_check == os.path.abspath(args.from_adapter):
            parser.error("--run-name must differ from --from-adapter so the old adapter is kept")
    args.base_model = args.base_model or "Qwen/Qwen2.5-1.5B-Instruct"

    print(f"Loading dataset from {', '.join(args.dataset) if args.dataset else args.hf_dataset}...")
    ds = load_training_dataset(args.dataset, args.hf_dataset, args.text_field)
    print(f"Dataset loaded: {len(ds)} examples.")

    print(f"Loading base model '{args.base_model}' ({args.quantization})"
          + (f" + continuing adapter {args.from_adapter}" if args.from_adapter else " + new LoRA adapter") + "...")
    model, tokenizer = build_model_and_tokenizer(
        args.base_model, args.quantization, args.lora_r, args.lora_alpha, args.lora_dropout,
        args.target_modules if args.target_modules == "all-linear" else args.target_modules.split(","),
        from_adapter=args.from_adapter,
    )

    trainable, total = 0, 0
    for _, p in model.named_parameters():
        total += p.numel()
        if p.requires_grad:
            trainable += p.numel()
    print(f"Trainable params: {trainable:,} / {total:,} ({100 * trainable / total:.2f}%)")

    # Token ids that open the assistant turn in a chat-templated example;
    # everything up to and including them is masked out of the loss.
    answer_marker = tokenizer("<|im_start|>assistant\n", add_special_tokens=False)["input_ids"]

    def tokenize_fn(batch):
        out = tokenizer(
            batch[args.text_field],
            truncation=True,
            max_length=args.max_seq_len,
            padding="max_length",
        )
        labels = []
        for ids, attn in zip(out["input_ids"], out["attention_mask"]):
            lab = [t if m == 1 else -100 for t, m in zip(ids, attn)]
            if not args.train_on_prompt:
                start = find_answer_start(ids, answer_marker)
                if start is not None:
                    lab[:start] = [-100] * start
            labels.append(lab)
        out["labels"] = labels
        return out

    print("Tokenizing...")
    tokenized = ds.map(tokenize_fn, batched=True, remove_columns=ds.column_names)

    out_dir = os.path.join("outputs", args.run_name)
    training_args = TrainingArguments(
        output_dir=out_dir,
        per_device_train_batch_size=args.batch_size,
        gradient_accumulation_steps=args.grad_accum,
        num_train_epochs=args.epochs,
        learning_rate=args.learning_rate,
        logging_steps=1,
        save_strategy="epoch",
        bf16=torch.cuda.is_bf16_supported(),
        fp16=torch.cuda.is_available() and not torch.cuda.is_bf16_supported(),
        report_to=["tensorboard"],  # logs go to outputs/<run-name>/runs/
        gradient_checkpointing=True,
    )

    trainer = Trainer(model=model, args=training_args, train_dataset=tokenized)
    trainer.train()

    model.save_pretrained(out_dir)
    tokenizer.save_pretrained(out_dir)
    print(f"Adapter saved to {out_dir}")


if __name__ == "__main__":
    main()
