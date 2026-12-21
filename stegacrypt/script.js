// ═══════════════════════════════════════════════════════════════════════════════
//  StegaCrypt — Multi-Carrier Steganography Engine
//  Author: Eshaan Shetty
//  Carriers: Images (PNG/BMP/JPG), PDF, WAV Audio (16-bit PCM), Video (MP4/AVI)
//  Cryptography: AES-256-CBC with PBKDF2 (100,000 rounds SHA-256) + 16B Salt & IV
// ═══════════════════════════════════════════════════════════════════════════════

// ─── Universal Protocol Constants ─────────────────────────────────────────────
const STEG_MAGIC     = [0x53, 0x54, 0x45, 0x47]; // "STEG"
const STEG_VERSION   = 0x01;
const FLAG_ENCRYPTED = 0x01; // bit 0: AES-256 encrypted
const DELIMITER      = '\u0003\u0003\u0003EOF\u0003\u0003\u0003';
const KEY_SEPARATOR  = '\u0004\u0004KEY\u0004\u0004';
const PDF_MAGIC      = '\x00STEG\x01';

// ─── Current State ────────────────────────────────────────────────────────────
let currentMode = 'image'; // 'image', 'pdf', 'audio', 'video'
let currentEncodeDecodeTab = 'encode'; // 'encode', 'decode'

// Key modes per carrier: 'auto' or 'custom'
const cryptoSettings = {
    img:   { enabled: true, mode: 'auto' },
    pdf:   { enabled: true, mode: 'auto' },
    audio: { enabled: true, mode: 'auto' },
    video: { enabled: true, mode: 'auto' }
};

// ─── Status UI Helpers ────────────────────────────────────────────────────────
function showStatus(msg, type) {
    const el = document.getElementById('status');
    if (!el) return;
    const icon = type === 'success' ? '✅' : '❌';
    el.innerHTML = `<div class="status-inner"><span class="status-icon">${icon}</span><span>${msg}</span></div>`;
    el.className = type;
}

function clearStatus() {
    const el = document.getElementById('status');
    if (!el) return;
    el.innerHTML = '';
    el.className = '';
}

// ─── Toggle Password Eye Visibility ───────────────────────────────────────────
const EYE_OPEN_SVG = `<svg class="eye-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_CLOSED_SVG = `<svg class="eye-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;

function toggleKeyVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    if (input.type === 'password') {
        input.type = 'text';
        btn.innerHTML = EYE_CLOSED_SVG;
    } else {
        input.type = 'password';
        btn.innerHTML = EYE_OPEN_SVG;
    }
}

// ─── Key Generation & Clipboard ───────────────────────────────────────────────
function generateKey() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    const segments = [];
    for (let s = 0; s < 4; s++) {
        let seg = '';
        for (let i = 0; i < 4; i++) {
            seg += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        segments.push(seg);
    }
    return segments.join('-');
}

function copyKey(spanId, btn) {
    const el = document.getElementById(spanId);
    if (!el) return;
    const text = el.textContent;
    navigator.clipboard.writeText(text).then(() => {
        const original = btn.innerHTML;
        btn.innerHTML = '✅ Copied!';
        btn.classList.add('copied');
        setTimeout(() => {
            btn.innerHTML = original;
            btn.classList.remove('copied');
        }, 2000);
    }).catch(() => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        btn.innerHTML = '📌 Selected — Ctrl+C';
        setTimeout(() => { btn.innerHTML = '📋 Copy'; }, 2500);
    });
}

// ─── Mode & Tab Navigation ────────────────────────────────────────────────────
function switchMode(mode) {
    currentMode = mode;
    ['image', 'pdf', 'audio', 'video'].forEach(m => {
        const btn = document.getElementById('mode' + m.charAt(0).toUpperCase() + m.slice(1));
        const area = document.getElementById(m + 'ModeArea');
        if (btn) btn.classList.toggle('active', m === mode);
        if (area) area.style.display = (m === mode) ? '' : 'none';
    });
    clearStatus();
    switchTab(currentEncodeDecodeTab);
}

function switchTab(tab) {
    currentEncodeDecodeTab = tab;

    const sections = [
        { enc: 'img-encodeSection',   dec: 'img-decodeSection' },
        { enc: 'pdf-encodeSection',   dec: 'pdf-decodeSection' },
        { enc: 'audio-encodeSection', dec: 'audio-decodeSection' },
        { enc: 'video-encodeSection', dec: 'video-decodeSection' }
    ];

    sections.forEach(s => {
        const encEl = document.getElementById(s.enc);
        const decEl = document.getElementById(s.dec);
        if (encEl) encEl.classList.toggle('active', tab === 'encode');
        if (decEl) decEl.classList.toggle('active', tab === 'decode');
    });

    const tabEnc = document.getElementById('tab-encode');
    const tabDec = document.getElementById('tab-decode');
    if (tabEnc) tabEnc.classList.toggle('active', tab === 'encode');
    if (tabDec) tabDec.classList.toggle('active', tab === 'decode');
    clearStatus();
}

const CARRIER_RESET_MAP = {
    'image:encode': {
        fileId: 'encodeImage',
        hideIds: ['encodeFileName', 'encodePreviewWrap', 'imgCarrierBadge', 'capacityWrap'],
        clearMediaIds: ['encodePreview'],
        clearTextIds: ['encodeText', 'imgCustomKey', 'imgReceiverEmail', 'imgGeneratedKey'],
        charCountId: 'charCount',
        capacityBarId: 'capacityBar',
        capacityPctId: 'capacityPct',
        resultId: 'imgEncodeResult',
        btnId: 'encodeBtn',
        btnLabel: '🔒  Encode Message',
        clearState: () => {
            storedImageDataURL = null;
            storedImageBlob = null;
            storedImageFileName = '';
            storedImageKey = '';
            encodeCapacityBits = 0;
        }
    },
    'image:decode': {
        fileId: 'decodeImage',
        hideIds: ['decodeFileName', 'decodePreviewWrap'],
        clearMediaIds: ['decodePreview'],
        clearTextIds: ['decodeKey', 'decodeText']
    },
    'pdf:encode': {
        fileId: 'encodePDF',
        hideIds: ['pdfEncodeFileName', 'pdfCapacityNote'],
        clearTextIds: ['pdfEncodeMsg', 'pdfCustomKey', 'pdfReceiverEmail', 'pdfGeneratedKey', 'pdfCapacityNote'],
        charCountId: 'pdfCharCount',
        resultId: 'pdfEncodeResult',
        btnId: 'pdfEncodeBtn',
        btnLabel: '📄  Encode PDF Message',
        clearState: () => {
            storedPDFBlob = null;
            storedPDFFileName = '';
            storedPDFKey = '';
        }
    },
    'pdf:decode': {
        fileId: 'decodePDF',
        hideIds: ['pdfDecodeFileName'],
        clearTextIds: ['pdfDecodeKey', 'pdfDecodeText']
    },
    'audio:encode': {
        fileId: 'encodeAudio',
        hideIds: ['audioEncodeFileName', 'audioEncodePreviewWrap', 'audioSpecsBadge', 'audioCapacityWrap'],
        clearMediaIds: ['audioEncodePreview', 'audioResultPlayer'],
        clearTextIds: ['audioEncodeText', 'audioCustomKey', 'audioReceiverEmail', 'audioGeneratedKey'],
        charCountId: 'audioCharCount',
        capacityBarId: 'audioCapacityBar',
        capacityPctId: 'audioCapacityPct',
        resultId: 'audioEncodeResult',
        btnId: 'audioEncodeBtn',
        btnLabel: '🎵  Encode Audio Message',
        clearState: () => {
            storedAudioBlob = null;
            storedAudioFileName = '';
            storedAudioKey = '';
            audioCapacityBits = 0;
            convertedAudioBuffer = null;
        }
    },
    'audio:decode': {
        fileId: 'decodeAudio',
        hideIds: ['audioDecodeFileName', 'audioDecodePreviewWrap'],
        clearMediaIds: ['audioDecodePreview'],
        clearTextIds: ['audioDecodeKey', 'audioDecodeText']
    },
    'video:encode': {
        fileId: 'encodeVideo',
        hideIds: ['videoEncodeFileName', 'videoEncodePreviewWrap', 'videoSpecsBadge'],
        clearMediaIds: ['videoEncodePreview', 'videoResultPlayer'],
        clearTextIds: ['videoEncodeText', 'videoCustomKey', 'videoReceiverEmail', 'videoGeneratedKey'],
        charCountId: 'videoCharCount',
        resultId: 'videoEncodeResult',
        btnId: 'videoEncodeBtn',
        btnLabel: '🎬  Encode Video Message',
        clearState: () => {
            storedVideoBlob = null;
            storedVideoFileName = '';
            storedVideoKey = '';
        }
    },
    'video:decode': {
        fileId: 'decodeVideo',
        hideIds: ['videoDecodeFileName', 'videoDecodePreviewWrap'],
        clearMediaIds: ['videoDecodePreview'],
        clearTextIds: ['videoDecodeKey', 'videoDecodeText']
    }
};

