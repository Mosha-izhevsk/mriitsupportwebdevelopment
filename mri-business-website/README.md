# MRI IT Support & Web Design

A responsive website built with semantic HTML, CSS, and vanilla JavaScript. No frontend framework, build step, or third-party package installation is required.

## Run locally

Use Node.js 20 or newer. From the project directory:

```sh
npm start
```

Open [http://localhost:8080](http://localhost:8080). The server also supports `PORT` and `HOST` environment variables.

The website, weather lookup, and to-do demo work without API keys. The weather page uses Open-Meteo's public geocoding and forecast APIs directly. The Node server also has an optional OpenWeather proxy at `/api/weather`; it requires `OPENWEATHER_API_KEY`, which must stay in the server environment and never in browser code.

## GitHub deployment

GitHub Pages can serve the site, weather lookup, and to-do demo. Weather lookup calls Open-Meteo directly, so it does not need the Node API or a secret key. The Render Blueprint is optional if you also want to run the Node server and its OpenWeather proxy.

GitHub Actions runs `npm run check` on pushes and pull requests. Asset paths are relative so the site also works under a GitHub Pages repository URL.

The weather API has a per-process limit of 30 requests per minute per client address. Multi-instance deployments should also apply rate limiting at their trusted edge or use a shared limiter.

`/robots.txt` and `/sitemap.xml` are served by the Node server. Configure `SITE_URL` in production so they use the canonical HTTPS origin.

## Pages

- `/` — business information, services, prices, contact details, and demo links
- `/projects/weather/` — city weather lookup using Open-Meteo
- `/projects/todo-list/` — browser-persisted to-do list

## Project structure

- `index.html` — main website
- `projects/` — standalone demo pages
- `styles/globals.css` — shared responsive styles
- `scripts/` — browser-side demo behavior
- `public/` — local images and icons
- `server.js` — static file server and optional OpenWeather API proxy
