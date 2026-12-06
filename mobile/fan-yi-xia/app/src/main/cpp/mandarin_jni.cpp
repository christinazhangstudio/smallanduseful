#include <jni.h>
#include "sherpa-ncnn/c-api/c-api.h"

#include <algorithm>
#include <array>
#include <cstring>
#include <fstream>
#include <memory>
#include <stdexcept>
#include <string>
#include <thread>

namespace {
class UtfChars {
public:
    UtfChars(JNIEnv *env, jstring value)
        : env_(env), value_(value), chars_(env->GetStringUTFChars(value, nullptr)) {}
    ~UtfChars() { if (chars_) env_->ReleaseStringUTFChars(value_, chars_); }
    const char *get() const { return chars_; }
    UtfChars(const UtfChars &) = delete;
    UtfChars &operator=(const UtfChars &) = delete;
private:
    JNIEnv *env_;
    jstring value_;
    const char *chars_;
};

void fail(JNIEnv *env, const char *message) {
    if (env->ExceptionCheck()) return;
    jclass type = env->FindClass("java/lang/IllegalStateException");
    if (type) {
        env->ThrowNew(type, message);
        env->DeleteLocalRef(type);
    }
}
}

extern "C" JNIEXPORT jbyteArray JNICALL
Java_dev_lystic_fanyixia_MandarinNative_transcribe(
        JNIEnv *env, jobject, jstring model_path, jfloatArray pcm, jint count) {
    try {
        if (!model_path || !pcm) {
            throw std::runtime_error("Mandarin transcription requires a model directory and audio.");
        }
        if (count < 1600 || count > 16000 * 60 || count > env->GetArrayLength(pcm)) {
            throw std::runtime_error("Recording must contain 0.1 to 60 seconds of 16 kHz audio.");
        }
        UtfChars directory(env, model_path);
        if (!directory.get()) return nullptr; // Preserve JNI's pending allocation exception.
        const std::string root(directory.get());
        if (root.empty()) throw std::runtime_error("Mandarin model directory is empty. Prepare models again.");
        const std::array<const char *, 7> filenames = {
            "encoder_jit_trace-pnnx.ncnn.param", "encoder_jit_trace-pnnx.ncnn.bin",
            "decoder_jit_trace-pnnx.ncnn.param", "decoder_jit_trace-pnnx.ncnn.bin",
            "joiner_jit_trace-pnnx.ncnn.param", "joiner_jit_trace-pnnx.ncnn.bin", "tokens.txt"
        };
        std::array<std::string, 7> paths;
        for (size_t i = 0; i < filenames.size(); ++i) {
            paths[i] = root + "/" + filenames[i];
            if (!std::ifstream(paths[i], std::ios::binary).good()) {
                throw std::runtime_error(std::string("Cannot read Mandarin model file: ") +
                                         filenames[i] + ". Prepare models again.");
            }
        }
        SherpaNcnnRecognizerConfig config{};
        config.feat_config.sampling_rate = 16000;
        config.feat_config.feature_dim = 80;
        config.model_config.encoder_param = paths[0].c_str();
        config.model_config.encoder_bin = paths[1].c_str();
        config.model_config.decoder_param = paths[2].c_str();
        config.model_config.decoder_bin = paths[3].c_str();
        config.model_config.joiner_param = paths[4].c_str();
        config.model_config.joiner_bin = paths[5].c_str();
        config.model_config.tokens = paths[6].c_str();
        config.model_config.use_vulkan_compute = 0;
        config.model_config.num_threads = static_cast<int>(
            std::max(1u, std::min(4u, std::thread::hardware_concurrency())));
        config.decoder_config.decoding_method = "greedy_search";
        config.enable_endpoint = 0;
        std::unique_ptr<SherpaNcnnRecognizer, decltype(&DestroyRecognizer)> recognizer(
            CreateRecognizer(&config), DestroyRecognizer);
        if (!recognizer) {
            throw std::runtime_error("Cannot load the Mandarin Zipformer model. Prepare models again.");
        }
        std::unique_ptr<SherpaNcnnStream, decltype(&DestroyStream)> stream(
            CreateStream(recognizer.get()), DestroyStream);
        if (!stream) throw std::runtime_error("Cannot create the Mandarin transcription stream.");
        auto drain = [&] {
            while (IsReady(recognizer.get(), stream.get())) Decode(recognizer.get(), stream.get());
        };
        // Region reads honor count without pinning/copying the unused 60-second
        // Java recording buffer. Decode incrementally to bound feature storage.
        std::array<float, 1600> chunk{};
        for (jint offset = 0; offset < count;) {
            const jint length = std::min(static_cast<jint>(chunk.size()), count - offset);
            env->GetFloatArrayRegion(pcm, offset, length, chunk.data());
            if (env->ExceptionCheck()) return nullptr;
            AcceptWaveform(stream.get(), 16000, chunk.data(), length);
            drain();
            offset += length;
        }
        chunk.fill(0);
        for (int i = 0; i < 3; ++i) {
            AcceptWaveform(stream.get(), 16000, chunk.data(), static_cast<int32_t>(chunk.size()));
        }
        InputFinished(stream.get());
        drain();
        std::unique_ptr<SherpaNcnnResult, decltype(&DestroyResult)> result(
            GetResult(recognizer.get(), stream.get()), DestroyResult);
        if (!result || !result->text) throw std::runtime_error("Mandarin transcription returned no result.");
        const auto length = static_cast<jsize>(std::strlen(result->text));
        jbyteArray text = env->NewByteArray(length);
        if (text) env->SetByteArrayRegion(text, 0, length,
                                          reinterpret_cast<const jbyte *>(result->text));
        return text;
    } catch (const std::exception &error) {
        fail(env, error.what());
    } catch (...) {
        fail(env, "Mandarin transcription failed in the offline speech engine.");
    }
    return nullptr;
}
