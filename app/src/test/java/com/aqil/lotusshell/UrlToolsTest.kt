package com.aqil.lotusshell

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlToolsTest {

    @Test
    fun stripsEmbeddedCredentials() {
        val clean = UrlTools.sanitize(
            "http://neconyan:secret@127.0.0.1:39617/chat?x=1"
        )
        assertEquals("http://127.0.0.1:39617/chat?x=1", clean.url)
        assertEquals("neconyan", clean.user)
        assertEquals("secret", clean.pass)
        assertFalse(clean.url.contains("secret"))
    }

    @Test
    fun decodesPercentEncodedPassword() {
        val clean = UrlTools.sanitize(
            "http://user:p%40ss%3Aw%2Brd@localhost:8080/"
        )
        assertEquals("http://localhost:8080/", clean.url)
        assertEquals("user", clean.user)
        assertEquals("p@ss:w+rd", clean.pass)
    }

    @Test
    fun addsHttpSchemeAndKeepsCleanUrl() {
        val clean = UrlTools.sanitize("127.0.0.1:4433")
        assertEquals("http://127.0.0.1:4433", clean.url)
        assertEquals("", clean.user)
        assertEquals("", clean.pass)
    }

    @Test
    fun leavesFileUrlsAlone() {
        val clean = UrlTools.sanitize("file:///storage/emulated/0/game.html")
        assertEquals("file:///storage/emulated/0/game.html", clean.url)
    }

    @Test
    fun originFillsDefaultPorts() {
        assertEquals(
            "http://127.0.0.1:80",
            UrlTools.origin("http://user:pass@127.0.0.1/path")
        )
        assertEquals(
            "https://example.com:443",
            UrlTools.origin("https://example.com/path")
        )
        assertTrue(
            UrlTools.sameOrigin(
                "http://127.0.0.1:39617/",
                "http://127.0.0.1:39617/csrf-token"
            )
        )
        assertFalse(
            UrlTools.sameOrigin(
                "http://127.0.0.1:39617/",
                "http://127.0.0.1:4433/"
            )
        )
    }

    @Test
    fun popupPolicyAllowsLocalAndSameOriginOnly() {
        val opener = "http://127.0.0.1:39617/chat"
        // Neconyan Character Library: loopback, any port.
        assertTrue(
            UrlTools.popupAllowed(
                "http://127.0.0.1:39617/library", opener
            )
        )
        assertTrue(
            UrlTools.popupAllowed("http://localhost:8080/x", null)
        )
        assertTrue(UrlTools.popupAllowed("about:blank", opener))
        assertTrue(
            UrlTools.popupAllowed(
                "https://example.com/pop", "https://example.com/"
            )
        )
        // Cross-origin auto popup: blocked.
        assertFalse(
            UrlTools.popupAllowed("https://ads.example/pop", opener)
        )
        assertFalse(
            UrlTools.popupAllowed("javascript:alert(1)", opener)
        )
    }

    @Test
    fun zoomClampsToExactSteps() {
        assertEquals(0.7f, UrlTools.clampZoom(0.7000001f), 0.001f)
        assertEquals(0.5f, UrlTools.clampZoom(0.1f), 0.001f)
        assertEquals(2.0f, UrlTools.clampZoom(9f), 0.001f)
        assertEquals(1.7f, UrlTools.clampZoom(1.68f), 0.001f)
    }
}
