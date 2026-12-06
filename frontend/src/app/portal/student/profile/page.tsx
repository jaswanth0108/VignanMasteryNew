"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  Save,
  User,
} from "lucide-react";
import { PortalShell } from "@/components/PortalShell";
import {
  ApiError,
  apiGet,
  apiPatch,
  fetchMe,
  type AuthUser,
} from "@/lib/api";

interface StudentProfileRecord {
  id: number;
  user_id: number;
  login_id: string;
  reg_no: string;
  full_name: string;
  email: string;
  is_active: boolean;
  department: number;
  department_code: string;
  department_name: string;
  class_group: number | null;
  class_group_name: string | null;
  college_email: string;
  mobile: string;
  dob: string | null;
  status: string;
}

export default function StudentProfilePage() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<StudentProfileRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [collegeEmail, setCollegeEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [dob, setDob] = useState("");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      setLoading(true);
      setLoadError(null);
      try {
        const [me, studentsRes] = await Promise.all([
          fetchMe(),
          apiGet<StudentProfileRecord[] | { results?: StudentProfileRecord[] }>(
            "/api/academics/students/"
          ),
        ]);
        if (!active) return;
        setAuthUser(me);

        const list = Array.isArray(studentsRes)
          ? studentsRes
          : studentsRes?.results ?? [];
        const own = list.find((s) => s.user_id === me.id) ?? list[0] ?? null;

        if (own) {
          setProfile(own);
          setCollegeEmail(own.college_email || own.email || "");
          setMobile(own.mobile || "");
          setDob(own.dob || "");
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof ApiError ? err.message : "Failed to load student profile."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  async function handleSaveContact(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;

    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const updated = await apiPatch<StudentProfileRecord>(
        `/api/academics/students/${profile.id}/`,
        {
          college_email: collegeEmail.trim(),
          mobile: mobile.trim(),
          dob: dob.trim() ? dob.trim() : null,
        }
      );
      setProfile(updated);
      setCollegeEmail(updated.college_email || updated.email || "");
      setMobile(updated.mobile || "");
      setDob(updated.dob || "");
      setSaveSuccess("Contact details updated successfully.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setSaveError(
          "Self-service contact edits are restricted by institutional policy. Please contact your Department HOD or Admin to update contact records."
        );
      } else {
        setSaveError(
          err instanceof ApiError ? err.message : "Unable to save contact changes."
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalShell
      requiredRole="STUDENT"
      title="Student Profile"
      subtitle="Institutional identity details, contact information, and account security"
    >
      {loading ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-8 text-center text-sm text-[#64748B]">
          Loading student profile...
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          {loadError}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Read-only Identity Card */}
          <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm lg:col-span-1">
            <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-4">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-[#F8FAFC] text-[#0F2942] ring-1 ring-[#E2E8F0]">
                <User className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold text-[#0F2942]">
                  {profile?.full_name ?? authUser?.full_name ?? "Student"}
                </h2>
                <p className="font-mono text-xs text-[#64748B]">
                  {profile?.reg_no ?? authUser?.login_id ?? "—"}
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-1.5 rounded-md bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B] ring-1 ring-[#E2E8F0]">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#0F2942]" aria-hidden="true" />
              <span>Identity fields are read-only (Admin-managed)</span>
            </div>

            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-[#64748B]">Registration No</dt>
                <dd className="mt-0.5 font-mono font-semibold text-[#0F172A]">
                  {profile?.reg_no ?? authUser?.login_id ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#64748B]">Department</dt>
                <dd className="mt-0.5 font-medium text-[#0F172A]">
                  {profile?.department_name || authUser?.department_name || "—"}{" "}
                  {(profile?.department_code || authUser?.department_code) && (
                    <span className="font-mono text-xs text-[#64748B]">
                      ({profile?.department_code || authUser?.department_code})
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#64748B]">Assigned Class / Section</dt>
                <dd className="mt-0.5 font-medium text-[#0F172A]">
                  {profile?.class_group_name ?? "Not assigned"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#64748B]">Academic Status</dt>
                <dd className="mt-0.5">
                  <span className="inline-flex items-center rounded bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                    {profile?.status ?? (authUser?.is_active ? "ACTIVE" : "INACTIVE")}
                  </span>
                </dd>
              </div>
            </dl>

            <div className="mt-6 border-t border-[#E2E8F0] pt-4">
              <Link
                href="/change-password"
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Change Password
              </Link>
            </div>
          </section>

          {/* Contact Details Form */}
          <section className="rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] p-6 shadow-sm lg:col-span-2">
            <div className="border-b border-[#E2E8F0] pb-4">
              <h2 className="text-base font-semibold text-[#0F2942]">
                Contact Information
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Review or update your permitted contact fields. Name, Registration No,
                Department, and Class Group can only be changed by an Administrator.
              </p>
            </div>

            {saveError && (
              <div
                role="alert"
                className="mt-4 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900"
              >
                {saveError}
              </div>
            )}

            {saveSuccess && (
              <div
                role="status"
                className="mt-4 flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{saveSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveContact} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="college-email"
                  className="flex items-center gap-1.5 text-sm font-medium text-[#0F172A]"
                >
                  <Mail className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                  College Email
                </label>
                <input
                  id="college-email"
                  type="email"
                  value={collegeEmail}
                  onChange={(e) => setCollegeEmail(e.target.value)}
                  placeholder="student@vignan.edu.in"
                  className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="mobile"
                    className="flex items-center gap-1.5 text-sm font-medium text-[#0F172A]"
                  >
                    <Phone className="h-4 w-4 text-[#64748B]" aria-hidden="true" />
                    Mobile Number
                  </label>
                  <input
                    id="mobile"
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="+91 9876543210"
                    className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="dob"
                    className="block text-sm font-medium text-[#0F172A]"
                  >
                    Date of Birth
                  </label>
                  <input
                    id="dob"
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="mt-1.5 block w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm text-[#0F172A] focus:border-[#1E3A8A] focus:outline-none focus:ring-1 focus:ring-[#1E3A8A]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving || !profile}
                  className="inline-flex items-center gap-2 rounded-md bg-[#1E3A8A] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0F2942] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {saving ? "Saving..." : "Save Contact Details"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </PortalShell>
  );
}
