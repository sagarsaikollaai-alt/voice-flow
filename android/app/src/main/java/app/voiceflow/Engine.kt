package app.voiceflow

/** The offline engines in cpp/engine.cpp. Text travels as UTF-8 bytes. Handles are 0 when nothing is loaded. */
object Engine {
    init { System.loadLibrary("voiceflow") }
    external fun speechLoad(dir: ByteArray, english: Boolean, threads: Int): Long
    external fun speechRun(h: Long, samples: FloatArray, from: Int, to: Int, lead: Int, tail: Int): ByteArray
    external fun speechFree(h: Long)
    external fun translateLoad(dir: ByteArray, vocab: ByteArray, threads: Int): Long
    external fun translateRun(h: Long, text: ByteArray, tag: Int): ByteArray
    external fun translateFree(h: Long)
    external fun writerLoad(file: ByteArray, libs: ByteArray, threads: Int): Long
    external fun writerRun(h: Long, system: ByteArray, prompt: ByteArray, max: Int, budgetMs: Long): ByteArray
    external fun writerFree(h: Long)
}
