import Papa from 'papaparse';
import { ROLE_CATEGORIES } from '../types';
import type { Participant, RoleCategory } from '../types';

export interface ParsedImportRow {
  participant_id: string;
  full_name: string;
  email: string;
  role_category: RoleCategory;
  institution: string;
  shirt_size: string;
}

const HEADER_ALIASES: Record<string, keyof ParsedImportRow> = {
  participant_id: 'participant_id',
  id_tiket: 'participant_id',
  id: 'participant_id',
  ticket_id: 'participant_id',
  full_name: 'full_name',
  nama_lengkap: 'full_name',
  nama: 'full_name',
  name: 'full_name',
  email: 'email',
  alamat_email: 'email',
  surel: 'email',
  role_category: 'role_category',
  kategori: 'role_category',
  category: 'role_category',
  role: 'role_category',
  institution: 'institution',
  institusi: 'institution',
  asal: 'institution',
  perusahaan: 'institution',
  universitas: 'institution',
  shirt_size: 'shirt_size',
  ukuran_kaos: 'shirt_size',
  ukuran: 'shirt_size',
  paket: 'shirt_size',
};

function normalizeHeader(raw: string): keyof ParsedImportRow | null {
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return HEADER_ALIASES[key] ?? null;
}

function normalizeCategory(raw: string): RoleCategory {
  const trimmed = raw.trim().toLowerCase();
  const exact = ROLE_CATEGORIES.find((c) => c.toLowerCase() === trimmed);
  if (exact) return exact;
  if (trimmed.includes('speak') || trimmed.includes('pembicara')) return 'Speaker';
  if (trimmed.includes('org') || trimmed.includes('panitia')) return 'Organizer';
  if (trimmed.includes('volun') || trimmed.includes('relawan')) return 'Volunteer';
  if (trimmed.includes('walk') || trimmed.includes('on-site') || trimmed.includes('onsite')) return 'Walk-In';
  return 'Attendee';
}

function mapRawObjects(records: Array<Record<string, unknown>>): ParsedImportRow[] {
  return records
    .map((record) => {
      const mapped: Partial<ParsedImportRow> = {};
      for (const [key, val] of Object.entries(record)) {
        const targetField = normalizeHeader(key);
        if (targetField) {
          const text = val === null || val === undefined ? '' : String(val).trim();
          if (targetField === 'role_category') {
            mapped.role_category = normalizeCategory(text || 'Attendee');
          } else {
            mapped[targetField] = text;
          }
        }
      }
      return {
        participant_id: mapped.participant_id ?? '',
        full_name: mapped.full_name ?? '',
        email: mapped.email ?? '',
        role_category: mapped.role_category ?? 'Attendee',
        institution: mapped.institution ?? '',
        shirt_size: mapped.shirt_size ?? '',
      };
    })
    .filter(
      (r) =>
        r.participant_id.length > 0 ||
        r.full_name.length > 0 ||
        r.email.length > 0
    );
}

export async function parseParticipantFile(file: File): Promise<ParsedImportRow[]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv') || file.type.includes('csv') || file.type === 'text/plain') {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    return mapRawObjects(parsed.data);
  }

  if (lowerName.endsWith('.xlsx')) {
    const ExcelJS = (await import('exceljs')).default;
    const buffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) return [];

    const headers: string[] = [];
    const records: Array<Record<string, unknown>> = [];

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          headers[colNumber] = String(cell.value ?? '').trim();
        });
        return;
      }
      const obj: Record<string, unknown> = {};
      let hasData = false;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const header = headers[colNumber];
        if (!header) return;
        const val = cell.text || (cell.value !== null && cell.value !== undefined ? String(cell.value) : '');
        if (val.trim()) hasData = true;
        obj[header] = val;
      });
      if (hasData) records.push(obj);
    });

    return mapRawObjects(records);
  }

  throw new Error('Format berkas tidak didukung. Gunakan file .csv atau .xlsx.');
}

function escapeSpreadsheetFormula(value: string): string {
  if (!value) return '';
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsvTemplate(): void {
  const templateRows = [
    {
      participant_id: 'DEVFEST-BGR-001',
      full_name: 'Nadia Kusuma',
      email: 'nadia.kusuma@example.com',
      role_category: 'Attendee',
      institution: 'Institut Pertanian Bogor',
      shirt_size: 'M',
    },
    {
      participant_id: 'DEVFEST-BGR-002',
      full_name: 'Raka Pratama',
      email: 'raka.pratama@example.com',
      role_category: 'Speaker',
      institution: 'Google Developer Expert',
      shirt_size: 'L',
    },
  ];
  const csv = Papa.unparse(templateRows);
  downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }), 'template_peserta_gdg_bogor_devfest.csv');
}

