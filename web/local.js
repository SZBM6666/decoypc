if (location.protocol === "file:") {
  document.getElementById("headline").textContent = "Almost there.";
  document.getElementById("lead").textContent = "Your browser blocks this page when it is opened from a folder. Double-click start.bat in the same folder, or use the website.";
  document.getElementById("hint").textContent = "Uploading is off until then";
  document.getElementById("pill-text").textContent = "Open start.bat first";
  document.getElementById("file").disabled = true;
  document.getElementById("examples").hidden = true;
  const hand = new Image(824, 286);
  hand.src = "web/digital-arm.png";
  hand.alt = "";
  document.querySelector(".digital").classList.add("plain-hand");
  document.querySelector(".digital div").append(hand);
}
