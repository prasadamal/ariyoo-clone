package app.wayfare.testgallery;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;

/**
 * The photos of the test gallery: one all red, one all blue, both under the name image.jpg; and a green one it says
 * nothing about, not even its type.
 */
public class Photos extends ContentProvider {
    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String getType(Uri uri) {
        return nameless(uri) ? null : "image/jpeg";
    }

    @Override
    public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
        if (nameless(uri)) {
            return null;
        }
        MatrixCursor answer = new MatrixCursor(new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        try {
            answer.addRow(new Object[] {"image.jpg", photo(uri).length()});
        } catch (IOException e) {
            answer.addRow(new Object[] {"image.jpg", 0});
        }
        return answer;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        try {
            return ParcelFileDescriptor.open(photo(uri), ParcelFileDescriptor.MODE_READ_ONLY);
        } catch (IOException e) {
            throw new FileNotFoundException(e.toString());
        }
    }

    private static boolean nameless(Uri uri) {
        return "nameless".equals(uri.getLastPathSegment());
    }

    private synchronized File photo(Uri uri) throws IOException {
        String colour = uri.getLastPathSegment();
        File file = new File(getContext().getCacheDir(), colour + ".jpg");
        if (!file.exists()) {
            Bitmap picture = Bitmap.createBitmap(1200, 900, Bitmap.Config.ARGB_8888);
            picture.eraseColor(nameless(uri) ? Color.GREEN : "red".equals(colour) ? Color.RED : Color.BLUE);
            try (FileOutputStream out = new FileOutputStream(file)) {
                picture.compress(Bitmap.CompressFormat.JPEG, 90, out);
            }
        }
        return file;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String where, String[] args) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String where, String[] args) {
        return 0;
    }
}
