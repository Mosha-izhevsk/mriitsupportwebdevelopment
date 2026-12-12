"use strict";

const weatherForm = document.querySelector("#weather-form");
const cityInput = document.querySelector("#weather-city");
const weatherSubmitButton = document.querySelector("#weather-submit");
const weatherStatus = document.querySelector("#weather-status");
const weatherResult = document.querySelector("#weather-result");
const weatherIcon = document.querySelector("#weather-icon");
const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

function showWeatherStatus(message, state = "") {
  weatherStatus.textContent = message;
  weatherStatus.dataset.state = state;
}

async function requestJson(url) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("Weather search is busy. Please wait a moment and try again.");
    }
    throw new Error("Weather service is temporarily unavailable. Please try again.");
  }

  return response.json();
}

async function getWeather(city) {
  const geocodingUrl = new URL(GEOCODING_URL);
  geocodingUrl.search = new URLSearchParams({
    name: city,
    count: "1",
    language: "en",
    format: "json",
  });
  const geocoding = await requestJson(geocodingUrl);
  const location = geocoding.results?.[0];

  if (!location) {
    throw new Error("City not found. Check the spelling and try again.");
  }
  if (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
    throw new Error("Could not find weather coordinates for that city.");
  }

  const forecastUrl = new URL(FORECAST_URL);
  forecastUrl.search = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m",
    timezone: "auto",
  });
  const forecast = await requestJson(forecastUrl);
  const current = forecast.current;

  if (
    !current ||
    !Number.isFinite(current.temperature_2m) ||
    !Number.isFinite(current.relative_humidity_2m) ||
    !Number.isFinite(current.apparent_temperature) ||
    !Number.isFinite(current.weather_code) ||
    !Number.isFinite(current.wind_speed_10m) ||
    !Number.isFinite(current.is_day)
  ) {
    throw new Error("Weather service returned incomplete conditions. Please try again.");
  }

  return { location, current };
}

function describeWeather(code, isDay) {
  let condition;

  if (code === 0) {
    condition = { main: "Clear", description: "Clear sky", icon: "01" };
  } else if ([1, 2, 3].includes(code)) {
    condition = {
      main: "Clouds",
      description: ["Mainly clear", "Partly cloudy", "Overcast"][code - 1],
      icon: code === 3 ? "04" : "02",
    };
  } else if ([45, 48].includes(code)) {
    condition = { main: "Mist", description: "Fog", icon: "50" };
  } else if ([51, 53, 55, 56, 57].includes(code)) {
    condition = { main: "Drizzle", description: "Drizzle", icon: "09" };
  } else if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    condition = { main: "Rain", description: "Rain", icon: "10" };
  } else if ([71, 73, 75, 77, 85, 86].includes(code)) {
    condition = { main: "Snow", description: "Snow", icon: "13" };
  } else if ([95, 96, 99].includes(code)) {
    condition = { main: "Thunderstorm", description: "Thunderstorm", icon: "11" };
  } else {
    throw new Error("Weather service returned an unsupported condition. Please try again.");
  }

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

  return {
    ...condition,
    icon: `${condition.icon}${isDay ? "d" : "n"}`,
    visualCondition,
  };
}

function renderWeather({ location, current }) {
  const condition = describeWeather(current.weather_code, current.is_day === 1);
  document.querySelector("#weather-location").textContent = `${location.name}, ${location.country}`;
  document.querySelector("#weather-temperature").textContent = `${Math.round(current.temperature_2m)}°C`;
  document.querySelector("#weather-description").textContent = condition.description;
  document.querySelector("#weather-feels").textContent = `${Math.round(current.apparent_temperature)}°C`;
  document.querySelector("#weather-humidity").textContent = `${Math.round(current.relative_humidity_2m)}%`;
  document.querySelector("#weather-wind").textContent = `${Math.round(current.wind_speed_10m)} km/h`;
  weatherIcon.src = `https://openweathermap.org/img/wn/${condition.icon}@2x.png`;
  weatherIcon.alt = condition.description;
  weatherIcon.hidden = false;
  weatherResult.dataset.condition = condition.visualCondition;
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
    const weather = await getWeather(city);
    renderWeather(weather);
    showWeatherStatus(`Weather loaded for ${weather.location.name}.`, "success");
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      showWeatherStatus("Weather search timed out. Please try again.", "error");
    } else if (error instanceof Error && error.message) {
      showWeatherStatus(error.message, "error");
    } else {
      showWeatherStatus("Could not reach weather search. Please try again.", "error");
    }
  } finally {
    weatherSubmitButton.disabled = false;
    weatherSubmitButton.textContent = "Search";
  }
});
