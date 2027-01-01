import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

@Injectable({ providedIn: 'root' })
export class FilesService {
  async exportText(filename: string, content: string, mimeType: string, shareTitle: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      const path = `exports/${filename}`;
      await Filesystem.writeFile({
        path,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
        recursive: true
      });
      const uri = await Filesystem.getUri({ path, directory: Directory.Cache });
      await Share.share({
        title: shareTitle,
        url: uri.uri,
        dialogTitle: shareTitle
      });
      return;
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async shareLink(title: string, url: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title, url, dialogTitle: title });
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title, url });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(url);
    }
  }
}
