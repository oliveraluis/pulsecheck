import * as XLSX from 'xlsx';
import { APP_CONFIG } from '../config/appConfig';
import type { EmployeeRecord } from '../types';

export type ParsedEmployeeInput = Omit<
  EmployeeRecord,
  'id' | 'ownerUid' | 'anonymizedId' | 'createdAt' | 'updatedAt' | 'onboarded' | 'preferredVerification' | 'status'
>;

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function formatExcelDate(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'number' && value > 20000 && value < 70000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return `${String(parsed.d).padStart(2, '0')}/${String(parsed.m).padStart(2, '0')}/${parsed.y}`;
    }
  }
  return String(value).trim().slice(0, 20);
}

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const [k, v] of entries) {
    const norm = normalizeHeader(k);
    if (aliases.includes(norm)) {
      return v === null || v === undefined ? '' : String(v).trim();
    }
  }
  return '';
}

function pickDateField(row: Record<string, unknown>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const [k, v] of entries) {
    const norm = normalizeHeader(k);
    if (aliases.includes(norm)) {
      return formatExcelDate(v);
    }
  }
  return '';
}

export async function parseEmployeesExcel(file: File): Promise<{
  valid: ParsedEmployeeInput[];
  errors: string[];
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { valid: [], errors: ['El archivo no contiene ninguna hoja de cálculo.'] };
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  if (rows.length === 0) {
    return { valid: [], errors: ['La hoja está vacía. Verifica que tenga encabezados y filas de colaboradores.'] };
  }

  const valid: ParsedEmployeeInput[] = [];
  const errors: string[] = [];

  rows.forEach((rawRow, index) => {
    const rowNum = index + 2;
    const dni = pickField(rawRow, ['dni', 'documento', 'numerodedocumento', 'nrodocumento', 'doc']).replace(/\s+/g, '');
    const fullName = pickField(rawRow, ['nombrecompleto', 'nombre', 'nombres', 'colaborador', 'apellidosynombres', 'fullname']);
    const email = pickField(rawRow, ['email', 'correo', 'correocorporativo', 'correoelectronico', 'mail']).toLowerCase();
    const phone = pickField(rawRow, ['telefono', 'numerodetelefono', 'celular', 'movil', 'whatsapp', 'phone']);
    const birthDate = pickDateField(rawRow, ['fechadenacimiento', 'fechanacimiento', 'nacimiento', 'birthdate', 'fnacimiento']);
    const roleTitle = pickField(rawRow, ['cargo', 'puesto', 'rol', 'roletitle']) || 'Consultor';
    const project = pickField(rawRow, ['proyecto', 'project', 'servicio']) || 'Asignación General';
    const clientName = pickField(rawRow, ['cliente', 'cuenta', 'clientname']) || APP_CONFIG.defaultClient;
    const defaultSite = pickField(rawRow, ['sede', 'sedeasignada', 'modalidad', 'ubicacion']) || 'Remoto';
    const contractType = pickField(rawRow, ['contrato', 'tipocontrato', 'modalidadcontrato', 'regimen']) || 'Planilla';
    const startDate = pickDateField(rawRow, ['fechaingreso', 'fechadeingreso', 'ingreso', 'startdate']);

    if (!dni && !email && !fullName) return; // skip blank lines

    const missing: string[] = [];
    if (dni.length < 6) missing.push('DNI');
    if (fullName.length < 2) missing.push('Nombre completo');
    if (!email.includes('@') || email.length < 5) missing.push('Email válido');
    if (phone.length < 6) missing.push('Teléfono');

    if (missing.length > 0) {
      errors.push(`Fila ${rowNum}: falta o es inválido (${missing.join(', ')}).`);
      return;
    }

    valid.push({
      dni: dni.slice(0, 20),
      fullName: fullName.slice(0, 120),
      email: email.slice(0, 120),
      phone: phone.slice(0, 30),
      birthDate: birthDate.slice(0, 20),
      roleTitle: roleTitle.slice(0, 80),
      project: project.slice(0, 100),
      clientName: clientName.slice(0, 100),
      defaultSite: defaultSite.slice(0, 120),
      contractType: contractType.slice(0, 40),
      startDate: startDate.slice(0, 20),
    });
  });

  return { valid, errors };
}

export function downloadEmployeesTemplateExcel(): void {
  const sampleRows = [
    {
      DNI: '71234567',
      'Nombre Completo': 'Lucía Fernández Torres',
      Email: `lucia.fernandez@${APP_CONFIG.tenantDomain}`,
      'Número de Teléfono': '987654321',
      'Fecha de Nacimiento': '14/05/1994',
      Cargo: 'Consultora Functional',
      Proyecto: 'Transformación Digital',
      Cliente: APP_CONFIG.defaultClient,
      'Sede Asignada': 'Remoto',
      'Modalidad Contrato': 'Planilla',
      'Fecha Ingreso': '02/01/2026',
    },
    {
      DNI: '45891234',
      'Nombre Completo': 'Mateo Salazar Vega',
      Email: `mateo.salazar@${APP_CONFIG.tenantDomain}`,
      'Número de Teléfono': '912345678',
      'Fecha de Nacimiento': '23/11/1991',
      Cargo: 'Data Engineer',
      Proyecto: 'Analítica de Riesgos',
      Cliente: APP_CONFIG.secondaryClient,
      'Sede Asignada': APP_CONFIG.headquartersLabel,
      'Modalidad Contrato': 'Locación de Servicios',
      'Fecha Ingreso': '15/03/2026',
    },
  ];
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet['!cols'] = [
    { wch: 12 },
    { wch: 28 },
    { wch: 30 },
    { wch: 18 },
    { wch: 20 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 28 },
    { wch: 22 },
    { wch: 15 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Colaboradores');
  XLSX.writeFile(workbook, `plantilla_colaboradores_${APP_CONFIG.tenantId}.xlsx`);
}
