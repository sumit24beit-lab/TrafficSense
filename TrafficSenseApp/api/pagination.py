from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

class TrafficReportPagination(PageNumberPagination):
    page_size=10
    page_size_query_param="page_size"
    max_page_size=50
    def paginate_queryset(self, queryset, request, view=None):
        self.total_active_count = getattr(
            view,
            "total_active_count",
            None,
        )
        return super().paginate_queryset(
            queryset,
            request,
            view=view,
        )
    def get_paginated_response(self, data):
        return Response({
            "count": self.page.paginator.count,
            "total_active_count": self.total_active_count,
            "next": self.get_next_link(),
            "previous": self.get_previous_link(),
            "results": data,
        })