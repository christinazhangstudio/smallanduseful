package dev.lystic.fanyixia

import org.json.JSONObject

internal data class TranslationSession(
    val id: String,
    val title: String,
    val chinese: String,
    val english: String,
    val recordedAt: String
) {
    fun payload() = JSONObject().put("title", title).put("chinese", chinese).put("english", english)
        .put("recordedAt", recordedAt).put("transcriptionEngine", "sherpa-ncnn-zipformer-zh-14m").put("translationEngine", "ml-kit")
}
