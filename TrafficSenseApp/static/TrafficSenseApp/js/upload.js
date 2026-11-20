const fileInput = document.getElementById("datasetFile");
const fileName = document.getElementById("fileName");
const analyzeBtn = document.getElementById("analyzeBtn");
const loading = document.getElementById("loading");

fileInput.addEventListener("change", () => {
  if (fileInput.files.length > 0) {
    fileName.textContent = fileInput.files[0].name;
    analyzeBtn.disabled = false;
  }
});

document.querySelector("form").addEventListener("submit", () => {
  analyzeBtn.disabled=true;
  analyzeBtn.textContent = "Analyzing...";
  loading.classList.remove("hidden");
});
