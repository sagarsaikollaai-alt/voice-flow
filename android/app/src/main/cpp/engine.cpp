// The three offline engines behind the phone app: speech to text, translation to English, and grammar.
#include <jni.h>
#include <android/log.h>
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <memory>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <vector>
#include "c-api.h"
#include "ggml-backend.h"
#include "llama.h"
#include "onnxruntime_cxx_api.h"

static void fail(JNIEnv *e, const std::string &m) { if (!e->ExceptionCheck()) e->ThrowNew(e->FindClass("java/lang/RuntimeException"), m.c_str()); }
static std::string str(JNIEnv *e, jbyteArray a) { std::string s(e->GetArrayLength(a), 0); e->GetByteArrayRegion(a, 0, (jsize) s.size(), (jbyte *) s.data()); return s; }
static jbyteArray bytes(JNIEnv *e, const std::string &s) { jbyteArray a = e->NewByteArray((jsize) s.size()); if (a) e->SetByteArrayRegion(a, 0, (jsize) s.size(), (const jbyte *) s.data()); return a; }
#define FN(ret, name) extern "C" JNIEXPORT ret JNICALL Java_app_voiceflow_Engine_##name

// ---- speech -----------------------------------------------------------------
FN(jlong, speechLoad)(JNIEnv *e, jobject, jbyteArray dirA, jboolean english, jint threads) {
  std::string d = str(e, dirA), en = d + "/encoder.int8.onnx", de = d + "/decoder.int8.onnx", jo = d + "/joiner.int8.onnx", mo = d + "/model.int8.onnx", to = d + "/tokens.txt";
  SherpaOnnxOfflineRecognizerConfig c; memset(&c, 0, sizeof c);
  c.feat_config.sample_rate = 16000; c.feat_config.feature_dim = 80; c.decoding_method = "greedy_search";
  auto &m = c.model_config; m.tokens = to.c_str(); m.num_threads = threads; m.provider = "cpu";
  if (english) { m.transducer.encoder = en.c_str(); m.transducer.decoder = de.c_str(); m.transducer.joiner = jo.c_str(); m.model_type = "nemo_transducer"; } else m.nemo_ctc.model = mo.c_str();
  auto *r = SherpaOnnxCreateOfflineRecognizer(&c); if (!r) { fail(e, "speech model did not load"); return 0; } return (jlong) r;
}
FN(void, speechFree)(JNIEnv *, jobject, jlong h) { SherpaOnnxDestroyOfflineRecognizer((const SherpaOnnxOfflineRecognizer *) h); }
// samples[from, to) with some silence around it. Returns the engine's own JSON: text, tokens, timestamps, ys_log_probs.
FN(jbyteArray, speechRun)(JNIEnv *e, jobject, jlong h, jfloatArray samples, jint from, jint to, jint lead, jint tail) {
  int n = std::max(0, to - from); std::vector<float> x(lead + n + tail, 0.f); if (n) e->GetFloatArrayRegion(samples, from, n, x.data() + lead); if (e->ExceptionCheck()) return nullptr;
  auto *r = (const SherpaOnnxOfflineRecognizer *) h; auto *s = SherpaOnnxCreateOfflineStream(r);
  SherpaOnnxAcceptWaveformOffline(s, 16000, x.data(), (int32_t) x.size()); SherpaOnnxDecodeOfflineStream(r, s);
  const char *j = SherpaOnnxGetOfflineStreamResultAsJson(s); std::string out = j ? j : "{}"; if (j) SherpaOnnxDestroyOfflineStreamResultJson(j); SherpaOnnxDestroyOfflineStream(s); return bytes(e, out);
}

