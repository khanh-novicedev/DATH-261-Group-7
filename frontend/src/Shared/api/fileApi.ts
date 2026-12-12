import { apiClient, unwrap } from "./client";

export interface UploadFileResponse {
  fileUrl: string;
  fileName: string;
  size: number;
}

export function uploadFile(file: File): Promise<UploadFileResponse> {
  const formData = new FormData();
  formData.append("file", file);

  return unwrap(
    apiClient.post("/files", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    }),
  );
}
