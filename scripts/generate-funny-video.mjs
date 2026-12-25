#!/usr/bin/env node
/**
 * Generate a funny animated human video using the MuAPI service
 * (the same backend this repo's Video Studio uses).
 *
 * Usage:
 *   MUAPI_KEY=your-key node scripts/generate-funny-video.mjs [prompt]
 *
 * If no prompt is given, a random funny prompt is chosen automatically.
 */

const MUAPI_BASE = 'https://api.muapi.ai';

// Fun, whimsical prompts for animated human videos
const FUNNY_PROMPTS = [
  "A clumsy office worker tries to sit in a rolling chair but it slides away, causing a comedic chain reaction of falling objects on the desk, cartoon-style exaggerated expressions, bright lighting, 4K",
  "A person confidently walks into a glass door at an office building, their coffee flies everywhere in slow motion, exaggerated surprised facial expression, cinematic comedy style",
  "A dad attempting to do a TikTok dance in the living room, completely off-beat, the family cat watches in confusion, warm indoor lighting, funny and wholesome",
  "A chef dramatically flips a pancake way too high, it sticks to the ceiling, they look up with an exaggerated shocked expression, bright kitchen setting, comedy style",
  "A person sneezes so hard their wig flies off at a fancy dinner party, everyone at the table frozen in shock, dramatic lighting, comedic timing",
  "An excited grandma tries VR goggles for the first time, wildly swinging her arms and ducking from imaginary objects, living room chaos, heartwarming comedy",
  "A man walking his tiny chihuahua gets dragged through puddles when it spots a squirrel, exaggerated speed and splashing, sunny park setting, slapstick comedy",
  "A person in a job interview accidentally sits on a whoopee cushion, tries to maintain composure while the interviewer stares, awkward comedy, office setting",
];

// Available text-to-video models — endpoint is the actual API route.
// Sourced from packages/studio/src/models.js (the repo's canonical catalog).
const VIDEO_MODELS = [
  { id: 'seedance-lite-t2v', endpoint: 'seedance-lite-t2v', name: 'Seedance 1.0 Lite (fast & cheap)' },
  { id: 'seedance-pro-t2v', endpoint: 'seedance-pro-t2v', name: 'Seedance 1.0 Pro' },
  { id: 'seedance-v2.0-t2v', endpoint: 'seedance-v2.0-t2v', name: 'Seedance 2.0' },
  { id: 'wan2.1-text-to-video', endpoint: 'wan2.1-text-to-video', name: 'Wan 2.1' },
  { id: 'wan2.5-text-to-video', endpoint: 'wan2.5-text-to-video', name: 'Wan 2.5' },
  { id: 'veo3-fast-text-to-video', endpoint: 'veo3-fast-text-to-video', name: 'Veo 3 Fast (Google)' },
  { id: 'runway-text-to-video', endpoint: 'runway-text-to-video', name: 'Runway Gen-3' },
  { id: 'kling-v2.5-turbo-pro-t2v', endpoint: 'kling-v2.5-turbo-pro-t2v', name: 'Kling 2.5 Turbo Pro' },
  { id: 'kling-4.0-text-to-video', endpoint: 'kling-4.0-text-to-video', name: 'Kling 4.0' },
];

const wait = (ms) => new Promise(r => setTimeout(r, ms));

async function pollForResult(requestId, apiKey) {
  const url = `${MUAPI_BASE}/api/v1/predictions/${requestId}/result`;
  const maxAttempts = 180; // 6 minutes max

  for (let i = 1; i <= maxAttempts; i++) {
    await wait(2000);

    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
    });

    if (!res.ok) {
      if (res.status >= 500 && i < maxAttempts) continue;
      throw new Error(`Poll failed: ${res.status} ${await res.text()}`);
    }

    const data = await res.json();
    const status = (data.status || '').toLowerCase();

    if (['completed', 'succeeded', 'success'].includes(status)) {
      return data;
    }
    if (['failed', 'error', 'cancelled', 'canceled'].includes(status)) {
      throw new Error(`Generation failed: ${data.error?.message || data.message || 'Unknown error'}`);
    }

    if (i % 10 === 0) {
      console.log(`  ... still generating (attempt ${i}/${maxAttempts}, status: ${status || 'processing'})`);
    }
  }
  throw new Error('Generation timed out after 6 minutes');
}

async function generateVideo(apiKey, prompt, model) {
  console.log(`\n🎬 Model: ${model.name} (${model.id})`);
  console.log(`📝 Prompt: "${prompt}"\n`);

  const payload = {
    prompt,
    aspect_ratio: '16:9',
    duration: 5,
  };

  console.log('⏳ Submitting generation request...');
  const res = await fetch(`${MUAPI_BASE}/api/v1/${model.endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.text();
    if (res.status === 401 || res.status === 403) {
      throw new Error('Invalid or missing API key. Get one at https://muapi.ai');
    }
    if (res.status === 402) {
      throw new Error('Insufficient credits. Top up at https://muapi.ai');
    }
    throw new Error(`API error ${res.status}: ${err.slice(0, 200)}`);
  }

  const submitData = await res.json();
  const requestId = submitData.request_id || submitData.id;

  if (!requestId) {
    return submitData;
  }

  console.log(`✅ Request submitted (ID: ${requestId})`);
  console.log('⏳ Generating video — this usually takes 30s to 3 minutes...\n');

  const result = await pollForResult(requestId, apiKey);
  const videoUrl = result.outputs?.[0] || result.url || result.output?.url;

  return { ...result, url: videoUrl };
}

// --- Main ---
const apiKey = process.env.MUAPI_KEY;
if (!apiKey) {
  console.error(`
╔══════════════════════════════════════════════════════╗
║  MuAPI key required!                                 ║
║                                                      ║
║  1. Sign up free at https://muapi.ai                 ║
║  2. Get your API key from the dashboard              ║
║  3. Run:                                             ║
║     MUAPI_KEY=your-key node scripts/generate-funny-video.mjs ║
╚══════════════════════════════════════════════════════╝
  `);
  process.exit(1);
}

const userPrompt = process.argv.slice(2).join(' ');
const prompt = userPrompt || FUNNY_PROMPTS[Math.floor(Math.random() * FUNNY_PROMPTS.length)];
const model = VIDEO_MODELS[0]; // Default to Kling 2.0

console.log('🎭 Funny Human Video Generator');
console.log('═'.repeat(50));

try {
  const result = await generateVideo(apiKey, prompt, model);

  console.log('\n🎉 Video generated successfully!');
  console.log('═'.repeat(50));
  console.log(`🔗 Video URL: ${result.url}`);
  console.log('\nOpen the URL above to view/download your funny video.');

  if (result.outputs?.length > 1) {
    console.log('\nAll outputs:');
    result.outputs.forEach((url, i) => console.log(`  ${i + 1}. ${url}`));
  }
} catch (err) {
  console.error(`\n❌ Error: ${err.message}`);
  process.exit(1);
}
