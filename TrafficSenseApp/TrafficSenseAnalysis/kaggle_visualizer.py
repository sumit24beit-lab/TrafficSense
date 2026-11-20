import pandas as pd
import plotly.express as px

def _style_chart(fig, height=420):
    """Apply consistent styling to TrafficSense charts."""
    fig.update_layout(
        template="plotly_white",
        height=height,
        margin=dict(l=55, r=30, t=75, b=55),
        title=dict(
            x=0.02,
            xanchor="left",
        ),
        font=dict(
            family="Arial, sans-serif",
            size=12,
        ),
        hoverlabel=dict(
            namelength=-1,
        ),
    )
    fig.update_xaxes(
        showgrid=False,
    )
    fig.update_yaxes(
        zeroline=False,
    )
    return fig

def create_kaggle_charts(analysis_results):
    """
    Generate interactive Plotly charts using the
    output of analyze_kaggle_traffic().
    """
    required_keys = [
        "junction_summary",
        "hourly_summary",
        "weekday_summary",
        "monthly_summary",
    ]
    missing_keys = [
        key for key in required_keys
        if key not in analysis_results
    ]
    if missing_keys:
        raise ValueError(
            f"Missing analytics results: {', '.join(missing_keys)}"
        )
    # Convert analytical results into DataFrames
    junction_df = pd.DataFrame(analysis_results["junction_summary"])
    hourly_df = pd.DataFrame(analysis_results["hourly_summary"])
    weekday_df = pd.DataFrame(analysis_results["weekday_summary"])
    monthly_df = pd.DataFrame(analysis_results["monthly_summary"])
    datasets = {
        "junction_summary": junction_df,
        "hourly_summary": hourly_df,
        "weekday_summary": weekday_df,
        "monthly_summary": monthly_df,
    }
    for name, dataset in datasets.items():
        if dataset.empty:
            raise ValueError(f"Cannot generate charts: {name} is empty.")
    charts = {}

    # 1. Hourly traffic pattern
    hourly_df = hourly_df.sort_values("hour").copy()
    hourly_df["hour_label"] = hourly_df["hour"].map(
        lambda hour: f"{int(hour):02d}:00"
    )
    charts["hourly_traffic"] = _style_chart(
        px.line(
            hourly_df,
            x="hour_label",
            y="average_vehicles",
            markers=True,
            title="Average Hourly Traffic Pattern",
            labels={
                "hour_label": "Hour of Day",
                "average_vehicles": "Average Vehicles",
            },
        )
    )
    charts["hourly_traffic"].update_traces(
        hovertemplate=(
            "Hour: %{x}<br>"
            "Average vehicles: %{y:.2f}"
            "<extra></extra>"
        )
    )

    # 2. Junction-wise comparison
    junction_df = junction_df.sort_values(
        "average_vehicles",
        ascending=True,
    )
    charts["junction_comparison"] = _style_chart(
        px.bar(
            junction_df,
            x="average_vehicles",
            y="site_name",
            orientation="h",
            title="Junction-wise Average Traffic Volume",
            labels={
                "site_name": "Junction",
                "average_vehicles": "Average  Vehicles per Hour",
            },
        )
    )
    charts["junction_comparison"].update_traces(
        hovertemplate=(
            "%{y}<br>"
            "Average vehicles: %{x:.2f}"
            "<extra></extra>"
        )
    )

    # 3. Weekday traffic pattern
    weekday_df = weekday_df.sort_values(
        "weekday_number"
    )
    charts["weekday_traffic"] = _style_chart(
        px.bar(
            weekday_df,
            x="day",
            y="average_vehicles",
            title="Average Traffic by Day of Week",
            category_orders={
                "day": [
                    "Monday",
                    "Tuesday",
                    "Wednesday",
                    "Thursday",
                    "Friday",
                    "Saturday",
                    "Sunday",
                ]
            },
            labels={
                "day": "Day",
                "average_vehicles": "Average Vehicles",
            },
        )
    )
    charts["weekday_traffic"].update_traces(
        hovertemplate=(
            "%{y}<br>"
            "Average vehicles: %{y:.2f}"
            "<extra></extra>"
        )
    )

    # 4. Monthly traffic trends by junction
    monthly_df = monthly_df.sort_values("month")
    charts["monthly_traffic"] = _style_chart(
        px.line(
            monthly_df,
            x="month",
            y="average_vehicles",
            color="site_name",
            markers=True,
            title="Monthly Traffic Trends by Junction",
            labels={
                "month": "Month",
                "average_vehicles": "Average Vehicles",
                "site_name": "Junction",
            },
        )
    )
    charts["monthly_traffic"].update_layout(
        hovermode="x unified",
        legend_title_text="Junction",
    )
    return charts
