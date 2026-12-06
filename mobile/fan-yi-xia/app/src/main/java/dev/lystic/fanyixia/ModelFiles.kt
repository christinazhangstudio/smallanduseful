package dev.lystic.fanyixia

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.URL
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

internal object MandarinNative {
    init { System.loadLibrary("fanyixia") }
    external fun transcribe(modelPath: String, samples: FloatArray, count: Int): ByteArray
}

internal class ModelFiles(context: Context) {
    private val storage = context.noBackupFilesDir
    val model = File(storage, "sherpa-ncnn-zipformer-zh-14m")

    private data class ModelFile(val name: String, val size: Long, val sha256: String)

    // Chinese-only WenetSpeech streaming Zipformer; immutable Hugging Face revision.
    // Bin hashes are Git-LFS SHA-256; graph/token hashes are of the actual file bytes.
    private val revision = "caf018c3b4ab7fabb313cbf89066283d38324682"
    private val repository = "marcoyang/sherpa-ncnn-streaming-zipformer-zh-14M-2023-02-23"
    private val files = listOf(
        ModelFile("decoder_jit_trace-pnnx.ncnn.bin", 3548808L,
            "efe0670c3303ddb5988885b9004c0dc7df1a7c77dad0aad4ee2bc00b904fe4fd"),
        ModelFile("decoder_jit_trace-pnnx.ncnn.param", 438L,
            "2e72cd5dfd2299150b3e7389c5a97ecd8dee6f937e77162294646ae3d91c0b17"),
        ModelFile("encoder_jit_trace-pnnx.ncnn.bin", 17353204L,
            "ab6627f0bad28738e3a4a7ea0c6dbb7c231f18e1f16c7454465dae22557eb6ce"),
        ModelFile("encoder_jit_trace-pnnx.ncnn.param", 131638L,
            "461946e4d609c50ad56e05997e8b0574b85c5a054c97078f9774ba2f288d1515"),
        ModelFile("joiner_jit_trace-pnnx.ncnn.bin", 3875600L,
            "837f13b40a01ff8af10bbe33d32fb0273d46f7470ac9fc6e242980c80d8d86dc"),
        ModelFile("joiner_jit_trace-pnnx.ncnn.param", 489L,
            "8f01409278f72e8ab5c5fe3c94ffe1c7c533ceaa25965887cb56bb9314b2b8ea"),
        ModelFile("tokens.txt", 48697L,
            "8b294db9045d6e5f94647f4c1eec1af4da143a75053c399611444b378ff966ac")
    )
    private val totalSize = files.sumOf { it.size } // 24,958,874 bytes.

    fun verified(): Boolean = model.isDirectory && files.all(::verifiedFile)

    private fun verifiedFile(spec: ModelFile): Boolean {
        val file = File(model, spec.name)
        if (!file.isFile || file.length() != spec.size) return false
        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().buffered().use { input ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    digest.update(buffer, 0, read)
                }
            }
            digest.digest().toHex() == spec.sha256
        } catch (_: IOException) {
            false
        }
    }

    fun prepare(progress: (Int) -> Unit) {
        check(model.isDirectory || model.mkdirs()) { "Cannot create the Mandarin model directory." }
        var completed = 0L
        var lastPercent = -1
        fun report(bytes: Long) {
            // Completion is reported only after all files have been verified/promoted.
            val percent = (bytes * 100 / totalSize).toInt().coerceAtMost(99)
            if (percent != lastPercent) { progress(percent); lastPercent = percent }
        }
        report(0)
        for (spec in files) {
            if (!verifiedFile(spec)) {
                download(spec) { bytes -> report(completed + bytes) }
            }
            completed += spec.size
            report(completed)
        }
        // Only these app-owned former model paths are retired, and only after
        // the entire replacement is ready. Session data is never touched.
        for (name in listOf("ggml-base.bin", "ggml-base.bin.part", "ggml-tiny.bin", "ggml-tiny.bin.part")) {
            File(storage, name).delete()
        }
        progress(100)
    }

    private fun download(spec: ModelFile, progress: (Long) -> Unit) {
        val partial = File(model, "${spec.name}.part")
        var connection: HttpsURLConnection? = null
        try {
            connection = openModelConnection("https://huggingface.co/$repository/resolve/$revision/${spec.name}")
            check(connection.responseCode == 200) {
                "Mandarin model download returned HTTP ${connection.responseCode} for ${spec.name}. Retry preparation."
            }
            val declaredSize = connection.contentLengthLong
            check(declaredSize < 0 || declaredSize == spec.size) {
                "Mandarin model download has an unexpected size for ${spec.name}."
            }
            val digest = MessageDigest.getInstance("SHA-256")
            var downloaded = 0L
            connection.inputStream.buffered().use { input ->
                FileOutputStream(partial).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        downloaded += read
                        check(downloaded <= spec.size) { "Mandarin model download exceeded its pinned size: ${spec.name}." }
                        output.write(buffer, 0, read)
                        digest.update(buffer, 0, read)
                        progress(downloaded)
                    }
                    output.fd.sync()
                }
            }
            check(downloaded == spec.size && digest.digest().toHex() == spec.sha256) {
                "Mandarin model checksum mismatch for ${spec.name}; incomplete or untrusted download removed. Retry preparation."
            }
            Files.move(partial.toPath(), File(model, spec.name).toPath(),
                StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } finally {
            connection?.disconnect()
            partial.delete()
        }
    }

    private fun openModelConnection(url: String): HttpsURLConnection {
        var target = URL(url)
        repeat(6) {
            val host = target.host.lowercase()
            check(target.protocol == "https" && target.userInfo == null &&
                (target.port == -1 || target.port == 443) &&
                (host == "huggingface.co" || host.endsWith(".huggingface.co") ||
                    host == "hf.co" || host.endsWith(".hf.co"))) {
                "Refusing an untrusted Mandarin model download address."
            }
            val connection = target.openConnection() as HttpsURLConnection
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 30_000
            connection.readTimeout = 60_000
            connection.setRequestProperty("Accept-Encoding", "identity")
            try {
                if (connection.responseCode in listOf(301, 302, 303, 307, 308)) {
                    val location = connection.getHeaderField("Location")
                    check(!location.isNullOrBlank()) { "Mandarin model download redirect has no location." }
                    target = URL(target, location)
                    connection.disconnect()
                } else {
                    return connection
                }
            } catch (error: Exception) {
                connection.disconnect()
                throw error
            }
        }
        error("Too many Mandarin model download redirects.")
    }

    private fun ByteArray.toHex() = joinToString("") { "%02x".format(it.toInt() and 255) }
}
