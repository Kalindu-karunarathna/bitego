import { ApiError, loadModule } from "../../../tests/fake-database.mjs";

export const BASE_URL = "https://bitego-test.s3.ap-south-1.amazonaws.com/";
const SETTINGS = { AWS_REGION: "ap-south-1", AWS_S3_BUCKET: "bitego-test", AWS_ACCESS_KEY_ID: "test-id", AWS_SECRET_ACCESS_KEY: "test-secret" };

// The uploads service with a stand-in for S3. Nothing is sent to AWS.
export function uploadsService({ configured = true, failSend = false } = {}) {
  for (const [name, value] of Object.entries(SETTINGS)) {
    if (configured) process.env[name] = value;
    else delete process.env[name];
  }
  const sent = [];
  const signed = [];
  class S3Client {
    async send(command) {
      if (failSend) throw new Error("S3 is down");
      sent.push(command);
      return {};
    }
  }
  class DeleteObjectCommand {
    constructor(input) {
      this.input = input;
    }
  }
  const service = loadModule(new URL("../uploads.service.ts", import.meta.url), {
    "@aws-sdk/client-s3": { S3Client, DeleteObjectCommand, DeleteObjectsCommand: DeleteObjectCommand },
    "@aws-sdk/s3-presigned-post": {
      createPresignedPost: async (_client, params) => {
        signed.push(params);
        return { url: "https://bitego-test.s3.amazonaws.com/", fields: { key: params.Key, Policy: "signed" } };
      },
    },
    "@bitego/shared": { MAX_LISTING_IMAGE_BYTES: 5 * 1024 * 1024 },
    "@/lib/http": { ApiError },
  });
  return { service, sent, signed };
}
