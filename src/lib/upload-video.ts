/* Uploading a video file from the browser to /api/upload/video (writers and admins), shared by Shorts and the article editors. */

/** The most /api/upload/video takes (see lib/video-store.ts). */
export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;

/** What a file picker for a video accepts: the formats the server recognises. */
export const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime';

/** Whether a dropped or pasted file is a video to upload. */
export const isVideoFile = (f: File) => /^video\/(mp4|webm|quicktime)$/.test(f.type);

/** Sends a video file to /api/upload/video, reporting progress (0–1); resolves to its URL. */
export function uploadVideo(file: File, onProgress?: (p: number) => void): Promise<string> {
  if (file.size > VIDEO_MAX_BYTES) return Promise.reject(new Error('Video quá lớn (tối đa 200MB).'));
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload/video');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    xhr.onload = () => {
      let body: { url?: string; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status < 300 && body.url) resolve(body.url);
      else reject(new Error(body.error ?? 'Tải video lên thất bại.'));
    };
    xhr.onerror = () => reject(new Error('Mất kết nối khi tải video lên.'));
    xhr.send(file);
  });
}

/** The Markdown (an HTML block) for an uploaded video in an article; MarkdownViewer plays it. */
export const videoBlock = (url: string) => `<video src="${url.replace(/"/g, '%22')}" controls></video>`;

/** An uploaded video's URL that an article may play: Lenote's own uploads, or any https file. */
export const isPlayableVideoSrc = (src: string) => /^(?:\/uploads\/videos\/[\w.-]+|https:\/\/[^\s"'<>]+)$/.test(src);
