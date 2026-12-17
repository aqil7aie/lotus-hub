package com.aqil.lotusshell

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * v0.5.6: saved server passwords are encrypted with an Android
 * Keystore key before they touch SharedPreferences. Older versions
 * stored them as plain text in app-private prefs; [decrypt] passes
 * legacy plain values through once, and the caller re-saves them
 * encrypted, so an update keeps every saved server and password
 * while the on-disk copy stops being readable text.
 *
 * Format: "enc:v1:" + base64(iv) + ":" + base64(ciphertext).
 * The key never leaves the Keystore and is never logged.
 */
object CredentialStore {
    private const val PREFIX = "enc:v1:"
    private const val ALIAS = "lotus-hub-server-passwords"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"

    fun isEncrypted(value: String): Boolean = value.startsWith(PREFIX)

    fun encrypt(plain: String): String {
        if (plain.isEmpty() || isEncrypted(plain)) return plain
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key())
            val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
            val body = Base64.encodeToString(
                cipher.doFinal(plain.toByteArray(Charsets.UTF_8)),
                Base64.NO_WRAP
            )
            "$PREFIX$iv:$body"
        } catch (e: Exception) {
            // Never lose the password because encryption failed on a
            // broken Keystore: keep the legacy value and let the next
            // save retry. This path is not expected on real devices.
            plain
        }
    }

    fun decrypt(stored: String): String {
        if (!isEncrypted(stored)) return stored
        return try {
            val parts = stored.removePrefix(PREFIX).split(":", limit = 2)
            if (parts.size != 2) return ""
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val body = Base64.decode(parts[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(
                Cipher.DECRYPT_MODE,
                key(),
                GCMParameterSpec(128, iv)
            )
            String(cipher.doFinal(body), Charsets.UTF_8)
        } catch (e: Exception) {
            // Key gone (app data restored to another phone, Keystore
            // reset): the server card survives, only its password
            // must be typed again. Never crash the Hub over it.
            ""
        }
    }

    private fun key(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply {
            load(null)
        }
        (keyStore.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)
            ?.secretKey?.let { return it }
        val generator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        )
        generator.init(
            KeyGenParameterSpec.Builder(
                ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return generator.generateKey()
    }
}
