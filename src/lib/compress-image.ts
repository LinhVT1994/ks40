/**
 * Compress an image file client-side using Canvas.
 * Returns a compressed Blob (WebP if supported, else JPEG).
 */
export async function compressImage(
  file: File,
  maxWidth: number,
  maxHeight: number,
  quality = 0.82,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;

      // Scale down proportionally
      if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height);
        width  = Math.round(width  * ratio);
        height = Math.round(height * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width  = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Canvas not supported')); return; }
      ctx.drawImage(img, 0, 0, width, height);

      // Prefer WebP (smaller), fallback to JPEG
      const mimeType = canvas.toDataURL('image/webp').startsWith('data:image/webp')
        ? 'image/webp'
        : 'image/jpeg';

      canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('Compression failed')),
        mimeType,
        quality,
      );
    };

    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('Image load failed')); };
    img.src = objectUrl;
  });
}

/**
 * An Authorization header for /api/upload where there is no login cookie: the editor embedded in
 * Claude sets its short-lived editor token here.
 */
let uploadAuthorization: string | null = null;
export function setUploadAuthorization(value: string | null) { uploadAuthorization = value; }

export async function uploadImage(file: File, maxWidth: number, maxHeight: number): Promise<string> {
  let fileToUpload: File = file;

  // More robust GIF detection (check MIME type case-insensitive and file extension)
  const isGif = file.type.toLowerCase() === 'image/gif' || file.name.toLowerCase().endsWith('.gif');

  // Only compress if it's NOT a GIF
  if (!isGif) {
    const compressed = await compressImage(file, maxWidth, maxHeight);
    const ext = compressed.type === 'image/webp' ? 'webp' : 'jpg';
    fileToUpload = new File([compressed], `image.${ext}`, { type: compressed.type });
  }

  const form = new FormData();
  form.append('file', fileToUpload);

  const res = await fetch('/api/upload', { method: 'POST', body: form, ...(uploadAuthorization && { headers: { Authorization: uploadAuthorization } }) });
  
  if (!res.ok) {
    let errorMessage = 'Upload thất bại';
    try {
      const data = await res.json();
      errorMessage = data.error ?? errorMessage;
    } catch (e) {
      // If response is not JSON, use status text
      errorMessage = `${res.status} ${res.statusText}`;
    }
    throw new Error(errorMessage);
  }
  
  const { url } = await res.json();
  return url as string;
}
