import pandas as pd

REQUIRED_COLUMNS = [
    "DateTime",
    "Junction",
    "Vehicles",
    "ID",
]

def normalize_kaggle_traffic(df):
    """
    Convert the Kaggle Traffic Prediction Dataset
    into TrafficSense's common traffic data structure.
    """
    df = df.copy()
    # Normalize column names
    df.columns = df.columns.astype(str).str.strip()
    # Validate required columns
    missing_columns = set(REQUIRED_COLUMNS) - set(df.columns)
    if missing_columns:
        raise ValueError(f"Missing required columns: {', '.join(sorted(missing_columns))}")
    # Convert source columns into appropriate data types
    timestamp = pd.to_datetime(df["DateTime"], errors="coerce")
    junction = pd.to_numeric(df["Junction"], errors="coerce")
    vehicles = pd.to_numeric(df["Vehicles"], errors="coerce")
    record_id = pd.to_numeric(df["ID"], errors="coerce")
    # Reject invalid values instead of silently dropping records
    if timestamp.isna().any():
        raise ValueError("Invalid or missing timestamps found.")
    if junction.isna().any():
        raise ValueError("Invalid or missing junction identifiers found.")
    if vehicles.isna().any():
        raise ValueError("Invalid or missing vehicle counts found.")
    if record_id.isna().any():
        raise ValueError("Invalid or missing record IDs found.")
    # Ensure identifiers and vehicle counts are whole numbers
    for name, values in {
        "Junction": junction,
        "Vehicles": vehicles,
        "ID": record_id,
    }.items():
        if (values % 1 != 0).any():
            raise ValueError(f"{name} must contain whole numbers.")
    if (junction <= 0).any():
        raise ValueError("Junction identifiers must be positive.")
    if (vehicles < 0).any():
        raise ValueError("Vehicle counts cannot be negative.")
    # Check for duplicate source records
    if pd.DataFrame({
        "timestamp": timestamp,
        "junction": junction,
    }).duplicated().any():
        raise ValueError("Duplicate timestamp-junction combinations found.")
    if record_id.duplicated().any():
        raise ValueError("Duplicate source record IDs found.")
    # Build normalized dataset
    junction_ids = junction.astype("int64").astype(str)
    normalized = pd.DataFrame({
        "timestamp": timestamp,
        "site_id": "kaggle_junction_" + junction_ids,
        "site_name": "Junction " + junction_ids,
        "vehicle_count": vehicles.astype("int64"),
        "source_dataset": "kaggle_traffic_prediction",
        "source_record_id": record_id.astype("int64").astype(str),
    })
    # Keep observations chronologically ordered within each site
    normalized = normalized.sort_values(
        ["site_id", "timestamp"]
    ).reset_index(drop=True)
    return normalized