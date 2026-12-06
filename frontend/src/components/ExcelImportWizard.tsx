"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  XCircle,
} from "lucide-react";
import { ApiError, apiPost, apiUpload, getApiUrl, getAuthToken } from "@/lib/api";
import { cn } from "@/lib/utils";

interface TargetField {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

const TARGET_FIELDS: TargetField[] = [
  { key: "reg_no", label: "Registration No", required: true, aliases: ["reg no", "reg_no", "registration no", "registration number", "roll no", "login_id"] },
  { key: "full_name", label: "Full Name", required: true, aliases: ["full name", "full_name", "name", "student name"] },
  { key: "department", label: "Department", required: true, aliases: ["department", "dept", "department code", "dept code", "branch"] },
  { key: "academic_year", label: "Academic Year", required: true, aliases: ["academic year", "academic_year", "ay", "year"] },
  { key: "year_of_study", label: "Year of Study", required: true, aliases: ["year of study", "year_of_study", "study year", "current year"] },
  { key: "semester", label: "Semester", required: true, aliases: ["semester", "sem"] },
  { key: "section", label: "Section", required: true, aliases: ["section", "sec"] },
  { key: "class_name", label: "Class / Group", required: true, aliases: ["class", "class_name", "class group", "class_group"] },
  { key: "college_email", label: "College Email", required: true, aliases: ["college email", "college_email", "email", "mail"] },
  { key: "mobile", label: "Mobile", required: true, aliases: ["mobile", "phone", "phone number", "contact"] },
  { key: "dob", label: "Date of Birth", required: false, aliases: ["dob", "date of birth", "birth date"] },
  { key: "status", label: "Account Status", required: false, aliases: ["status", "account status", "account_status"] },
];

type WizardStep = 1 | 2 | 3 | 4 | 5;

interface UploadResponse {
  batch_id: number | string;
  sheet_names?: string[];
  sheets?: string[];
  headers_by_sheet?: Record<string, string[]>;
  columns_by_sheet?: Record<string, string[]>;
  headers?: Record<string, string[]> | string[];
}

export interface ImportRowData {
  row_number: number;
  data: Record<string, string>;
  errors?: string[];
}

interface PreviewResponse {
  batch_id?: number | string;
  total_rows?: number;
  valid_count?: number;
  invalid_count?: number;
  valid_rows?: ImportRowData[];
  invalid_rows?: ImportRowData[];
  detected_columns?: string[];
}

interface ConfirmResponse {
  batch_id?: number | string;
  status?: string;
  created_count?: number;
  updated_count?: number;
  imported_count?: number;
  skipped_count?: number;
  error_count?: number;
  has_error_report?: boolean;
  detail?: string;
}

export interface ExcelImportWizardProps {
  roleLabel: string;
  scopeDescription: string;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function autoMapColumns(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  for (const field of TARGET_FIELDS) {
    const match = headers.find((header) => {
      const norm = normalizeHeader(header);
      return field.aliases.includes(norm) || norm === normalizeHeader(field.label);
    });
    if (match) {
      mapping[field.key] = match;
    }
  }
  return mapping;
}

function normalizeRows(rawRows: unknown): ImportRowData[] {
  if (!Array.isArray(rawRows)) return [];
  return rawRows.map((item, idx) => {
    const record = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const rowNum =
      typeof record.row_number === "number"
        ? record.row_number
        : typeof record.row === "number"
          ? record.row
          : idx + 2;
    const rawData =
      record.data && typeof record.data === "object"
        ? (record.data as Record<string, unknown>)
        : record;
    const cleanData: Record<string, string> = {};
    for (const field of TARGET_FIELDS) {
      const val = rawData[field.key];
      cleanData[field.key] = val !== undefined && val !== null ? String(val) : "";
    }
    const errors = Array.isArray(record.errors)
      ? record.errors.map((e) => String(e))
      : typeof record.error === "string"
        ? [record.error]
        : [];
    return { row_number: rowNum, data: cleanData, errors };
  });
}

export function ExcelImportWizard({ roleLabel, scopeDescription }: ExcelImportWizardProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [batchId, setBatchId] = useState<number | string | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [columnsBySheet, setColumnsBySheet] = useState<Record<string, string[]>>({});
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});

