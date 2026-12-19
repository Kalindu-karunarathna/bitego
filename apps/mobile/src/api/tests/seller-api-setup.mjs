import { load } from "../../features/listings/tests/load.mjs";

export class ApiRequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

class File {
  constructor(uri) {
    this.uri = uri;
  }
}

// The seller API calls with a stand-in for apiFetch. `answer` is what our server returns.
export function sellerApi({ os = "ios", answer } = {}) {
  const requests = [];
  const apiFetch = async (path, options) => {
    requests.push({ path, ...options });
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const api = load(new URL("../seller.ts", import.meta.url), {
    "@/api/client": { apiFetch, ApiRequestError },
    "@bitego/shared": { LISTING_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp"] },
    "expo-file-system": { File },
    "react-native": { Platform: { OS: os } },
  });
  return { api, requests };
}

// What our server answers when the app asks for an upload link.
export const uploadLink = {
  key: "listings/business-1/photo.png",
  imageUrl: "https://photos.test/listings/business-1/photo.png",
  uploadUrl: "https://s3.test/upload",
  fields: { key: "listings/business-1/photo.png", Policy: "signed", "Content-Type": "image/png" },
  maxBytes: 5242880,
};
