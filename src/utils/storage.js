import { toCents } from "../domain/money.js";

// IndexedDB local para anexos/fotos de comprovantes (privacidade total, nunca vai para a nuvem)
const DB_NAME = "VaultFinReceiptsDB";
const STORE_NAME = "receipts";

function openReceiptDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalAttachment(txId, dataUrl, fileName) {
  const db = await openReceiptDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({ dataUrl, fileName, savedAt: Date.now() }, txId);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getLocalAttachment(txId) {
  const db = await openReceiptDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(txId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

// Criptografia AES-GCM 256 para backup JSON
export async function encryptBackupJSON(plainText, password) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(plainText)
  );
  return JSON.stringify({
    encrypted: true,
    salt: Array.from(salt),
    iv: Array.from(iv),
    cipher: Array.from(new Uint8Array(encrypted)),
  });
}

export async function decryptBackupJSON(payloadStr, password) {
  const parsed = JSON.parse(payloadStr);
  if (!parsed.encrypted) return payloadStr;
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: new Uint8Array(parsed.salt),
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: new Uint8Array(parsed.iv) },
    key,
    new Uint8Array(parsed.cipher)
  );
  return dec.decode(decrypted);
}

// Parser OFX e CSV bancário (retorna amountCents em inteiros)
export function parseBankFile(content, fileName) {
  const results = [];
  const lower = (fileName || "").toLowerCase();

  if (lower.endsWith(".ofx") || content.includes("<OFX>")) {
    const blocks = content.split("<STMTTRN>").slice(1);
    for (const block of blocks) {
      const amountMatch = block.match(/<TRNAMT>([^<\r\n]+)/);
      const dateMatch = block.match(/<DTPOSTED>(\d{8})/);
      const memoMatch = block.match(/<MEMO>([^<\r\n]+)/) || block.match(/<NAME>([^<\r\n]+)/);
      if (amountMatch && dateMatch) {
        const rawAmt = parseFloat(amountMatch[1].replace(",", "."));
        const dStr = dateMatch[1];
        const date = `${dStr.slice(0, 4)}-${dStr.slice(4, 6)}-${dStr.slice(6, 8)}`;
        const desc = (memoMatch ? memoMatch[1] : "Lançamento OFX").trim();
        results.push({
          date,
          description: desc,
          amountCents: Math.abs(toCents(rawAmt)),
          type: rawAmt >= 0 ? "income" : "expense",
        });
      }
    }
    return results;
  }

  const lines = content.split(/\r?\n/).filter((l) => l.trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && /data|date|descri/i.test(line)) continue;
    const sep = line.includes(";") ? ";" : ",";
    const cols = line.split(sep).map((c) => c.replace(/^"|"$/g, "").trim());
    if (cols.length >= 3) {
      let dateRaw = cols[0];
      let desc = cols[1];
      let valRaw = cols[2];

      let isoDate = dateRaw;
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateRaw)) {
        const [dd, mm, yyyy] = dateRaw.split("/");
        isoDate = `${yyyy}-${mm}-${dd}`;
      }
      const isNeg = valRaw.includes("-");
      const cents = Math.abs(toCents(valRaw.replace("-", "")));
      if (cents > 0 && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        results.push({
          date: isoDate,
          description: desc || "Importado CSV",
          amountCents: cents,
          type: isNeg ? "expense" : "income",
        });
      }
    }
  }
  return results;
}
