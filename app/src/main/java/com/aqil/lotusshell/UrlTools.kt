package com.aqil.lotusshell

import java.net.URI
import java.net.URLDecoder
import kotlin.math.roundToInt

/**
 * Pure URL/zoom helpers, kept free of Android APIs so they can be
 * unit-tested on the JVM.
 *
 * v0.5.6 auth fix: credentials must NEVER ride inside the loaded
 * URL. Gecko turns a userinfo URL into an origin with embedded
 * credentials, and the page's own fetch() then dies with
 * "Window.fetch: /csrf-token is an url with embedded credentials"
 * (Neconyan, 2026-12-17). [sanitize] strips userinfo out of any
 * saved/typed address and hands it back separately, so the app can
 * answer Gecko's auth prompt instead of embedding the password.
 */
object UrlTools {

    data class CleanUrl(
        val url: String,
        val user: String = "",
        val pass: String = ""
    )

    fun sanitize(raw: String): CleanUrl {
        var text = raw.trim()
        if (text.isEmpty()) return CleanUrl(text)
        if (!text.contains("://")) text = "http://$text"
        val uri = try {
            URI(text)
        } catch (e: Exception) {
            return CleanUrl(text)
        }
        val scheme = uri.scheme?.lowercase() ?: return CleanUrl(text)
        if (scheme != "http" && scheme != "https") return CleanUrl(text)
        val host = uri.host ?: return CleanUrl(text)
        val hostPart = if (host.contains(":")) "[$host]" else host
        val portPart = if (uri.port >= 0) ":${uri.port}" else ""
        val path = uri.rawPath?.takeIf { it.isNotEmpty() } ?: ""
        val query = uri.rawQuery?.let { "?$it" } ?: ""
        val fragment = uri.rawFragment?.let { "#$it" } ?: ""
        val clean = "$scheme://$hostPart$portPart$path$query$fragment"
        val rawUserInfo = uri.rawUserInfo ?: return CleanUrl(clean)
        val split = rawUserInfo.indexOf(':')
        val user = decode(
            if (split >= 0) rawUserInfo.substring(0, split) else rawUserInfo
        )
        val pass = if (split >= 0) {
            decode(rawUserInfo.substring(split + 1))
        } else {
            ""
        }
        return CleanUrl(clean, user, pass)
    }

    /** scheme://host:port with the default port filled in. */
    fun origin(raw: String): String? {
        val clean = sanitize(raw).url
        val uri = try {
            URI(clean)
        } catch (e: Exception) {
            return null
        }
        val scheme = uri.scheme?.lowercase() ?: return null
        val host = uri.host?.lowercase() ?: return null
        val hostPart = if (host.contains(":")) "[$host]" else host
        val port = if (uri.port >= 0) {
            uri.port
        } else if (scheme == "https") {
            443
        } else {
            80
        }
        return "$scheme://$hostPart:$port"
    }

    fun sameOrigin(a: String, b: String): Boolean {
        val oa = origin(a) ?: return false
        val ob = origin(b) ?: return false
        return oa == ob
    }

    /**
     * v0.5.7 popup policy for Gecko's blocked-popup prompt (the
     * no-user-gesture path): allow only the shell's own world —
     * same origin as the opener, a loopback host (Neconyan /
     * SillyTavern on 127.0.0.1, e.g. Character Library), or
     * about:blank (window.open("") that the opener then writes
     * or navigates). Cross-origin auto popups stay blocked.
     * User-gesture popups never reach this prompt; Gecko sends
     * them straight to onNewSession.
     */
    fun popupAllowed(target: String, openerUrl: String?): Boolean {
        val t = target.trim()
        if (t.isEmpty() || t == "about:blank") return true
        val uri = try {
            URI(sanitize(t).url)
        } catch (e: Exception) {
            return false
        }
        val scheme = uri.scheme?.lowercase() ?: return false
        if (scheme != "http" && scheme != "https") return false
        val host = uri.host?.lowercase() ?: return false
        if (host == "127.0.0.1" || host == "localhost" ||
            host == "::1" || host == "[::1]"
        ) {
            return true
        }
        return openerUrl != null && sameOrigin(openerUrl, t)
    }

    /** Zoom factors live on exact 10% steps, 50%..200%. */
    fun clampZoom(factor: Float): Float {
        val stepped = (factor * 10f).roundToInt() / 10f
        return stepped.coerceIn(0.5f, 2.0f)
    }

    private fun decode(value: String): String {
        return try {
            // URLDecoder turns '+' into space (form encoding); in
            // userinfo a '+' is a literal plus, so protect it first.
            URLDecoder.decode(value.replace("+", "%2B"), "UTF-8")
        } catch (e: Exception) {
            value
        }
    }
}
