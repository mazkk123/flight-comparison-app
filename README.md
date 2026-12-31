# Flight finder

**Open it: https://mazkk123.github.io/flight-comparison-app/**

Compare flights and airlines between two airports by tax-included price, journey time and comfort. London to Kota Kinabalu and London to Kuala Lumpur come with fares saved.

- **Flights** is one list, sorted by best, cheapest or fastest. Open a flight for exact times and the price on each site. Below it, compare booking sites and add the prices you see on them.
- **Dates** shows the cheapest dates, when to book and peak seasons.
- **Map** shows the route, cities and distances.
- **Photo** reads a flight from a screenshot or camera photo. You check the details, then compare prices and open a site to book.
- **My trip** keeps the flight you chose with its total cost, your shortlist, and the places and airlines you have been on.

The whole app is `index.html`. GitHub Pages publishes it from `main`, so every push updates the site. Prices are the ones seen on the dates shown, not live. Shortlists, plans, notes and prices you add stay in your own browser, never in this repository.

Coastlines and borders: Natural Earth. Cities: [GeoNames](https://www.geonames.org/), CC BY 4.0.

## Price updates

`.github/workflows/prices.yml` runs `scripts/update-prices.mjs` twice a day. It reads Google Flights prices through [SerpApi](https://serpapi.com) for the trip in `trip.json` and saves them to `prices.json` on the `prices` branch, keeping earlier checks. The page loads that file when it opens and every 5 minutes.

- Updates need a repository secret named `SERPAPI_KEY`. Without it, the job does nothing.
- The Refresh prices button loads the newest saved prices. With a GitHub access key saved in the browser (Actions: Read and write, this repository only), it also starts a new check.
- To follow a different trip, change `trip.json`.

## Reading photos

Photos are read in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0) from the `ocr` folder, and are never uploaded. Each photo is read at two sizes, and details the two readings disagree on are marked for checking.
