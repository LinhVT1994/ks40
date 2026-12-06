import { youTubeThumbnail } from './youtube';

/*
 * A Short's video is either a YouTube Short (by id) or a file uploaded to Lenote, with a poster image taken
 * from one of its frames.
 */

export type ShortMedia = { youtubeId: string | null; videoUrl: string | null; posterUrl: string | null };

const LOCAL = { videos: /^\/uploads\/videos\/[\w-]+\.(mp4|mov|webm)$/, images: /^\/uploads\/images\/[\w-]+\.(jpg|png|webp|gif)$/ };

/** Whether a URL is one Lenote's own upload routes handed out (local /uploads or our Azure Blob container). */
export function isUploadedUrl(url: string, kind: 'videos' | 'images'): boolean {
  if (LOCAL[kind].test(url)) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.blob.core.windows.net') && new RegExp(`^/[\\w-]+/${kind}/[\\w.-]+$`).test(u.pathname);
  } catch {
    return false;
  }
}

/** The still image for a Short: its poster, or YouTube's thumbnail. */
export function shortPoster(s: ShortMedia): string | null {
  return s.posterUrl ?? (s.youtubeId ? youTubeThumbnail(s.youtubeId) : null);
}
