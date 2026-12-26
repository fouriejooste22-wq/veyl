import { UserError, call } from './util.js';

const fail = (name, r, detail) => {
  if (r.status === 401 || r.status === 403) return new UserError(`${name} rejected the key. Check it in .env and restart.`, 502);
  if (r.status === 429) return new UserError(`${name} rate limit reached. Try again in a moment.`, 502);
  return new UserError(`${name} error ${r.status}${detail ? ': ' + String(detail).slice(0, 160) : ''}`, 502);
};

export class Groq {
  constructor(env) {
    this.key = env.GROQ_API_KEY; this.base = env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';
    this.chatModel = env.GROQ_CHAT_MODEL || 'openai/gpt-oss-120b'; this.sttModel = env.GROQ_STT_MODEL || 'whisper-large-v3-turbo';
  }
  need() { if (!this.key) throw new UserError('Add GROQ_API_KEY to .env and restart.', 503); }

  async transcribe(audio, type) {
    this.need();
    const ext = /mp4|m4a|aac/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([audio], { type }), `speech.${ext}`);
    form.append('model', this.sttModel);
    form.append('temperature', '0');
    const r = await call('Groq', this.base + '/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${this.key}` }, body: form });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail('Groq', r, j.error?.message);
    return (j.text || '').trim();
  }

  async chat(messages, tools) {
    this.need();
    const body = { model: this.chatModel, messages, tools, temperature: 0.4, max_completion_tokens: 1500 };
    if (this.chatModel.startsWith('openai/gpt-oss')) Object.assign(body, { reasoning_effort: 'low', include_reasoning: false });
    for (let attempt = 0; ; attempt++) {
      const r = await call('Groq', this.base + '/chat/completions', {
        method: 'POST', headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j.choices[0].message;
      if (j.error?.code === 'tool_use_failed' && attempt < 2) continue; // malformed tool call: generate again
      throw fail('Groq', r, j.error?.message);
    }
  }
}

export class Fish {
  constructor(env) {
    this.key = env.FISH_API_KEY; this.voice = env.FISH_MODEL_ID; this.base = env.FISH_BASE_URL || 'https://api.fish.audio';
    this.model = env.FISH_TTS_MODEL || 's3-pro';
  }
  get configured() { return !!(this.key && this.voice); }
  async speak(text) {
    if (!this.configured) throw new UserError('Add FISH_API_KEY and FISH_MODEL_ID to .env and restart.', 503);
    const r = await call('Fish Audio', this.base + '/v1/tts', {
      method: 'POST', headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json', model: this.model },
      body: JSON.stringify({ text, reference_id: this.voice, format: 'mp3', mp3_bitrate: 128, latency: 'balanced' }),
    });
    if (r.ok) return r.body;
    const j = await r.json().catch(() => ({}));
    if (r.status === 402 && this.model === 's3-pro') { this.model = 's3-pro-free'; return this.speak(text); } // no credit: same voice, free tier
    if (r.status === 402) throw new UserError('Your Fish Audio account has no credit left.', 502);
    throw fail('Fish Audio', r, j.message);
  }
}
