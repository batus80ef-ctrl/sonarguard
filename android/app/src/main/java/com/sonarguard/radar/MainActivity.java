package com.sonarguard.radar;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Native WakeLock: keep screen on for uninterrupted ultrasonic radar & sleep monitoring
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Persistent OTA loader: if ota-dist/index.html exists in Directory.Data, load it permanently
        File otaDir = new File(getFilesDir(), "ota-dist");
        File otaIndex = new File(otaDir, "index.html");
        if (otaIndex.exists() && otaIndex.isFile() && this.bridge != null) {
            this.bridge.setServerBasePath(otaDir.getAbsolutePath());
        }
    }
}
