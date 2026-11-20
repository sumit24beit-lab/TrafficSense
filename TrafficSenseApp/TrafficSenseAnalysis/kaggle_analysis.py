import pandas as pd

REQUIRED_COLUMNS = [
    "timestamp",
    "site_id",
    "site_name",
    "vehicle_count",
]

WEEKDAYS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]

def analyze_kaggle_traffic(df):
    """
    Calculate historical traffic analytics from
    the normalized Kaggle traffic dataset.
    """
    data = df.copy()
    # Validate normalized structure
    missing_columns = set(REQUIRED_COLUMNS) - set(data.columns)
    if missing_columns:
        raise ValueError(
            f"Missing normalized columns: "
            f"{', '.join(sorted(missing_columns))}"
        )
    if data.empty:
        raise ValueError("The traffic dataset is empty.")
    # Validate timestamps and vehicle counts
    data["timestamp"] = pd.to_datetime(
        data["timestamp"], errors="coerce"
    )
    data["vehicle_count"] = pd.to_numeric(
        data["vehicle_count"], errors="coerce"
    )
    if data["timestamp"].isna().any():
        raise ValueError("Invalid timestamps found.")
    if data["vehicle_count"].isna().any():
        raise ValueError("Invalid vehicle counts found.")
    if (data["vehicle_count"] < 0).any():
        raise ValueError("Negative vehicle counts found.")
    if data["site_id"].isna().any():
        raise ValueError("Missing junction identifiers found.")
    # Derive time-related fields
    data["hour"] = data["timestamp"].dt.hour
    data["weekday_number"] = data["timestamp"].dt.dayofweek
    data["month"] = data["timestamp"].dt.to_period("M").astype(str)
    # Junction-wise statistics
    junction_summary = (
        data.groupby(["site_id", "site_name"])["vehicle_count"]
        .agg(
            observations="count",
            average_vehicles="mean",
            min_vehicles="min",
            max_vehicles="max",
        )
        .reset_index()
    )
    busiest_junction = junction_summary.loc[
        junction_summary["average_vehicles"].idxmax()
    ]
    quietest_junction = junction_summary.loc[
        junction_summary["average_vehicles"].idxmin()
    ]
    # Average vehicle count by hour for each junction
    hourly_by_junction = (
        data.groupby(["site_id", "site_name", "hour"])["vehicle_count"]
        .mean()
        .reset_index(name="average_vehicles")
    )
    # Give every junction equal weight
    hourly_summary = (
        hourly_by_junction.groupby("hour")["average_vehicles"]
        .mean()
        .reset_index()
    )
    busiest_hour = hourly_summary.loc[
        hourly_summary["average_vehicles"].idxmax()
    ]
    # Average vehicle count by weekday for each junction
    weekday_by_junction = (
        data.groupby(
            ["site_id", "site_name", "weekday_number"]
        )["vehicle_count"]
        .mean()
        .reset_index(name="average_vehicles")
    )
    weekday_summary = (
        weekday_by_junction.groupby("weekday_number")["average_vehicles"]
        .mean()
        .reindex(range(7))
        .reset_index()
    )
    weekday_summary["day"] = weekday_summary[
        "weekday_number"
    ].map(lambda value: WEEKDAYS[value])

    busiest_weekday = weekday_summary.loc[
        weekday_summary["average_vehicles"].idxmax()
    ]
    # Monthly average for each junction
    monthly_summary = (
        data.groupby(
            ["site_id", "site_name", "month"]
        )["vehicle_count"]
        .mean()
        .reset_index(name="average_vehicles")
    )
    # Main dashboard metrics
    kpis = {
        "total_observations": int(len(data)),
        "junction_count": int(data["site_id"].nunique()),

        "average_vehicles_per_observation": round(
            float(data["vehicle_count"].mean()), 2
        ),

        "junction_balanced_average": round(
            float(junction_summary["average_vehicles"].mean()), 2
        ),

        "highest_observed_volume": int(
            data["vehicle_count"].max()
        ),

        "lowest_observed_volume": int(
            data["vehicle_count"].min()
        ),

        "busiest_junction": str(busiest_junction["site_name"]),
        "busiest_junction_average": round(
            float(busiest_junction["average_vehicles"]), 2
        ),

        "quietest_junction": str(quietest_junction["site_name"]),
        "quietest_junction_average": round(
            float(quietest_junction["average_vehicles"]), 2
        ),

        "busiest_hour": f"{int(busiest_hour['hour']):02d}:00",
        "busiest_hour_average": round(
            float(busiest_hour["average_vehicles"]), 2
        ),

        "busiest_weekday": str(busiest_weekday["day"]),
        "busiest_weekday_average": round(
            float(busiest_weekday["average_vehicles"]), 2
        ),
    }

    return {
        "kpis": kpis,
        "junction_summary": junction_summary.to_dict("records"),
        "hourly_summary": hourly_summary.to_dict("records"),
        "hourly_by_junction": hourly_by_junction.to_dict("records"),
        "weekday_summary": weekday_summary.to_dict("records"),
        "monthly_summary": monthly_summary.to_dict("records"),
    }
