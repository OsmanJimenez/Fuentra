# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
-keep class dev.osmanjimenez.fuentra.ota.** { *; }
-keep class ee.forgr.capacitor_updater.** { *; }
-keep class dev.osmanjimenez.fuentra.MainActivity { *; }

# WorkManager initializes at process start. Room resolves the generated database
# by name and creates it through its no-argument constructor via reflection.
-keep class androidx.work.impl.WorkDatabase_Impl { <init>(); }

# Release-target AndroidJUnitRunner loads tracing from the target app (the
# shared dependency is not packaged again in its instrumented test APK).
-keep class androidx.tracing.Trace { public static *; }
