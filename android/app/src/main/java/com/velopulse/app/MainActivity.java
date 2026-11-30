package com.velopulse.app;

import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends BridgeActivity {
    /** Largest file the page may hand over (a .FIT export is far smaller). */
    private static final int MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;

    /**
     * The name the page asked for, reduced to a plain file name in Downloads:
     * no folders (so no "../"), only safe characters, always ending in .fit.
     */
    static String safeFitFilename(String requested) {
        String name = requested == null ? "" : requested;
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) name = name.substring(slash + 1);
        name = name.replaceAll("[^A-Za-z0-9._ -]", "_").replaceAll("^[.\\s]+", "");
        if (name.toLowerCase(java.util.Locale.ROOT).endsWith(".fit")) name = name.substring(0, name.length() - 4);
        if (name.length() > 80) name = name.substring(0, 80);
        if (name.isEmpty()) name = "activity";
        return name + ".fit";
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Disable rubber-banding bounce and lateral/horizontal scrollbars on Android WebView
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setOverScrollMode(android.view.View.OVER_SCROLL_NEVER);
            getBridge().getWebView().setVerticalScrollBarEnabled(false);
            getBridge().getWebView().setHorizontalScrollBarEnabled(false);
        }

        getBridge().getWebView().addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void downloadBase64File(String requestedName, String base64Data) {
                final String filename = safeFitFilename(requestedName);
                if (base64Data == null || base64Data.length() > MAX_DOWNLOAD_BYTES / 3 * 4 + 4) return;
                runOnUiThread(() -> {
                    try {
                        byte[] fileBytes = Base64.decode(base64Data, Base64.DEFAULT);
                        Uri fileUri = null;

                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            ContentValues values = new ContentValues();
                            values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                            values.put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream");
                            values.put(MediaStore.Downloads.IS_PENDING, 1);

                            fileUri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                            if (fileUri != null) {
                                try (OutputStream out = getContentResolver().openOutputStream(fileUri)) {
                                    out.write(fileBytes);
                                }
                                values.clear();
                                values.put(MediaStore.Downloads.IS_PENDING, 0);
                                getContentResolver().update(fileUri, values, null, null);
                            }
                        } else {
                            File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                            File file = new File(downloadsDir, filename);
                            try (FileOutputStream fos = new FileOutputStream(file)) {
                                fos.write(fileBytes);
                            }
                            fileUri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", file);
                        }

                        Toast.makeText(MainActivity.this, "File .FIT salvato in Download: " + filename, Toast.LENGTH_LONG).show();

                        if (fileUri != null) {
                            Intent shareIntent = new Intent(Intent.ACTION_SEND);
                            shareIntent.setType("application/octet-stream");
                            shareIntent.putExtra(Intent.EXTRA_STREAM, fileUri);
                            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(Intent.createChooser(shareIntent, "Condividi o Salva file .FIT"));
                        }
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "Errore salvataggio: " + e.getMessage(), Toast.LENGTH_LONG).show();
                    }
                });
            }
        }, "AndroidDownloader");
    }
}