/** Revoke any previous blob URL on a media/img element before clearing or replacing it. */
function clearMediaPreviewSrc(el) {
    if (!el) return;
    if (typeof el.pause === 'function') el.pause();
    if (el.src && el.src.startsWith('blob:')) URL.revokeObjectURL(el.src);
    el.removeAttribute('src');
    if (typeof el.load === 'function') el.load();
}

/** Assign a fresh blob URL preview cleanly without premature revocation on onload. */
function setMediaPreviewSrc(el, blobOrFile) {
    if (!el) return;
    clearMediaPreviewSrc(el);
    el.src = URL.createObjectURL(blobOrFile);
    if (typeof el.load === 'function') el.load();
}

/** Clear file inputs, previews, text fields, and encoded output for one carrier tab. */
function resetCarrier(mode, tab) {
    const cfg = CARRIER_RESET_MAP[`${mode}:${tab}`];
    if (!cfg) return;

    const fileEl = document.getElementById(cfg.fileId);
    if (fileEl) fileEl.value = '';

    (cfg.hideIds || []).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });

    (cfg.clearMediaIds || []).forEach(id => {
        clearMediaPreviewSrc(document.getElementById(id));
    });

    (cfg.clearTextIds || []).forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if ('value' in el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
            el.value = '';
        } else {
            el.textContent = '';
        }
    });

    if (cfg.charCountId) {
        const cc = document.getElementById(cfg.charCountId);
        if (cc) cc.textContent = '0 chars';
    }
    if (cfg.capacityBarId) {
        const bar = document.getElementById(cfg.capacityBarId);
        if (bar) {
            bar.style.width = '0%';
            bar.className = 'capacity-bar';
        }
    }
    if (cfg.capacityPctId) {
        const pct = document.getElementById(cfg.capacityPctId);
        if (pct) pct.textContent = '0%';
    }
    if (cfg.resultId) {
        const res = document.getElementById(cfg.resultId);
        if (res) res.classList.remove('visible');
    }
    if (cfg.btnId && cfg.btnLabel) {
        const btn = document.getElementById(cfg.btnId);
        if (btn) btn.textContent = cfg.btnLabel;
    }
    if (cfg.clearState) cfg.clearState();

    clearStatus();
}

// ─── Drag & Drop Event Attachment ─────────────────────────────────────────────
['encodeDropZone', 'decodeDropZone',
 'pdfEncodeDropZone', 'pdfDecodeDropZone',
 'audioEncodeDropZone', 'audioDecodeDropZone',
 'videoEncodeDropZone', 'videoDecodeDropZone',
 'forensicDropZone'].forEach(id => {
    const zone = document.getElementById(id);
    if (!zone) return;
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', () => zone.classList.remove('drag-over'));
});

// ─── Crypto UI Controls ───────────────────────────────────────────────────────
function toggleEncryptionUI(carrier) {
    const toggle = document.getElementById(carrier + 'EncryptToggle');
    const controls = document.getElementById(carrier + 'CryptoControls');
    const isChecked = toggle ? toggle.checked : true;
    cryptoSettings[carrier].enabled = isChecked;
    if (controls) {
        controls.style.opacity = isChecked ? '1' : '0.4';
        controls.style.pointerEvents = isChecked ? 'auto' : 'none';
    }
}

function setKeyMode(carrier, mode) {
    cryptoSettings[carrier].mode = mode;
    const btnAuto = document.getElementById(carrier + 'KeyModeAuto');
    const btnCust = document.getElementById(carrier + 'KeyModeCustom');
    const customWrap = document.getElementById(carrier + 'CustomKeyWrap');

    if (btnAuto) btnAuto.classList.toggle('active', mode === 'auto');
    if (btnCust) btnCust.classList.toggle('active', mode === 'custom');
    if (customWrap) customWrap.style.display = (mode === 'custom') ? 'flex' : 'none';
}

// ═══════════════════════════════════════════════════════════════════════════════
//  CRYPTOGRAPHY ENGINE: AES-256-CBC with PBKDF2 (SHA-256, 100,000 Rounds)
// ═══════════════════════════════════════════════════════════════════════════════

const StegoCrypto = {
    VERIFY_PREFIX: 'STEG_SEC_v1:',

    async deriveKey(passphrase, salt) {
        const enc = new TextEncoder();
        const baseKey = await window.crypto.subtle.importKey(
            'raw',
            enc.encode(passphrase),
            { name: 'PBKDF2' },
            false,
            ['deriveKey']
        );
        return await window.crypto.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: salt,
                iterations: 100000,
                hash: 'SHA-256'
            },
            baseKey,
            { name: 'AES-CBC', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    },

    async encrypt(plainText, passphrase) {
        const enc = new TextEncoder();
        const data = enc.encode(this.VERIFY_PREFIX + plainText);
        const salt = window.crypto.getRandomValues(new Uint8Array(16));
        const iv   = window.crypto.getRandomValues(new Uint8Array(16));

        const derivedKey = await this.deriveKey(passphrase, salt);
        const ciphertextBuffer = await window.crypto.subtle.encrypt(
            { name: 'AES-CBC', iv: iv },
            derivedKey,
            data
        );
        const cipherBytes = new Uint8Array(ciphertextBuffer);

        // Result: [Salt: 16B] [IV: 16B] [Ciphertext: NB]
        const packed = new Uint8Array(16 + 16 + cipherBytes.length);
        packed.set(salt, 0);
        packed.set(iv, 16);
        packed.set(cipherBytes, 32);
        return packed;
    },

    async decrypt(packedBytes, passphrase) {
        if (packedBytes.length < 33) {
            throw new Error('Encrypted payload too short or corrupted.');
        }
        const salt = packedBytes.slice(0, 16);
        const iv   = packedBytes.slice(16, 32);
        const cipherBytes = packedBytes.slice(32);

        const derivedKey = await this.deriveKey(passphrase, salt);
        try {
            const plainBuffer = await window.crypto.subtle.decrypt(
                { name: 'AES-CBC', iv: iv },
                derivedKey,
                cipherBytes
            );
            const decoded = new TextDecoder('utf-8', { fatal: true }).decode(plainBuffer);
            if (!decoded.startsWith(this.VERIFY_PREFIX)) {
                throw new Error('Verification prefix mismatch');
            }
            return decoded.slice(this.VERIFY_PREFIX.length);
        } catch (err) {
            throw new Error('Decryption failed: Incorrect secret key or corrupted carrier.');
        }
    }
};

