package app.posturepacer.live;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Minimal zero-dependency ContentProvider that exposes only the cached
 * update APK to Android's standard Package Installer via ACTION_VIEW.
 */
public class ApkUpdateProvider extends ContentProvider {
    public static final String AUTHORITY = "app.posturepacer.live.updateprovider";
    public static final String APK_FILENAME = "posturepacer-update.apk";

    @Override
    public boolean onCreate() {
        return true;
    }

    private File getUpdateFile(Uri uri) throws FileNotFoundException {
        if (uri == null || getContext() == null) {
            throw new FileNotFoundException("Missing URI or context");
        }
        String last = uri.getLastPathSegment();
        if (!APK_FILENAME.equals(last)) {
            throw new FileNotFoundException("Disallowed path: " + last);
        }
        File file = new File(getContext().getCacheDir(), APK_FILENAME);
        if (!file.exists()) {
            throw new FileNotFoundException("Update APK not found");
        }
        return file;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = getUpdateFile(uri);
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) {
        return "application/vnd.android.package-archive";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        String[] cols = (projection != null && projection.length > 0)
                ? projection
                : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(cols, 1);
        long size = 0L;
        try {
            size = getUpdateFile(uri).length();
        } catch (FileNotFoundException ignored) {}
        Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) {
                row[i] = "posturepacer.apk";
            } else if (OpenableColumns.SIZE.equals(cols[i])) {
                row[i] = size;
            }
        }
        cursor.addRow(row);
        return cursor;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
