package dev.osmanjimenez.fuentra;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override protected void onCreate(Bundle savedInstanceState) {
        if (BuildConfig.PHOTOLAYRA_OTA_ENABLED) {
            try {
                Class<?> type = Class.forName("dev.osmanjimenez.fuentra.ota.PhotoLayraOtaPlugin");
                registerPlugin(type.asSubclass(com.getcapacitor.Plugin.class));
            } catch (ClassNotFoundException ex) { throw new IllegalStateException("Missing pinned OTA runtime", ex); }
        }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
