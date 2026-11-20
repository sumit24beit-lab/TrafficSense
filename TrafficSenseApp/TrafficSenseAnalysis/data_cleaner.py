import pandas as pd

REQUIRED_COLUMNS = [
    "date",
    "time",
    "location",
    "zone",
    "vehicle_count",
    "avg_speed",
    "road_type",
    "is_peak",
    "weather",
    "congestion_level",
]
def clean_data(df):
    df = df.copy()
    # Normalize column names
    df.columns = (
        df.columns
        .astype(str)
        .str.strip()
        .str.lower()
    )
    # Validate required columns
    missing_columns = set(REQUIRED_COLUMNS) - set(df.columns)
    if missing_columns:
        raise ValueError(f"Missing required CSV columns: {', '.join(sorted(missing_columns))}")
    # Remove duplicate records
    df=df.drop_duplicates()
    # Convert date and time
    df["date"]=pd.to_datetime(df["date"],errors="coerce")
    df["time"]=pd.to_datetime(df["time"].astype("string").str.strip(), format="%H:%M", errors="coerce").dt.time
    df["location"]=df["location"].astype(str)
    # Convert numerical columns safely
    for column in ["vehicle_count", "avg_speed"]:
        df[column]=pd.to_numeric(df[column], errors="coerce")
    # Clean text columns
    text_columns = [
        "location",
        "zone",
        "road_type",
        "weather",
        "congestion_level",
    ]
    for column in text_columns:
        df[column] = (
            df[column]
            .astype("string")
            .str.strip()
            .replace("", pd.NA)
        )
    # Convert Yes/No values into actual booleans
    peak_values = (
        df["is_peak"]
        .astype("string")
        .str.strip()
        .str.lower()
    )
    peak_mapping = {
        "yes": True,
        "no": False,
        "true": True,
        "false": False,
        "1": True,
        "0": False,
    }
    df["is_peak"] = peak_values.map(peak_mapping)
    # Identify invalid boolean values
    invalid_peak = peak_values.notna() & df["is_peak"].isna()
    if invalid_peak.any():
        invalid_values = peak_values[invalid_peak].unique().tolist()
        raise ValueError(f"Invalid is_peak values: {invalid_values}")
    # Process optional total_events column
    if "total_events" in df.columns:
        df["total_events"] = pd.to_numeric(df["total_events"], errors="coerce")
    # -------------------------------------------------
    # PROCESS OPTIONAL GEOGRAPHIC COORDINATES
    # -------------------------------------------------
    # Recognize common coordinate column names.
    coordinate_aliases = {
        "lat": "latitude",
        "lon": "longitude",
        "lng": "longitude",
    }
    for alias, standard_name in coordinate_aliases.items():
        if alias in df.columns and standard_name not in df.columns:
            df.rename(
                columns={alias: standard_name},
                inplace=True,
            )
    # Process coordinates only when at least one coordinate
    # column is provided.
    coordinate_columns = {"latitude", "longitude"}
    if coordinate_columns.intersection(df.columns):
        # Ensure both coordinate columns exist.
        for column in coordinate_columns:
            if column not in df.columns:
                df[column] = pd.NA
            df[column] = pd.to_numeric(
                df[column],
                errors="coerce",
            )
        # Validate geographic coordinate ranges.
        valid_coordinates = (
            df["latitude"].between(-90, 90)
            & df["longitude"].between(-180, 180)
        )
        # Invalidate both coordinates if either is invalid.
        df.loc[
            ~valid_coordinates,
            ["latitude", "longitude"]
        ] = pd.NA
    # Remove rows containing missing critical information
    df = df.dropna(subset=REQUIRED_COLUMNS)
    # Vehicle counts must be whole numbers
    df["vehicle_count"] = df["vehicle_count"].astype(int)
    if df.empty:
        raise ValueError("No valid traffic records found in the dataset.")
    return df.reset_index(drop=True)