  const [validRows, setValidRows] = useState<ImportRowData[]>([]);
  const [invalidRows, setInvalidRows] = useState<ImportRowData[]>([]);
  const [previewTab, setPreviewTab] = useState<"invalid" | "valid">("invalid");
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [summary, setSummary] = useState<ConfirmResponse | null>(null);

  const [loading, setLoading] = useState(false);
  const [downloadingErrorReport, setDownloadingErrorReport] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableHeaders = useMemo(() => {
    if (!selectedSheet) return [];
    return columnsBySheet[selectedSheet] ?? [];
  }, [columnsBySheet, selectedSheet]);

  const missingRequiredMappings = useMemo(() => {
    return TARGET_FIELDS.filter((f) => f.required && !columnMapping[f.key]?.trim());
  }, [columnMapping]);

  function resetWizard() {
    setStep(1);
    setSelectedFile(null);
    setBatchId(null);
    setSheets([]);
    setSelectedSheet("");
    setColumnsBySheet({});
    setColumnMapping({});
    setValidRows([]);
    setInvalidRows([]);
    setConfirmModalOpen(false);
    setSummary(null);
    setError(null);
  }

  async function handleUpload() {
    if (!selectedFile) {
      setError("Please select an .xlsx file before uploading.");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await apiUpload<UploadResponse>("/api/imports/students/upload/", formData);

      const returnedSheets = res.sheet_names ?? res.sheets ?? [];
      if (returnedSheets.length === 0) {
        throw new Error("No worksheets were found in the uploaded workbook.");
      }

      const detectedMap: Record<string, string[]> = {};
      if (res.headers_by_sheet) {
        Object.assign(detectedMap, res.headers_by_sheet);
      } else if (res.columns_by_sheet) {
        Object.assign(detectedMap, res.columns_by_sheet);
      } else if (res.headers && !Array.isArray(res.headers)) {
        Object.assign(detectedMap, res.headers);
      } else if (Array.isArray(res.headers)) {
        detectedMap[returnedSheets[0]] = res.headers;
      }

      const firstSheet = returnedSheets[0];
      setBatchId(res.batch_id);
      setSheets(returnedSheets);
      setSelectedSheet(firstSheet);
      setColumnsBySheet(detectedMap);
      setColumnMapping(autoMapColumns(detectedMap[firstSheet] ?? []));
      setStep(2);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Failed to upload Excel file.");
    } finally {
      setLoading(false);
    }
  }

  function handleSelectSheet(sheetName: string) {
    setSelectedSheet(sheetName);
    const headers = columnsBySheet[sheetName] ?? [];
    if (headers.length > 0) {
      setColumnMapping(autoMapColumns(headers));
    }
  }

  async function handleValidatePreview(correctedRows?: ImportRowData[]) {
    if (!batchId) return;
    setLoading(true);
    setError(null);

    try {
      const payload: Record<string, unknown> = {
        sheet_name: selectedSheet,
        column_mapping: columnMapping,
      };
      if (correctedRows && correctedRows.length > 0) {
        payload.corrected_rows = correctedRows.map((row) => ({
          row_number: row.row_number,
          ...row.data,
        }));
      }

      const res = await apiPost<PreviewResponse>(
        `/api/imports/students/${batchId}/preview/`,
        payload
      );

      if (res.detected_columns && res.detected_columns.length > 0 && availableHeaders.length === 0) {
        setColumnsBySheet((prev) => ({ ...prev, [selectedSheet]: res.detected_columns ?? [] }));
      }

      const nextValid = normalizeRows(res.valid_rows);
      const nextInvalid = normalizeRows(res.invalid_rows);
      setValidRows(nextValid);
      setInvalidRows(nextInvalid);
      setPreviewTab(nextInvalid.length > 0 ? "invalid" : "valid");
      setStep(4);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Validation preview failed.");
    } finally {
      setLoading(false);
    }
  }

  function updateInvalidRowCell(rowNumber: number, fieldKey: string, value: string) {
    setInvalidRows((prev) =>
      prev.map((row) =>
        row.row_number === rowNumber
          ? { ...row, data: { ...row.data, [fieldKey]: value } }
          : row
      )
    );
  }

