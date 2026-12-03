import { sha384 } from '@noble/hashes/sha2.js';

export default function sha384Hash(data) {
  return sha384(data);
}
