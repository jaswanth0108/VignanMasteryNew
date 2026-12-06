from io import BytesIO, StringIO

import openpyxl
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase

from academics.models import ClassGroup, StudentProfile, Subject, TeacherProfile, TeacherSubjectAssignment
from institution.models import Department

User = get_user_model()


def _make_xlsx_file(rows: list[list], sheet_name: str = "Students") -> SimpleUploadedFile:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = sheet_name
    for row in rows:
        ws.append(row)
    buf = BytesIO()
    wb.save(buf)
    wb.close()
    return SimpleUploadedFile(
        "students.xlsx",
        buf.getvalue(),
        content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


HEADERS = [
    "Registration No",
    "Full Name",
    "Department",
    "Academic Year",
    "Year of Study",
    "Semester",
    "Section",
    "Class",
    "College Email",
    "Mobile",
    "DOB",
    "Account Status",
]

COLUMN_MAPPING = {
    "reg_no": "Registration No",
    "full_name": "Full Name",
    "department": "Department",
    "academic_year": "Academic Year",
    "year_of_study": "Year of Study",
    "semester": "Semester",
    "section": "Section",
    "class_name": "Class",
    "college_email": "College Email",
    "mobile": "Mobile",
    "dob": "DOB",
    "status": "Account Status",
}


class StudentImportWizardTests(TestCase):
    def setUp(self):
        call_command("seed_demo", stdout=StringIO())
        self.admin = User.objects.get(login_id="ADMIN001")
        self.principal = User.objects.get(login_id="PRIN001")
        self.hod_cse = User.objects.get(login_id="HOD-CSE")
        self.teacher_cse = User.objects.get(login_id="TCH-CSE-01")
        self.student = User.objects.get(login_id="23L31A0501")

        self.cse = Department.objects.get(code="CSE")
        self.cse_class = ClassGroup.objects.filter(department=self.cse).first()
        self.cse_subject = Subject.objects.filter(department=self.cse).first()
        self.teacher_profile = TeacherProfile.objects.get(user=self.teacher_cse)
        TeacherSubjectAssignment.objects.get_or_create(
            teacher=self.teacher_profile,
            subject=self.cse_subject,
            class_group=self.cse_class,
        )

    def test_student_and_principal_forbidden(self):
        for user in (self.student, self.principal):
            self.client.force_login(user)
            res = self.client.post(
                "/api/imports/students/upload/",
                {"file": _make_xlsx_file([HEADERS])},
            )
            self.assertEqual(res.status_code, 403)

    def test_admin_upload_preview_confirm_and_error_report(self):
        self.client.force_login(self.admin)
        rows = [
            HEADERS,
            [
                "23L31A0590",
                "Alice Student",
                "CSE",
                "2026-27",
                "3",
                "1",
                "A",
                "III B.Tech CSE - A",
                "alice@viit.edu.in",
                "9876543210",
                "2005-05-15",
                "ACTIVE",
            ],
            [
                "23L31A0590",  # duplicate in file
                "Duplicate Alice",
                "CSE",
                "2026-27",
                "3",
                "1",
                "A",
                "III B.Tech CSE - A",
                "alice2@viit.edu.in",
                "9876543211",
                "2005-05-15",
                "ACTIVE",
            ],
            [
                "23L31A0591",
                "Bad Dept Student",
                "UNKNOWN_DEPT",
                "2026-27",
                "3",
                "1",
                "A",
                "III B.Tech CSE - A",
                "bad@viit.edu.in",
                "9876543212",
                "",
                "ACTIVE",
            ],
        ]
        upload_res = self.client.post(
            "/api/imports/students/upload/", {"file": _make_xlsx_file(rows)}
        )
        self.assertEqual(upload_res.status_code, 201)
        batch_id = upload_res.json()["batch_id"]
        self.assertEqual(upload_res.json()["sheet_names"], ["Students"])

        preview_res = self.client.post(
            f"/api/imports/students/{batch_id}/preview/",
            {"sheet_name": "Students", "column_mapping": COLUMN_MAPPING},
            content_type="application/json",
        )
        self.assertEqual(preview_res.status_code, 200)
        self.assertEqual(preview_res.json()["valid_count"], 1)
        self.assertEqual(preview_res.json()["invalid_count"], 2)

        confirm_res = self.client.post(
            f"/api/imports/students/{batch_id}/confirm/",
            {},
            content_type="application/json",
        )
        self.assertEqual(confirm_res.status_code, 200)
        self.assertEqual(confirm_res.json()["created_count"], 1)
        self.assertEqual(confirm_res.json()["remaining_invalid_count"], 2)
        self.assertTrue(confirm_res.json()["has_error_report"])
        self.assertTrue(StudentProfile.objects.filter(reg_no="23L31A0590").exists())

        report_res = self.client.get(f"/api/imports/students/{batch_id}/error-report/")
        self.assertEqual(report_res.status_code, 200)
        self.assertEqual(
            report_res["Content-Type"],
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    def test_hod_and_teacher_import_scoping(self):
        # HOD-CSE cannot import into ECE
        self.client.force_login(self.hod_cse)
        upload_res = self.client.post(
            "/api/imports/students/upload/",
            {
                "file": _make_xlsx_file(
                    [
                        HEADERS,
                        [
                            "23L31A0490",
                            "ECE Student",
                            "ECE",
                            "2026-27",
                            "3",
                            "1",
                            "A",
                            "III B.Tech ECE - A",
                            "ece@viit.edu.in",
                            "9876543213",
                            "",
                            "ACTIVE",
                        ],
                    ]
                )
            },
        )
        batch_id = upload_res.json()["batch_id"]
        preview_res = self.client.post(
            f"/api/imports/students/{batch_id}/preview/",
            {"sheet_name": "Students", "column_mapping": COLUMN_MAPPING},
            content_type="application/json",
        )
        self.assertEqual(preview_res.json()["valid_count"], 0)
        self.assertEqual(preview_res.json()["invalid_count"], 1)

        # Teacher-CSE can import into assigned class (self.cse_class), not unassigned section B
        self.client.force_login(self.teacher_cse)
        upload_res = self.client.post(
            "/api/imports/students/upload/",
            {
                "file": _make_xlsx_file(
                    [
                        HEADERS,
                        [
                            "23L31A0592",
                            "Permitted Student",
                            "CSE",
                            self.cse_class.academic_year.name,
                            str(self.cse_class.year_of_study),
                            "1",
                            self.cse_class.section,
                            self.cse_class.name,
                            "perm@viit.edu.in",
                            "9876543214",
                            "",
                            "ACTIVE",
                        ],
                        [
                            "23L31A0593",
                            "Unpermitted Section Student",
                            "CSE",
                            self.cse_class.academic_year.name,
                            str(self.cse_class.year_of_study),
                            "1",
                            "Z",
                            "III B.Tech CSE - Z",
                            "unperm@viit.edu.in",
                            "9876543215",
                            "",
                            "ACTIVE",
                        ],
                    ]
                )
            },
        )
        batch_id = upload_res.json()["batch_id"]
        preview_res = self.client.post(
            f"/api/imports/students/{batch_id}/preview/",
            {"sheet_name": "Students", "column_mapping": COLUMN_MAPPING},
            content_type="application/json",
        )
        self.assertEqual(preview_res.json()["valid_count"], 1)
        self.assertEqual(preview_res.json()["invalid_count"], 1)
