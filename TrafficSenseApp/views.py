import os
import json
import traceback
from django.conf import settings
from django.contrib import messages
from django.shortcuts import render, redirect
from django.urls import reverse
from django.http import JsonResponse
from django.views.decorators.http import require_GET
from django.utils import timezone
from django.core.paginator import Paginator
from .models import TrafficReport
from .forms import TrafficReportForm
from .TrafficSenseAnalysis.data_loader import load_data
from .TrafficSenseAnalysis.data_cleaner import clean_data
from .TrafficSenseAnalysis.Traffic_Analysis import run_analysis
from .TrafficSenseAnalysis.visualizer import (
    trend_over_time,
    zone_comparison,
    peak_vs_non_peak,
    category,
    trend_projection,
)
from .TrafficSenseAnalysis.kaggle_normalizer import (
    normalize_kaggle_traffic,
)
from .TrafficSenseAnalysis.kaggle_analysis import (
    analyze_kaggle_traffic,
)
from .TrafficSenseAnalysis.kaggle_visualizer import (
    create_kaggle_charts,
)
# --------------------------------------------------
# HELPER: CLEAR EXISTING MATPLOTLIB CHARTS
# --------------------------------------------------
def clear_chart():
    # visualizer.py saves charts inside MEDIA_ROOT/charts
    chart_dir = os.path.join(settings.MEDIA_ROOT, "charts")
    if os.path.exists(chart_dir):
        for file in os.listdir(chart_dir):
            file_path = os.path.join(chart_dir, file)
            if file.endswith(".png") and os.path.isfile(file_path):
                os.remove(file_path)

# --------------------------------------------------
# HELPER: BUILD KAGGLE DASHBOARD CONTEXT
# --------------------------------------------------
def build_kaggle_dashboard_context():
    demo_file_path = os.path.join(
        settings.BASE_DIR,
        "TrafficSenseApp",
        "datasets",
        "kaggle",
        "traffic.csv",
    )
    if not os.path.exists(demo_file_path):
        raise FileNotFoundError("Kaggle traffic dataset not found.")
    # 1. Load dataset
    raw_df = load_data(demo_file_path)
    # 2. Normalize dataset
    normalized_df = normalize_kaggle_traffic(raw_df)
    # 3. Calculate analytics
    analysis_results = analyze_kaggle_traffic(normalized_df)
    # 4. Generate Plotly figures
    figures = create_kaggle_charts(analysis_results)
    # 5. Convert figures into HTML
    charts_html = {}
    for index, (name, figure) in enumerate(figures.items()):
        charts_html[name] = figure.to_html(
            full_html=False,
            include_plotlyjs="cdn" if index == 0 else False,
            config={
                "responsive": True,
                "displaylogo": False,
            },
        )
    # 6. Get dataset date range
    start_date = normalized_df["timestamp"].min()
    end_date = normalized_df["timestamp"].max()
    dataset_period = (
        f"{start_date.strftime('%b %Y')} – "
        f"{end_date.strftime('%b %Y')}"
    )
    # 7. Return unified dashboard context
    return {
        "data_available": True,
        "data_source": "kaggle",
        "dataset_name": "Traffic Prediction Dataset",
        "dataset_period": dataset_period,
        "kpis": analysis_results["kpis"],
        "charts": charts_html,
        "MEDIA_URL": settings.MEDIA_URL,
    }

# --------------------------------------------------
# BASIC PAGES
# --------------------------------------------------

def login_view(request):
    return render(request, "TrafficSenseApp/login.html")

def signup_view(request):
    return render(request, "TrafficSenseApp/signup.html")

def index_view(request):
    return render(request, "TrafficSenseApp/index.html")

