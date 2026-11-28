import QRCode from 'qrcode';
import type { Participant } from '../types';

export interface SharableTicketAsset {
  dataUrl: string;
  blob: Blob;
  fileName: string;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateSharableQrTicketImage(
  participant: Participant
): Promise<SharableTicketAsset> {
  const width = 760;
  const height = 980;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia untuk membuat gambar tiket.');
  }

  // Outer neutral canvas
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Ticket card container
  const pad = 36;
  const cardX = pad;
  const cardY = pad;
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  const radius = 24;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, radius);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();
  ctx.clip();

  // Brand top bar (#1A73E8)
  ctx.fillStyle = '#1A73E8';
  ctx.fillRect(cardX, cardY, cardW, 136);

  ctx.fillStyle = '#DBEAFE';
  ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText('GOOGLE LOUNGE · GDG BOGOR', cardX + 44, cardY + 56);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('DevFest Digital Ticket', cardX + 44, cardY + 102);

  // QR Code generation onto temporary canvas
  const qrSize = 380;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, participant.participant_id, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });

  const qrBoxSize = 420;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = cardY + 178;

  ctx.beginPath();
  ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  ctx.drawImage(qrCanvas, qrBoxX + 20, qrBoxY + 20, qrSize, qrSize);

  // Participant ID below QR
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillText(participant.participant_id, width / 2, qrBoxY + qrBoxSize + 50);

  // Divider hairline
  const divY = qrBoxY + qrBoxSize + 80;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + 44, divY);
  ctx.lineTo(cardX + cardW - 44, divY);
  ctx.stroke();

  // Participant Name
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  const nameLines = wrapText(ctx, participant.full_name, cardW - 88).slice(0, 2);
  let textY = divY + 52;
  for (const line of nameLines) {
    ctx.fillText(line, width / 2, textY);
    textY += 40;
  }

  // Metadata line (Category · Institution · Shirt Size)
  const metaParts: string[] = [participant.role_category];
  if (participant.institution) metaParts.push(participant.institution);
  if (participant.shirt_size) metaParts.push(`Kaos ${participant.shirt_size}`);

  ctx.fillStyle = '#475569';
  ctx.font = '500 21px "DM Sans", system-ui, sans-serif';
  const metaLines = wrapText(ctx, metaParts.join(' · '), cardW - 88).slice(0, 2);
  textY += 4;
  for (const line of metaLines) {
    ctx.fillText(line, width / 2, textY);
    textY += 28;
  }

  // Footer instruction
  ctx.fillStyle = '#64748B';
  ctx.font = '400 18px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    'Tunjukkan QR Code ini kepada panitia di meja registrasi DevFest.',
    width / 2,
    cardY + cardH - 36
  );

  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Gagal mengekspor gambar PNG.'));
    }, 'image/png');
  });

  const safeId = participant.participant_id.replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    dataUrl,
    blob,
    fileName: `tiket-devfest-${safeId}.png`,
  };
}
