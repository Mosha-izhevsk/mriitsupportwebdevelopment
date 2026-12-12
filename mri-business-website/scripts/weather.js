"use strict";

const weatherForm = document.querySelector("#weather-form");
const cityInput = document.querySelector("#weather-city");
const weatherSubmitButton = document.querySelector("#weather-submit");
const weatherStatus = document.querySelector("#weather-status");
const weatherResult = document.querySelector("#weather-result");
const weatherIcon = document.querySelector("#weather-icon");

function showWeatherStatus(message, state = "") {
  weatherStatus.textContent = message;
  weatherStatus.dataset.state = state;
}

function renderWeather(weather) {
  const condition = weather.weather[0];
  const mainCondition = condition.main.toLowerCase();
  const visualCondition = mainCondition.includes("clear")
    ? "clear"
    : mainCondition.includes("cloud")
      ? "clouds"
      : mainCondition.includes("rain") || mainCondition.includes("drizzle") || mainCondition.includes("thunder")
        ? "rain"
        : mainCondition.includes("snow")
          ? "snow"
          : "default";

  document.querySelector("#weather-location").textContent = `${weather.name}, ${weather.sys.country}`;
  document.querySelector("#weather-temperature").textContent = `${Math.round(weather.main.temp)}°C`;
  document.querySelector("#weather-description").textContent = condition.description;
  document.querySelector("#weather-feels").textContent = `${Math.round(weather.main.feels_like)}°C`;
  document.querySelector("#weather-humidity").textContent = `${weather.main.humidity}%`;
  document.querySelector("#weather-wind").textContent = `${weather.wind.speed} m/s`;
  weatherIcon.src = `https://openweathermap.org/img/wn/${condition.icon}@2x.png`;
  weatherIcon.alt = condition.description;
  weatherIcon.hidden = false;
  weatherResult.dataset.condition = visualCondition;
  weatherResult.hidden = false;
}

weatherForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const city = cityInput.value.trim();

  if (!city) {
    cityInput.focus();
    showWeatherStatus("Enter a city name to search.", "error");
    return;
  }

  weatherResult.hidden = true;
  weatherIcon.hidden = true;
  showWeatherStatus("Loading weather…", "loading");
  weatherSubmitButton.disabled = true;
  weatherSubmitButton.textContent = "Loading…";

  try {
    const response = await fetch(`../../api/weather?city=${encodeURIComponent(city)}`, {
      headers: { Accept: "application/json" },
    });
    if (!response.headers.get("content-type")?.includes("application/json")) {
      showWeatherStatus(
        "Weather search needs the Node API backend. GitHub Pages cannot run this API; deploy it to Render.",
        "error",
      );
      return;
    }
    const data = await response.json();

    if (!response.ok) {
      showWeatherStatus(data.error || "Weather search failed. Please try again.", "error");
      return;
    }

    renderWeather(data);
    showWeatherStatus(`Weather loaded for ${data.name}.`, "success");
  } catch {
    showWeatherStatus("Could not reach weather search. Please try again.", "error");
  } finally {
    weatherSubmitButton.disabled = false;
    weatherSubmitButton.textContent = "Search";
  }
});
