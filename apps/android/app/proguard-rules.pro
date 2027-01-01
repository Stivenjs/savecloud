-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod

# kotlinx.serialization
-keep,includedescriptorclasses class com.savecloud.monitor.core.model.**$$serializer { *; }
-keepclassmembers class com.savecloud.monitor.core.model.** {
    *** Companion;
}
-keepclasseswithmembers class com.savecloud.monitor.core.model.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep class com.savecloud.monitor.core.model.** { *; }

# OkHttp & Tink optional compile-only annotations
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
