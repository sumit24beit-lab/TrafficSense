import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from pathlib import Path
import os
from django.conf import settings

CHART_PATH=os.path.join(settings.MEDIA_ROOT,'charts')

def save_chart(fig,filename):
    os.makedirs(CHART_PATH,exist_ok=True)
    fig.savefig(os.path.join(CHART_PATH,filename))
    plt.close(fig)

def trend_over_time(df):
    # fig=plt.figure()
    # df['vehicle_count'].groupby(df['date']).mean().plot()
    # plt.title('Traffic Trend Over Time')
    # plt.tight_layout()
    # save_chart(fig,'trend_over_time.png')
    fig = plt.figure()
    df['datetime'] = pd.to_datetime(
        df['date'].astype(str) + ' ' + df['time'].astype(str)
    )
    df_sorted = df.sort_values('datetime')
    plt.plot(
        df_sorted['datetime'],
        df_sorted['vehicle_count'],
        marker='o'
    )
    plt.title('Traffic Trend Over Time')
    plt.xlabel('Time')
    plt.ylabel('Vehicle Count')
    plt.xticks(rotation=45)
    plt.tight_layout()
    save_chart(fig, 'trend_over_time.png')

def zone_comparison(df):
    fig=plt.figure()
    df['vehicle_count'].groupby(df['zone']).mean().plot(kind='bar')
    plt.title('Zone-Wise Congestion')
    plt.xlabel('Zone')
    plt.ylabel('Vehicle Count')
    plt.tight_layout()
    save_chart(fig,'zone_comparison.png')

def peak_vs_non_peak(df):
    fig=plt.figure()
    peak=df[df['vehicle_count']>df['vehicle_count'].mean()]
    non_peak=df[df['vehicle_count']<=df['vehicle_count'].mean()]
    plt.bar(['Peak','Non-Peak'],[len(peak),len(non_peak)])
    plt.title('Peak VS Non-Peak Traffic')
    plt.xlabel('Peak VS Non-Peak')
    plt.ylabel('Vehicle Count')
    plt.tight_layout()
    save_chart(fig,'peak_vs_non_peak.png')

def category(df):
    fig = plt.figure()
    df['congestion_level'].groupby(df["location"]).value_counts().plot(kind='bar')
    plt.title('Congestion Levels')
    plt.xlabel('Location')
    plt.ylabel('Congestion Level')
    plt.tight_layout()
    save_chart(fig, 'category.png')

def trend_projection(df):
    fig = plt.figure()
    series = df.groupby('date')['vehicle_count'].mean()
    plt.plot(
        series.index,
        series.values,
        marker='o',
        linestyle='-'
    )
    plt.title('Trend Projection')
    plt.xlabel('Date')
    plt.ylabel('Avg Vehicle Count')
    plt.grid(True)
    plt.tight_layout()
    save_chart(fig, 'trend_projection.png')
