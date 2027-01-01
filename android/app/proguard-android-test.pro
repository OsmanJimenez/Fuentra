# Only the release instrumentation APK sees this rule (testProguardFiles).
# Error Prone's compile-time IncompatibleModifiers annotation historically
# exposes the JDK compiler-model enum in its value() signature. Android
# runtime does not contain javax.lang.model; our tests never use this API.
# https://github.com/google/error-prone/issues/2122
-dontwarn javax.lang.model.element.Modifier
