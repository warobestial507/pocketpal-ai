package com.pocketpal

import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors

@ReactModule(name = NativeAnswerExportSpec.NAME)
class AnswerExportModule(context: ReactApplicationContext) : NativeAnswerExportSpec(context) {
  private val executor = Executors.newSingleThreadExecutor()

  // Legacy callers can still render a temporary file for an explicit share.
  override fun render(text: String, format: String, promise: Promise) =
    export(text, format, false, promise)

  override fun saveToDownloads(text: String, format: String, promise: Promise) =
    export(text, format, true, promise)

  private fun export(text: String, format: String, save: Boolean, promise: Promise) {
    val mime = when (format) {
      "png" -> "image/png"
      "pdf" -> "application/pdf"
      "md" -> "text/markdown"
      "txt" -> "text/plain"
      "json" -> "application/json"
      else -> null
    }
    if (text.isBlank() || mime == null ||
        (format in listOf("png", "pdf") && text.length > 200_000)) {
      promise.reject("EXPORT_LIMIT", "Empty text, unsupported format, or graphical export too large.")
      return
    }
    if (save && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      promise.reject("EXPORT_UNSUPPORTED", "Direct saving needs Android 10 or later.")
      return
    }
    executor.execute {
      var file: File? = null
      try {
        val dir = File(reactApplicationContext.cacheDir, "answer-exports")
        check(dir.exists() || dir.mkdirs())
        val cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000
        dir.listFiles()?.filter { it.lastModified() < cutoff }?.forEach { it.delete() }
        val stamp = SimpleDateFormat("yyyy-MM-dd_HH-mm-ss", Locale.US).format(Date())
        val suffix = UUID.randomUUID().toString().take(8)
        val target = File(dir, "PocketPal-$stamp-$suffix.$format")
        file = target
        when (format) {
          "png" -> renderPng(text, target)
          "pdf" -> renderPdf(text, target)
          else -> target.writeText(text, Charsets.UTF_8)
        }
        if (save && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val name = publishDownload(target, mime)
          promise.resolve("${Environment.DIRECTORY_DOWNLOADS}/PocketPal/$name")
        } else {
          promise.resolve(target.absolutePath)
        }
      } catch (error: Exception) {
        file?.delete()
        promise.reject("EXPORT_FAILED", error.message, error)
      } catch (error: OutOfMemoryError) {
        file?.delete()
        promise.reject("EXPORT_MEMORY", "Not enough memory for this export. Try PDF instead.")
      } finally {
        if (save) file?.delete()
      }
    }
  }

  @android.annotation.TargetApi(Build.VERSION_CODES.Q)
  private fun publishDownload(file: File, mime: String): String {
    val resolver = reactApplicationContext.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, file.name)
      put(MediaStore.MediaColumns.MIME_TYPE, mime)
      put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/PocketPal/")
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
      ?: error("Unable to create a Downloads file.")
    try {
      file.inputStream().use { input ->
        val output = resolver.openOutputStream(uri, "w") ?: error("Unable to open Downloads file.")
        output.use { input.copyTo(it) }
      }
      val published = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
      check(resolver.update(uri, published, null, null) == 1) { "Unable to finalize the file." }
    } catch (error: Throwable) {
      // Never leave a partially written document visible or pending.
      runCatching { resolver.delete(uri, null, null) }
      throw error
    }
    // A provider may rename a collision; return the actual filename when possible.
    return runCatching {
      resolver.query(uri, arrayOf(MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)
        ?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null }
    }.getOrNull() ?: file.name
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