// ---- translation (IndicTrans2) ------------------------------------------------
struct Vocab {
  std::vector<std::string> src, tgt; std::unordered_map<std::string, int> id; std::unordered_map<uint64_t, std::pair<int, int>> join; // pair -> rank, joined id
  static uint64_t key(int a, int b) { return (uint64_t) (uint32_t) a << 32 | (uint32_t) b; }
  explicit Vocab(const std::string &b) {
    size_t p = 0; auto need = [&](size_t n) { if (p + n > b.size()) throw std::runtime_error("vocabulary file is damaged"); };
    auto i32 = [&] { need(4); int32_t v; memcpy(&v, b.data() + p, 4); p += 4; return v; };
    auto table = [&](std::vector<std::string> &t) { t.resize(i32()); for (auto &s : t) { need(2); uint16_t n; memcpy(&n, b.data() + p, 2); p += 2; need(n); s.assign(b, p, n); p += n; } };
    table(src); for (int i = 0; i < (int) src.size(); i++) if (!src[i].empty()) id[src[i]] = i;
    int n = i32(); join.reserve(n); for (int i = 0; i < n; i++) { int x = i32(), y = i32(), z = i32(); join.emplace(key(x, y), std::make_pair(i, z)); } table(tgt);
  }
  // text: words separated by single spaces, already in Hindi letters.
  std::vector<int64_t> encode(const std::string &text, int tag, int english, int limit) const {
    std::vector<int64_t> out{tag, english}; auto add = [&](int t) { if (t < 0 || t >= limit) t = 3; if (t != 3 || out.back() != 3) out.push_back(t); };
    size_t i = 0; while (i < text.size()) {
      size_t j = text.find(' ', i); if (j == std::string::npos) j = text.size(); std::string w = "\xE2\x96\x81" + text.substr(i, j - i); i = j + 1; if (w.size() == 3) continue;
      std::vector<int> t; for (size_t k = 0; k < w.size();) { unsigned char c = w[k]; size_t l = c < 0x80 ? 1 : c < 0xE0 ? 2 : c < 0xF0 ? 3 : 4; auto it = id.find(w.substr(k, l)); t.push_back(it == id.end() ? -1 : it->second); k += l; }
      for (;;) { int best = INT32_MAX, at = -1, to = 0; for (int k = 0; k + 1 < (int) t.size(); k++) { if (t[k] < 0 || t[k + 1] < 0) continue; auto it = join.find(key(t[k], t[k + 1])); if (it != join.end() && it->second.first < best) { best = it->second.first; at = k; to = it->second.second; } } if (at < 0) break; t[at] = to; t.erase(t.begin() + at + 1); }
      for (int x : t) add(x);
    }
    out.push_back(2); return out;
  }
};
static Ort::Env &ortEnv() { static Ort::Env v(ORT_LOGGING_LEVEL_ERROR, "voiceflow"); return v; }
struct Net {
  Ort::Session s; std::vector<std::string> in, out; std::vector<const char *> inP, outP;
  Net(const std::string &f, const Ort::SessionOptions &o) : s(ortEnv(), f.c_str(), o) {
    Ort::AllocatorWithDefaultOptions a; for (size_t i = 0; i < s.GetInputCount(); i++) in.emplace_back(s.GetInputNameAllocated(i, a).get()); for (size_t i = 0; i < s.GetOutputCount(); i++) out.emplace_back(s.GetOutputNameAllocated(i, a).get());
    for (auto &x : in) inP.push_back(x.c_str()); for (auto &x : out) outP.push_back(x.c_str());
  }
};
struct Translator { std::unique_ptr<Vocab> v; std::unique_ptr<Net> enc, dec, past; };
FN(jlong, translateLoad)(JNIEnv *e, jobject, jbyteArray dirA, jbyteArray vocab, jint threads) {
  try {
    std::string d = str(e, dirA); Ort::SessionOptions o; o.SetIntraOpNumThreads(threads); o.SetInterOpNumThreads(1); o.DisableCpuMemArena(); auto t = std::make_unique<Translator>();
    t->v = std::make_unique<Vocab>(str(e, vocab)); t->enc = std::make_unique<Net>(d + "/encoder_model.onnx", o); t->dec = std::make_unique<Net>(d + "/decoder_model.onnx", o); t->past = std::make_unique<Net>(d + "/decoder_with_past_model.onnx", o); return (jlong) t.release();
  } catch (const std::exception &x) { fail(e, x.what()); return 0; }
}
FN(void, translateFree)(JNIEnv *, jobject, jlong h) { delete (Translator *) h; }
FN(jbyteArray, translateRun)(JNIEnv *e, jobject, jlong h, jbyteArray textA, jint tag) {
  try {
    auto &t = *(Translator *) h; auto ids = t.v->encode(str(e, textA), tag, 4, 122706); std::vector<int64_t> ones(ids.size(), 1), shape{1, (int64_t) ids.size()};
    auto mem = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault); auto big = [&](std::vector<int64_t> &x, std::vector<int64_t> &s) { return Ort::Value::CreateTensor<int64_t>(mem, x.data(), x.size(), s.data(), s.size()); };
    std::vector<Ort::Value> f; for (auto &n : t.enc->in) f.push_back(n == "input_ids" ? big(ids, shape) : big(ones, shape));
    auto hid = t.enc->s.Run({}, t.enc->inP.data(), f.data(), f.size(), t.enc->outP.data(), 1);
    std::vector<Ort::Value> kv; std::vector<int64_t> cur{2}, one{1, 1}; std::string out; size_t maxN = std::min<size_t>(240, ids.size() * 3 + 12);
    for (size_t k = 0; k < maxN; k++) {
      Net &m = k ? *t.past : *t.dec; std::vector<Ort::Value> in;
      for (auto &n : m.in) {
        if (n == "input_ids") in.push_back(big(cur, one)); else if (n == "encoder_attention_mask") in.push_back(big(ones, shape)); else if (n == "encoder_hidden_states") in.push_back(std::move(hid[0]));
        else { std::string want = "present" + n.substr(strlen("past_key_values")); auto it = std::find(m.out.begin(), m.out.end(), want); if (it == m.out.end()) throw std::runtime_error("unexpected input " + n); in.push_back(std::move(kv[it - m.out.begin()])); }
      }
      kv = m.s.Run({}, m.inP.data(), in.data(), in.size(), m.outP.data(), m.outP.size());
      auto sh = kv[0].GetTensorTypeAndShapeInfo().GetShape(); const float *p = kv[0].GetTensorData<float>() + (sh[1] - 1) * sh[2]; int64_t id = std::max_element(p, p + sh[2]) - p; if (id == 2) break; if (id > 3 && id < (int64_t) t.v->tgt.size()) out += t.v->tgt[id]; cur[0] = id;
    }
    std::string clean; for (size_t i = 0; i < out.size();) if (out.compare(i, 3, "\xE2\x96\x81") == 0) { clean += ' '; i += 3; } else clean += out[i++]; return bytes(e, clean);
  } catch (const std::exception &x) { fail(e, x.what()); return nullptr; }
}

