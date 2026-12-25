package com.noradroid.workoutdiaries;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WorkoutImagePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
