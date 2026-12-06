"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Search,
  Send,
  Upload,
  X,
} from "lucide-react";
import {
  ApiError,
  apiGet,
  apiPost,
  apiUpload,
  getApiUrl,
  getAuthToken,
  type UserRole,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export interface StudyMaterial {
  id: number;
  title: string;
  description?: string;
  subject: number;
  subject_code?: string;
  subject_name?: string;
  class_groups?: number[];
  class_group_names?: string[];
  file?: string;
  file_name?: string;
  file_size?: number;
  mime_type?: string;
  status: "draft" | "published" | "archived" | string;
  uploaded_by?: number;
  uploaded_by_name?: string;
  published_at?: string | null;
  created_at?: string;
}

interface SubjectOption {
  id: number;
  code: string;
  name: string;
}

interface ClassGroupOption {
  id: number;
  name: string;
}

const ALLOWED_EXTENSIONS = [".pdf", ".ppt", ".pptx", ".doc", ".docx", ".txt", ".zip"];
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25MB

function unwrapList<T>(data: T[] | { results?: T[] } | null | undefined): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function statusBadgeClass(status: string): string {
  switch (status.toLowerCase()) {
    case "published":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200";
    case "draft":
      return "bg-amber-50 text-amber-700 ring-1 ring-amber-200";
    case "archived":
      return "bg-slate-100 text-slate-600 ring-1 ring-slate-200";
    default:
      return "bg-slate-100 text-slate-700 ring-1 ring-slate-200";
  }
}

export interface MaterialsLibraryProps {
  role: UserRole;
}

export function MaterialsLibrary({ role }: MaterialsLibraryProps) {
  const canUpload = role === "TEACHER" || role === "HOD" || role === "ADMIN";

  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
  const [classGroups, setClassGroups] = useState<ClassGroupOption[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const isStudent = role === "STUDENT";
      const [matsRes, subjRes, clsRes] = await Promise.all([
        apiGet<StudyMaterial[] | { results?: StudyMaterial[] }>("/api/materials/"),
        isStudent
          ? apiGet<{ subjects?: SubjectOption[] }>("/api/academics/my-context/")
              .then((ctx) => ctx.subjects || [])
              .catch(() => [])
          : apiGet<SubjectOption[] | { results?: SubjectOption[] }>(
              "/api/academics/subjects/"
            ).catch(() => []),
        canUpload
          ? apiGet<ClassGroupOption[] | { results?: ClassGroupOption[] }>(
              "/api/academics/class-groups/"
            ).catch(() => [])
          : Promise.resolve([]),
      ]);

      setMaterials(unwrapList(matsRes));
      const subjList = unwrapList(subjRes);
      setSubjects(subjList);
      if (subjList.length > 0 && !subjectId) {
        setSubjectId(String(subjList[0].id));
      }
      setClassGroups(unwrapList(clsRes));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load study materials.");
    } finally {
      setLoading(false);
    }
  }, [canUpload, role, subjectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (subjectFilter !== "all" && String(m.subject) !== subjectFilter) {
        return false;
      }
      if (canUpload && statusFilter !== "all" && m.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = [m.title, m.description, m.subject_code, m.subject_name, m.uploaded_by_name]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, searchQuery, subjectFilter, statusFilter, canUpload]);

  function handleFileSelect(file: File | null) {
    setFileError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const lowerName = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!validExt) {
      setFileError(
        `Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}`
      );
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFileError("File size exceeds the 25 MB limit.");
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  }

  function toggleClassGroup(id: number) {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setFileError("Please select a valid file to upload.");
      return;
    }
    if (!subjectId) {
      setFileError("Please select a subject.");
      return;
    }

    setUploading(true);
    setBanner(null);
    try {
      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("description", description.trim());
      formData.append("subject", subjectId);
      formData.append("file", selectedFile);
      for (const cgId of selectedClassIds) {
        formData.append("class_groups", String(cgId));
      }

      await apiUpload("/api/materials/", formData);
      setUploadOpen(false);
      setTitle("");
      setDescription("");
      setSelectedFile(null);
      setSelectedClassIds([]);
      setBanner({
        type: "success",
        text: "Study material uploaded as draft. Click Publish to make it visible to students.",
      });
      await loadData();
    } catch (err) {
      setFileError(err instanceof ApiError ? err.message : "Failed to upload study material.");
    } finally {
      setUploading(false);
    }
  }

  async function handleStatusAction(id: number, action: "publish" | "archive") {
    setBusyId(id);
    setBanner(null);
    try {
      await apiPost(`/api/materials/${id}/${action}/`);
      setBanner({
        type: "success",
        text:
          action === "publish"
            ? "Study material published to students."
            : "Study material archived.",
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof ApiError ? err.message : `Failed to ${action} material.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownload(material: StudyMaterial) {
    setBusyId(material.id);
    setBanner(null);
    try {
      const token = getAuthToken();
      const headers = new Headers();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      const res = await fetch(getApiUrl(`/api/materials/${material.id}/download/`), {
        method: "GET",
        headers,
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(`Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = material.file_name || `${material.title.replace(/\s+/g, "_")}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to download file.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={cn(
            "flex items-center justify-between rounded-lg border px-4 py-3 text-sm",
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          )}
        >
          <span className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </span>
          <button type="button" onClick={() => setBanner(null)} className="rounded p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search materials by title, subject, or faculty..."
              className="w-full rounded-lg border border-[#E2E8F0] py-2 pl-9 pr-3 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
          >
            <option value="all">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          {canUpload && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          )}
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={() => {
              setFileError(null);
              setUploadOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Material
          </button>
        )}
      </div>

      {/* Materials List */}
      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] py-16 text-sm text-[#64748B]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading study materials...
        </div>
      ) : filteredMaterials.length === 0 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-10 text-center">
          <BookOpen className="mx-auto mb-2 h-8 w-8 text-[#64748B]/60" />
          <p className="text-sm font-medium text-[#0F172A]">No study materials found</p>
          <p className="mt-1 text-xs text-[#64748B]">
            Try adjusting your search or subject filter.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredMaterials.map((mat) => (
            <div
              key={mat.id}
              className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-5 shadow-sm"
            >
              <div>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E3A8A] ring-1 ring-[#E2E8F0]">
                    <FileText className="h-3 w-3" />
                    {mat.subject_code || `Subject #${mat.subject}`}
                  </span>
                  {canUpload && (
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase",
                        statusBadgeClass(mat.status)
                      )}
                    >
                      {mat.status}
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold text-[#0F2942]">{mat.title}</h3>
                {mat.subject_name && (
                  <p className="text-xs font-medium text-[#64748B]">{mat.subject_name}</p>
                )}
                {mat.description && (
                  <p className="mt-2 line-clamp-2 text-xs text-[#0F172A]">{mat.description}</p>
                )}
              </div>

              <div className="mt-4 border-t border-[#E2E8F0] pt-3">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                  <span>
                    {mat.uploaded_by_name ? `By ${mat.uploaded_by_name}` : "Faculty Resource"}
                  </span>
                  <span className="font-mono">{formatFileSize(mat.file_size)}</span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {canUpload && mat.status === "draft" && (
                    <button
                      type="button"
                      disabled={busyId === mat.id}
                      onClick={() => handleStatusAction(mat.id, "publish")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Publish
                    </button>
                  )}

                  {canUpload && mat.status === "published" && (
                    <button
                      type="button"
                      disabled={busyId === mat.id}
                      onClick={() => handleStatusAction(mat.id, "archive")}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-medium text-[#64748B] hover:bg-[#F8FAFC] disabled:opacity-50"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archive
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === mat.id}
                    onClick={() => handleDownload(mat)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                  >
                    {busyId === mat.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Download
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Material Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F2942]">Upload Study Material</h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="rounded p-1 text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Unit 3 — Trees & Graphs Lecture Notes"
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">Subject</label>
                <select
                  required
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                >
                  <option value="">Select Subject</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {classGroups.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                    Target Class Groups
                  </label>
                  <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto rounded-lg border border-[#E2E8F0] p-2">
                    {classGroups.map((cg) => {
                      const checked = selectedClassIds.includes(cg.id);
                      return (
                        <button
                          key={cg.id}
                          type="button"
                          onClick={() => toggleClassGroup(cg.id)}
                          className={cn(
                            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                            checked
                              ? "bg-[#0F2942] text-white"
                              : "bg-[#F8FAFC] text-[#0F172A] ring-1 ring-[#E2E8F0] hover:bg-slate-100"
                          )}
                        >
                          {cg.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief summary of topics covered..."
                  className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  File (PDF, PPT/PPTX, DOC/DOCX, TXT, ZIP — max 25 MB)
                </label>
                <input
                  type="file"
                  accept={ALLOWED_EXTENSIONS.join(",")}
                  onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-[#E2E8F0] p-2 text-xs text-[#0F172A] file:mr-3 file:rounded-md file:border-0 file:bg-[#0F2942] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                />
                {selectedFile && (
                  <p className="mt-1 text-[11px] text-emerald-700">
                    Selected: {selectedFile.name} ({formatFileSize(selectedFile.size)})
                  </p>
                )}
                {fileError && <p className="mt-1 text-xs text-red-600">{fileError}</p>}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="rounded-lg border border-[#E2E8F0] px-4 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  {uploading ? "Uploading..." : "Upload Draft"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
