import os

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.settings import api_settings
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from .models import CodeSubmission
from .serializers import CodeSubmissionSerializer, PracticeRunSerializer
from .services import execute_practice_code


class PracticeJudgeRateThrottle(UserRateThrottle):
    scope = "practice_judge"

    def get_rate(self):
        rates = api_settings.DEFAULT_THROTTLE_RATES or {}
        if self.scope in rates:
            return rates[self.scope]
        return os.environ.get("PRACTICE_JUDGE_THROTTLE_RATE", "15/minute")


class PracticeRunView(APIView):
    """Execute practice code in C/C++/Java/Python with custom stdin."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [PracticeJudgeRateThrottle]

    def post(self, request):
        serializer = PracticeRunSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        submission = execute_practice_code(
            user=request.user,
            language=serializer.validated_data["language"],
            source_code=serializer.validated_data["source_code"],
            stdin=serializer.validated_data.get("stdin", ""),
        )
        return Response(
            CodeSubmissionSerializer(submission).data,
            status=status.HTTP_200_OK,
        )


class PracticeSubmissionListView(generics.ListAPIView):
    """List the authenticated user's own practice code submissions."""

    permission_classes = [IsAuthenticated]
    serializer_class = CodeSubmissionSerializer

    def get_queryset(self):
        return CodeSubmission.objects.filter(
            student=self.request.user,
            is_practice=True,
        )
