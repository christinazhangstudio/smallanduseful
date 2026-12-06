package dev.lystic.fanyixia

import android.app.Application
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext

private fun timestampNow(): String = Instant.ofEpochMilli(System.currentTimeMillis()).toString()

internal data class AppUi(
    val busy: Boolean = true,
    val recording: Boolean = false,
    val elapsedSeconds: Int = 0,
    val speechReady: Boolean = false,
    val translationReady: Boolean = false,
    val status: UiMessage = UiMessage(R.string.status_checking),
    val title: String = "",
    val chinese: String = "",
    val english: String = "",
    val recordedAt: String = timestampNow(),
    val publishedAt: String? = null,
    val publishedServer: String? = null,
    val server: String = Publisher.DEFAULT_SERVER,
    val transcriptionVersion: Long = 0
) {
    val ready get() = speechReady && translationReady
    val sentToCurrentServer get() = publishedAt != null && publishedServer == server
    val hasUnsentDraft get() = !sentToCurrentServer && (title.isNotBlank() || chinese.isNotBlank() || english.isNotBlank())
}

internal class AppState(application: Application) : AndroidViewModel(application) {
    private val preferences = application.getSharedPreferences("settings", 0)
    private val modelFiles = ModelFiles(application)
    private val microphone = Microphone()
    private val translator = Translation.getClient(TranslatorOptions.Builder()
        .setSourceLanguage(TranslateLanguage.CHINESE).setTargetLanguage(TranslateLanguage.ENGLISH).build())
    private val chineseModel = TranslateRemoteModel.Builder(TranslateLanguage.CHINESE).build()
    private val mutable = MutableStateFlow(AppUi(server = preferences.getString("server", Publisher.DEFAULT_SERVER)!!))
    val ui = mutable.asStateFlow()
    private var ticker: Job? = null
    private var attemptedSession: TranslationSession? = null

    init {
        viewModelScope.launch {
            try {
                val speechReady = withContext(Dispatchers.IO) { modelFiles.verified() }
                val translationReady = RemoteModelManager.getInstance().isModelDownloaded(chineseModel).await()
                mutable.update { it.copy(speechReady = speechReady, translationReady = translationReady,
                    status = UiMessage(if (speechReady && translationReady) R.string.status_ready else R.string.status_need_models)) }
            } catch (error: Exception) { showError(error) }
            finally { mutable.update { it.copy(busy = false) } }
        }
    }

    fun prepare() = work(UiMessage(R.string.status_download_speech)) {
        withContext(Dispatchers.IO) {
            modelFiles.prepare { percent -> mutable.update { it.copy(status = UiMessage(R.string.status_download_progress, percent.toString())) } }
        }
        mutable.update { it.copy(speechReady = true, status = UiMessage(R.string.status_download_translation)) }
        translator.downloadModelIfNeeded(DownloadConditions.Builder().build()).await()
        if (!RemoteModelManager.getInstance().isModelDownloaded(chineseModel).await()) throw UiFailure(R.string.error_model_missing)
        mutable.update { it.copy(translationReady = true, status = UiMessage(R.string.status_models_ready)) }
    }

    fun titleChanged(text: String) {
        if (!canEdit() || text == mutable.value.title) return
        attemptedSession = null
        mutable.update { it.copy(title = text, publishedAt = null, publishedServer = null,
            status = UiMessage(R.string.status_draft_changed)) }
    }

    fun chineseChanged(text: String) {
        if (!canEdit() || text == mutable.value.chinese) return
        attemptedSession = null
        mutable.update { it.copy(chinese = text, english = "", publishedAt = null, publishedServer = null,
            status = UiMessage(R.string.status_chinese_changed)) }
    }

    fun startRecording() {
        val state = mutable.value
        if (state.busy || state.recording || !state.ready) return
        try {
            val started = SystemClock.elapsedRealtime()
            microphone.start { Handler(Looper.getMainLooper()).post { stopRecording(false) } }
            attemptedSession = null
            mutable.update { it.copy(recording = true, elapsedSeconds = 0, title = "", publishedAt = null,
                publishedServer = null, chinese = "", english = "", recordedAt = timestampNow(),
                status = UiMessage(R.string.status_recording)) }
            ticker = viewModelScope.launch {
                while (mutable.value.recording) {
                    mutable.update { it.copy(elapsedSeconds = ((SystemClock.elapsedRealtime() - started) / 1000).toInt().coerceAtMost(60)) }
                    delay(250)
                }
            }
        } catch (error: Exception) { showError(error) }
    }

