import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
export const digest = (s: string | Uint8Array) =>
  bytesToHex(sha256(typeof s === "string" ? utf8ToBytes(s) : s));