export function exportParticipantsCsv(participants: Participant[]): void {
  const rows = participants.map((p) => ({
    participant_id: escapeSpreadsheetFormula(p.participant_id),
    full_name: escapeSpreadsheetFormula(p.full_name),
    email: escapeSpreadsheetFormula(p.email),
    role_category: p.role_category,
    institution: escapeSpreadsheetFormula(p.institution),
    shirt_size: escapeSpreadsheetFormula(p.shirt_size),
    checkin_status: p.checkin_status ? 'Hadir' : 'Belum Hadir',
    checkin_timestamp: p.checkin_timestamp ?? '',
    checked_in_by: p.checked_in_by ?? '',
    swag_claimed: p.swag_claimed ? 'Sudah Diambil' : 'Belum',
    swag_claimed_at: p.swag_claimed_at ?? '',
  }));
  const csv = Papa.unparse(rows);
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }), `laporan_kehadiran_gdg_bogor_${dateTag}.csv`);
}

export async function exportParticipantsXlsx(participants: Participant[]): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GDG Bogor DevFest Check-In System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Kehadiran DevFest');
  sheet.columns = [
    { header: 'ID Tiket', key: 'participant_id', width: 22 },
    { header: 'Nama Lengkap', key: 'full_name', width: 28 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Kategori', key: 'role_category', width: 14 },
    { header: 'Institusi', key: 'institution', width: 26 },
    { header: 'Ukuran Kaos', key: 'shirt_size', width: 14 },
    { header: 'Status Kehadiran', key: 'checkin_status', width: 18 },
    { header: 'Waktu Check-In', key: 'checkin_timestamp', width: 26 },
    { header: 'Petugas Check-In', key: 'checked_in_by', width: 26 },
    { header: 'Status Swag', key: 'swag_claimed', width: 16 },
    { header: 'Waktu Ambil Swag', key: 'swag_claimed_at', width: 26 },
  ];

  sheet.getRow(1).font = { bold: true };

  for (const p of participants) {
    sheet.addRow({
      participant_id: escapeSpreadsheetFormula(p.participant_id),
      full_name: escapeSpreadsheetFormula(p.full_name),
      email: escapeSpreadsheetFormula(p.email),
      role_category: p.role_category,
      institution: escapeSpreadsheetFormula(p.institution),
      shirt_size: escapeSpreadsheetFormula(p.shirt_size),
      checkin_status: p.checkin_status ? 'Hadir' : 'Belum Hadir',
      checkin_timestamp: p.checkin_timestamp ?? '',
      checked_in_by: p.checked_in_by ?? '',
      swag_claimed: p.swag_claimed ? 'Sudah Diambil' : 'Belum',
      swag_claimed_at: p.swag_claimed_at ?? '',
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `laporan_kehadiran_gdg_bogor_${dateTag}.xlsx`
  );
}

export const SAMPLE_DEVFEST_ROWS: ParsedImportRow[] = [
  {
    participant_id: 'DFB-2026-001',
    full_name: 'Alya Putri Maharani',
    email: 'alya.maharani@ipb.ac.id',
    role_category: 'Attendee',
    institution: 'IPB University',
    shirt_size: 'M',
  },
  {
    participant_id: 'DFB-2026-002',
    full_name: 'Dimas Rizky Nugroho',
    email: 'dimas.nugroho@techbogor.id',
    role_category: 'Speaker',
    institution: 'Google Developer Expert Android',
    shirt_size: 'L',
  },
  {
    participant_id: 'DFB-2026-003',
    full_name: 'Fajar Ramadhan',
    email: 'fajar.ramadhan@gdgbogor.org',
    role_category: 'Organizer',
    institution: 'GDG Bogor Core Team',
    shirt_size: 'XL',
  },
  {
    participant_id: 'DFB-2026-004',
    full_name: 'Siti Nurhaliza Wijaya',
    email: 'siti.wijaya@pakuan.ac.id',
    role_category: 'Volunteer',
    institution: 'Universitas Pakuan',
    shirt_size: 'S',
  },
  {
    participant_id: 'DFB-2026-005',
    full_name: 'Bagus Hendrawan',
    email: 'bagus.hendrawan@cloudlabs.id',
    role_category: 'Attendee',
    institution: 'CloudLabs Nusantara',
    shirt_size: 'L',
  },
  {
    participant_id: 'DFB-2026-006',
    full_name: 'Citra Dewi Lestari',
    email: 'citra.lestari@binus.ac.id',
    role_category: 'Attendee',
    institution: 'BINUS University',
    shirt_size: 'M',
  },
  {
    participant_id: 'DFB-2026-007',
    full_name: 'Reza Mahendra',
    email: 'reza.mahendra@studioapps.id',
    role_category: 'Speaker',
    institution: 'GDE Cloud & AI',
    shirt_size: 'L',
  },
  {
    participant_id: 'DFB-2026-008',
    full_name: 'Tania Kartika Sari',
    email: 'tania.sari@gdgbogor.org',
    role_category: 'Volunteer',
    institution: 'SMK Wikrama Bogor',
    shirt_size: 'M',
  },
];
