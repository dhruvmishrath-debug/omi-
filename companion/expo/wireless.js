/* global TextEncoder, TextDecoder */
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, getRandomBytesAsync } from 'expo-crypto';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export async function connectWithCode(value) {
  const match = /^omi-pair:1:((?:\d{1,3}\.){3}\d{1,3}):(\d{1,5}):([a-f\d]{64})$/.exec(value.trim());
  if (!match) throw new Error('Scan an Omi pairing QR or paste the full code shown on your computer.');
  const [, ip, port, secret] = match;
  const [first, second, third, fourth] = ip.split('.').map(Number);
  const isPrivate = first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
  if (!isPrivate || Math.max(second, third, fourth) > 255 || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('This code does not have a valid private network address.');
  }

  const url = `http://${ip}:${port}`;
  const key = await AESEncryptionKey.import(secret, 'hex');
  const phone = Array.from(await getRandomBytesAsync(16), byte => byte.toString(16).padStart(2, '0')).join('');
  const requestContext = encoder.encode('omi/request/1');
  const replyContext = encoder.encode('omi/reply/1');
  return {
    url,
    async request(route, data, signal) {
      const nonce = await getRandomBytesAsync(12);
      const plaintext = encoder.encode(JSON.stringify({ phone, time: Math.floor(Date.now() / 1000), route, data: data ?? null }));
      const sealed = await aesEncryptAsync(plaintext, key, { nonce: { bytes: nonce }, additionalData: requestContext });
      const response = await fetch(url + '/api/wireless', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packet: await sealed.combined('base64') }),
        signal,
      });
      if (!response.ok) {
        throw new Error('This computer could not verify the pairing code. Generate a new code in Omi.');
      }
      const body = await response.json();
      const additionalData = new Uint8Array(replyContext.length + nonce.length);
      additionalData.set(replyContext);
      additionalData.set(nonce, replyContext.length);
      const reply = await aesDecryptAsync(AESSealedData.fromCombined(body.packet), key, { additionalData });
      const { status, result } = JSON.parse(decoder.decode(reply));
      if (status !== 200) throw new Error(result.error || 'The computer rejected the request.');
      return result;
    },
  };
}
