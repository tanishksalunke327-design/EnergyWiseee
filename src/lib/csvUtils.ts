import { calculateElectricityCost, calculateReadingConsumption } from './energyCalculations';
import type {
  CsvImportRowError,
  CsvImportSummary,
  CsvParsedReading,
  Department,
  ReadingType,
} from './types';

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Parses and strictly validates CSV energy reading imports.
 * Rejects malformed rows, negative values, invalid dates, unknown departments, and duplicates.
 */
export function parseAndValidateReadingsCsv(
  csvText: string,
  departments: Department[],
  existingKeys: Set<string>,
  defaultRatePerKwh: number
): CsvImportSummary {
  const normalizedText = csvText.replace(/^\uFEFF/, '').trim();
  if (!normalizedText) {
    return {
      totalRows: 0,
      importedCount: 0,
      failedCount: 0,
      duplicateCount: 0,
      errors: [{ rowNumber: 0, reason: 'CSV file is empty.' }],
      parsedRecords: [],
    };
  }

  const lines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      totalRows: 0,
      importedCount: 0,
      failedCount: 0,
      duplicateCount: 0,
      errors: [{ rowNumber: 1, reason: 'CSV must include a header row and at least one data row.' }],
      parsedRecords: [],
    };
  }

  if (lines.length > 5001) {
    return {
      totalRows: lines.length - 1,
      importedCount: 0,
      failedCount: lines.length - 1,
      duplicateCount: 0,
      errors: [{ rowNumber: 0, reason: 'CSV exceeds maximum 5,000 rows per upload.' }],
      parsedRecords: [],
    };
  }

  const rawHeaders = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findCol = (aliases: string[]): number =>
    rawHeaders.findIndex((h) => aliases.includes(h));

  const deptIdx = findCol(['departmentname', 'department', 'dept', 'departmentcode']);
  const meterIdx = findCol(['meterid', 'meter', 'meter_id']);
  const dateIdx = findCol(['readingdate', 'date', 'reading_date']);
  const kwhIdx = findCol(['consumptioninkwh', 'consumptionkwh', 'kwh', 'consumption']);
  const rateIdx = findCol(['electricityrate', 'rate', 'rateperkwh', 'tariff']);
  const typeIdx = findCol(['readingtype', 'type']);
  const currMeterIdx = findCol(['meterreadingvalue', 'currentreading', 'currentmeterreading']);
  const prevMeterIdx = findCol(['previousmeterreading', 'previousreading']);

  if (deptIdx === -1 || meterIdx === -1 || dateIdx === -1 || (kwhIdx === -1 && currMeterIdx === -1)) {
    return {
      totalRows: lines.length - 1,
      importedCount: 0,
      failedCount: lines.length - 1,
      duplicateCount: 0,
      errors: [
        {
          rowNumber: 1,
          reason:
            'Missing required columns. Expected: Department Name, Meter ID, Reading Date, Consumption in kWh, Electricity Rate.',
        },
      ],
      parsedRecords: [],
    };
  }

  const deptLookup = new Map<string, Department>();
  for (const d of departments) {
    deptLookup.set(d.name.trim().toLowerCase(), d);
    deptLookup.set(d.code.trim().toLowerCase(), d);
  }

  const seenInFile = new Set<string>();
  const errors: CsvImportRowError[] = [];
  const parsedRecords: CsvParsedReading[] = [];
  let duplicateCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const rowNumber = i + 1;
    const cols = parseCsvLine(lines[i]);

    const rawDept = (cols[deptIdx] ?? '').trim();
    const dept = deptLookup.get(rawDept.toLowerCase());
    if (!dept) {
      errors.push({
        rowNumber,
        reason: `Unknown department "${rawDept || '(empty)'}".`,
      });
      continue;
    }

    const meterId = (cols[meterIdx] ?? '').trim();
    if (!meterId || meterId.length > 64) {
      errors.push({
        rowNumber,
        reason: 'Meter ID is required (max 64 characters).',
      });
      continue;
    }

    const readingDate = (cols[dateIdx] ?? '').trim();
    if (!isValidIsoDate(readingDate)) {
      errors.push({
        rowNumber,
        reason: `Invalid Reading Date "${readingDate}" (expected YYYY-MM-DD).`,
      });
      continue;
    }

    const dedupKey = `${dept.id}::${meterId.toUpperCase()}::${readingDate}`;
    if (existingKeys.has(dedupKey) || seenInFile.has(dedupKey)) {
      duplicateCount++;
      errors.push({
        rowNumber,
        reason: `Duplicate reading for ${dept.name} / ${meterId} on ${readingDate}.`,
      });
      continue;
    }

    const rawType = typeIdx !== -1 ? (cols[typeIdx] ?? '').trim().toLowerCase() : 'interval';
    const readingType: ReadingType = rawType === 'cumulative' ? 'cumulative' : 'interval';

    const rawKwh = kwhIdx !== -1 ? Number(cols[kwhIdx]) : NaN;
    const rawCurr = currMeterIdx !== -1 && cols[currMeterIdx] !== '' ? Number(cols[currMeterIdx]) : null;
    const rawPrev = prevMeterIdx !== -1 && cols[prevMeterIdx] !== '' ? Number(cols[prevMeterIdx]) : null;

    const calc = calculateReadingConsumption({
      readingType,
      consumptionKwh: rawKwh,
      currentMeterReading: rawCurr,
      previousMeterReading: rawPrev,
    });

    if (!calc.valid) {
      errors.push({
        rowNumber,
        reason: calc.error ?? 'Invalid consumption value.',
      });
      continue;
    }

    const rawRate = rateIdx !== -1 && cols[rateIdx] !== '' ? Number(cols[rateIdx]) : defaultRatePerKwh;
    if (!Number.isFinite(rawRate) || rawRate <= 0 || rawRate > 100) {
      errors.push({
        rowNumber,
        reason: `Invalid Electricity Rate "${cols[rateIdx] ?? ''}" (must be between 0.01 and 100 ₹/kWh).`,
      });
      continue;
    }

    seenInFile.add(dedupKey);
    const { estimatedCostInr } = calculateElectricityCost(calc.consumptionKwh, rawRate);

    parsedRecords.push({
      departmentId: dept.id,
      departmentName: dept.name,
      meterId: meterId.toUpperCase(),
      readingDate,
      readingType,
      meterReadingValue: rawCurr,
      previousMeterReading: rawPrev,
      consumptionKwh: calc.consumptionKwh,
      ratePerKwh: Number(rawRate.toFixed(2)),
      estimatedCostInr,
      peakKwh: Number((calc.consumptionKwh * 0.62).toFixed(2)),
      offPeakKwh: Number((calc.consumptionKwh * 0.38).toFixed(2)),
    });
  }

  return {
    totalRows: lines.length - 1,
    importedCount: parsedRecords.length,
    failedCount: errors.length - duplicateCount,
    duplicateCount,
    errors,
    parsedRecords,
  };
}

/**
 * Neutralizes CSV formula injection (=, +, -, @, tab, CR) before exporting.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function generateSafeCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}
