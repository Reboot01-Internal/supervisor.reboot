import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import templateUrl from '../assets/supervisor-support-template.docx?url';

const wordNamespace = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const documentPath = 'word/document.xml';
export const monthlyStipend = 40;

export type PaymentDetails = { cpr: string; iban: string };
export type StipendRecipient = PaymentDetails & { name: string };

export function normalizeSupervisorName(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizePaymentDetails(details: PaymentDetails): PaymentDetails {
  return { cpr: details.cpr.replace(/\s+/g, ''), iban: details.iban.replace(/\s+/g, '').toUpperCase() };
}

export function validPaymentDetails({ cpr, iban }: PaymentDetails) {
  return /^\d{9}$/.test(cpr) && /^BH\d{2}[A-Z]{4}[A-Z0-9]{14}$/.test(iban);
}

export async function readSupportDocument(file: File) {
  const entry = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: file => file.name === documentPath && file.originalSize < 2_000_000,
  })[documentPath];
  if (!entry) throw new Error('Choose a Supervisor Support Program Word document.');
  const xml = new DOMParser().parseFromString(strFromU8(entry), 'application/xml');
  const text = (cell: Element) => Array.from(cell.getElementsByTagNameNS(wordNamespace, 't'), node => node.textContent ?? '').join('').trim();
  const rows = Array.from(xml.getElementsByTagNameNS(wordNamespace, 'tr'), row =>
    Array.from(row.getElementsByTagNameNS(wordNamespace, 'tc'), text)
  );
  const header = rows.findIndex(([cpr, name, iban]) => cpr === 'CPR No' && name === 'Student Name' && iban === 'IBAN No');
  if (header < 0) throw new Error('This document does not contain the expected CPR, student name, and IBAN columns.');
  const details = new Map<string, PaymentDetails>();
  const duplicates = new Set<string>();
  for (const [cpr, name, iban] of rows.slice(header + 1)) {
    if (!name || !iban) continue;
    const payment = normalizePaymentDetails({ cpr, iban });
    if (!validPaymentDetails(payment)) continue;
    const key = normalizeSupervisorName(name);
    if (details.has(key)) duplicates.add(key);
    details.set(key, payment);
  }
  for (const key of duplicates) details.delete(key);
  return details;
}

const xmlEscape = (value: string) => value.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!);

export function buildSupportDocument(template: Uint8Array, month: string, recipients: StipendRecipient[]) {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0));
  const monthName = lastDay.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
  const parts = unzipSync(template);
  const xml = strFromU8(parts[documentPath]);
  const row = xml.match(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g)?.find(row => row.includes('{{IBAN}}'));
  if (!row) throw new Error('The Word template is missing its stipend row.');
  const stipendRows = recipients.map(({ cpr, name, iban }) => row.replace(/\{\{(CPR|NAME|IBAN|STIPEND)\}\}/g, (_, field: string) =>
    xmlEscape({ CPR: cpr, NAME: name, IBAN: iban, STIPEND: monthlyStipend.toFixed(3) }[field]!)
  )).join('');
  parts[documentPath] = strToU8(xml
    .replace('{{DATE}}', `${lastDay.getUTCDate()}-${monthName}-${year}`)
    .replace('{{MONTH}}', `${monthName} ${year}`)
    .replace('{{TOTAL}}', (monthlyStipend * recipients.length).toFixed(3))
    .replace(row, () => stipendRows));
  return zipSync(parts);
}

export async function prepareSupportDownload(month: string, recipients: StipendRecipient[]) {
  const response = await fetch(templateUrl);
  if (!response.ok) throw new Error('The Word template could not load. Try again.');
  const document = buildSupportDocument(new Uint8Array(await response.arrayBuffer()), month, recipients);
  return new Blob([Uint8Array.from(document)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
