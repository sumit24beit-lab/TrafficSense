from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.forms import UserCreationForm

User = get_user_model()

class TrafficSenseSignupForm(UserCreationForm):
    email = forms.EmailField(
        required=True,
        max_length=254,
    )
    password1 = forms.CharField(
        label="Password",
        strip=False,
        min_length=8,
        max_length=128,
        widget=forms.PasswordInput,
    )
    password2 = forms.CharField(
        label="Confirm Password",
        strip=False,
        min_length=8,
        max_length=128,
        widget=forms.PasswordInput,
    )
    class Meta(UserCreationForm.Meta):
        model = User
        fields = ("username", "email")
    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError("An account with this email already exists.")
        return email
