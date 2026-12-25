package com.questline.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Keeps secrets encrypted with a key that never leaves the phone's secure hardware. */
public final class Vault {
    private static final String STORE = "AndroidKeyStore";
    private static final String KEY = "vault";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int NONCE = 12;

    private final SharedPreferences kept;

    public Vault(Context context) {
        kept = context.getSharedPreferences("vault", Context.MODE_PRIVATE);
    }

    public synchronized void set(String name, String value) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        byte[] nonce = cipher.getIV();
        byte[] secret = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        byte[] both = Arrays.copyOf(nonce, NONCE + secret.length);
        System.arraycopy(secret, 0, both, NONCE, secret.length);
        if (!kept.edit().putString(name, Base64.encodeToString(both, Base64.NO_WRAP)).commit()) {
            throw new java.io.IOException("the phone couldn't keep it");
        }
    }

    /** Returns null if there is nothing, or nothing that this phone can read any more. */
    public synchronized String get(String name) throws Exception {
        String raw = kept.getString(name, null);
        if (raw == null) return null;
        byte[] both = Base64.decode(raw, Base64.NO_WRAP);
        try {
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, both, 0, NONCE));
            cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
            return new String(cipher.doFinal(both, NONCE, both.length - NONCE), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException e) {
            remove(name);
            return null;
        }
    }

    public synchronized void remove(String name) {
        kept.edit().remove(name).apply();
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        if (store.getKey(KEY, null) instanceof SecretKey known) return known;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        maker.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return maker.generateKey();
    }
}
