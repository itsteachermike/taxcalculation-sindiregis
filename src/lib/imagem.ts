"use client";

const LADO_MAX = 2200;

/**
 * Reduz fotos de celular antes do envio (o Vercel aceita até 4,5 MB por requisição).
 * PDFs passam sem alteração.
 */
export async function prepararArquivo(f: File): Promise<File> {
  if (!f.type.startsWith("image/")) return f;
  if (f.size < 1.5 * 1024 * 1024 && f.type !== "image/heic") return f;
  const bitmap = await createImageBitmap(f).catch(() => null);
  if (!bitmap) return f;
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) return f;
  return new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}
