export interface OutpassSignatureEntry {
  signature?: string;
  signer_name?: string;
  signed_at?: string;
  notes?: string;
}

export interface OutpassSignatureMeta {
  student?: OutpassSignatureEntry;
  warden?: OutpassSignatureEntry;
  return_verification?: OutpassSignatureEntry;
}

export interface OutpassPdfInput {
  id: string;
  student_name: string;
  roll_number: string;
  room_details: string;
  purpose: string;
  destination_address: string;
  departure_time: string;
  expected_return_time: string;
  actual_return_time?: string | null;
  parent_phone: string;
  parent_otp_verified?: boolean;
  warden_status: string;
  guard_exit_time?: string | null;
  guard_entry_time?: string | null;
  signatures?: OutpassSignatureMeta;
}

function escapePdfText(text: string): string {
  return String(text || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function dataUrlToJpegBytes(dataUrl?: string): Uint8Array | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/jpeg;base64,')) return null;
  try {
    const b64 = dataUrl.split(',')[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) break;
    const marker = bytes[i + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6];
      const width = (bytes[i + 7] << 8) | bytes[i + 8];
      return { width: width || 440, height: height || 110 };
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    i += 2 + len;
  }
  return { width: 440, height: 110 };
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/** Generates a standards-compliant PDF 1.4 binary with embedded JPEG signature images and triggers download. */
export function downloadOutpassPdf(pass: OutpassPdfInput): void {
  const enc = new TextEncoder();
  const fmt = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'N/A';

  const stuSigBytes = dataUrlToJpegBytes(pass.signatures?.student?.signature);
  const warSigBytes = dataUrlToJpegBytes(pass.signatures?.warden?.signature);

  const lines: Array<{ text: string; x: number; y: number; size?: number; bold?: boolean }> = [
    { text: 'OFFICIAL HOSTEL GATE OUT-PASS', x: 50, y: 785, size: 16, bold: true },
    { text: `Pass ID: ${pass.id}`, x: 50, y: 765, size: 9 },
    { text: `Status: ${pass.warden_status || 'Pending'}`, x: 420, y: 765, size: 11, bold: true },

    { text: 'STUDENT & HOSTEL DETAILS', x: 50, y: 732, size: 11, bold: true },
    { text: `Student Name: ${pass.student_name}`, x: 50, y: 712, size: 10 },
    { text: `Student ID / Roll: ${pass.roll_number}`, x: 330, y: 712, size: 10 },
    { text: `Hostel Block & Room: ${pass.room_details}`, x: 50, y: 694, size: 10 },
    { text: `Parent Phone: ${pass.parent_phone} (${pass.parent_otp_verified ? 'Verified' : 'Pending'})`, x: 330, y: 694, size: 10 },

    { text: 'MOVEMENT & TIMING', x: 50, y: 660, size: 11, bold: true },
    { text: `Destination: ${pass.destination_address}`, x: 50, y: 640, size: 10 },
    { text: `Purpose: ${pass.purpose}`, x: 50, y: 622, size: 10 },
    { text: `Departure Time: ${fmt(pass.departure_time)}`, x: 50, y: 604, size: 10 },
    { text: `Expected Return: ${fmt(pass.expected_return_time)}`, x: 330, y: 604, size: 10 },
    { text: `Gate Exit Logged: ${fmt(pass.guard_exit_time)}`, x: 50, y: 586, size: 10 },
    { text: `Actual Return Logged: ${fmt(pass.actual_return_time || pass.guard_entry_time)}`, x: 330, y: 586, size: 10 },

    { text: 'DIGITAL SIGNATURES & VERIFICATION', x: 50, y: 545, size: 11, bold: true },
    { text: 'Student Digital Signature:', x: 50, y: 525, size: 10, bold: true },
    {
      text: pass.signatures?.student?.signer_name
        ? `Signed by ${pass.signatures.student.signer_name} (${fmt(pass.signatures.student.signed_at)})`
        : 'Not signed',
      x: 50,
      y: 440,
      size: 8,
    },
    { text: 'Warden Approval Signature:', x: 320, y: 525, size: 10, bold: true },
    {
      text: pass.signatures?.warden?.signer_name
        ? `Approved by ${pass.signatures.warden.signer_name} (${fmt(pass.signatures.warden.signed_at)})`
        : 'Pending Warden signature',
      x: 320,
      y: 440,
      size: 8,
    },

    { text: 'RETURN VERIFICATION', x: 50, y: 400, size: 11, bold: true },
    {
      text: pass.signatures?.return_verification?.signer_name
        ? `Verified by ${pass.signatures.return_verification.signer_name} at ${fmt(pass.signatures.return_verification.signed_at)}`
        : `Status: ${pass.warden_status === 'Returned' ? 'Returned & Verified' : 'Awaiting Return Verification'}`,
      x: 50,
      y: 380,
      size: 10,
    },
    {
      text: `Verification Notes: ${pass.signatures?.return_verification?.notes || 'None'}`,
      x: 50,
      y: 362,
      size: 9,
    },
  ];

  const streamParts: string[] = [
    '0.5 w 45 755 m 550 755 l S',
    '45 680 m 550 680 l S',
    '45 570 m 550 570 l S',
    '45 425 m 550 425 l S',
    '50 455 210 60 re S',
    '320 455 210 60 re S',
  ];

  for (const l of lines) {
    const font = l.bold ? '/F2' : '/F1';
    const sz = l.size || 10;
    streamParts.push(`BT ${font} ${sz} Tf ${l.x} ${l.y} Td (${escapePdfText(l.text)}) Tj ET`);
  }

  if (stuSigBytes) {
    streamParts.push('q 200 0 0 54 55 458 cm /ImStu Do Q');
  }
  if (warSigBytes) {
    streamParts.push('q 200 0 0 54 325 458 cm /ImWar Do Q');
  }

  const contentStream = streamParts.join('\n');
  const objects: Uint8Array[] = [];
  const offsets: number[] = [0];

  const addObj = (body: string | Uint8Array) => {
    const idx = objects.length + 1;
    const header = enc.encode(`${idx} 0 obj\n`);
    const footer = enc.encode('\nendobj\n');
    const payload = typeof body === 'string' ? enc.encode(body) : body;
    objects.push(concatUint8Arrays([header, payload, footer]));
    return idx;
  };

  // 1: Catalog, 2: Pages, 3: Page, 4: Font Regular, 5: Font Bold, 6: Content
  addObj('<< /Type /Catalog /Pages 2 0 R >>');
  addObj('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');

  let stuImgObj = 0;
  let warImgObj = 0;
  const xObjRefs: string[] = [];
  if (stuSigBytes) stuImgObj = 7;
  if (warSigBytes) warImgObj = stuImgObj ? 8 : 7;
  if (stuImgObj) xObjRefs.push(`/ImStu ${stuImgObj} 0 R`);
  if (warImgObj) xObjRefs.push(`/ImWar ${warImgObj} 0 R`);

  const xObjDict = xObjRefs.length ? `/XObject << ${xObjRefs.join(' ')} >>` : '';
  addObj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> ${xObjDict} >> /Contents 6 0 R >>`);
  addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  addObj(`<< /Length ${enc.encode(contentStream).length} >>\nstream\n${contentStream}\nendstream`);

  const addJpegObj = (bytes: Uint8Array) => {
    const dim = parseJpegDimensions(bytes);
    const head = enc.encode(
      `<< /Type /XObject /Subtype /Image /Width ${dim.width} /Height ${dim.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`
    );
    const tail = enc.encode('\nendstream');
    addObj(concatUint8Arrays([head, bytes, tail]));
  };

  if (stuSigBytes) addJpegObj(stuSigBytes);
  if (warSigBytes) addJpegObj(warSigBytes);

  const header = enc.encode('%PDF-1.4\n');
  let cursor = header.length;
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }

  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const xref = enc.encode(xrefLines.join(''));
  const trailer = enc.encode(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF`);

  const pdfBytes = concatUint8Arrays([header, ...objects, xref, trailer]);
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Hostel_OutPass_${(pass.roll_number || 'STU').replace(/[^a-z0-9_-]/gi, '')}_${pass.id.slice(0, 8)}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
