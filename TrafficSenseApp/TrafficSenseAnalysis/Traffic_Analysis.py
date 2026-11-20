from .data_loader import load_data
from .data_cleaner import clean_data

def run_analysis(file_path):
    raw_data = load_data(file_path)
    df = clean_data(raw_data)
    total_congestion_events = len(df)
    average_value = round(df["vehicle_count"].mean(), 2)
    max_value = df["vehicle_count"].max()
    min_value = df["vehicle_count"].min()
    most_congested_zone=df['vehicle_count'].groupby(df['zone']).mean().idxmax()
    least_congested_zone=df['vehicle_count'].groupby(df['zone']).mean().idxmin()
    peak_hours=df.groupby('time')['vehicle_count'].mean().idxmax()
    category_summary=df.groupby('zone')['vehicle_count'].mean().to_dict()
    return {
        "total_congestion_events":int(total_congestion_events),
        "average_value":float(average_value),
        "max_value":int(max_value),
        "min_value":int(min_value),
        "most_congested_zone":str(most_congested_zone),
        "least_congested_zone":str(least_congested_zone),
        "peak_hours":str(peak_hours),
        "category_summary": {
            str(k): float(v) for k, v in category_summary.items()
        }
    }