// ---- grammar (Qwen) -----------------------------------------------------------
struct Writer { llama_model *m = nullptr; llama_context *c = nullptr; std::string system; std::vector<uint8_t> state; int past = 0; ~Writer() { if (c) llama_free(c); if (m) llama_model_free(m); } };
static std::vector<llama_token> tokens(const llama_vocab *v, const std::string &s) { int n = -llama_tokenize(v, s.data(), (int) s.size(), nullptr, 0, false, true); std::vector<llama_token> t(std::max(0, n)); llama_tokenize(v, s.data(), (int) s.size(), t.data(), n, false, true); return t; }
static void feed(Writer &w, std::vector<llama_token> &t) { for (size_t i = 0; i < t.size(); i += 256) { int n = (int) std::min<size_t>(256, t.size() - i); if (llama_decode(w.c, llama_batch_get_one(t.data() + i, n))) throw std::runtime_error("text model failed"); w.past += n; } }
FN(jlong, writerLoad)(JNIEnv *e, jobject, jbyteArray fileA, jbyteArray libA, jint threads) {
  static bool once = [&] { llama_log_set([](ggml_log_level l, const char *t, void *) { if (l >= GGML_LOG_LEVEL_ERROR) __android_log_write(ANDROID_LOG_ERROR, "voiceflow", t); }, nullptr); ggml_backend_load_all_from_path(str(e, libA).c_str()); llama_backend_init(); return true; }(); (void) once;
  auto w = std::make_unique<Writer>(); auto mp = llama_model_default_params(); mp.n_gpu_layers = 0; w->m = llama_model_load_from_file(str(e, fileA).c_str(), mp); if (!w->m) { fail(e, "text model did not load"); return 0; }
  auto cp = llama_context_default_params(); cp.n_ctx = 2048; cp.n_batch = 256; cp.n_ubatch = 256; cp.n_threads = threads; cp.n_threads_batch = threads; w->c = llama_init_from_model(w->m, cp); if (!w->c) { fail(e, "text model did not start"); return 0; } return (jlong) w.release();
}
FN(void, writerFree)(JNIEnv *, jobject, jlong h) { delete (Writer *) h; }
FN(jbyteArray, writerRun)(JNIEnv *e, jobject, jlong h, jbyteArray systemA, jbyteArray promptA, jint max, jlong budgetMs) {
  try {
    auto &w = *(Writer *) h; const llama_vocab *v = llama_model_get_vocab(w.m); std::string sys = str(e, systemA); auto mem = llama_get_memory(w.c); int64_t end = ggml_time_ms() + budgetMs;
    // The instructions are the same every time, so their state is kept.
    llama_memory_clear(mem, true); w.past = 0;
    if (sys != w.system) { auto t = tokens(v, "<|im_start|>system\n" + sys + "<|im_end|>\n"); feed(w, t); llama_synchronize(w.c); w.state.resize(llama_state_seq_get_size(w.c, 0)); w.state.resize(llama_state_seq_get_data(w.c, w.state.data(), w.state.size(), 0)); w.system = sys; }
    else if (!llama_state_seq_set_data(w.c, w.state.data(), w.state.size(), 0)) { w.system.clear(); throw std::runtime_error("text model state"); }
    auto t = tokens(v, "<|im_start|>user\n" + str(e, promptA) + "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"); if (t.size() + max > 1700) throw std::runtime_error("text too long"); feed(w, t);
    std::string out; int n = llama_vocab_n_tokens(v);
    for (int i = 0; i < max; i++) {
      const float *p = llama_get_logits_ith(w.c, -1); llama_token id = (llama_token) (std::max_element(p, p + n) - p); if (llama_vocab_is_eog(v, id)) return bytes(e, out);
      char b[256]; int k = llama_token_to_piece(v, id, b, sizeof b, 0, false); if (k > 0) out.append(b, k); if (ggml_time_ms() > end) throw std::runtime_error("too slow on this phone"); std::vector<llama_token> one{id}; feed(w, one);
    }
    return bytes(e, out);
  } catch (const std::exception &x) { fail(e, x.what()); return nullptr; }
}
