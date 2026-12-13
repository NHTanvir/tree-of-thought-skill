# How do I run tree-of-thought with Ollama?

Ollama serves an OpenAI-compatible API, so the CLI talks to it directly. No key is needed.

```bash
ollama pull qwen3
npx tree-of-thought-skill "design a retry strategy" \
  --base-url http://localhost:11434/v1 --model qwen3 --dry-run
npx tree-of-thought-skill "design a retry strategy" \
  --base-url http://localhost:11434/v1 --model qwen3
```

The same works for llama.cpp's server, LM Studio, vLLM or any other endpoint that implements `/v1/chat/completions`.

## Mixing local and hosted models

You can generate locally and judge with a hosted model, or the other way round:

```bash
OPENAI_API_KEY=... npx tree-of-thought-skill "name our new queue service" \
  --base-url http://localhost:11434/v1 --model qwen3 \
  --critic-model gpt-x --critic-base-url https://api.openai.com/v1
```

When `--critic-model` is set and `--critic-base-url` is not, the critic uses the provider's default URL instead of the generator's.

## Small models

Small local models sometimes break the JSON format. Each branch gets one repair request; if it still fails, the branch is dropped and the report lists it under Notes.