// ─── Universal Payload Envelope Serialization ─────────────────────────────────
// Format:
// [Magic: 'STEG' (4B)] [Version: 1B] [Flags: 1B] [Len: 4B Big-Endian] [Payload] [Delimiter]
function buildStegoPacket(dataBytes, isEncrypted) {
    const magic = new Uint8Array(STEG_MAGIC);
    const version = STEG_VERSION;
    const flags = isEncrypted ? FLAG_ENCRYPTED : 0x00;
    const len = dataBytes.length;

    const header = new Uint8Array(10);
    header.set(magic, 0);
    header[4] = version;
    header[5] = flags;
    const dv = new DataView(header.buffer);
    dv.setUint32(6, len, false); // Big-Endian

    const delim = new TextEncoder().encode(DELIMITER);

    const packet = new Uint8Array(header.length + dataBytes.length + delim.length);
    packet.set(header, 0);
    packet.set(dataBytes, header.length);
    packet.set(delim, header.length + dataBytes.length);
    return packet;
}

function parseStegoPacket(bytes, startIndex = 0) {
    // Scan for magic 'STEG' (0x53, 0x54, 0x45, 0x47)
    for (let i = startIndex; i <= bytes.length - 10; i++) {
        if (bytes[i] === STEG_MAGIC[0] &&
            bytes[i+1] === STEG_MAGIC[1] &&
            bytes[i+2] === STEG_MAGIC[2] &&
            bytes[i+3] === STEG_MAGIC[3]) {

            const version = bytes[i+4];
            if (version !== 0x01) continue;
            const flags = bytes[i+5];
            const isEncrypted = (flags & FLAG_ENCRYPTED) !== 0;

            const dv = new DataView(bytes.buffer, bytes.byteOffset + i + 6, 4);
            const len = dv.getUint32(0, false);

            const payloadStart = i + 10;
            if (payloadStart + len > bytes.length) continue;

            const payloadBytes = bytes.slice(payloadStart, payloadStart + len);
            return {
                found: true,
                isEncrypted,
                payloadBytes,
                endIndex: payloadStart + len
            };
        }
    }
    return { found: false };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  1. IMAGE STEGANOGRAPHY ENGINE (PNG/BMP LSB & JPEG EOF TRAILER)
// ═══════════════════════════════════════════════════════════════════════════════

let storedImageDataURL = null;
let storedImageBlob = null;
let storedImageFileName = '';
let storedImageKey = '';
let encodeCapacityBits = 0;
let detectedImageType = 'png'; // 'png', 'bmp', 'jpeg'

function onEncodeImageChange() {
    const file = document.getElementById('encodeImage').files[0];
    if (!file) return;

    document.getElementById('encodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('encodeFileName').style.display = 'block';

    const ext = file.name.split('.').pop().toLowerCase();
    detectedImageType = (ext === 'jpg' || ext === 'jpeg' || file.type === 'image/jpeg') ? 'jpeg'
                      : (ext === 'bmp' || file.type === 'image/bmp') ? 'bmp' : 'png';

    const badge = document.getElementById('imgCarrierBadge');
    if (badge) {
        badge.style.display = 'inline-flex';
        badge.textContent = (detectedImageType === 'jpeg')
            ? 'JPEG Carrier · EOF Trailer Encapsulation (Post-FF D9)'
            : `${detectedImageType.toUpperCase()} Carrier · 24-bit RGB LSB Spatial Embedding`;
    }

    const preview = document.getElementById('encodePreview');
    preview.onload = () => {
        const c = document.getElementById('canvas');
        c.width = preview.naturalWidth;
        c.height = preview.naturalHeight;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(preview, 0, 0);

        if (detectedImageType === 'jpeg') {
            // Trailer capacity: practically unconstrained
            encodeCapacityBits = 10000000;
        } else {
            // 3 channels per pixel, 1 LSB bit each
            encodeCapacityBits = preview.naturalWidth * preview.naturalHeight * 3;
        }
        document.getElementById('capacityWrap').style.display = 'block';
        updateCapacity();
    };
    setMediaPreviewSrc(preview, file);
    document.getElementById('encodePreviewWrap').style.display = 'block';
}

function updateCapacity() {
    const text = document.getElementById('encodeText').value;
    document.getElementById('charCount').textContent = text.length + ' chars';
    if (!encodeCapacityBits) return;
    const msgBits = (text.length + 64) * 8;
    const pct = Math.min(100, Math.round((msgBits / encodeCapacityBits) * 100));
    const bar = document.getElementById('capacityBar');
    bar.style.width = pct + '%';
    bar.className = 'capacity-bar' + (pct > 90 ? ' danger' : pct > 70 ? ' warn' : '');
    document.getElementById('capacityPct').textContent = pct + '%';
}

function onDecodeImageChange() {
    const file = document.getElementById('decodeImage').files[0];
    if (!file) return;
    document.getElementById('decodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('decodeFileName').style.display = 'block';
    const preview = document.getElementById('decodePreview');
    preview.onload = null;
    setMediaPreviewSrc(preview, file);
    document.getElementById('decodePreviewWrap').style.display = 'block';
    document.getElementById('decodeText').value = '';
    clearStatus();
}

async function encode() {
    clearStatus();
    document.getElementById('imgEncodeResult').classList.remove('visible');

    const fileInput = document.getElementById('encodeImage');
    const message   = document.getElementById('encodeText').value;
    const file      = fileInput.files[0];

    if (!file) return showStatus('Please select a cover image.', 'error');
    if (!message.trim()) return showStatus('Please enter a secret message.', 'error');

    // Handle Secret Key / AES-256
    const isEncrypted = cryptoSettings.img.enabled;
    let key = '';
    if (isEncrypted) {
        if (cryptoSettings.img.mode === 'custom') {
            key = document.getElementById('imgCustomKey').value.trim();
            if (!key) return showStatus('Please enter a custom secret key or switch to Auto-Generate.', 'error');
        } else {
            key = generateKey();
        }
    }

    try {
        let payloadBytes;
        if (isEncrypted) {
            payloadBytes = await StegoCrypto.encrypt(message, key);
        } else {
            payloadBytes = new TextEncoder().encode(message);
        }

        const packet = buildStegoPacket(payloadBytes, isEncrypted);

        if (detectedImageType === 'jpeg') {
            // ─── JPEG: EOF Trailer Encapsulation ───
            const arrayBuffer = await file.arrayBuffer();
            const originalBytes = new Uint8Array(arrayBuffer);

            // Locate JPEG EOI marker (0xFF, 0xD9)
            let eoiIndex = -1;
            for (let i = originalBytes.length - 2; i >= 0; i--) {
                if (originalBytes[i] === 0xFF && originalBytes[i+1] === 0xD9) {
                    eoiIndex = i + 2;
                    break;
                }
            }
            if (eoiIndex === -1) eoiIndex = originalBytes.length;

            const combined = new Uint8Array(eoiIndex + packet.length);
            combined.set(originalBytes.slice(0, eoiIndex), 0);
            combined.set(packet, eoiIndex);

            storedImageBlob = new Blob([combined], { type: 'image/jpeg' });
            storedImageDataURL = URL.createObjectURL(storedImageBlob);
            storedImageFileName = 'stego_' + file.name.replace(/\.\w+$/, '') + '.jpg';
        } else {
            // ─── PNG / BMP: 24-bit Spatial LSB Embedding ───
            const canvas = document.getElementById('canvas');
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imgData.data;

            const totalBitsNeeded = packet.length * 8;
            const maxBits = Math.floor(data.length / 4) * 3;
            if (totalBitsNeeded > maxBits) {
                return showStatus(`Image resolution too small. Needs ${totalBitsNeeded} bits, capacity is ${maxBits} bits.`, 'error');
            }

            let byteIdx = 0;
            let bitIdx = 0;
            for (let i = 0; i < data.length && byteIdx < packet.length; i++) {
                if ((i % 4) === 3) continue; // Skip alpha channel

                const bit = (packet[byteIdx] >> (7 - bitIdx)) & 1;
                data[i] = (data[i] & 0xFE) | bit;
                bitIdx++;
                if (bitIdx === 8) {
                    bitIdx = 0;
                    byteIdx++;
                }
            }

            ctx.putImageData(imgData, 0, 0);
            storedImageDataURL = canvas.toDataURL('image/png');
            storedImageBlob = null;
            storedImageFileName = 'stego_' + file.name.replace(/\.\w+$/, '') + '.png';
        }

        storedImageKey = key;
        const keyDisplayWrap = document.getElementById('imgKeyDisplayWrap');
        if (isEncrypted) {
            keyDisplayWrap.style.display = 'block';
            document.getElementById('imgGeneratedKey').textContent = key;
        } else {
            keyDisplayWrap.style.display = 'none';
        }

        document.getElementById('imgEncodeResult').classList.add('visible');
        showStatus('Message successfully embedded into image with forensic encapsulation!', 'success');
        document.getElementById('encodeBtn').textContent = '🔒  Encode Again';
    } catch (err) {
        showStatus('Encoding error: ' + err.message, 'error');
    }
}

function downloadEncodedImage() {
    if (!storedImageDataURL) return showStatus('No encoded image available.', 'error');
    const link = document.createElement('a');
    link.download = storedImageFileName;
    link.href     = storedImageDataURL;
    link.click();
    showStatus('Stego image downloaded!', 'success');
}

function sendImageViaGmail() {
    const email = document.getElementById('imgReceiverEmail').value.trim();
    if (!email) return showStatus('Please enter the receiver\'s email address.', 'error');
    const keyInfo = storedImageKey ? `🔑 Secret Key (AES-256):\n${storedImageKey}\n\n` : 'File was embedded without AES-256 encryption.\n\n';
    const body = encodeURIComponent(
        `Hi,\n\nI have sent you an encoded steganographic image file with a hidden message.\n\n${keyInfo}` +
        `Decryption Instructions:\n1. Open StegaCrypt Suite\n2. Switch to Image Mode > Decode tab\n` +
        `3. Upload the attached image file\n4. Enter the key above if prompted\n5. Click Decode.\n\n— StegaCrypt Forensics Suite`
    );
    window.open(`https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(email)}&su=${encodeURIComponent('🔐 StegaCrypt — Secret Message & Key')}&body=${body}`, '_blank');
}

async function decode() {
    clearStatus();
    document.getElementById('decodeText').value = '';
    const fileInput  = document.getElementById('decodeImage');
    const enteredKey = document.getElementById('decodeKey').value;
    const file       = fileInput.files[0];

    if (!file) return showStatus('Please select an encoded image.', 'error');

    try {
        const arrayBuffer = await file.arrayBuffer();
        const rawBytes = new Uint8Array(arrayBuffer);

        // 1. Try scanning raw bytes first (for JPEG trailer encapsulation)
        let parsed = parseStegoPacket(rawBytes, 0);

        // 2. If not found in raw bytes, decode LSBs from canvas pixel data (PNG/BMP)
        if (!parsed.found) {
            const img = await new Promise((resolve, reject) => {
                const i = new Image();
                i.onload = () => resolve(i);
                i.onerror = reject;
                i.src = URL.createObjectURL(file);
            });

            const canvas = document.getElementById('canvas');
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            canvas.width = img.width;
            canvas.height = img.height;
            ctx.drawImage(img, 0, 0);

            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imgData.data;

            // Extract bytes from LSBs until delimiter or EOF
            const extractedBytes = [];
            let currentByte = 0;
            let bitCount = 0;

            for (let i = 0; i < data.length; i++) {
                if ((i % 4) === 3) continue; // skip alpha

                currentByte = (currentByte << 1) | (data[i] & 1);
                bitCount++;
                if (bitCount === 8) {
                    extractedBytes.push(currentByte);
                    currentByte = 0;
                    bitCount = 0;

                    // Optimization: Check for header after first 10 bytes
                    if (extractedBytes.length === 10) {
                        if (extractedBytes[0] !== STEG_MAGIC[0] ||
                            extractedBytes[1] !== STEG_MAGIC[1] ||
                            extractedBytes[2] !== STEG_MAGIC[2] ||
                            extractedBytes[3] !== STEG_MAGIC[3]) {
                            // Check legacy format fallback
                            break;
                        }
                    }
                }
            }

            const lsbBytes = new Uint8Array(extractedBytes);
            parsed = parseStegoPacket(lsbBytes, 0);

            // ─── Legacy Fallback ───
            if (!parsed.found) {
                let legacyText = '';
                let legacyByte = 0;
                let legacyBits = 0;
                for (let i = 0; i < data.length; i++) {
                    if ((i % 4) === 3) continue;
                    legacyByte = (legacyByte << 1) | (data[i] & 1);
                    legacyBits++;
                    if (legacyBits === 8) {
                        legacyText += String.fromCharCode(legacyByte);
                        legacyByte = 0;
                        legacyBits = 0;
                        if (legacyText.endsWith(DELIMITER)) {
                            const trimmed = legacyText.slice(0, -DELIMITER.length);
                            const sepIdx = trimmed.indexOf(KEY_SEPARATOR);
                            if (sepIdx !== -1) {
                                const storedKey = trimmed.slice(0, sepIdx);
                                const msg = trimmed.slice(sepIdx + KEY_SEPARATOR.length);
                                if (storedKey && storedKey !== enteredKey) {
                                    return showStatus('🔐 Wrong Secret Key! Access denied.', 'error');
                                }
                                document.getElementById('decodeText').value = msg;
                                return showStatus('Legacy stego image decoded successfully!', 'success');
                            }
                        }
                    }
                }
            }
        }

        if (!parsed.found) {
            return showStatus('No steganographic payload detected in this image.', 'error');
        }

        let revealedMessage = '';
        if (parsed.isEncrypted) {
            if (!enteredKey) {
                return showStatus('🔑 This carrier is encrypted with AES-256-CBC. Please enter the Secret Key.', 'error');
            }
            revealedMessage = await StegoCrypto.decrypt(parsed.payloadBytes, enteredKey);
        } else {
            revealedMessage = new TextDecoder('utf-8').decode(parsed.payloadBytes);
        }

        document.getElementById('decodeText').value = revealedMessage;
        showStatus('Hidden message extracted and decrypted successfully!', 'success');
    } catch (err) {
        showStatus(err.message, 'error');
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  2. PDF STEGANOGRAPHY ENGINE (EOF TRAILER ENCAPSULATION)
// ═══════════════════════════════════════════════════════════════════════════════

let storedPDFBlob = null;
let storedPDFFileName = '';
let storedPDFKey = '';

function onEncodePDFChange() {
    const file = document.getElementById('encodePDF').files[0];
    if (!file) return;
    document.getElementById('pdfEncodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('pdfEncodeFileName').style.display = 'block';

    const maxChars = Math.floor(file.size / 8);
    document.getElementById('pdfCapacityNote').textContent =
        `PDF size: ${(file.size / 1024).toFixed(1)} KB — ready for EOF trailer encapsulation.`;
    document.getElementById('pdfCapacityNote').style.display = 'block';
    clearStatus();
}

function updatePDFCapacity() {
    const text = document.getElementById('pdfEncodeMsg').value;
    document.getElementById('pdfCharCount').textContent = text.length + ' chars';
}

function onDecodePDFChange() {
    const file = document.getElementById('decodePDF').files[0];
    if (!file) return;
    document.getElementById('pdfDecodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('pdfDecodeFileName').style.display = 'block';
    document.getElementById('pdfDecodeText').value = '';
    clearStatus();
}

async function encodePDF() {
    clearStatus();
    document.getElementById('pdfEncodeResult').classList.remove('visible');

    const fileInput = document.getElementById('encodePDF');
    const message   = document.getElementById('pdfEncodeMsg').value;
    const file      = fileInput.files[0];

    if (!file) return showStatus('Please select a cover PDF file.', 'error');
    if (!message.trim()) return showStatus('Please enter a secret message.', 'error');

    const isEncrypted = cryptoSettings.pdf.enabled;
    let key = '';
    if (isEncrypted) {
        if (cryptoSettings.pdf.mode === 'custom') {
            key = document.getElementById('pdfCustomKey').value.trim();
            if (!key) return showStatus('Please enter a custom secret key or switch to Auto-Generate.', 'error');
        } else {
            key = generateKey();
        }
    }

    try {
        let payloadBytes;
        if (isEncrypted) {
            payloadBytes = await StegoCrypto.encrypt(message, key);
        } else {
            payloadBytes = new TextEncoder().encode(message);
        }

        const packet = buildStegoPacket(payloadBytes, isEncrypted);
        const originalBytes = new Uint8Array(await file.arrayBuffer());

        // Append packet after PDF body
        const combined = new Uint8Array(originalBytes.length + packet.length);
        combined.set(originalBytes, 0);
        combined.set(packet, originalBytes.length);

        storedPDFBlob = new Blob([combined], { type: 'application/pdf' });
        storedPDFFileName = 'stego_' + file.name.replace(/\.pdf$/i, '') + '.pdf';
        storedPDFKey = key;

        const keyDisplayWrap = document.getElementById('pdfKeyDisplayWrap');
        if (isEncrypted) {
            keyDisplayWrap.style.display = 'block';
            document.getElementById('pdfGeneratedKey').textContent = key;
        } else {
            keyDisplayWrap.style.display = 'none';
        }

        document.getElementById('pdfEncodeResult').classList.add('visible');
        showStatus('Message embedded into PDF successfully via EOF trailer encapsulation!', 'success');
        document.getElementById('pdfEncodeBtn').textContent = '📄  Encode Again';
    } catch (err) {
        showStatus('PDF Encode error: ' + err.message, 'error');
    }
}

function downloadEncodedPDF() {
    if (!storedPDFBlob) return showStatus('No encoded PDF available.', 'error');
    const url  = URL.createObjectURL(storedPDFBlob);
    const link = document.createElement('a');
    link.href     = url;
    link.download = storedPDFFileName;
    link.click();
    URL.revokeObjectURL(url);
    showStatus('Stego PDF downloaded!', 'success');
}

function sendPDFViaGmail() {
    const email = document.getElementById('pdfReceiverEmail').value.trim();
    if (!email) return showStatus('Please enter the receiver\'s email address.', 'error');
    const keyInfo = storedPDFKey ? `🔑 Secret Key (AES-256):\n${storedPDFKey}\n\n` : 'PDF was embedded without AES-256 encryption.\n\n';
    const body = encodeURIComponent(
        `Hi,\n\nI have sent you an encoded steganographic PDF document.\n\n${keyInfo}` +
        `Decryption Instructions:\n1. Open StegaCrypt Suite\n2. Switch to PDF Mode > Decode tab\n` +
        `3. Upload the attached PDF file\n4. Enter the key above if prompted\n5. Click Decode.\n\n— StegaCrypt Forensics Suite`
    );
    window.open(`https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(email)}&su=${encodeURIComponent('🔐 StegaCrypt — PDF Secret Message & Key')}&body=${body}`, '_blank');
}

async function decodePDF() {
    clearStatus();
    document.getElementById('pdfDecodeText').value = '';
    const fileInput  = document.getElementById('decodePDF');
    const enteredKey = document.getElementById('pdfDecodeKey').value;
    const file       = fileInput.files[0];

    if (!file) return showStatus('Please select an encoded PDF file.', 'error');

    try {
        const rawBytes = new Uint8Array(await file.arrayBuffer());

        // Scan from the end of the file backward for faster extraction
        let parsed = parseStegoPacket(rawBytes, 0);

        // Legacy Fallback Check for v1 PDF trailer format
        if (!parsed.found) {
            for (let sepIdx = rawBytes.length - 6; sepIdx >= 0; sepIdx--) {
                if (rawBytes[sepIdx] !== 0x00) continue;
                const dv = new DataView(rawBytes.buffer, rawBytes.byteOffset + sepIdx + 1, 4);
                const bitCount = dv.getUint32(0, false);
                const packedLen = Math.ceil(bitCount / 8);
                const dataStart = sepIdx + 5;
                if (dataStart + packedLen > rawBytes.length) continue;

                let binStr = '';
                for (let i = 0; i < bitCount; i++) {
                    const byteIdx = i >> 3;
                    const bitPos  = 7 - (i & 7);
                    binStr += ((rawBytes[dataStart + byteIdx] >> bitPos) & 1).toString();
                }

                let text = '';
                for (let i = 0; i + 7 < binStr.length; i += 8) {
                    text += String.fromCharCode(parseInt(binStr.substring(i, i + 8), 2));
                }

                if (text.startsWith(PDF_MAGIC)) {
                    text = text.slice(PDF_MAGIC.length);
                    const delimIdx = text.indexOf(DELIMITER);
                    if (delimIdx !== -1) {
                        const full = text.slice(0, delimIdx);
                        const sepPos = full.indexOf(KEY_SEPARATOR);
                        if (sepPos !== -1) {
                            const storedKey = full.slice(0, sepPos);
                            const message   = full.slice(sepPos + KEY_SEPARATOR.length);
                            if (storedKey && storedKey !== enteredKey) {
                                return showStatus('🔐 Wrong Secret Key! Access denied.', 'error');
                            }
                            document.getElementById('pdfDecodeText').value = message;
                            return showStatus('Legacy PDF decoded successfully!', 'success');
                        }
                    }
                }
            }
        }

        if (!parsed.found) {
            return showStatus('No steganographic payload detected in this PDF.', 'error');
        }

        let revealedMessage = '';
        if (parsed.isEncrypted) {
            if (!enteredKey) {
                return showStatus('🔑 This PDF is encrypted with AES-256-CBC. Please enter the Secret Key.', 'error');
            }
            revealedMessage = await StegoCrypto.decrypt(parsed.payloadBytes, enteredKey);
        } else {
            revealedMessage = new TextDecoder('utf-8').decode(parsed.payloadBytes);
        }

        document.getElementById('pdfDecodeText').value = revealedMessage;
        showStatus('Hidden message extracted and decrypted from PDF successfully!', 'success');
    } catch (err) {
        showStatus(err.message, 'error');
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  3. WAV AUDIO STEGANOGRAPHY ENGINE (16-BIT PCM SAMPLE LSB MANIPULATION)
// ═══════════════════════════════════════════════════════════════════════════════

let storedAudioBlob = null;
let storedAudioFileName = '';
let storedAudioKey = '';
let wavHeaderMeta = null;
let audioCapacityBits = 0;
let convertedAudioBuffer = null;

function audioBufferToWav(audioBuffer) {
    const numChannels = audioBuffer.numberOfChannels;
    const sampleRate = audioBuffer.sampleRate;
    const format = 1; // PCM
    const bitDepth = 16;
    const bytesPerSample = bitDepth / 8;
    const blockAlign = numChannels * bytesPerSample;
    const numSamples = audioBuffer.length;
    const dataSize = numSamples * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    function writeStr(offset, str) {
        for (let i = 0; i < str.length; i++) {
            view.setUint8(offset + i, str.charCodeAt(i));
        }
    }

    // RIFF identifier
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, format, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitDepth, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    const channels = [];
    for (let c = 0; c < numChannels; c++) {
        channels.push(audioBuffer.getChannelData(c));
    }

    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
        for (let c = 0; c < numChannels; c++) {
            let s = channels[c][i];
            s = Math.max(-1, Math.min(1, s));
            const intSample = s < 0 ? s * 0x8000 : s * 0x7FFF;
            view.setInt16(offset, intSample, true);
            offset += 2;
        }
    }

    return buffer;
}

function parseWavHeader(buffer) {
    const dv = new DataView(buffer);
    const u8 = new Uint8Array(buffer);

    // Verify RIFF & WAVE markers
    if (u8[0] !== 0x52 || u8[1] !== 0x49 || u8[2] !== 0x46 || u8[3] !== 0x46) {
        throw new Error('Selected file is not a valid RIFF container.');
    }
    if (u8[8] !== 0x57 || u8[9] !== 0x41 || u8[10] !== 0x56 || u8[11] !== 0x45) {
        throw new Error('Selected file is not a WAVE audio file.');
    }

    let offset = 12;
    let fmt = null;
    let dataOffset = -1;
    let dataSize = -1;

    while (offset < buffer.byteLength - 8) {
        const chunkId = String.fromCharCode(u8[offset], u8[offset+1], u8[offset+2], u8[offset+3]);
        const chunkSize = dv.getUint32(offset + 4, true); // Little-Endian for RIFF

        if (chunkId === 'fmt ') {
            fmt = {
                audioFormat:   dv.getUint16(offset + 8, true),
                numChannels:   dv.getUint16(offset + 10, true),
                sampleRate:    dv.getUint32(offset + 12, true),
                byteRate:      dv.getUint32(offset + 16, true),
                blockAlign:    dv.getUint16(offset + 20, true),
                bitsPerSample: dv.getUint16(offset + 22, true)
            };
        } else if (chunkId === 'data') {
            dataOffset = offset + 8;
            dataSize = chunkSize;
            break;
        }

        offset += 8 + chunkSize;
        if (chunkSize % 2 !== 0) offset += 1; // RIFF chunk word-alignment
    }

    if (!fmt) throw new Error('Missing "fmt " subchunk in WAV.');
    if (dataOffset === -1) throw new Error('Missing "data" subchunk in WAV.');
    if (fmt.audioFormat !== 1) throw new Error('Only uncompressed Linear PCM WAV audio is supported.');
    if (fmt.bitsPerSample !== 16 && fmt.bitsPerSample !== 8) {
        throw new Error(`Supported bit depths are 16-bit and 8-bit PCM (found ${fmt.bitsPerSample}-bit).`);
    }

    return { fmt, dataOffset, dataSize };
}

async function onEncodeAudioChange() {
    const file = document.getElementById('encodeAudio').files[0];
    if (!file) return;

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (['mp4', 'avi', 'mkv', 'mov', 'webm', 'wmv', 'flv'].includes(ext)) {
        document.getElementById('encodeAudio').value = '';
        document.getElementById('audioEncodeFileName').style.display = 'none';
        document.getElementById('audioEncodePreviewWrap').style.display = 'none';
        document.getElementById('audioSpecsBadge').style.display = 'none';
        document.getElementById('audioCapacityWrap').style.display = 'none';
        return showStatus('⚠️ Selected file is a video (' + ext.toUpperCase() + '). Please select an audio file (WAV or MP3), or switch to the Video tab.', 'error');
    }

    document.getElementById('audioEncodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('audioEncodeFileName').style.display = 'block';
    convertedAudioBuffer = null;

    try {
        let buffer = await file.arrayBuffer();
        const u8 = new Uint8Array(buffer);
        let wasConverted = false;

        // Check if file starts with RIFF....WAVE
        const isRiffWave = buffer.byteLength >= 12 &&
            u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
            u8[8] === 0x57 && u8[9] === 0x41 && u8[10] === 0x56 && u8[11] === 0x45;

        if (!isRiffWave) {
            showStatus('Converting audio to uncompressed 16-bit PCM WAV for sample LSB embedding…', 'info');
            const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtxClass) {
                throw new Error('Selected file is not a WAV file and Web Audio API is unavailable in this browser. Please use a .wav file.');
            }
            const audioCtx = new AudioCtxClass();
            const decoded = await audioCtx.decodeAudioData(buffer.slice(0));
            buffer = audioBufferToWav(decoded);
            convertedAudioBuffer = buffer;
            wasConverted = true;
        }

        wavHeaderMeta = parseWavHeader(buffer);

        // Preview audio player
        const previewPlayer = document.getElementById('audioEncodePreview');
        setMediaPreviewSrc(previewPlayer, file);
        document.getElementById('audioEncodePreviewWrap').style.display = 'block';

        // Display Specs Badge
        const badge = document.getElementById('audioSpecsBadge');
        const durationSec = (wavHeaderMeta.dataSize / wavHeaderMeta.fmt.byteRate).toFixed(1);
        const convNote = wasConverted ? ' &bull; <span style="color:#22c55e; font-weight:600;">Converted from MP3 to 16-bit PCM WAV</span>' : '';
        badge.innerHTML = `WAV 16-bit PCM &bull; ${wavHeaderMeta.fmt.sampleRate} Hz &bull; ${wavHeaderMeta.fmt.numChannels === 1 ? 'Mono' : 'Stereo'} &bull; ${durationSec}s${convNote}`;
        badge.style.display = 'inline-flex';

        // Sample capacity (1 bit per sample)
        const samplesCount = Math.floor(wavHeaderMeta.dataSize / (wavHeaderMeta.fmt.bitsPerSample / 8));
        audioCapacityBits = samplesCount;

        document.getElementById('audioCapacityWrap').style.display = 'block';
        updateAudioCapacity();
        if (wasConverted) {
            showStatus('🎵 Converted audio to uncompressed 16-bit PCM WAV in-memory! Ready to encode.', 'success');
        } else {
            clearStatus();
        }
    } catch (err) {
        showStatus('Audio format warning: ' + err.message, 'error');
    }
}

function updateAudioCapacity() {
    const text = document.getElementById('audioEncodeText').value;
    document.getElementById('audioCharCount').textContent = text.length + ' chars';
    if (!audioCapacityBits) return;
    const msgBits = (text.length + 64) * 8;
    const pct = Math.min(100, Math.round((msgBits / audioCapacityBits) * 100));
    const bar = document.getElementById('audioCapacityBar');
    bar.style.width = pct + '%';
    bar.className = 'capacity-bar' + (pct > 90 ? ' danger' : pct > 70 ? ' warn' : '');
    document.getElementById('audioCapacityPct').textContent = pct + '%';
}

function onDecodeAudioChange() {
    const file = document.getElementById('decodeAudio').files[0];
    if (!file) return;

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (['mp4', 'avi', 'mkv', 'mov', 'webm', 'wmv', 'flv'].includes(ext)) {
        document.getElementById('decodeAudio').value = '';
        document.getElementById('audioDecodeFileName').style.display = 'none';
        document.getElementById('audioDecodePreviewWrap').style.display = 'none';
        return showStatus('⚠️ Selected file is a video (' + ext.toUpperCase() + '). Please select an encoded WAV audio file, or switch to the Video tab.', 'error');
    }

    document.getElementById('audioDecodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('audioDecodeFileName').style.display = 'block';

    const preview = document.getElementById('audioDecodePreview');
    setMediaPreviewSrc(preview, file);
    document.getElementById('audioDecodePreviewWrap').style.display = 'block';
    document.getElementById('audioDecodeText').value = '';
    clearStatus();
}

async function encodeAudio() {
    clearStatus();
    document.getElementById('audioEncodeResult').classList.remove('visible');

    const fileInput = document.getElementById('encodeAudio');
    const message   = document.getElementById('audioEncodeText').value;
    const file      = fileInput.files[0];

    if (!file) return showStatus('Please select a cover WAV audio file.', 'error');
    if (!message.trim()) return showStatus('Please enter a secret message.', 'error');

    const isEncrypted = cryptoSettings.audio.enabled;
    let key = '';
    if (isEncrypted) {
        if (cryptoSettings.audio.mode === 'custom') {
            key = document.getElementById('audioCustomKey').value.trim();
            if (!key) return showStatus('Please enter a custom secret key or switch to Auto-Generate.', 'error');
        } else {
            key = generateKey();
        }
    }

    try {
        const buffer = convertedAudioBuffer ? convertedAudioBuffer.slice(0) : await file.arrayBuffer();
        const wavMeta = parseWavHeader(buffer);
        const u8 = new Uint8Array(buffer);

        let payloadBytes;
        if (isEncrypted) {
            payloadBytes = await StegoCrypto.encrypt(message, key);
        } else {
            payloadBytes = new TextEncoder().encode(message);
        }

        const packet = buildStegoPacket(payloadBytes, isEncrypted);
        const totalBits = packet.length * 8;

        const bytesPerSample = wavMeta.fmt.bitsPerSample / 8;
        const availableSamples = Math.floor(wavMeta.dataSize / bytesPerSample);

        if (totalBits > availableSamples) {
            return showStatus(`Audio clip is too short. Message requires ${totalBits} samples, but file has only ${availableSamples}.`, 'error');
        }

        // LSB sample manipulation:
        // In 16-bit Little-Endian PCM, low-order byte is at (sampleIndex * 2)
        let bitIndex = 0;
        let byteIndex = 0;

        for (let s = 0; s < availableSamples && byteIndex < packet.length; s++) {
            const sampleByteOffset = wavMeta.dataOffset + (s * bytesPerSample);
            const bit = (packet[byteIndex] >> (7 - bitIndex)) & 1;

            u8[sampleByteOffset] = (u8[sampleByteOffset] & 0xFE) | bit;

            bitIndex++;
            if (bitIndex === 8) {
                bitIndex = 0;
                byteIndex++;
            }
        }

        storedAudioBlob = new Blob([u8], { type: 'audio/wav' });
        storedAudioFileName = 'stego_' + file.name.replace(/\.[^/.]+$/, '') + '.wav';
        storedAudioKey = key;

        const keyDisplayWrap = document.getElementById('audioKeyDisplayWrap');
        if (isEncrypted) {
            keyDisplayWrap.style.display = 'block';
            document.getElementById('audioGeneratedKey').textContent = key;
        } else {
            keyDisplayWrap.style.display = 'none';
        }

        const resPlayer = document.getElementById('audioResultPlayer');
        setMediaPreviewSrc(resPlayer, storedAudioBlob);

        document.getElementById('audioEncodeResult').classList.add('visible');
        showStatus('Message embedded into 16-bit PCM WAV audio samples successfully!', 'success');
        document.getElementById('audioEncodeBtn').textContent = '🎵  Encode Again';
    } catch (err) {
        showStatus('Audio encode error: ' + err.message, 'error');
    }
}

function downloadEncodedAudio() {
    if (!storedAudioBlob) return showStatus('No encoded WAV audio available.', 'error');
    const url  = URL.createObjectURL(storedAudioBlob);
    const link = document.createElement('a');
    link.href     = url;
    link.download = storedAudioFileName;
    link.click();
    URL.revokeObjectURL(url);
    showStatus('Stego WAV audio downloaded!', 'success');
}

function sendAudioViaGmail() {
    const email = document.getElementById('audioReceiverEmail').value.trim();
    if (!email) return showStatus('Please enter the receiver\'s email address.', 'error');
    const keyInfo = storedAudioKey ? `🔑 Secret Key (AES-256):\n${storedAudioKey}\n\n` : 'Audio was encoded without AES-256 encryption.\n\n';
    const body = encodeURIComponent(
        `Hi,\n\nI have sent you an encoded steganographic WAV audio recording.\n\n${keyInfo}` +
        `Decryption Instructions:\n1. Open StegaCrypt Suite\n2. Switch to Audio (WAV) Mode > Decode tab\n` +
        `3. Upload the attached WAV file\n4. Enter the key above if prompted\n5. Click Decode.\n\n— StegaCrypt Forensics Suite`
    );
    window.open(`https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(email)}&su=${encodeURIComponent('🔐 StegaCrypt — Audio Secret Message & Key')}&body=${body}`, '_blank');
}

async function decodeAudio() {
    clearStatus();
    document.getElementById('audioDecodeText').value = '';
    const fileInput  = document.getElementById('decodeAudio');
    const enteredKey = document.getElementById('audioDecodeKey').value;
    const file       = fileInput.files[0];

    if (!file) return showStatus('Please select an encoded WAV audio file.', 'error');

    try {
        const buffer = await file.arrayBuffer();
        const u8 = new Uint8Array(buffer);
        const isRiff = buffer.byteLength >= 4 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46;
        if (!isRiff) {
            return showStatus('⚠️ Selected file is not a WAV file. MP3 and compressed formats do not contain raw PCM sample LSBs. Please select the encoded .wav file downloaded during encoding.', 'error');
        }
        const wavMeta = parseWavHeader(buffer);

        const bytesPerSample = wavMeta.fmt.bitsPerSample / 8;
        const availableSamples = Math.floor(wavMeta.dataSize / bytesPerSample);

        // Extract LSBs from audio samples
        const extractedBytes = [];
        let currentByte = 0;
        let bitCount = 0;

        for (let s = 0; s < availableSamples; s++) {
            const sampleByteOffset = wavMeta.dataOffset + (s * bytesPerSample);
            const bit = u8[sampleByteOffset] & 1;

            currentByte = (currentByte << 1) | bit;
            bitCount++;
            if (bitCount === 8) {
                extractedBytes.push(currentByte);
                currentByte = 0;
                bitCount = 0;

                // Fast pre-check: verify magic after 10 bytes
                if (extractedBytes.length === 10) {
                    if (extractedBytes[0] !== STEG_MAGIC[0] ||
                        extractedBytes[1] !== STEG_MAGIC[1] ||
                        extractedBytes[2] !== STEG_MAGIC[2] ||
                        extractedBytes[3] !== STEG_MAGIC[3]) {
                        // Not a valid stego packet in audio
                        break;
                    }
                }
            }
        }

        const lsbBytes = new Uint8Array(extractedBytes);
        const parsed = parseStegoPacket(lsbBytes, 0);

        if (!parsed.found) {
            return showStatus('No steganographic payload detected in this WAV audio file.', 'error');
        }

        let revealedMessage = '';
        if (parsed.isEncrypted) {
            if (!enteredKey) {
                return showStatus('🔑 This audio is encrypted with AES-256-CBC. Please enter the Secret Key.', 'error');
            }
            revealedMessage = await StegoCrypto.decrypt(parsed.payloadBytes, enteredKey);
        } else {
            revealedMessage = new TextDecoder('utf-8').decode(parsed.payloadBytes);
        }

        document.getElementById('audioDecodeText').value = revealedMessage;
        showStatus('Hidden message extracted and decrypted from audio samples successfully!', 'success');
    } catch (err) {
        showStatus(err.message, 'error');
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  4. VIDEO STEGANOGRAPHY ENGINE (MP4 / AVI CHUNK-TRAILER INJECTION)
// ═══════════════════════════════════════════════════════════════════════════════

let storedVideoBlob = null;
let storedVideoFileName = '';
let storedVideoKey = '';

function onEncodeVideoChange() {
    const file = document.getElementById('encodeVideo').files[0];
    if (!file) return;

    document.getElementById('videoEncodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('videoEncodeFileName').style.display = 'block';

    const ext = file.name.split('.').pop().toLowerCase();
    const isMP4 = (ext === 'mp4' || file.type.includes('mp4'));
    const isAVI = (ext === 'avi' || file.type.includes('avi') || file.type.includes('msvideo'));

    const badge = document.getElementById('videoSpecsBadge');
    badge.innerHTML = `${isMP4 ? 'MP4 (ISOBMFF)' : isAVI ? 'AVI (RIFF)' : 'Video Container'} &bull; ${(file.size / (1024*1024)).toFixed(2)} MB &bull; Chunk-Trailer Encapsulation`;
    badge.style.display = 'inline-flex';

    const preview = document.getElementById('videoEncodePreview');
    setMediaPreviewSrc(preview, file);
    document.getElementById('videoEncodePreviewWrap').style.display = 'block';
    clearStatus();
}

function updateVideoCapacity() {
    const text = document.getElementById('videoEncodeText').value;
    document.getElementById('videoCharCount').textContent = text.length + ' chars';
}

function onDecodeVideoChange() {
    const file = document.getElementById('decodeVideo').files[0];
    if (!file) return;
    document.getElementById('videoDecodeFileName').textContent = '📎 ' + file.name;
    document.getElementById('videoDecodeFileName').style.display = 'block';

    const preview = document.getElementById('videoDecodePreview');
    setMediaPreviewSrc(preview, file);
    document.getElementById('videoDecodePreviewWrap').style.display = 'block';
    document.getElementById('videoDecodeText').value = '';
    clearStatus();
}

async function encodeVideo() {
    clearStatus();
    document.getElementById('videoEncodeResult').classList.remove('visible');

    const fileInput = document.getElementById('encodeVideo');
    const message   = document.getElementById('videoEncodeText').value;
    const file      = fileInput.files[0];

    if (!file) return showStatus('Please select a cover video file.', 'error');
    if (!message.trim()) return showStatus('Please enter a secret message.', 'error');

    const isEncrypted = cryptoSettings.video.enabled;
    let key = '';
    if (isEncrypted) {
        if (cryptoSettings.video.mode === 'custom') {
            key = document.getElementById('videoCustomKey').value.trim();
            if (!key) return showStatus('Please enter a custom secret key or switch to Auto-Generate.', 'error');
        } else {
            key = generateKey();
        }
    }

    try {
        let payloadBytes;
        if (isEncrypted) {
            payloadBytes = await StegoCrypto.encrypt(message, key);
        } else {
            payloadBytes = new TextEncoder().encode(message);
        }

        const packet = buildStegoPacket(payloadBytes, isEncrypted);
        const originalBytes = new Uint8Array(await file.arrayBuffer());

        // Top-level atom / container-safe chunk trailer injection:
        // [Original Video Data] + [Stego Packet]
        const combined = new Uint8Array(originalBytes.length + packet.length);
        combined.set(originalBytes, 0);
        combined.set(packet, originalBytes.length);

        const mime = file.type || 'video/mp4';
        storedVideoBlob = new Blob([combined], { type: mime });
        storedVideoFileName = 'stego_' + file.name;
        storedVideoKey = key;

        const keyDisplayWrap = document.getElementById('videoKeyDisplayWrap');
        if (isEncrypted) {
            keyDisplayWrap.style.display = 'block';
            document.getElementById('videoGeneratedKey').textContent = key;
        } else {
            keyDisplayWrap.style.display = 'none';
        }

        const resPlayer = document.getElementById('videoResultPlayer');
        setMediaPreviewSrc(resPlayer, storedVideoBlob);

        document.getElementById('videoEncodeResult').classList.add('visible');
        showStatus('Message successfully encapsulated into video container trailer!', 'success');
        document.getElementById('videoEncodeBtn').textContent = '🎬  Encode Again';
    } catch (err) {
        showStatus('Video encode error: ' + err.message, 'error');
    }
}

function downloadEncodedVideo() {
    if (!storedVideoBlob) return showStatus('No encoded video available.', 'error');
    const url  = URL.createObjectURL(storedVideoBlob);
    const link = document.createElement('a');
    link.href     = url;
    link.download = storedVideoFileName;
    link.click();
    URL.revokeObjectURL(url);
    showStatus('Stego video downloaded!', 'success');
}

function sendVideoViaGmail() {
    const email = document.getElementById('videoReceiverEmail').value.trim();
    if (!email) return showStatus('Please enter the receiver\'s email address.', 'error');
    const keyInfo = storedVideoKey ? `🔑 Secret Key (AES-256):\n${storedVideoKey}\n\n` : 'Video was encoded without AES-256 encryption.\n\n';
    const body = encodeURIComponent(
        `Hi,\n\nI have sent you an encoded steganographic video clip.\n\n${keyInfo}` +
        `Decryption Instructions:\n1. Open StegaCrypt Suite\n2. Switch to Video Mode > Decode tab\n` +
        `3. Upload the attached video file\n4. Enter the key above if prompted\n5. Click Decode.\n\n— StegaCrypt Forensics Suite`
    );
    window.open(`https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(email)}&su=${encodeURIComponent('🔐 StegaCrypt — Video Secret Message & Key')}&body=${body}`, '_blank');
}

async function decodeVideo() {
    clearStatus();
    document.getElementById('videoDecodeText').value = '';
    const fileInput  = document.getElementById('decodeVideo');
    const enteredKey = document.getElementById('videoDecodeKey').value;
    const file       = fileInput.files[0];

    if (!file) return showStatus('Please select an encoded video file.', 'error');

    try {
        const rawBytes = new Uint8Array(await file.arrayBuffer());
        const parsed = parseStegoPacket(rawBytes, 0);

        if (!parsed.found) {
            return showStatus('No steganographic payload detected in this video container.', 'error');
        }

        let revealedMessage = '';
        if (parsed.isEncrypted) {
            if (!enteredKey) {
                return showStatus('🔑 This video is encrypted with AES-256-CBC. Please enter the Secret Key.', 'error');
            }
            revealedMessage = await StegoCrypto.decrypt(parsed.payloadBytes, enteredKey);
        } else {
            revealedMessage = new TextDecoder('utf-8').decode(parsed.payloadBytes);
        }

        document.getElementById('videoDecodeText').value = revealedMessage;
        showStatus('Hidden message extracted and decrypted from video container successfully!', 'success');
    } catch (err) {
        showStatus(err.message, 'error');
    }
}
