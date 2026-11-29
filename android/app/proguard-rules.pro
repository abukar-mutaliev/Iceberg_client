# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# @generated begin expo-build-properties - expo prebuild (DO NOT MODIFY)
# Prevent ClassCastException: MainApplication -> ReactApplication at startup (R8 release builds)
-keep interface com.facebook.react.ReactApplication { *; }
-keep class * implements com.facebook.react.ReactApplication { *; }
-keep class com.abuingush.iceberg.MainApplication { *; }
-keep class com.abuingush.iceberg.MainActivity { *; }
-keep class com.facebook.react.** { *; }
-keep class expo.modules.** { *; }
-keepattributes *Annotation*
# @generated end expo-build-properties