package com.pocketpal

import com.facebook.react.TurboReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.pocketpal.specs.NativeAnswerExportSpec

class AnswerExportPackage : TurboReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
    if (name == NativeAnswerExportSpec.NAME) AnswerExportModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(NativeAnswerExportSpec.NAME to ReactModuleInfo(
      NativeAnswerExportSpec.NAME, NativeAnswerExportSpec.NAME,
      false, false, false, false, true
    ))
  }
}
