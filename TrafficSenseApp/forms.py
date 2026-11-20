from django import forms
from .models import TrafficReport

class TrafficReportForm(forms.ModelForm):
    class Meta:
        model = TrafficReport
        fields = [
            "location_name",
            "latitude",
            "longitude",
            "report_type",
            "severity",
            "description",
        ]
        labels = {
            "location_name": "Location",
            "latitude": "Latitude",
            "longitude": "Longitude",
            "report_type": "Traffic Situation",
            "severity": "Traffic Severity",
            "description": "Additional Description",
        }
        widgets = {
            "location_name": forms.TextInput(
                attrs={
                    "placeholder": "Enter the location",
                }
            ),
            "latitude": forms.NumberInput(
                attrs={
                    "placeholder": "Optional latitude",
                    "step": "any",
                }
            ),
            "longitude": forms.NumberInput(
                attrs={
                    "placeholder": "Optional longitude",
                    "step": "any",
                }
            ),
            "report_type": forms.Select(),
            "severity": forms.Select(),
            "description": forms.Textarea(
                attrs={
                    "placeholder": "Describe the traffic situation (optional)",
                    "rows": 4,
                }
            ),
        }