# --------------------------------------------------
# API: STATE-WISE DATASET AVAILABILITY
# --------------------------------------------------
@require_GET
def state_datasets_view(request):
    state_name = request.GET.get("state", "").strip()
    state_lgd_code = request.GET.get("state_lgd_code", "").strip()
    if not state_name:
        return JsonResponse(
            {
                "error": "State name is required.",
                "datasets": [],
            },
            status=400,
        )
    registry_path = os.path.join(
        settings.BASE_DIR,
        "TrafficSenseApp",
        "datasets",
        "registry.json",
    )
    # Read the dataset registry.
    try:
        with open(registry_path, "r", encoding="utf-8") as file:
            registry = json.load(file)
    except FileNotFoundError:
        return JsonResponse(
            {
                "error": "Dataset registry not found.",
                "datasets": [],
            },
            status=404,
        )
    except (OSError, json.JSONDecodeError) as error:
        print(f"Dataset registry error: {error}")
        return JsonResponse(
            {
                "error": "Unable to read the dataset registry.",
                "datasets": [],
            },
            status=500,
        )
    # Validate registry structure.
    datasets = registry.get("datasets", [])
    if not isinstance(datasets, list):
        return JsonResponse(
            {
                "error": "Invalid dataset registry structure.",
                "datasets": [],
            },
            status=500,
        )
    # Find published datasets covering the selected state.
    matching_datasets = []
    for dataset in datasets:
        if not isinstance(dataset, dict):
            continue
        if dataset.get("status") != "published":
            continue
        geographic_coverage = dataset.get(
            "geographic_coverage",
            {},
        )
        if not isinstance(geographic_coverage, dict):
            continue
        covered_states = geographic_coverage.get("states", [])
        covered_lgd_codes = geographic_coverage.get(
            "state_lgd_codes",
            [],
        )
        if not isinstance(covered_states, list):
            covered_states = []
        if not isinstance(covered_lgd_codes, list):
            covered_lgd_codes = []
        state_matches = any(
            isinstance(state, str)
            and state.strip().casefold() == state_name.casefold()
            for state in covered_states
        )
        lgd_code_matches = (
            state_lgd_code
            and str(state_lgd_code) in [
                str(code) for code in covered_lgd_codes
            ]
        )
        if state_matches or lgd_code_matches:
            matching_datasets.append(dataset)
    return JsonResponse(
        {
            "state": state_name,
            "dataset_count": len(matching_datasets),
            "datasets": matching_datasets,
        }
    )


# --------------------------------------------------
# API: ALL STATES WITH AVAILABLE DATASETS
# --------------------------------------------------

@require_GET
def state_availability_view(request):

    registry_path = os.path.join(
        settings.BASE_DIR,
        "TrafficSenseApp",
        "datasets",
        "registry.json",
    )

    # Read the dataset registry.
    try:
        with open(registry_path, "r", encoding="utf-8") as file:
            registry = json.load(file)

    except FileNotFoundError:
        return JsonResponse(
            {
                "error": "Dataset registry not found.",
                "available_states": [],
                "available_lgd_codes": [],
            },
            status=404,
        )

    except (OSError, json.JSONDecodeError) as error:
        print(f"Dataset registry error: {error}")

        return JsonResponse(
            {
                "error": "Unable to read the dataset registry.",
                "available_states": [],
                "available_lgd_codes": [],
            },
            status=500,
        )

    # Validate registry structure.
    datasets = registry.get("datasets", [])

    if not isinstance(datasets, list):
        return JsonResponse(
            {
                "error": "Invalid dataset registry structure.",
                "available_states": [],
                "available_lgd_codes": [],
            },
            status=500,
        )

    available_states = set()
    available_lgd_codes = set()

    # Find states covered by published datasets.
    for dataset in datasets:

        if not isinstance(dataset, dict):
            continue

        if dataset.get("status") != "published":
            continue

        geographic_coverage = dataset.get(
            "geographic_coverage",
            {},
        )

        if not isinstance(geographic_coverage, dict):
            continue

        covered_states = geographic_coverage.get("states", [])

        covered_lgd_codes = geographic_coverage.get(
            "state_lgd_codes",
            [],
        )

        if not isinstance(covered_states, list):
            continue

        if not isinstance(covered_lgd_codes, list):
            continue

        # Collect verified state names.
        for state in covered_states:

            if isinstance(state, str) and state.strip():
                available_states.add(state.strip())

        # Collect verified LGD codes.
        for code in covered_lgd_codes:

            if code is not None and str(code).strip():
                available_lgd_codes.add(str(code).strip())

    # Return the geographic availability summary.
    return JsonResponse(
        {
            "available_states": sorted(available_states),
            "available_lgd_codes": sorted(available_lgd_codes),
        }
    )


# --------------------------------------------------
# KAGGLE HISTORICAL DEMO
# --------------------------------------------------
def demo_view(request):
    demo_file_path = os.path.join(
        settings.BASE_DIR,
        "TrafficSenseApp",
        "datasets",
        "kaggle",
        "traffic.csv",
    )
    if not os.path.exists(demo_file_path):
        messages.error(
            request,
            "Historical demo dataset is currently unavailable.",
        )
        return redirect("upload")
    # Identify the selected dataset.
    request.session["data_source"] = "kaggle"
    request.session["data_uploaded"] = True
    request.session["dataset_name"] = "Traffic Prediction Dataset"
    # Remove KPIs belonging to a previously uploaded CSV.
    request.session.pop("kpis", None)
    # Both dataset workflows now use the same dashboard.
    return redirect("dashboard")