  async function handleConfirmImport() {
    if (!batchId) return;
    setLoading(true);
    setError(null);
    setConfirmModalOpen(false);

    try {
      const res = await apiPost<ConfirmResponse>(
        `/api/imports/students/${batchId}/confirm/`,
        {
          sheet_name: selectedSheet,
          column_mapping: columnMapping,
          corrected_rows: invalidRows.map((row) => ({
            row_number: row.row_number,
            ...row.data,
          })),
        }
      );
      setSummary(res);
      setStep(5);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Failed to confirm student import.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDownloadErrorReport() {
    if (!batchId) return;
    setDownloadingErrorReport(true);
    setError(null);

    try {
      const token = getAuthToken();
      const headers: HeadersInit = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const response = await fetch(getApiUrl(`/api/imports/students/${batchId}/error-report/`), {
        method: "GET",
        headers,
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error(`Unable to download error report (HTTP ${response.status}).`);
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `student-import-errors-batch-${batchId}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error downloading report.");
    } finally {
      setDownloadingErrorReport(false);
    }
  }

  const steps = [
    { id: 1, title: "Upload .xlsx" },
    { id: 2, title: "Select Sheet" },
    { id: 3, title: "Map Columns" },
    { id: 4, title: "Validate & Preview" },
    { id: 5, title: "Import Summary" },
  ];

  return (
    <div className="space-y-6">
      {/* Scope Banner */}
      <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-[#0F2942]" />
            <div>
              <h2 className="text-sm font-semibold text-[#0F2942]">
                Student Excel Import ({roleLabel})
              </h2>
              <p className="text-xs text-[#64748B]">{scopeDescription}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/samples/student_import_sample.xlsx"
              download="student_import_sample.xlsx"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#E2E8F0]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Sample .xlsx
            </a>
            {batchId && (
              <span className="rounded bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs text-[#0F2942] ring-1 ring-[#E2E8F0]">
                Batch #{batchId}
              </span>
            )}
          </div>
        </div>
        <p className="mt-2.5 border-t border-[#E2E8F0] pt-2.5 text-xs text-[#475569]">
          <span className="font-semibold text-[#0F2942]">Excel Format:</span> Upload a{" "}
          <code>.xlsx</code> sheet with header columns{" "}
          <code>
            Registration No, Full Name, Department, Academic Year, Year of Study, Semester,
            Section, Class, College Email, Mobile
          </code>{" "}
          (optional: <code>DOB, Account Status</code>).
        </p>
      </div>

      {/* Stepper */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {steps.map((s) => {
          const isCurrent = step === s.id;
          const isCompleted = step > s.id;
          return (
            <li
              key={s.id}
              className={cn(
                "flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium",
                isCurrent
                  ? "border-[#0F2942] bg-[#0F2942] text-white"
                  : isCompleted
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B]"
              )}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-bold">
                {isCompleted ? "✓" : s.id}
              </span>
              <span className="truncate">{s.title}</span>
            </li>
          );
        })}
      </ol>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {/* Step 1: Upload */}
      {step === 1 && (
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm">
          <h3 className="text-base font-semibold text-[#0F2942]">1. Upload Student Workbook</h3>
          <p className="mt-1 text-sm text-[#64748B]">
            Select an <code className="rounded bg-[#F8FAFC] px-1 py-0.5 font-mono text-xs">.xlsx</code>{" "}
            file containing student records. Mandatory columns include Registration No, Full Name,
            Department, Academic Year, Year of Study, Semester, Section, Class, College Email, and
            Mobile.
          </p>

          <label className="mt-5 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-6 py-10 text-center transition-colors hover:border-[#1E3A8A]">
            <Upload className="h-8 w-8 text-[#0F2942]" />
            <span className="mt-3 text-sm font-semibold text-[#0F2942]">
              {selectedFile ? selectedFile.name : "Choose an Excel (.xlsx) file"}
            </span>
            <span className="mt-1 text-xs text-[#64748B]">
              {selectedFile
                ? `${(selectedFile.size / 1024).toFixed(1)} KB`
                : "Maximum recommended size: 10 MB"}
            </span>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setSelectedFile(file);
                setError(null);
              }}
            />
          </label>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={handleUpload}
              disabled={!selectedFile || loading}
              className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Upload &amp; Inspect Sheets
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Select Sheet */}
      {step === 2 && (
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm">
          <h3 className="text-base font-semibold text-[#0F2942]">2. Select Worksheet</h3>
          <p className="mt-1 text-sm text-[#64748B]">
            Choose the worksheet tab to import from <span className="font-medium">{selectedFile?.name}</span>.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sheets.map((sheetName) => {
              const active = selectedSheet === sheetName;
              const colCount = columnsBySheet[sheetName]?.length;
              return (
                <button
                  key={sheetName}
                  type="button"
                  onClick={() => handleSelectSheet(sheetName)}
                  className={cn(
                    "flex flex-col items-start rounded-lg border p-4 text-left transition-colors",
                    active
                      ? "border-[#0F2942] bg-[#F8FAFC] ring-1 ring-[#0F2942]"
                      : "border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]"
                  )}
                >
                  <span className="text-sm font-semibold text-[#0F2942]">{sheetName}</span>
                  <span className="mt-1 text-xs text-[#64748B]">
                    {colCount !== undefined ? `${colCount} detected columns` : "Worksheet ready"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              disabled={!selectedSheet}
              className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A] disabled:opacity-50"
            >
              Continue to Column Mapping
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Map Columns */}
      {step === 3 && (
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#0F2942]">3. Map Excel Columns</h3>
              <p className="mt-1 text-sm text-[#64748B]">
                Match each institutional student field to its column header in{" "}
                <span className="font-medium">{selectedSheet}</span>.
              </p>
            </div>
            {availableHeaders.length > 0 && (
              <button
                type="button"
                onClick={() => setColumnMapping(autoMapColumns(availableHeaders))}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-[#E2E8F0]/50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Auto-Map Headers
              </button>
            )}
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {TARGET_FIELDS.map((field) => {
              const value = columnMapping[field.key] ?? "";
              return (
                <div key={field.key} className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                  <label className="block text-xs font-semibold text-[#0F2942]">
                    {field.label}
                    {field.required ? (
                      <span className="ml-1 text-red-600">*</span>
                    ) : (
                      <span className="ml-1 font-normal text-[#64748B]">(Optional)</span>
                    )}
                  </label>

                  {availableHeaders.length > 0 ? (
                    <select
                      value={value}
                      onChange={(e) =>
                        setColumnMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                    >
                      <option value="">-- Select Excel Column --</option>
                      {availableHeaders.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={value}
                      placeholder={`Excel column header for ${field.label}`}
                      onChange={(e) =>
                        setColumnMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {missingRequiredMappings.length > 0 && (
            <p className="mt-4 text-xs text-amber-700">
              Missing required mappings: {missingRequiredMappings.map((f) => f.label).join(", ")}
            </p>
          )}

          <div className="mt-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => handleValidatePreview()}
              disabled={loading || missingRequiredMappings.length > 0}
              className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Validate &amp; Preview Rows
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Validate & Preview */}
      {step === 4 && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
              <p className="text-xs font-medium text-[#64748B]">Total Rows Checked</p>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">
                {validRows.length + invalidRows.length}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
              <p className="text-xs font-medium text-emerald-800">Valid Rows Ready</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">{validRows.length}</p>
            </div>
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 shadow-sm">
              <p className="text-xs font-medium text-red-800">Invalid Rows (Needs Fix / Skip)</p>
              <p className="mt-1 text-2xl font-bold text-red-700">{invalidRows.length}</p>
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-4 py-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTab("invalid")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold",
                    previewTab === "invalid"
                      ? "bg-red-700 text-white"
                      : "bg-[#F8FAFC] text-[#0F172A] hover:bg-[#E2E8F0]"
                  )}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Invalid Rows ({invalidRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab("valid")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold",
                    previewTab === "valid"
                      ? "bg-emerald-700 text-white"
                      : "bg-[#F8FAFC] text-[#0F172A] hover:bg-[#E2E8F0]"
                  )}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Valid Rows ({validRows.length})
                </button>
              </div>

              {invalidRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleValidatePreview(invalidRows)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#0F2942] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-[#F8FAFC] disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Re-validate Corrected Rows
                </button>
              )}
            </div>

            {previewTab === "invalid" ? (
              invalidRows.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#64748B]">
                  All rows passed validation. You can proceed to confirm the import.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#64748B]">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Row</th>
                        <th className="px-3 py-2.5 font-semibold">Errors</th>
                        {TARGET_FIELDS.slice(0, 10).map((f) => (
                          <th key={f.key} className="px-3 py-2.5 font-semibold">
                            {f.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {invalidRows.map((row) => (
                        <tr key={row.row_number} className="bg-red-50/30">
                          <td className="px-3 py-2 font-mono font-semibold text-[#0F2942]">
                            #{row.row_number}
                          </td>
                          <td className="min-w-[200px] px-3 py-2 text-red-700">
                            {(row.errors ?? []).join("; ") || "Validation error"}
                          </td>
                          {TARGET_FIELDS.slice(0, 10).map((f) => (
                            <td key={f.key} className="px-2 py-2">
                              <input
                                type="text"
                                value={row.data[f.key] ?? ""}
                                onChange={(e) =>
                                  updateInvalidRowCell(row.row_number, f.key, e.target.value)
                                }
                                aria-label={`Row ${row.row_number} ${f.label}`}
                                className="w-32 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : validRows.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">
                No valid rows available yet. Correct invalid rows or adjust column mapping.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-[#E2E8F0] text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Row</th>
                      <th className="px-3 py-2.5 font-semibold">Reg No</th>
                      <th className="px-3 py-2.5 font-semibold">Full Name</th>
                      <th className="px-3 py-2.5 font-semibold">Dept</th>
                      <th className="px-3 py-2.5 font-semibold">Year / Sem</th>
                      <th className="px-3 py-2.5 font-semibold">Class / Sec</th>
                      <th className="px-3 py-2.5 font-semibold">Email</th>
                      <th className="px-3 py-2.5 font-semibold">Mobile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {validRows.map((row) => (
                      <tr key={row.row_number} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-2 font-mono text-[#64748B]">#{row.row_number}</td>
                        <td className="px-3 py-2 font-mono font-medium text-[#0F2942]">
                          {row.data.reg_no}
                        </td>
                        <td className="px-3 py-2">{row.data.full_name}</td>
                        <td className="px-3 py-2">{row.data.department}</td>
                        <td className="px-3 py-2">
                          Y{row.data.year_of_study} / S{row.data.semester}
                        </td>
                        <td className="px-3 py-2">
                          {row.data.class_name} ({row.data.section})
                        </td>
                        <td className="px-3 py-2">{row.data.college_email}</td>
                        <td className="px-3 py-2 font-mono">{row.data.mobile}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="rounded-md border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              Back to Mapping
            </button>
            <button
              type="button"
              onClick={() => setConfirmModalOpen(true)}
              disabled={loading || validRows.length === 0}
              className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Confirm Import ({validRows.length} Valid Rows)
            </button>
          </div>
        </div>
      )}

      {/* Step 5: Import Summary */}
      {step === 5 && summary && (
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-7 w-7 text-emerald-700" />
            <div>
              <h3 className="text-lg font-bold text-[#0F2942]">Import Completed</h3>
              <p className="text-sm text-[#64748B]">
                {summary.detail || "Student records have been processed and logged."}
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-xs text-[#64748B]">Created</p>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">
                {summary.created_count ?? summary.imported_count ?? validRows.length}
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-xs text-[#64748B]">Updated</p>
              <p className="mt-1 text-2xl font-bold text-[#0F2942]">
                {summary.updated_count ?? 0}
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <p className="text-xs text-[#64748B]">Skipped / Errors</p>
              <p className="mt-1 text-2xl font-bold text-red-700">
                {summary.error_count ?? summary.skipped_count ?? invalidRows.length}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleDownloadErrorReport}
              disabled={downloadingErrorReport}
              className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F2942] hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              {downloadingErrorReport ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Download Error Report (.xlsx)
            </button>

            <button
              type="button"
              onClick={resetWizard}
              className="rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
            >
              Start Another Import
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-lg">
            <h4 className="text-base font-bold text-[#0F2942]">Confirm Student Import</h4>
            <p className="mt-2 text-sm text-[#64748B]">
              You are about to import <strong className="text-[#0F2942]">{validRows.length}</strong>{" "}
              valid student record(s) from sheet <strong className="text-[#0F2942]">{selectedSheet}</strong>.
              {invalidRows.length > 0 && (
                <span>
                  {" "}
                  Remaining <strong className="text-red-700">{invalidRows.length}</strong> invalid
                  row(s) will be excluded and recorded in the downloadable error report.
                </span>
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="rounded-md border border-[#E2E8F0] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm &amp; Import
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
