package android.print;

import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.IOException;

/**
 * Writes a WebView's print output straight to a PDF file, with no print screen. Lives in package android.print
 * because Android's result callbacks can only be created from there. If a future Android version refuses it,
 * the caller catches the LinkageError and opens the print screen instead.
 */
public final class PdfPrinter {
  public interface Done {
    void done(String error);
  }

  public static void print(PrintDocumentAdapter adapter, File out, Done done) {
    PrintAttributes letter = new PrintAttributes.Builder()
      .setMediaSize(PrintAttributes.MediaSize.NA_LETTER)
      .setResolution(new PrintAttributes.Resolution("pdf", "pdf", 600, 600))
      .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
      .build();
    adapter.onStart();
    adapter.onLayout(null, letter, null, new PrintDocumentAdapter.LayoutResultCallback() {
      @Override
      public void onLayoutFinished(PrintDocumentInfo info, boolean changed) {
        ParcelFileDescriptor fd;
        try {
          fd = ParcelFileDescriptor.open(out, ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE | ParcelFileDescriptor.MODE_READ_WRITE);
        } catch (IOException e) {
          done.done(e.getMessage());
          return;
        }
        adapter.onWrite(new PageRange[] { PageRange.ALL_PAGES }, fd, new CancellationSignal(), new PrintDocumentAdapter.WriteResultCallback() {
          @Override
          public void onWriteFinished(PageRange[] pages) {
            finish(null);
          }

          @Override
          public void onWriteFailed(CharSequence error) {
            finish(String.valueOf(error));
          }

          private void finish(String error) {
            try {
              fd.close();
            } catch (IOException e) {
              error = error != null ? error : e.getMessage();
            }
            adapter.onFinish();
            done.done(error);
          }
        });
      }

      @Override
      public void onLayoutFailed(CharSequence error) {
        done.done(String.valueOf(error));
      }
    }, null);
  }
}
