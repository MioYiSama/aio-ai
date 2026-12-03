import { ORPCError } from "@orpc/server";

import type { Secrets } from "./context";

export async function encryptSecret(secrets: Secrets, plain: string): Promise<Buffer> {
  if (secrets.isAvailable && !secrets.isAvailable()) {
    throw new ORPCError("PRECONDITION_FAILED", {
      message: "OS credential storage is unavailable. Cannot store API keys securely.",
    });
  }
  try {
    return await secrets.encrypt(plain);
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Could not encrypt the API key with OS credential storage.",
    });
  }
}

export async function decryptSecret(
  secrets: Secrets,
  cipher: Buffer,
  onReEncrypt?: (reEncrypted: Buffer) => void,
): Promise<string> {
  if (secrets.isAvailable && !secrets.isAvailable()) {
    throw new ORPCError("PRECONDITION_FAILED", {
      message: "OS credential storage is unavailable. Cannot unlock saved API keys.",
    });
  }
  let plain: string;
  let shouldReEncrypt = false;
  try {
    const decrypted = await secrets.decrypt(cipher);
    if (typeof decrypted === "string") {
      plain = decrypted;
    } else {
      plain = decrypted.result;
      shouldReEncrypt = Boolean(decrypted.shouldReEncrypt);
    }
  } catch (error) {
    if (error instanceof ORPCError) throw error;
    throw new ORPCError("INTERNAL_SERVER_ERROR", {
      message: "Could not unlock the saved API key. Save the key again.",
    });
  }

  if (shouldReEncrypt && onReEncrypt) {
    try {
      const nextCipher = await secrets.encrypt(plain);
      onReEncrypt(nextCipher);
    } catch (error) {
      console.warn("[secrets] Failed to re-encrypt credential after unlock:", error);
    }
  }
  return plain;
}
