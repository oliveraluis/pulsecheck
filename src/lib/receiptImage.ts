const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_INPUT_BYTES = 5 * 1024 * 1024; // 5 MB raw upload cap
const MAX_DATA_URL_BYTES = 260 * 1024; // ~260 KB safe target for local/Firestore storage
const MAX_DIMENSION_PX = 1280;

export interface CompressedReceiptResult {
  dataUrl: string;
  fileName: string;
  sizeKb: number;
}

export function isSafeReceiptDataUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo procesar el archivo.'));
      }
    };
    reader.onerror = () => reject(new Error('Error leyendo la captura del comprobante.'));
    reader.readAsDataURL(file);
  });
}

export async function validateAndCompressReceipt(file: File): Promise<CompressedReceiptResult> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Formato no permitido. Sube una captura en PNG, JPG o WebP.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('La captura supera los 5 MB. Sube una imagen más ligera.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width <= 0 || height <= 0) {
    throw new Error('La imagen no tiene dimensiones válidas.');
  }

  if (width > MAX_DIMENSION_PX || height > MAX_DIMENSION_PX) {
    const scale = MAX_DIMENSION_PX / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no permite comprimir la imagen.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.78;
  let compressed = canvas.toDataURL('image/jpeg', quality);

  while (compressed.length > MAX_DATA_URL_BYTES * 1.37 && quality > 0.35) {
    quality -= 0.12;
    compressed = canvas.toDataURL('image/jpeg', quality);
  }

  // Fallback scale-down if screenshot is extremely dense
  if (compressed.length > MAX_DATA_URL_BYTES * 1.37) {
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(width * 0.7));
    smallCanvas.height = Math.max(1, Math.round(height * 0.7));
    const sCtx = smallCanvas.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#FFFFFF';
      sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
      sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      compressed = smallCanvas.toDataURL('image/jpeg', 0.65);
    }
  }

  if (!isSafeReceiptDataUrl(compressed)) {
    throw new Error('No se pudo generar una vista previa segura del comprobante.');
  }

  const approxBytes = Math.round((compressed.length * 3) / 4);
  if (approxBytes > 320 * 1024) {
    throw new Error('La captura comprimida aún es muy pesada. Recorta el área del comprobante e intenta de nuevo.');
  }

  return {
    dataUrl: compressed,
    fileName: file.name.slice(0, 90),
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
  };
}
