package com.zeinali.chess;

import android.graphics.Color;
import android.os.Bundle;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Must register custom Capacitor plugins BEFORE super.onCreate
        registerPlugin(LocalLanPlugin.class);
        super.onCreate(savedInstanceState);

        int obsidian = Color.parseColor("#0b0c0f");
        Window window = getWindow();
        window.setStatusBarColor(obsidian);
        window.setNavigationBarColor(obsidian);
        window.getDecorView().setBackgroundColor(obsidian);

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(obsidian);
        }
    }
}
