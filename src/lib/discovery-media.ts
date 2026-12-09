/** Public examples observed on OpenRouter Discover, 2026-09-21. Not inference availability. */
export type DiscoveryMedia = {
  id: string;
  name: string;
  src: string;
  voice?: string;
};
export const imageExamples: DiscoveryMedia[] = [
  {
    id: "google/gemini-3.1-flash-image",
    name: "Nano Banana 2",
    src: "https://model-assets.openrouter.ai/model-examples/google/gemini-3.1-flash-image-20260528/eb1b93d2-f9c1-4650-92ba-2b4b1d080c20/thumb-0.webp",
  },
  {
    id: "bytedance-seed/seedream-4.5",
    name: "Seedream 4.5",
    src: "https://model-assets.openrouter.ai/model-examples/bytedance-seed/seedream-4.5-20251203/d8cd2dd8-a6da-4b88-8033-4d530482f983/thumb-0.webp",
  },
  {
    id: "openai/gpt-image-2.5-sunburst",
    name: "GPT Image 2.5 Sunburst",
    src: "https://model-assets.openrouter.ai/model-examples/openai/gpt-image-2.5-sunburst-20260908/10aed8dc-7741-49aa-a62b-7527bb4280ea/thumb-0.webp",
  },
  {
    id: "black-forest-labs/flux.2-pro",
    name: "FLUX.2 Pro",
    src: "https://model-assets.openrouter.ai/model-examples/black-forest-labs/flux.2-pro/b97f6462-2311-44ca-b2fc-16fb10fc3bba/thumb-0.webp",
  },
  {
    id: "meta/muse-image",
    name: "Muse Image",
    src: "https://model-assets.openrouter.ai/model-examples/meta/muse-image-1.0-eval-20260824/a45b3b4c-28a1-4bcb-8b57-a90b79e45b36/thumb-0.webp",
  },
  {
    id: "x-ai/grok-imagine-image-2.0",
    name: "Grok Imagine Image 2.0",
    src: "https://model-assets.openrouter.ai/model-examples/x-ai/grok-imagine-image-2.0-20260811/f092cc2c-9cf2-4b44-8463-80a5574f4871/thumb-0.webp",
  },
  {
    id: "recraft/recraft-v4.1",
    name: "Recraft V4.1",
    src: "https://model-assets.openrouter.ai/model-examples/recraft/recraft-v4.1-20260514/74ec986c-7432-4daf-ab8d-1a5f797a7ceb/thumb-0.webp",
  },
  {
    id: "qwen/qwen-image-3-pro",
    name: "Qwen Image 3 Pro",
    src: "https://model-assets.openrouter.ai/model-examples/qwen/qwen-image-3-pro-20260805/35a61846-824d-49b7-aa38-f6b8104fd32f/thumb-0.webp",
  },
  {
    id: "sourceful/riverflow-v2.5-fast",
    name: "Riverflow V2.5 Fast",
    src: "https://model-assets.openrouter.ai/model-examples/sourceful/riverflow-v2.5-fast-20260605/9de35138-4f05-4895-9caf-7017aac98c13/thumb-0.webp",
  },
  {
    id: "microsoft/mai-image-2.5",
    name: "MAI-Image-2.5",
    src: "https://model-assets.openrouter.ai/model-examples/microsoft/mai-image-2.5/d74e1d36-4cfa-42cb-9381-abcad58703df/thumb-0.webp",
  },
  {
    id: "krea/krea-2-large",
    name: "Krea 2 Large",
    src: "https://model-assets.openrouter.ai/model-examples/krea/krea-2-large-20260720/3f77a785-77b6-4ccf-82ba-6eb758919cd0/thumb-0.webp",
  },
];
export const videoExamples: DiscoveryMedia[] = [
  {
    id: "bytedance/seedance-2.5",
    name: "Seedance 2.5",
    src: "https://model-assets.openrouter.ai/model-examples/bytedance/seedance-2.5-20260807/bd6114c8-ef63-47e2-9399-d89271243fe4/thumb-0.webp",
  },
  {
    id: "google/veo-3.1",
    name: "Veo 3.1",
    src: "https://model-assets.openrouter.ai/model-examples/google/veo-3.1-20260320/b38b5b13-a9f2-4492-a4c9-b0eee9393b0c/thumb-0.webp",
  },
  {
    id: "x-ai/grok-imagine-video-1.5",
    name: "Grok Imagine Video 1.5",
    src: "https://model-assets.openrouter.ai/model-examples/x-ai/grok-imagine-video-1.5-20260719/371b9844-98ed-47a6-8952-336c05bd687a/thumb-0.webp",
  },
  {
    id: "minimax/hailuo-3-max",
    name: "H3 Max",
    src: "https://model-assets.openrouter.ai/model-examples/minimax/hailuo-3-max-20260901/99711ffe-c10d-45a0-8ba4-0630dd476e40/thumb-0.webp",
  },
  {
    id: "kwaivgi/kling-v3.0-pro",
    name: "Kling Video v3.0 Pro",
    src: "https://model-assets.openrouter.ai/model-examples/kwaivgi/kling-v3.0-pro-20260429/a8d09fcd-6a84-45fb-8f7c-7f2dab42a41c/thumb-0.webp",
  },
  {
    id: "alibaba/happyhorse-1.1",
    name: "HappyHorse 1.1",
    src: "https://model-assets.openrouter.ai/model-examples/alibaba/happyhorse-1.1-20260624/60dfc0c2-cbd2-4ba3-a35d-1e2e70305d37/thumb-0.webp",
  },
  {
    id: "black-forest-labs/flux-3-video",
    name: "FLUX.3 Video",
    src: "https://model-assets.openrouter.ai/model-examples/black-forest-labs/flux-3-video-20260804/5f94f507-2544-44ba-bf13-0145642c2864/thumb-0.webp",
  },
  {
    id: "openai/sora-2-pro",
    name: "Sora 2 Pro",
    src: "https://model-assets.openrouter.ai/model-examples/openai/sora-2-pro-20260320/46974e67-b643-4001-96d6-a0ba60dc378b/thumb-0.webp",
  },
];
export const speechExamples: DiscoveryMedia[] = [
  {
    id: "google/gemini-3.1-flash-tts-preview",
    name: "Gemini 3.1 Flash TTS Preview",
    voice: "Orus",
    src: "https://model-assets.openrouter.ai/model-examples/google/gemini-3.1-flash-tts-preview/5fe16056-cacf-4fdf-a43d-540aaf068ef8/original-0.wav",
  },
  {
    id: "hexgrad/kokoro-82m",
    name: "Kokoro 82M",
    voice: "am_onyx",
    src: "https://model-assets.openrouter.ai/model-examples/hexgrad/kokoro-82m/894da9cb-a936-4d2c-87f1-d1034dff1ca4/original-0.mp3",
  },
  {
    id: "x-ai/grok-voice-tts-1.0",
    name: "Grok Voice TTS 1.0",
    voice: "ara",
    src: "https://model-assets.openrouter.ai/model-examples/x-ai/grok-voice-tts-1.0/8be2d612-2cc3-4d07-996f-0bc50e43f013/original-0.mp3",
  },
  {
    id: "qwen/qwen-audio-3.0-tts-flash",
    name: "Qwen-Audio-3.0-TTS Flash",
    voice: "loongjohn",
    src: "https://model-assets.openrouter.ai/model-examples/qwen/qwen-audio-3.0-tts-flash-20260723/125aa9af-98a0-4f06-b900-2513f2062f0e/original-0.mp3",
  },
  {
    id: "microsoft/mai-voice-2-flash",
    name: "MAI-Voice-2-Flash",
    voice: "en-US-Harper:MAI-Voice-2",
    src: "https://model-assets.openrouter.ai/model-examples/microsoft/mai-voice-2-flash-20260723/df19f214-90a2-4429-b9d7-d9cf2ee3659a/original-0.mp3",
  },
  {
    id: "deepgram/aura-2",
    name: "Aura-2",
    voice: "aura-2-callista-en",
    src: "https://model-assets.openrouter.ai/model-examples/deepgram/aura-2-20260716/5f79209b-f455-443e-be8f-9fc1ac6b4667/original-0.mp3",
  },
  {
    id: "mistralai/voxtral-mini-tts-2603",
    name: "Voxtral Mini TTS",
    voice: "en_paul_excited",
    src: "https://model-assets.openrouter.ai/model-examples/mistralai/voxtral-mini-tts-2603/790fe0db-4f12-4103-9e1c-89c6427369a7/original-0.mp3",
  },
  {
    id: "minimax/speech-2.8-hd",
    name: "Speech 2.8 HD",
    voice: "alloy",
    src: "https://model-assets.openrouter.ai/model-examples/minimax/speech-2.8-hd-20260716/82758d34-58ee-40cf-96ed-853481149e6d/original-0.mp3",
  },
  {
    id: "canopylabs/orpheus-3b-0.1-ft",
    name: "Orpheus 3B",
    voice: "leo",
    src: "https://model-assets.openrouter.ai/model-examples/canopylabs/orpheus-3b-0.1-ft/ab346079-6a86-41f1-8f09-0c65e7d9458c/original-0.mp3",
  },
  {
    id: "fish-audio/s2-pro",
    name: "S2 Pro",
    voice: "b347db033a6549378b48d00acb0d06cd",
    src: "https://model-assets.openrouter.ai/model-examples/fish-audio/s2-pro-20260729/209f9572-04c5-4dd5-9e4f-eb3267e6613e/original-0.mp3",
  },
  {
    id: "sesame/csm-1b",
    name: "CSM 1B",
    voice: "none",
    src: "https://model-assets.openrouter.ai/model-examples/sesame/csm-1b/097339a8-4187-4865-adfe-e11c855e04a8/original-0.mp3",
  },
];
