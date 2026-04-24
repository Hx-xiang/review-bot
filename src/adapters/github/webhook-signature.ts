import { createHmac, timingSafeEqual } from "node:crypto";

export interface GitHubWebhookSignatureInput {
  body: string | Buffer;
  secret: string;
  signatureHeader: string | null;
}

export function verifyGitHubWebhookSignature(input: GitHubWebhookSignatureInput): boolean {
  if (!input.signatureHeader?.startsWith("sha256=")) {
    return false;
  }

  const signature = input.signatureHeader.slice("sha256=".length);
  const expectedSignature = createHmac("sha256", input.secret).update(input.body).digest("hex");
  const signatureBuffer = Buffer.from(signature, "hex");
  const expectedSignatureBuffer = Buffer.from(expectedSignature, "hex");

  return (
    signatureBuffer.length === expectedSignatureBuffer.length &&
    timingSafeEqual(signatureBuffer, expectedSignatureBuffer)
  );
}
