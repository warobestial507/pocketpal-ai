package com.pocketpal

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeAnswerExportSpec
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

@ReactModule(name = NativeAnswerExportSpec.NAME)
class AnswerExportModule(context: ReactApplicationContext) : NativeAnswerExportSpec(context) {
  private val executor = Executors.newSingleThreadExecutor()

  override fun render(text: String, format: String, promise: Promise) {
    if (text.isBlank() || text.length > 200_000 || format !in listOf("png", "pdf")) {
      promise.reject("EXPORT_LIMIT", "Empty text or export too large (maximum 200,000 characters).")
      return
    }
    executor.execute {
      var file: File? = null
      try {
        val dir = File(reactApplicationContext.cacheDir, "answer-exports")
        check(dir.exists() || dir.mkdirs())
        // Keep recent files available to receiving apps; purge old exports.
        val cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000
        dir.listFiles()?.filter { it.lastModified() < cutoff }?.forEach { it.delete() }
        val target = File(dir, "PocketPal-${UUID.randomUUID()}.$format")
        file = target
        if (format == "png") renderPng(text, target) else renderPdf(text, target)
        promise.resolve(target.absolutePath)
      } catch (error: Exception) {
        file?.delete()
        promise.reject("EXPORT_FAILED", error.message, error)
      } catch (error: OutOfMemoryError) {
        file?.delete()
        promise.reject("EXPORT_MEMORY", "Not enough memory for this export. Try PDF instead.")
      }
    }
  }

  private fun layout(text: String, width: Int, size: Float): StaticLayout {
    val paint = TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply {
      color = Color.rgb(25, 25, 25)
      textSize = size
      typeface = Typeface.create("sans-serif", Typeface.NORMAL)
    }
    return StaticLayout.Builder.obtain(text, 0, text.length, paint, width)
      .setAlignment(Layout.Alignment.ALIGN_NORMAL)
      .setLineSpacing(size * 0.2f, 1f)
      .setIncludePad(true)
      .build()
  }

  private fun renderPng(text: String, file: File) {
    val width = 960
    val margin = 48
    val layout = layout(text, width - margin * 2, 30f)
    val height = layout.height + margin * 2
    require(height <= 12000) { "Response too long for a single PNG. Export as PDF instead." }
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    try {
      val canvas = Canvas(bitmap)
      canvas.drawColor(Color.WHITE)
      canvas.translate(margin.toFloat(), margin.toFloat())
      layout.draw(canvas)
      file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
    } finally {
      bitmap.recycle()
    }
  }

  private fun renderPdf(text: String, file: File) {
    val width = 595
    val height = 842
    val margin = 42
    val layout = layout(text, width - margin * 2, 12f)
    val doc = PdfDocument()
    try {
      var line = 0
      var pageNumber = 1
      while (line < layout.lineCount) {
        val top = layout.getLineTop(line)
        var next = line + 1
        while (next < layout.lineCount && layout.getLineTop(next + 1) - top <= height - margin * 2) {
          next++
        }
        val bottom = layout.getLineTop(next)
        val page = doc.startPage(PdfDocument.PageInfo.Builder(width, height, pageNumber++).create())
        val canvas = page.canvas
        canvas.save()
        canvas.clipRect(margin, margin, width - margin, margin + bottom - top)
        canvas.translate(margin.toFloat(), (margin - top).toFloat())
        layout.draw(canvas)
        canvas.restore()
        doc.finishPage(page)
        line = next
      }
      file.outputStream().use { doc.writeTo(it) }
    } finally {
      doc.close()
    }
  }
}
