# MRI IT Support & Web Design

A responsive website built with semantic HTML, CSS, and vanilla JavaScript. No frontend framework, build step, or third-party package installation is required.

## Run locally

Use Node.js 20 or newer. From the project directory:

```sh
cp .env.example .env
# Add OPENWEATHER_API_KEY to .env, then:
npm start
```

Open [http://localhost:8080](http://localhost:8080). The server also supports `PORT` and `HOST` environment variables.

The website and the to-do demo work without API keys. Weather search needs a server-side OpenWeather key:

- `OPENWEATHER_API_KEY` for the weather demo

Request a key from [OpenWeather](https://home.openweathermap.org/api_keys).
Keep these values in `.env` for local use or in the hosting provider's secret environment-variable settings. Never put them in HTML or browser JavaScript. Rotate any provider keys that were previously exposed.

## GitHub deployment

GitHub stores the source; it does not run the Node server. This project includes a Render Blueprint in `render.yaml` so the weather API continues to run server-side with its key private.

1. Push the project to a GitHub repository. `.env` is ignored by Git; do not force-add it.
2. In Render, create a Blueprint from that repository and review `render.yaml`.
3. Enter `OPENWEATHER_API_KEY` as a private value when Render prompts for it.
4. If you add a custom domain, set `SITE_URL` to its canonical HTTPS origin.

GitHub Actions runs `npm run check` on pushes and pull requests. GitHub Pages can serve the site and to-do demo, but it cannot run the weather API; deploy the Node server to Render for weather search. Asset paths are relative so the site also works under a GitHub Pages repository URL.

The weather API has a per-process limit of 30 requests per minute per client address. Multi-instance deployments should also apply rate limiting at their trusted edge or use a shared limiter.

`/robots.txt` and `/sitemap.xml` are served by the Node server. Configure `SITE_URL` in production so they use the canonical HTTPS origin.

## Pages

- `/` — business information, services, prices, contact details, and demo links
- `/projects/weather/` — city weather lookup using the server-side OpenWeather proxy
- `/projects/todo-list/` — browser-persisted to-do list

## Project structure

- `index.html` — main website
- `projects/` — standalone demo pages
- `styles/globals.css` — shared responsive styles
- `scripts/` — browser-side demo behavior
- `public/` — local images and icons
- `server.js` — static file server and private weather API proxy
