package app.wayfare.testgallery;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import java.util.ArrayList;

/**
 * For the phone checks only: opened, it shares two different photos into Wayfare at once, the way a phone's gallery does.
 * Both are called image.jpg.
 */
public class Gallery extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        ArrayList<Uri> photos = new ArrayList<>();
        photos.add(Uri.parse("content://app.wayfare.testgallery/red"));
        photos.add(Uri.parse("content://app.wayfare.testgallery/blue"));
        Intent share = new Intent(Intent.ACTION_SEND_MULTIPLE);
        share.setType("image/jpeg");
        share.putParcelableArrayListExtra(Intent.EXTRA_STREAM, photos);
        share.setClassName("app.ariyoo.wayfare", "app.ariyoo.wayfare.MainActivity");
        share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(share);
        finish();
    }
}
