from django.test import TestCase
from institution.management.commands.seed_demo import DEPARTMENTS
from institution.models import Department


class DepartmentSeedTests(TestCase):
    def test_seed_contains_eleven_unique_departments(self):
        self.assertEqual(len(DEPARTMENTS), 11)
        self.assertEqual(len(set(DEPARTMENTS)), 11)

    def test_department_code_is_unique(self):
        Department.objects.create(code="CSE", name="Computer Science")
        with self.assertRaises(Exception):
            Department.objects.create(code="CSE", name="Duplicate")
