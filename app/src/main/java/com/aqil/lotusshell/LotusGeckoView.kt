package com.aqil.lotusshell

import android.content.Context
import android.util.AttributeSet
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputConnectionWrapper
import org.mozilla.geckoview.GeckoView

/**
 * GeckoView with an explicit IME-composition finish hook.
 *
 * Aqil's Arabic keyboard can keep a composing region alive after
 * Neconyan sends a message and clears its textarea from script.
 * The page has already read the text, but the keyboard later
 * recommits the stale composition and the sent words reappear in
 * the composer. MainActivity calls [finishImeComposition] before
 * a tap or Enter reaches the page, so the composition is final
 * before the page's send handler clears the field.
 */
class LotusGeckoView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : GeckoView(context, attrs) {

    private var imeConnection: InputConnection? = null

    override fun onCreateInputConnection(
        outAttrs: EditorInfo
    ): InputConnection? {
        val base = super.onCreateInputConnection(outAttrs)
            ?: return null
        val wrapped = object : InputConnectionWrapper(base, true) {
            override fun closeConnection() {
                if (imeConnection === this) imeConnection = null
                super.closeConnection()
            }
        }
        imeConnection = wrapped
        return wrapped
    }

    fun finishImeComposition() {
        try {
            imeConnection?.finishComposingText()
        } catch (_: Exception) {
            // A dead IME connection must never block the tap/key
            // that is about to reach the page.
        }
    }
}
