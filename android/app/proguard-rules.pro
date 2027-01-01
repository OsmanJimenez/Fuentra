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

# AGP excludes dependencies shared with the target from the release test APK.
# Its post-R8 DEX references the exact original API classes below, not the
# obfuscated/eliminated target versions. Preserve those API classes and their
# descriptor types (facades include their implementation superclass). This is
# intentionally NOT a blanket kotlin.**/kotlinx.** or no-minification rule.
-keep,includedescriptorclasses class kotlin.LazyKt* { *; }
-keep,includedescriptorclasses class kotlin.Result$Companion { *; }
-keep,includedescriptorclasses class kotlin.ResultKt { *; }
-keep,includedescriptorclasses class kotlin.collections.AbstractIterator { *; }
-keep,includedescriptorclasses class kotlin.coroutines.intrinsics.IntrinsicsKt* { *; }
-keep,includedescriptorclasses class kotlin.coroutines.jvm.internal.DebugProbesKt { *; }
-keep,includedescriptorclasses class kotlin.io.CloseableKt { *; }
-keep,includedescriptorclasses class kotlin.jvm.internal.StringCompanionObject { *; }
-keep,includedescriptorclasses interface kotlin.reflect.KClass { *; }
-keep,includedescriptorclasses class kotlin.time.Duration$Companion { *; }
-keep,includedescriptorclasses class kotlin.time.Duration { *; }
-keep,includedescriptorclasses class kotlin.time.DurationKt* { *; }
-keep,includedescriptorclasses class kotlin.time.DurationUnit { *; }
-keep class kotlin.Deprecated { *; }
-keep class kotlin.Metadata { *; }
-keep class kotlin.ReplaceWith { *; }
-keep class kotlin.jvm.JvmStatic { *; }
-keep,includedescriptorclasses class androidx.concurrent.futures.CallbackToFutureAdapter { *; }
-keep,includedescriptorclasses class androidx.concurrent.futures.SuspendToFutureAdapter { *; }
-keep,includedescriptorclasses class kotlinx.coroutines.BuildersKt* { *; }
-keep,includedescriptorclasses interface kotlinx.coroutines.CancellableContinuation { *; }
-keep,includedescriptorclasses class kotlinx.coroutines.ExecutorsKt* { *; }
-keep,includedescriptorclasses class kotlinx.coroutines.MainCoroutineDispatcher { *; }
-keep,includedescriptorclasses class kotlinx.coroutines.TimeoutKt* { *; }

# BundledAppTest accesses the actual production WebView through these two
# Capacitor methods. Their existence/signature is the only native test bridge;
# preserve these APIs without keeping the rest of the Capacitor implementation.
-keepclassmembers class com.getcapacitor.BridgeActivity {
    public com.getcapacitor.Bridge getBridge();
}
-keepclassmembers class com.getcapacitor.Bridge {
    public android.webkit.WebView getWebView();
}
