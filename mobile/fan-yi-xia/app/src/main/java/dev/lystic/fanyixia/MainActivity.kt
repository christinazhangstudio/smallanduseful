package dev.lystic.fanyixia

import android.Manifest
import android.app.AlertDialog
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.annotation.StringRes
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.doOnAttach
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private enum class Screen { RECORD, REVIEW }
    private val state: AppState by viewModels()
    private val updates: AppUpdates by viewModels()
    private var updatesOpen = false
    private var pendingUpdateInstall = false
    private var updateDialog: AlertDialog? = null
    private val ink = 0xff203c3c.toInt()
    private val teal = 0xff215f62.toInt()
    private var screen = Screen.RECORD
    private var seenTranscription = 0L
    private var keyboardVisible = false
    private var rendering = false
    private var previousUi: AppUi? = null
    private var compact = false
    private lateinit var dates: DateTimeFormatter
    private lateinit var root: LinearLayout
    private lateinit var header: LinearLayout
    private lateinit var body: FrameLayout
    private lateinit var navigation: LinearLayout
    private lateinit var recordTab: Button
    private lateinit var reviewTab: Button
    private lateinit var status: Button
    private lateinit var progress: ProgressBar
    private lateinit var capture: LinearLayout
    private lateinit var record: ImageButton
    private lateinit var recordHeading: TextView
    private lateinit var recordCaption: TextView
    private lateinit var modelStatus: TextView
    private lateinit var setup: Button
    private lateinit var review: LinearLayout
    private lateinit var reviewTitle: Button
    private lateinit var chinesePanel: LinearLayout
    private lateinit var englishPanel: LinearLayout
    private lateinit var chinese: EditText
    private var chineseTyping: android.text.method.KeyListener? = null
    private lateinit var english: TextView
    private lateinit var englishScroll: ScrollView
    private lateinit var translate: Button
    private lateinit var send: Button

    override fun attachBaseContext(base: Context) {
        val language = base.getSharedPreferences("settings", 0).getString("language", "zh") ?: "zh"
        val configuration = Configuration(base.resources.configuration).apply { setLocale(Locale.forLanguageTag(language)) }
        super.attachBaseContext(base.createConfigurationContext(configuration))
    }

    private val microphonePermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        if (allowed && lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) state.startRecording()
        else if (!allowed) state.permissionDenied()
    }

    private val installSourcePermission = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        if (pendingUpdateInstall) {
            pendingUpdateInstall = false
            if (packageManager.canRequestPackageInstalls()) launchUpdateInstaller()
            else showText(R.string.update_title, getString(R.string.update_permission_denied))
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        compact = resources.configuration.screenHeightDp < 500
        dates = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT)
            .withLocale(resources.configuration.locales[0]).withZone(ZoneId.systemDefault())
        screen = savedInstanceState?.getString("screen")?.let { value -> Screen.entries.find { it.name == value } } ?: Screen.RECORD
        seenTranscription = savedInstanceState?.getLong("seenTranscription") ?: 0
        updatesOpen = savedInstanceState?.getBoolean("updatesOpen") ?: false
        pendingUpdateInstall = savedInstanceState?.getBoolean("pendingUpdateInstall") ?: false
        buildUi()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (screen != Screen.RECORD) navigate(Screen.RECORD) else discardDraftIfNeeded { finish() }
            }
        })
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch { state.ui.collect { render(it) } }
                launch { updates.ui.collect { renderUpdates(it) } }
            }
        }
    }

    private fun buildUi() {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; setBackgroundColor(0xfff7f5ee.toInt())
            setPadding(dp(20), 0, dp(20), 0)
        }
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val edges = insets.getInsets(WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(dp(20) + edges.left, edges.top, dp(20) + edges.right, edges.bottom)
            val visible = insets.isVisible(WindowInsetsCompat.Type.ime())
            if (keyboardVisible != visible) { keyboardVisible = visible; renderChrome() }
            insets
        }
        root.doOnAttach { ViewCompat.requestApplyInsets(it) }
        header = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        header.addView(label(R.string.app_name, 23f).apply { typeface = Typeface.DEFAULT_BOLD }, LinearLayout.LayoutParams(0, -1, 1f))
        header.addView(ImageButton(this).apply {
            setImageResource(R.drawable.ic_info); contentDescription = getString(R.string.info_settings)
            background = null; setOnClickListener { showInfo() }
        }, LinearLayout.LayoutParams(dp(48), dp(48)))
        root.addView(header, LinearLayout.LayoutParams(-1, dp(56)))
        body = FrameLayout(this)
        root.addView(body, LinearLayout.LayoutParams(-1, 0, 1f))
        buildCapture()
        buildReview()
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { isIndeterminate = true }
        root.addView(progress, LinearLayout.LayoutParams(-1, dp(4)))
        status = action(R.string.status_ready) { showStatus() }.apply {
            maxLines = 1; ellipsize = TextUtils.TruncateAt.END; textSize = 12f; background = null
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        root.addView(status, LinearLayout.LayoutParams(-1, dp(if (compact) 32 else 40)))
        navigation = LinearLayout(this)
        recordTab = action(R.string.tab_record) { navigate(Screen.RECORD) }
        reviewTab = action(R.string.tab_review) { navigate(Screen.REVIEW) }
        for (tab in listOf(recordTab, reviewTab)) navigation.addView(tab, LinearLayout.LayoutParams(0, dp(52), 1f))
        root.addView(navigation, LinearLayout.LayoutParams(-1, dp(56)))
    }

    private fun buildCapture() {
        capture = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER }
        body.addView(capture, FrameLayout.LayoutParams(-1, -1))
        modelStatus = label(R.string.status_checking, 13f).apply { gravity = Gravity.CENTER }
        capture.addView(modelStatus, LinearLayout.LayoutParams(-1, dp(28)))
        val center = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER }
        capture.addView(center, LinearLayout.LayoutParams(-1, 0, 1f))
        recordHeading = label(R.string.speak_mandarin, 27f).apply { gravity = Gravity.CENTER; typeface = Typeface.DEFAULT_BOLD }
        center.addView(recordHeading, LinearLayout.LayoutParams(-1, dp(56)))
        record = ImageButton(this).apply {
            setImageResource(R.drawable.ic_microphone); scaleType = android.widget.ImageView.ScaleType.FIT_CENTER
            setPadding(dp(52), dp(52), dp(52), dp(52)); elevation = dp(5).toFloat()
            setOnClickListener { microphoneTapped() }
        }
        center.addView(record, LinearLayout.LayoutParams(dp(208), dp(208)).apply {
            gravity = Gravity.CENTER_HORIZONTAL; topMargin = dp(if (compact) 4 else 16); bottomMargin = topMargin
        })
        recordCaption = label(R.string.tap_record, 15f).apply { gravity = Gravity.CENTER }
        center.addView(recordCaption, LinearLayout.LayoutParams(-1, dp(if (compact) 32 else 44)))
        center.addOnLayoutChangeListener { _, left, top, right, bottom, _, _, _, _ ->
            val diameter = minOf(dp(224), right - left - dp(32), bottom - top - dp(if (compact) 40 else 164))
                .coerceAtLeast(dp(if (compact) 64 else 96))
            if (record.layoutParams.width != diameter) {
                record.layoutParams = (record.layoutParams as LinearLayout.LayoutParams).apply { width = diameter; height = diameter }
                record.setPadding(diameter / 4, diameter / 4, diameter / 4, diameter / 4)
            }
        }
        setup = action(R.string.download_models) { confirmPreparation() }
        capture.addView(setup, LinearLayout.LayoutParams(-1, dp(48)))
    }

    private fun buildReview() {
        review = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        body.addView(review, FrameLayout.LayoutParams(-1, -1))
        reviewTitle = action(R.string.review_draft) { nameSession(false) }
            .apply {
                gravity = Gravity.START or Gravity.CENTER_VERTICAL
                maxLines = 1; ellipsize = TextUtils.TruncateAt.END
                setPadding(dp(8), 0, dp(8), 0)
                minimumHeight = 0; minHeight = 0
            }
        review.addView(reviewTitle, LinearLayout.LayoutParams(-1, dp(36)))
        chinesePanel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val chineseHeader = LinearLayout(this).apply { gravity = Gravity.CENTER_VERTICAL }
        chineseHeader.addView(label(R.string.chinese_transcript, 14f).apply { typeface = Typeface.DEFAULT_BOLD }, LinearLayout.LayoutParams(0, -1, 1f))
        chinesePanel.addView(chineseHeader, LinearLayout.LayoutParams(-1, dp(32)))
        chinese = EditText(this).apply {
            hint = getString(R.string.chinese_hint); contentDescription = getString(R.string.chinese_transcript)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            setHorizontallyScrolling(false); gravity = Gravity.TOP or Gravity.START
            textSize = 18f; setTextColor(ink); setPadding(dp(10), dp(6), dp(10), dp(6))
            filters = arrayOf(InputFilter.LengthFilter(4000)); isSaveEnabled = false
            background = GradientDrawable().apply { setColor(0xffefeee5.toInt()); cornerRadius = dp(10).toFloat() }
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
                override fun afterTextChanged(value: Editable?) { if (!rendering) state.chineseChanged(value.toString()) }
            })
        }
        chineseTyping = chinese.keyListener
        chinesePanel.addView(chinese, LinearLayout.LayoutParams(-1, 0, 1f))
        review.addView(chinesePanel, LinearLayout.LayoutParams(-1, 0, 1f))
        translate = action(R.string.translate) {
            state.translate()
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(chinese.windowToken, 0)
        }.apply {
            textSize = 20f; typeface = Typeface.DEFAULT_BOLD; setTextColor(0xffffffff.toInt())
            background = GradientDrawable().apply { setColor(teal); cornerRadius = dp(12).toFloat() }
        }
        review.addView(translate, LinearLayout.LayoutParams(-1, dp(if (compact) 52 else 64)).apply { topMargin = dp(8); bottomMargin = dp(8) })
        englishPanel = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        englishPanel.addView(label(R.string.english_translation, 14f).apply { typeface = Typeface.DEFAULT_BOLD }, LinearLayout.LayoutParams(-1, dp(32)))
        englishScroll = ScrollView(this).apply {
            isFillViewport = true
            background = GradientDrawable().apply { setColor(0xffeeeee1.toInt()); cornerRadius = dp(10).toFloat() }
        }
        english = label(R.string.english_hint, 18f).apply {
            gravity = Gravity.TOP or Gravity.START; setTextIsSelectable(true); setPadding(dp(10), dp(6), dp(10), dp(6))
            contentDescription = getString(R.string.english_translation)
        }
        englishScroll.addView(english, FrameLayout.LayoutParams(-1, -2))
        englishPanel.addView(englishScroll, LinearLayout.LayoutParams(-1, 0, 1f))
        review.addView(englishPanel, LinearLayout.LayoutParams(-1, 0, 1f))
        send = action(R.string.send_smallanduseful) { nameSession(true) }
        review.addView(send, LinearLayout.LayoutParams(-1, dp(60)))
    }

    private fun render(ui: AppUi) {
        if (ui.transcriptionVersion < seenTranscription) seenTranscription = ui.transcriptionVersion
        if (ui.transcriptionVersion > seenTranscription) {
            seenTranscription = ui.transcriptionVersion
            screen = Screen.REVIEW
        }
        if (previousUi?.recording != ui.recording) {
            val fill = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(if (ui.recording) 0xffa6413a.toInt() else teal) }
            record.background = RippleDrawable(ColorStateList.valueOf(0x44ffffff), fill, null)
            record.setImageResource(if (ui.recording) R.drawable.ic_stop else R.drawable.ic_microphone)
        }
        record.isEnabled = !ui.busy || ui.recording
        record.alpha = if (record.isEnabled) 1f else 0.4f
        record.contentDescription = getString(if (ui.recording) R.string.stop_recording else if (!ui.ready) R.string.setup_recording else R.string.record_description)
        recordHeading.setText(if (ui.recording) R.string.listening else if (ui.busy) R.string.working else R.string.speak_mandarin)
        recordCaption.text = if (ui.recording) getString(R.string.record_timer, ui.elapsedSeconds)
            else getString(if (ui.busy) R.string.processing else R.string.tap_record)
        modelStatus.setText(if (ui.ready) R.string.offline_ready else R.string.one_time_setup)
        setup.visibility = if (ui.ready) View.GONE else View.VISIBLE
        setup.isEnabled = !ui.busy && !ui.recording
        setup.setText(if (ui.busy) R.string.preparing else R.string.download_models)
        status.text = ui.status.text(this)
        status.contentDescription = getString(R.string.status_accessibility, status.text)
        reviewTitle.text = if (ui.sentToCurrentServer) getString(R.string.review_sent_title, ui.title)
            else ui.title.takeIf { it.isNotBlank() }?.let { getString(R.string.review_draft_title, it) }
                ?: getString(R.string.review_draft)
        val editable = !ui.busy && !ui.recording
        rendering = true
        try {
            if (!TextUtils.equals(chinese.text, ui.chinese)) { chinese.setText(ui.chinese); chinese.scrollTo(0, 0) }
            if ((chinese.keyListener != null) != editable) {
                chinese.setTextIsSelectable(!editable)
                chinese.keyListener = if (editable) chineseTyping else null
                chinese.isCursorVisible = editable
                if (editable) { chinese.isFocusableInTouchMode = true; chinese.setRawInputType(InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE) }
            }
            val translated = ui.english.ifBlank { getString(R.string.english_hint) }
            if (!TextUtils.equals(english.text, translated)) { english.text = translated; englishScroll.post { englishScroll.scrollTo(0, 0) } }
        } finally { rendering = false }
        translate.isEnabled = !ui.busy && !ui.recording && ui.translationReady && ui.chinese.isNotBlank()
        translate.alpha = if (translate.isEnabled) 1f else 0.5f
        val complete = ui.chinese.isNotBlank() && ui.english.isNotBlank()
        send.isEnabled = !ui.busy && !ui.recording && complete && !ui.sentToCurrentServer
        reviewTitle.isEnabled = !ui.busy && !ui.recording
        recordTab.isSelected = screen == Screen.RECORD
        reviewTab.isSelected = screen == Screen.REVIEW
        for (index in 0 until navigation.childCount) {
            val tab = navigation.getChildAt(index) as Button
            tab.isEnabled = !ui.busy && !ui.recording
            tab.typeface = if (tab.isSelected) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
            tab.setTextColor(if (tab.isSelected) teal else ink)
        }
        renderChrome()
        previousUi = ui
    }

    private fun renderChrome() {
        capture.visibility = if (screen == Screen.RECORD) View.VISIBLE else View.GONE
        review.visibility = if (screen == Screen.REVIEW) View.VISIBLE else View.GONE
        val editing = keyboardVisible && screen == Screen.REVIEW
        header.visibility = if (editing || (compact && screen != Screen.RECORD)) View.GONE else View.VISIBLE
        navigation.visibility = if (editing) View.GONE else View.VISIBLE
        status.visibility = if (editing) View.GONE else View.VISIBLE
        progress.visibility = if (editing) View.GONE else if (state.ui.value.busy) View.VISIBLE else View.INVISIBLE
        reviewTitle.visibility = if (editing || compact) View.GONE else View.VISIBLE
        englishPanel.visibility = if (editing && compact) View.GONE else View.VISIBLE
        translate.visibility = if (editing && compact) View.GONE else View.VISIBLE
        send.visibility = if (editing && compact) View.GONE else View.VISIBLE
        modelStatus.visibility = if (compact) View.GONE else View.VISIBLE
        recordHeading.visibility = if (compact) View.GONE else View.VISIBLE
    }

    private fun navigate(destination: Screen) {
        if (state.ui.value.recording || state.ui.value.busy) return
        getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(root.windowToken, 0)
        root.clearFocus(); screen = destination; render(state.ui.value)
    }

    private fun microphoneTapped() {
        if (state.ui.value.recording) { state.stopRecording(false); return }
        if (state.ui.value.busy) return
        if (!state.ui.value.ready) { confirmPreparation(); return }
        discardDraftIfNeeded {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) state.startRecording()
            else microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun discardDraftIfNeeded(action: () -> Unit) {
        if (state.ui.value.hasUnsentDraft) AlertDialog.Builder(this).setTitle(R.string.keep_draft_title).setMessage(R.string.keep_draft_message)
            .setNegativeButton(R.string.keep_editing) { _, _ -> navigate(Screen.REVIEW) }
            .setPositiveButton(R.string.discard_continue) { _, _ -> action() }.show()
        else action()
    }

    private fun confirmPreparation() {
        if (state.ui.value.busy || state.ui.value.recording) return
        AlertDialog.Builder(this).setTitle(R.string.prepare_title).setMessage(R.string.prepare_message)
            .setNegativeButton(R.string.not_now, null).setPositiveButton(R.string.download) { _, _ -> state.prepare() }.show()
    }

    private fun nameSession(sendAfter: Boolean) {
        val ui = state.ui.value
        if (ui.busy || ui.recording) return
        val input = EditText(this).apply {
            hint = getString(R.string.title_hint); setSingleLine(true); filters = arrayOf(InputFilter.LengthFilter(160))
            setText(ui.title.ifBlank { getString(R.string.default_title, dates.format(Instant.parse(ui.recordedAt))) }); setSelectAllOnFocus(true)
        }
        val dialog = AlertDialog.Builder(this).setTitle(R.string.name_conversation)
            .setView(input).setNegativeButton(R.string.cancel, null)
            .setPositiveButton(if (sendAfter) R.string.continue_action else R.string.apply_setting, null).create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val name = input.text.toString().trim()
                if (name.isEmpty()) { input.error = getString(R.string.enter_title); return@setOnClickListener }
                state.titleChanged(name)
                dialog.dismiss()
                if (sendAfter) confirmSend()
            }
        }
        dialog.show()
    }

    private fun showInfo() {
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), 0, dp(16), 0) }
        val language = Switch(this).apply {
            text = getString(R.string.language_toggle)
            contentDescription = getString(R.string.language_toggle)
            isChecked = getSharedPreferences("settings", 0).getString("language", "zh") != "en"
            isEnabled = !state.ui.value.recording
        }
        content.addView(language, LinearLayout.LayoutParams(-1, dp(56)))
        val dialog = AlertDialog.Builder(this).setTitle(R.string.about_title)
            .setView(ScrollView(this).apply { addView(content) }).setNegativeButton(R.string.close, null).create()
        content.addView(action(R.string.update_action) { dialog.dismiss(); openUpdates() }.apply {
            isEnabled = !state.ui.value.busy && !state.ui.value.recording
        })
        content.addView(action(R.string.recording_help_title) { dialog.dismiss(); showText(R.string.recording_help_title, getString(R.string.recording_help)) })
        content.addView(action(R.string.models_title) {
            dialog.dismiss()
            AlertDialog.Builder(this).setTitle(R.string.models_title)
                .setMessage(getString(R.string.models_help, getString(if (state.ui.value.speechReady) R.string.ready else R.string.not_ready), getString(if (state.ui.value.translationReady) R.string.ready else R.string.not_ready)))
                .setNegativeButton(R.string.close, null).setPositiveButton(R.string.prepare_retry) { _, _ -> confirmPreparation() }.show()
        })
        content.addView(action(R.string.privacy_title) { dialog.dismiss(); showText(R.string.privacy_title, getString(R.string.privacy_help)) })
        content.addView(action(R.string.settings) {
            dialog.dismiss()
            AlertDialog.Builder(this).setTitle(R.string.settings).setItems(arrayOf(getString(R.string.server_title), getString(R.string.microphone_permission))) { _, item ->
                if (item == 0) editDestination() else startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
            }.setNegativeButton(R.string.close, null).show()
        })
        language.setOnCheckedChangeListener { _, useChinese ->
            if (!getSharedPreferences("settings", 0).edit().putString("language", if (useChinese) "zh" else "en").commit()) {
                Toast.makeText(this, R.string.error_settings, Toast.LENGTH_LONG).show()
            } else { dialog.dismiss(); recreate() }
        }
        dialog.show()
    }

    private fun openUpdates() {
        if (state.ui.value.busy || state.ui.value.recording) return
        updatesOpen = true
        updates.check(state.ui.value.server)
        renderUpdates(updates.ui.value)
    }

    private fun renderUpdates(value: UpdateUi) {
        if (!updatesOpen) return
        var dialog = updateDialog
        if (dialog == null) {
            dialog = AlertDialog.Builder(this).setTitle(R.string.update_title)
                .setMessage(value.message.text(this)).setNegativeButton(R.string.close, null)
                .setPositiveButton(R.string.download, null).create()
            val created = dialog
            updateDialog = created
            created.setOnDismissListener {
                if (updateDialog === created) { updateDialog = null; updatesOpen = false }
            }
            created.show()
        }
        dialog.setMessage(value.message.text(this))
        val positive = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
        positive.visibility = if (value.stage == UpdateStage.AVAILABLE || value.stage == UpdateStage.READY) View.VISIBLE else View.GONE
        positive.setText(if (value.stage == UpdateStage.READY) R.string.update_install else R.string.download)
        positive.setOnClickListener {
            val current = updates.ui.value
            if (current.stage == UpdateStage.READY) confirmUpdateInstall()
            else if (current.stage == UpdateStage.AVAILABLE && current.release != null) updates.download(state.ui.value.server, current.release)
        }
    }

    private fun confirmUpdateInstall() {
        if (state.ui.value.hasUnsentDraft) {
            AlertDialog.Builder(this).setTitle(R.string.update_draft_title).setMessage(R.string.update_draft_message)
                .setNegativeButton(R.string.not_now, null)
                .setPositiveButton(R.string.update_install_anyway) { _, _ -> launchUpdateInstaller() }.show()
        } else launchUpdateInstaller()
    }

    private fun launchUpdateInstaller() {
        val file = updates.ui.value.apk
        if (file == null || !file.isFile) { openUpdates(); return }
        if (!packageManager.canRequestPackageInstalls()) {
            AlertDialog.Builder(this).setTitle(R.string.update_permission_title).setMessage(R.string.update_permission_message)
                .setNegativeButton(R.string.not_now, null).setPositiveButton(R.string.update_open_settings) { _, _ ->
                    pendingUpdateInstall = true
                    installSourcePermission.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
                }.show()
            return
        }
        try {
            val uri = FileProvider.getUriForFile(this, "$packageName.updates", file)
            updatesOpen = false
            updateDialog?.dismiss()
            startActivity(Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                clipData = ClipData.newRawUri("Fan yi Xia update", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            })
        } catch (error: Exception) {
            showText(R.string.update_title, getString(R.string.update_installer_failed, error.message ?: error.javaClass.simpleName))
        }
    }

    private fun showStatus() { showText(R.string.status_title, state.ui.value.status.text(this)) }

    private fun showText(@StringRes title: Int, message: String) {
        AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton(R.string.close, null).show()
    }

    private fun editDestination() {
        val input = EditText(this).apply { inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI; setSingleLine(true); setText(state.ui.value.server); setSelectAllOnFocus(true) }
        AlertDialog.Builder(this).setTitle(R.string.server_title).setView(input).setNegativeButton(R.string.cancel, null)
            .setPositiveButton(R.string.apply_setting) { _, _ -> state.setServer(input.text.toString()) }.show()
    }

    private fun confirmSend() {
        val ui = state.ui.value
        if (ui.busy || ui.recording || ui.sentToCurrentServer || ui.chinese.isBlank() || ui.english.isBlank()) return
        AlertDialog.Builder(this).setTitle(R.string.send_public_title)
            .setMessage(getString(R.string.send_public_message, Uri.parse(ui.server).host))
            .setNegativeButton(R.string.keep_draft, null)
            .setPositiveButton(R.string.send_smallanduseful) { _, _ -> state.publish(ui) }.show()
    }

    private fun label(@StringRes value: Int, size: Float) = TextView(this).apply { setText(value); textSize = size; setTextColor(ink); gravity = Gravity.CENTER_VERTICAL }
    private fun action(@StringRes value: Int, run: () -> Unit) = Button(this).apply { setText(value); isAllCaps = false; textSize = 14f; setTextColor(ink); setOnClickListener { run() } }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("screen", screen.name)
        outState.putLong("seenTranscription", seenTranscription)
        outState.putBoolean("updatesOpen", updatesOpen)
        outState.putBoolean("pendingUpdateInstall", pendingUpdateInstall)
        super.onSaveInstanceState(outState)
    }

    override fun onDestroy() {
        updateDialog?.setOnDismissListener(null)
        updateDialog?.dismiss()
        updateDialog = null
        super.onDestroy()
    }

    override fun onStop() { state.stopRecording(true); super.onStop() }
}