# --------------------------------------------------
# CUSTOM CSV UPLOAD
# --------------------------------------------------
def upload_view(request):
    if request.method == "POST":
        uploaded_file = request.FILES.get("dataset")
        if not uploaded_file:
            return render(
                request,
                "TrafficSenseApp/upload.html",
                {"error": "No file uploaded."},
            )
        dataset_dir = os.path.join(
            settings.BASE_DIR,
            "TrafficSenseApp",
            "datasets",
        )
        os.makedirs(dataset_dir, exist_ok=True)
        # Use only the uploaded filename.
        file_name = os.path.basename(uploaded_file.name)
        file_path = os.path.join(dataset_dir, file_name)
        try:
            # Save uploaded CSV.
            with open(file_path, "wb+") as destination:
                for chunk in uploaded_file.chunks():
                    destination.write(chunk)
            # Load and clean dataset.
            df = load_data(file_path)
            df = clean_data(df)
            # Calculate existing custom CSV analytics.
            kpis = run_analysis(file_path)
            # Generate existing Matplotlib charts.
            trend_over_time(df)
            zone_comparison(df)
            peak_vs_non_peak(df)
            category(df)
            trend_projection(df)
            # Identify the selected dataset.
            request.session["data_source"] = "custom"
            request.session["data_uploaded"] = True
            request.session["dataset_name"] = file_name
            request.session["kpis"] = kpis
            # Redirect to the unified dashboard.
            return redirect("dashboard")
        except Exception as e:
            print(f"\nCSV UPLOAD ERROR: {type(e).__name__}: {e}")
            traceback.print_exc()
            messages.error(
                request,
                "Unable to analyze this CSV file. "
                "Please check its format and required columns.",
            )
            return render(
                request,
                "TrafficSenseApp/upload.html",
                {"error": "Unable to analyze the uploaded CSV."},
            )
    return render(request, "TrafficSenseApp/upload.html")

# --------------------------------------------------
# UNIFIED TRAFFIC DASHBOARD
# --------------------------------------------------
def dashboard_view(request):
    data_source = request.session.get("data_source")
    # ----------------------------------------------
    # OPTION 1: KAGGLE DATASET
    # ----------------------------------------------
    if data_source == "kaggle":
        try:
            context = build_kaggle_dashboard_context()
        except Exception as e:
            print(f"Kaggle dashboard error: {e}")
            messages.error(
                request,
                "Unable to load the historical traffic dashboard.",
            )
            return redirect("upload")
        return render(
            request,
            "TrafficSenseApp/dashboard.html",
            context,
        )
    # ----------------------------------------------
    # OPTION 2: CUSTOM CSV DATASET
    # ----------------------------------------------
    elif data_source in ("custom", "demo") and request.session.get("data_uploaded"):
        kpis = request.session.get("kpis", {})
        dataset_name = request.session.get("dataset_name", "Uploaded CSV")
        geographic_points = []
        mapped_location_count = 0
        mapped_observation_count = 0
        unmapped_observation_count = 0
        # Reopen the uploaded dataset to retrieve optional coordinates.
        file_name = os.path.basename(dataset_name)
        file_path = os.path.join(
            settings.BASE_DIR,
            "TrafficSenseApp",
            "datasets",
            file_name,
        )
        if os.path.exists(file_path):
            try:
                df = load_data(file_path)
                df = clean_data(df)
                if {"latitude", "longitude"}.issubset(df.columns):
                    geo_df = df.dropna(
                        subset=["latitude", "longitude"]
                    )
                    mapped_observation_count = len(geo_df)
                    mapped_location_count = geo_df.drop_duplicates(
                        subset=["latitude", "longitude", "location"]
                    ).shape[0]
                    unmapped_observation_count = (
                        len(df) - mapped_observation_count
                    )
                    for _, row in geo_df.iterrows():
                        geographic_points.append({
                            "latitude": float(row["latitude"]),
                            "longitude": float(row["longitude"]),
                            "location": str(row["location"]),
                            "vehicle_count": int(row["vehicle_count"]),
                            "congestion_level": str(row["congestion_level"]),
                            "date": row["date"].strftime("%Y-%m-%d"),
                            "time": row["time"].strftime("%H:%M"),
                        })
            except (ValueError, OSError, KeyError, TypeError) as error:
                print(f"Geographic data processing error: {error}")
        context = {
            "data_available": bool(kpis),
            "data_source": "custom",
            "dataset_name": dataset_name,
            "kpis": kpis,
            "charts": {},
            "MEDIA_URL": settings.MEDIA_URL,
            "geographic_points": geographic_points,
            "has_geo_data": bool(geographic_points),
            "mapped_location_count": mapped_location_count,
            "mapped_observation_count": mapped_observation_count,
            "unmapped_observation_count": unmapped_observation_count,
        }
        return render(request, "TrafficSenseApp/dashboard.html", context)
    # ----------------------------------------------
    # OPTION 3: NO DATASET SELECTED
    # ----------------------------------------------
    context = {
        "data_available": False,
        "data_source": None,
        "kpis": {},
        "charts": {},
        "MEDIA_URL": settings.MEDIA_URL,
    }
    return render(
        request,
        "TrafficSenseApp/dashboard.html",
        context,
    )

