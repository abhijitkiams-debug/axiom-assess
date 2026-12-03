# ADR-002: AI provider adapters — Anthropic SDK plus one OpenAI-compatible adapter

- Status: Accepted
- Date: 2026-12-03

## Context
HR wants to choose the AI provider: Claude, OpenAI, Gemini, Grok, DeepSeek, Kimi, or a self-hosted model. Today `src/lib/ai.ts` calls the Anthropic SDK directly. Each AI feature already has a non-AI fallback.

## Options Considered
1. One adapter per provider with each vendor SDK: best per-vendor features; seven dependencies to maintain.
2. Anthropic SDK (kept) plus one OpenAI-compatible adapter over plain `fetch` to `{baseUrl}/chat/completions`: OpenAI, Gemini (OpenAI-compatible endpoint), Grok, DeepSeek, Kimi and self-hosted servers (Ollama, vLLM, LM Studio) all accept this format. No new dependency.
3. A multi-provider library (e.g. LiteLLM proxy, Vercel AI SDK): broad coverage; a new runtime dependency or service.

## Decision
Option 2. `ai.ts` gets a small internal interface `complete({ system, prompt, maxTokens, json? })` with two implementations. Structured outputs (question drafts, difficulty ratings) ask for JSON and are validated with the existing Zod schemas on every provider; invalid items are dropped.

## Consequences
- Provider-specific features (e.g. Anthropic structured-output helper) are used only where the Anthropic adapter runs; other providers rely on JSON mode plus validation.
- A provider whose API is not OpenAI-compatible would need its own adapter.
