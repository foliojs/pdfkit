import { sha512 } from '@noble/hashes/sha2.js';

export default function sha512Hash(data) {
  return sha512(data);
}
