package dev.lystic.fanyixia

import android.app.Application
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.os.Build
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

internal data class AppRelease(
    val versionCode: Long,
    val versionName: String,
    val sha256: String,
    val size: Long,
    val certificateSha256: String,
    val downloadPath: String
)
internal enum class UpdateStage { IDLE, CHECKING, CURRENT, AVAILABLE, DOWNLOADING, READY, FAILED }
internal data class UpdateUi(
    val stage: UpdateStage = UpdateStage.IDLE,
    val message: UiMessage = UiMessage(R.string.update_checking),
    val release: AppRelease? = null,
    val apk: File? = null
)

/** Downloads are ordinary HTTPS files. Android, not this app, confirms and performs installation. */
internal class AppUpdates(application: Application) : AndroidViewModel(application) {
    private val mutable = MutableStateFlow(UpdateUi())
    val ui = mutable.asStateFlow()
    private var job: Job? = null
    private val installed = packageInfo(null)
    private val installedVersion = versionCode(installed)
    private val installedCertificate = certificate(installed)
    private val directory = File(application.cacheDir, "app-updates")
    private val maximumBytes = 104857600L
    private val fingerprintPattern = Regex("[0-9a-f]{64}")

    fun check(server: String) {
        if (job?.isActive == true) return
        mutable.value = UpdateUi(UpdateStage.CHECKING, UiMessage(R.string.update_checking))
        job = viewModelScope.launch {
            try {
                val release = withContext(Dispatchers.IO) { readRelease(server) }
                if (release == null) {
                    mutable.value = UpdateUi(UpdateStage.CURRENT, UiMessage(R.string.update_none))
                } else if (release.versionCode <= installedVersion) {
                    mutable.value = UpdateUi(UpdateStage.CURRENT, UiMessage(R.string.update_current, installed.versionName.orEmpty()))
                } else {
                    if (release.certificateSha256 != installedCertificate) throw UiFailure(R.string.update_wrong_signer)
                    val cached = File(directory, "Fan-yi-Xia-${release.versionCode}.apk")
                    val ready = withContext(Dispatchers.IO) {
                        if (!cached.isFile) false else try { verifyApk(cached, release, hashFile(cached)); true }
                        catch (error: Exception) { cached.delete(); false }
                    }
                    mutable.value = if (ready) UpdateUi(UpdateStage.READY, UiMessage(R.string.update_ready, release.versionName), release, cached)
                        else UpdateUi(UpdateStage.AVAILABLE, UiMessage(R.string.update_available, "${release.versionName} · ${(release.size + 999999) / 1000000} MB"), release)
                }
            } catch (error: Exception) { fail(error) }
        }
    }

    fun download(server: String, release: AppRelease) {
        if (job?.isActive == true) return
        mutable.value = UpdateUi(UpdateStage.DOWNLOADING, UiMessage(R.string.update_downloading, "0"), release)
        job = viewModelScope.launch {
            try {
                val apk = withContext(Dispatchers.IO) { downloadApk(server, release) }
                mutable.value = UpdateUi(UpdateStage.READY, UiMessage(R.string.update_ready, release.versionName), release, apk)
            } catch (error: Exception) { fail(error) }
        }
    }

