package com.noradroid.workoutdiaries;

import android.Manifest;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/**
 * Saves and shares the picture of a workout: a WebView can neither download files nor share them.
 * Both methods take `name` (a file name) and `data` (the PNG in base64). Called from src/lib/native.ts.
 */
@CapacitorPlugin(
    name = "WorkoutImage",
    permissions = @Permission(alias = "photos", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
)
public class WorkoutImagePlugin extends Plugin {

    private static final String ALBUM = "workout diaries";

    /** Adds the picture to the phone's photos. Only Android 9 and older need permission for that. */
    @PluginMethod
    public void save(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("photos") != PermissionState.GRANTED) {
            requestPermissionForAlias("photos", call, "saveAllowed");
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) saveToMediaStore(call);
            else saveToPictures(call);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PermissionCallback
    private void saveAllowed(PluginCall call) {
        if (getPermissionState("photos") == PermissionState.GRANTED) save(call);
        else call.reject("the app isn't allowed to save photos.");
    }

    /** Opens Android's share sheet. Resolves once it is open: Android doesn't tell whether anything was sent. */
    @PluginMethod
    public void share(PluginCall call) {
        try {
            File dir = new File(getContext().getCacheDir(), "shared");
            dir.mkdirs();
            File file = new File(dir, name(call));
            try (OutputStream out = new FileOutputStream(file)) {
                out.write(data(call));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND)
                .setType("image/png")
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri(null, uri)); // lets the share sheet show a preview
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    private static String name(PluginCall call) {
        return new File(call.getString("name", "workout.png")).getName();
    }

    private static byte[] data(PluginCall call) throws IOException {
        String data = call.getString("data");
        if (data == null) throw new IOException("there is no image.");
        return Base64.decode(data, Base64.DEFAULT);
    }

    private void saveToMediaStore(PluginCall call) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, name(call));
        values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + ALBUM);
        values.put(MediaStore.Images.Media.IS_PENDING, 1); // hidden until it is complete
        Uri uri = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
        if (uri == null) throw new IOException("the phone's photos aren't available.");
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("the phone's photos aren't available.");
                out.write(data(call));
            }
            values.clear();
            values.put(MediaStore.Images.Media.IS_PENDING, 0);
            resolver.update(uri, values, null, null);
        } catch (Exception e) {
            resolver.delete(uri, null, null);
            throw e;
        }
    }

    @SuppressWarnings("deprecation") // the replacement, MediaStore's RELATIVE_PATH, starts at Android 10
    private void saveToPictures(PluginCall call) throws IOException {
        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), ALBUM);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("the phone's photos aren't available.");
        String name = name(call);
        File file = new File(dir, name);
        for (int i = 1; file.exists(); i++) file = new File(dir, i + "-" + name); // a second workout that day
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(data(call));
        }
        MediaScannerConnection.scanFile(getContext(), new String[] { file.getPath() }, new String[] { "image/png" }, null);
    }
}
