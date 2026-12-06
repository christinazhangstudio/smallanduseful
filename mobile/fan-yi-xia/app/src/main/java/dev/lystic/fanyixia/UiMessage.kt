package dev.lystic.fanyixia

import android.content.Context
import androidx.annotation.StringRes

/** Store message identity, not translated text, so a retained operation follows UI language changes. */
internal data class UiMessage(@StringRes val resource: Int, val detail: String? = null) {
    fun text(context: Context): String = if (detail == null) context.getString(resource)
        else context.getString(resource, detail)
}

internal class UiFailure(@StringRes val resource: Int) : Exception()
