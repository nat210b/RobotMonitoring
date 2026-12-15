/** Sends one file to the API with progress (`fetch` cannot report upload progress). Client side only. */
export function uploadFile<T>(opts: {
  method: "POST" | "PUT";
  url: string;
  file: File;
  /** Key of the saved record in the JSON answer, e.g. `video` for `{ video: {...} }`. */
  key: string;
  /** Extra headers, e.g. `X-Width` / `X-Height`. Content-Type and X-Filename are always sent. */
  headers?: Record<string, string>;
  onProgress?: (percent: number) => void;
}): Promise<T> {
  const { method, url, file, key, headers, onProgress } = opts;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    for (const [name, value] of Object.entries(headers ?? {})) xhr.setRequestHeader(name, value);
    if (onProgress) xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new Error("Could not reach the server. Check your connection and try again."));
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // not JSON: fall through to the generic message
      }
      if (xhr.status >= 200 && xhr.status < 300 && data[key]) resolve(data[key] as T);
      else reject(new Error(typeof data.error === "string" ? data.error : `Upload failed (${xhr.status}).`));
    };
    xhr.send(file);
  });
}
