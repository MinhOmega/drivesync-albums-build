// Encrypt a file for the owner: AES-256-GCM with a random key, wrapped with the RSA public key.
// Layout: 2-byte key length | wrapped key | 12-byte iv | 16-byte tag | ciphertext.
import { createCipheriv, publicEncrypt, randomBytes, constants } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const [input, output] = process.argv.slice(2);
const pub = readFileSync(new URL('../log-public.pem', import.meta.url));
const key = randomBytes(32), iv = randomBytes(12);
const wrapped = publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
const cipher = createCipheriv('aes-256-gcm', key, iv);
const body = Buffer.concat([cipher.update(readFileSync(input)), cipher.final()]);
const len = Buffer.alloc(2); len.writeUInt16BE(wrapped.length);
writeFileSync(output, Buffer.concat([len, wrapped, iv, cipher.getAuthTag(), body]));