    private fun readRelease(server: String): AppRelease? {
        val connection = connection("${Publisher.normalizeServer(server)}/api/fan-yi-xia/update")
        try {
            if (connection.responseCode == 404) return null
            if (connection.responseCode != 200) throw UiFailure(R.string.update_server_error)
            val bytes = ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(4096)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    if (bytes.size() + count > 16384) throw UiFailure(R.string.update_bad_manifest)
                    bytes.write(buffer, 0, count)
                }
            }
            val value = JSONObject(bytes.toString(Charsets.UTF_8.name()))
            val code = value.getLong("versionCode")
            val size = value.getLong("size")
            val name = value.getString("versionName")
            val hash = value.getString("sha256")
            val signer = value.getString("certificateSha256")
            val path = value.getString("downloadPath")
            if (value.getString("packageName") != getApplication<Application>().packageName ||
                value.get("versionCode") !is Number || value.getDouble("versionCode") != code.toDouble() ||
                value.get("size") !is Number || value.getDouble("size") != size.toDouble() ||
                code !in 1..2100000000L || size !in 1..maximumBytes || name.isBlank() || name.length > 64 ||
                !hash.matches(fingerprintPattern) || !signer.matches(fingerprintPattern) ||
                path != "api/fan-yi-xia/apk/$code") throw UiFailure(R.string.update_bad_manifest)
            return AppRelease(code, name, hash, size, signer, path)
        } finally { connection.disconnect() }
    }

    private fun downloadApk(server: String, release: AppRelease): File {
        if (release.versionCode <= installedVersion || release.certificateSha256 != installedCertificate) {
            throw UiFailure(R.string.update_wrong_signer)
        }
        if (!directory.isDirectory && !directory.mkdirs()) throw UiFailure(R.string.update_storage_error)
        val partial = File(directory, "Fan-yi-Xia-${release.versionCode}.part.apk")
        val apk = File(directory, "Fan-yi-Xia-${release.versionCode}.apk")
        val connection = connection("${Publisher.normalizeServer(server)}/${release.downloadPath}")
        try {
            if (connection.responseCode != 200) throw UiFailure(R.string.update_server_error)
            if (connection.contentLengthLong != -1L && connection.contentLengthLong != release.size) throw UiFailure(R.string.update_bad_apk)
            val digest = MessageDigest.getInstance("SHA-256")
            var total = 0L
            var lastPercent = -1
            connection.inputStream.use { input ->
                FileOutputStream(partial).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        if (total > release.size || total > maximumBytes) throw UiFailure(R.string.update_bad_apk)
                        digest.update(buffer, 0, count)
                        output.write(buffer, 0, count)
                        val percent = (total * 100 / release.size).toInt()
                        if (percent != lastPercent) {
                            lastPercent = percent
                            mutable.value = UpdateUi(UpdateStage.DOWNLOADING, UiMessage(R.string.update_downloading, percent.toString()), release)
                        }
                    }
                    output.fd.sync()
                }
            }
            verifyApk(partial, release, hex(digest.digest()))
            Files.move(partial.toPath(), apk.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
            return apk
        } finally { connection.disconnect(); partial.delete() }
    }

    private fun verifyApk(file: File, release: AppRelease, digest: String) {
        if (file.length() != release.size || digest != release.sha256) throw UiFailure(R.string.update_bad_apk)
        val info = packageInfo(file)
        if (info.packageName != getApplication<Application>().packageName || versionCode(info) != release.versionCode ||
            info.versionName != release.versionName) throw UiFailure(R.string.update_bad_apk)
        if (certificate(info) != installedCertificate || release.certificateSha256 != installedCertificate) throw UiFailure(R.string.update_wrong_signer)
    }

    private fun packageInfo(file: File?): PackageInfo {
        val manager = getApplication<Application>().packageManager
        // The legacy overload/signature flag is required only on supported Android 8/9-era devices.
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val info = if (file == null) {
            if (Build.VERSION.SDK_INT >= 33) manager.getPackageInfo(getApplication<Application>().packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
            else manager.getPackageInfo(getApplication<Application>().packageName, flags)
        } else {
            if (Build.VERSION.SDK_INT >= 33) manager.getPackageArchiveInfo(file.absolutePath, PackageManager.PackageInfoFlags.of(flags.toLong()))
            else manager.getPackageArchiveInfo(file.absolutePath, flags)
        }
        return info ?: throw UiFailure(R.string.update_bad_apk)
    }

    private fun versionCode(info: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

    private fun certificate(info: PackageInfo): String {
        val signatures: Array<Signature> = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners ?: emptyArray()
            else info.signatures ?: emptyArray()
        if (signatures.size != 1) throw UiFailure(R.string.update_wrong_signer)
        return hex(MessageDigest.getInstance("SHA-256").digest(signatures[0].toByteArray()))
    }

    private fun hashFile(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) { val count = input.read(buffer); if (count < 0) break; digest.update(buffer, 0, count) }
        }
        return hex(digest.digest())
    }

    private fun hex(bytes: ByteArray): String {
        val alphabet = "0123456789abcdef"
        val output = CharArray(bytes.size * 2)
        for (index in bytes.indices) {
            val value = bytes[index].toInt() and 255
            output[index * 2] = alphabet[value ushr 4]
            output[index * 2 + 1] = alphabet[value and 15]
        }
        return output.concatToString()
    }

    private fun connection(address: String): HttpsURLConnection {
        val connection = URL(address).openConnection() as HttpsURLConnection
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 20_000
        connection.readTimeout = 60_000
        connection.setRequestProperty("Accept", "application/json, application/vnd.android.package-archive")
        return connection
    }

    private fun fail(error: Exception) {
        if (error is CancellationException) throw error
        mutable.value = UpdateUi(UpdateStage.FAILED, if (error is UiFailure) UiMessage(error.resource)
            else UiMessage(R.string.update_failed, error.message ?: error.javaClass.simpleName))
    }
}
