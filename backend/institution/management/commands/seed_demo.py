from django.core.management.base import BaseCommand
from institution.models import Department


DEPARTMENTS = ["CSE", "CSE-AI", "CSE-DS", "AIDS", "ECE", "ECM", "EEE", "CE", "MECH", "CSE-CS", "IT"]


class Command(BaseCommand):
    help = "Create the clearly labeled demo department catalog."

    def handle(self, *args, **options):
        created = 0
        for code in DEPARTMENTS:
            _, was_created = Department.objects.get_or_create(code=code, defaults={"name": code})
            created += int(was_created)
        self.stdout.write(self.style.SUCCESS(f"Demo seed complete: {created} departments added; {len(DEPARTMENTS)} configured."))