    fun stopRecording(discard: Boolean) {
        if (!mutable.value.recording) return
        ticker?.cancel()
        mutable.update { it.copy(recording = false) }
        try {
            val audio = microphone.stop()
            if (discard) {
                mutable.update { it.copy(status = UiMessage(R.string.status_discarded)) }
                return
            }
            transcribeRecording(audio)
        } catch (error: Exception) { showError(error) }
    }

    private fun transcribeRecording(audio: CapturedAudio) {
        if (audio.count < 1600) throw UiFailure(R.string.error_recording_short)
        work(UiMessage(R.string.status_transcribing)) {
            val text = withContext(Dispatchers.Default) {
                MandarinNative.transcribe(modelFiles.model.absolutePath, audio.samples, audio.count).toString(Charsets.UTF_8).trim()
            }
            if (text.isBlank()) throw UiFailure(R.string.error_no_speech)
            // Completion belongs to the ViewModel, not a transient Activity recording/busy transition.
            mutable.update { it.copy(chinese = text, english = "", transcriptionVersion = it.transcriptionVersion + 1,
                status = UiMessage(R.string.status_transcribed)) }
        }
    }

    fun translate() {
        val text = mutable.value.chinese.trim()
        if (!canEdit() || !mutable.value.translationReady) return
        work(UiMessage(R.string.status_translating)) {
            if (text.isBlank() || text.length > 4000) throw UiFailure(R.string.error_chinese_limit)
            val english = translator.translate(text).await().trim()
            if (english.isBlank() || english.length > 16000) throw UiFailure(R.string.error_english_limit)
            val changed = text != mutable.value.chinese || english != mutable.value.english
            if (changed) attemptedSession = null
            mutable.update { it.copy(chinese = text, english = english,
                publishedAt = if (changed) null else it.publishedAt,
                publishedServer = if (changed) null else it.publishedServer,
                status = UiMessage(R.string.status_translated)) }
        }
    }

    fun setServer(value: String) {
        if (mutable.value.busy || mutable.value.recording) return
        try {
            val normalized = Publisher.normalizeServer(value)
            if (!preferences.edit().putString("server", normalized).commit()) throw UiFailure(R.string.error_settings)
            mutable.update { it.copy(server = normalized, status = UiMessage(R.string.status_destination_changed)) }
        } catch (error: Exception) { showError(error) }
    }

    fun publish(confirmed: AppUi) {
        val draft = mutable.value
        if (!canEdit() || draft.server != confirmed.server || draft.title != confirmed.title ||
            draft.chinese != confirmed.chinese || draft.english != confirmed.english ||
            draft.recordedAt != confirmed.recordedAt || draft.sentToCurrentServer) return
        work(UiMessage(R.string.status_sending, confirmed.server)) {
            val title = draft.title.trim()
            val chinese = draft.chinese.trim()
            val english = draft.english.trim()
            if (title.isBlank() || title.length > 160) throw UiFailure(R.string.error_title)
            if (chinese.isBlank() || chinese.length > 4000 || english.isBlank() || english.length > 16000) {
                throw UiFailure(R.string.error_send_translation)
            }
            // Keep the attempted immutable payload in memory even if its acknowledgement is lost.
            val session = attemptedSession ?: TranslationSession(
                UUID.randomUUID().toString(), title, chinese, english, draft.recordedAt
            ).also { attemptedSession = it }
            mutable.update { it.copy(title = title, chinese = chinese, english = english) }
            val publishedAt = withContext(Dispatchers.IO) { Publisher.publish(confirmed.server, session) }
            mutable.update { it.copy(publishedAt = publishedAt, publishedServer = confirmed.server,
                status = UiMessage(R.string.status_sent, confirmed.server)) }
        }
    }

    fun permissionDenied() {
        mutable.update { it.copy(status = UiMessage(R.string.status_permission_denied)) }
    }

    private fun canEdit() = !mutable.value.busy && !mutable.value.recording

    private fun work(message: UiMessage, action: suspend () -> Unit) {
        if (mutable.value.busy || mutable.value.recording) return
        mutable.update { it.copy(busy = true, status = message) }
        viewModelScope.launch {
            try { action() }
            catch (error: Exception) { showError(error) }
            finally { mutable.update { it.copy(busy = false) } }
        }
    }

    private fun showError(error: Exception) {
        if (error is CancellationException) throw error
        mutable.update { it.copy(status = if (error is UiFailure) UiMessage(error.resource)
            else UiMessage(R.string.error_operation, error.message ?: error.javaClass.simpleName)) }
    }

    override fun onCleared() {
        ticker?.cancel()
        runCatching { microphone.stop() }
        translator.close()
        super.onCleared()
    }
}