# --------------------------------------------------
# OLD INSIGHTS URL: REDIRECT TO DASHBOARD SECTION
# --------------------------------------------------
def insights_view(request):
    return redirect(
        f"{reverse('dashboard')}#insights"
    )

# --------------------------------------------------
# OLD REPORT URL: REDIRECT TO DASHBOARD SECTION
# --------------------------------------------------
def report_view(request):
    return redirect(
        f"{reverse('dashboard')}#report"
    )

# --------------------------------------------------
# CLEAR ANALYSIS
# --------------------------------------------------
def clear_data_view(request):
    clear_chart()
    request.session.flush()
    return redirect("dashboard")

# --------------------------------------------------
# CITIZEN QUICK TRAFFIC REPORTING
# --------------------------------------------------
def citizen_report_view(request):
    if request.method == "POST":
        form = TrafficReportForm(request.POST)
        if form.is_valid():
            report=form.save()
            messages.success(
                request,
                f"Your traffic report for {report.location_name} "
                "has been submitted successfully."
            )
            return redirect("citizen_report")
    else:
        form = TrafficReportForm()
    context = {
        "form": form,
    }
    return render(request, "TrafficSenseApp/traffic_report_form.html",context,)


# --------------------------------------------------
# ACTIVE CITIZEN TRAFFIC REPORTS
# --------------------------------------------------

def active_reports_view(request):
    base_queryset = TrafficReport.objects.filter(
        expires_at__gt=timezone.now()
    )
    total_active_count = base_queryset.count()
    # Read selected filters.
    selected_report_type = request.GET.get("type", "").strip()
    selected_severity = request.GET.get("severity", "").strip()
    search_query = request.GET.get("location", "").strip()[:200]
    valid_report_types = {
        value for value, label in TrafficReport.ReportType.choices
    }
    valid_severities = {
        value for value, label in TrafficReport.Severity.choices
    }
    # Ignore invalid filter values.
    if selected_report_type not in valid_report_types:
        selected_report_type = ""
    if selected_severity not in valid_severities:
        selected_severity = ""
    # Apply filters.
    filtered_queryset = base_queryset
    if selected_report_type:
        filtered_queryset = filtered_queryset.filter(
            report_type=selected_report_type
        )
    if selected_severity:
        filtered_queryset = filtered_queryset.filter(
            severity=selected_severity
        )
    if search_query:
        filtered_queryset = filtered_queryset.filter(
            location_name__icontains=search_query
        )
    # Count all reports matching the selected filters.
    report_count = filtered_queryset.count()
    # Prepare map data from ALL matching reports.
    # Map results should not be restricted by card pagination.
    map_reports = []
    map_queryset = filtered_queryset.only(
        "latitude",
        "longitude",
        "location_name",
        "report_type",
        "severity",
        "description",
        "reported_at"
    )
    for report in map_queryset.iterator():
        if (
            report.latitude is not None
            and report.longitude is not None
        ):
            map_reports.append({
                "latitude": float(report.latitude),
                "longitude": float(report.longitude),
                "location": report.location_name,
                "report_type": report.get_report_type_display(),
                "severity": report.severity,
                "description": report.description,
                "reported_at": timezone.localtime(
                    report.reported_at
                ).strftime("%d %b %Y, %I:%M %p"),
            })
    # Paginate report cards: 10 reports per page.
    paginator = Paginator(
        filtered_queryset.order_by("-reported_at"),
        10,
    )
    reports_page = paginator.get_page(
        request.GET.get("page")
    )
    context = {
        "reports": reports_page,
        "page_obj": reports_page,
        "report_count": report_count,
        "total_active_count": total_active_count,
        "map_reports": map_reports,
        "has_map_reports": bool(map_reports),
        "report_type_choices": TrafficReport.ReportType.choices,
        "severity_choices": TrafficReport.Severity.choices,
        "selected_report_type": selected_report_type,
        "selected_severity": selected_severity,
        "has_filters": bool(
            selected_report_type or selected_severity or search_query
        ),
        "search_query": search_query,
    }
    return render(
        request,
        "TrafficSenseApp/active_reports.html",
        context,
    )
