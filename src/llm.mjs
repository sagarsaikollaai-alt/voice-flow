// Local text model process: dictation cleanup and voice editing. Nothing leaves this PC.
import { getLlama, LlamaChatSession, QwenChatWrapper } from 'node-llama-cpp';
import prompts from './prompts.js';
const model = process.argv[2];
const { prompt: ask } = prompts;
let llama, ctx, seq, chain = Promise.resolve();
async function boot() {
  for (const gpu of [...(process.platform !== 'darwin' ? ['vulkan'] : process.arch === 'arm64' ? ['metal'] : []), false]) {
    try {
      llama = await getLlama({ gpu, build: 'never', logLevel: 'error' });
      const m = await llama.loadModel({ modelPath: model });
      ctx = await m.createContext({ contextSize: 4096 }); seq = ctx.getSequence();
      return gpu ? 'gpu' : 'cpu';
    } catch (e) { if (gpu === false) throw e; }
  }
}
const ready = boot();
ready.then(b => process.send({ ready: b }), e => process.send({ failed: String(e.message || e) }));
async function run({ kind, text, instruction, dictionary }) {
  await ready;
  const { system, prompt, max } = ask({ kind, text, instruction, dictionary });
  const s = new LlamaChatSession({ contextSequence: seq, systemPrompt: system, chatWrapper: new QwenChatWrapper({ variation: process.argv[3] || '3.5', thoughts: 'discourage' }), autoDisposeSequence: false });
  try { return (await s.prompt(prompt, { temperature: 0, maxTokens: max, budgets: { thoughtTokens: 0 } })).trim(); }
  finally { s.dispose(); }
}
process.on('message', m => { chain = chain.then(() => run(m)).then(r => process.send({ id: m.id, result: r }), e => process.send({ id: m.id, error: String(e.message || e) })); });
process.on('disconnect', () => process.exit(0));
